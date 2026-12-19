# backend/embeddings/embedding.py
# """

# Yeh file text ko 768 numbers ke vector mein convert karti hai.
# text ko taake semantic search aur retrieval ke liye use ho sake.

# - EMBED_PROVIDER="gemini"    -> Google Gemini API use karta hai.
# - EMBED_PROVIDER="fastembed" -> Local 768-dim model use karta hai (No API key, No 429 Rate Limit, Unlimited Chunks).
#  project embeddings banane ke liye local FastEmbed model use karega, Gemini API nahi.

# Agar Gemini par 429 Rate Limit aaye, toh yeh terminal par koi lamba error nahi dikhata
# Large documents ke chunks process kar sakta hai, local resources ki capacity ke mutabiq.
# """

from ast import Is
import time
import logging
from google import genai
from google.genai import types
import rich
from config import GEMINI_API_KEY, EMBED_MODEL, EMBED_DIM, EMBED_PROVIDER, get_active_gemini_key

# Mute noisy internal HTTP logs so terminal stays 100% clean
for log_name in ["httpx", "httpx2", "httpcore", "google", "urllib3"]:
    logging.getLogger(log_name).setLevel(logging.ERROR)

logger = logging.getLogger(__name__)

# Default Gemini client
client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None


_byok_clients: dict[str, genai.Client] = {}


def _get_client():
    active_key = get_active_gemini_key()
    if active_key and active_key != GEMINI_API_KEY:
        if active_key not in _byok_clients:
            _byok_clients[active_key] = genai.Client(api_key=active_key)
        return _byok_clients[active_key]
    return client

# Local model cache taake baar baar load na ho
# Is condition se application local FastEmbed mode mein kaam kar sakti hai.
_fastembed_model = None


def get_fastembed_model():
    # """Local 768-dim model (BAAI/bge-base-en-v1.5) ko lazily load karta hai."""
# Initially local model load nahi hua hota.Jab zaroorat parti hai tab model load hota hai.
    global _fastembed_model
    if _fastembed_model is None:
# Check karta hai ke model pehle load hua hai ya nahi.FastEmbed library ka embedding class import hota hai.
        from fastembed import TextEmbedding
        # Local embedding model initialize hota hai.
        _fastembed_model = TextEmbedding(model_name="BAAI/bge-base-en-v1.5")
    return _fastembed_model


# Yeh function ek single text ya user question ko vector mein convert karta hai.
def embed_text(text: str, task_type: str = "RETRIEVAL_QUERY") -> list[float]:
    # """Ek single query ya question ka 768-dim vector generate karta hai."""
    # Agar text empty hai ya sirf spaces hain, toh empty list return hogi.
    if not text or not text.strip():
        return []

    # Agar user ne fastembed set kiya ho
    if EMBED_PROVIDER == "fastembed" or not _get_client():
        model = get_fastembed_model()
        vectors = list(model.embed([text])) #FastEmbed model load ya cached model retrieve karta hai.
        return list(map(float, vectors[0]))
    #Pehla vector nikal kar har value ko Python float mein convert karta hai.

    # Warna Gemini try karo
    try:
        response = client.models.embed_content(
            model=EMBED_MODEL,
            # contents=text: user question ya text Gemini ko bheja jata hai.
            contents=text,
            # output_dimensionality=EMBED_DIM: output vector dimensions 768 set hoti hain.
            config=types.EmbedContentConfig(
                output_dimensionality=EMBED_DIM,
         # task_type=task_type: batata hai text kis purpose ke liye embedding ho raha hai.
                task_type=task_type,
            ),
        )
        # Gemini response mein se vector extract hota hai.
        return list(response.embeddings[0].values)
    except Exception:
        # Fallback to local model
        model = get_fastembed_model()
        vectors = list(model.embed([text]))
        return list(map(float, vectors[0]))

# Yeh function multiple texts/chunks ko local model se embed karta hai.
def _embed_with_fastembed(texts: list[str]) -> list[list[float]]:
    # """Local FastEmbed model se batch embedding karta hai with live progress."""
    # model: local embedding model.
    model = get_fastembed_model()
    # total: total chunks.
    total = len(texts)
    # vectors: generated vectors store karega.
    vectors = []
    # batch_size=64: ek batch mein maximum 64 texts process karne ki setting.
    batch_size = 64

# Yeh chunks ko 64 ke batches mein divide karta hai.
    for idx, start in enumerate(range(0, total, batch_size), start=1):
        # Current batch ke 64 chunks select karta hai.
        batch = texts[start : start + batch_size]
        # model.embed() current batch ki embeddings generate karta hai.
        # generator generated vectors provide karta hai.
        generator = model.embed(batch, batch_size=batch_size)
        for emb in generator:
            # vectors.append() har vector ko result list mein add karta hai.
            vectors.append(list(map(float, emb)))
            
        # done: ab tak kitne chunks embed ho chuke hain.
        done = len(vectors)
        # pct: completion percentage.
        pct = int((done / total) * 100)
        # Har thode batches ke baad progress show karo
        if done >= total or idx % 3 == 0:
            rich.print(f"  [dim cyan]↳ Processing:[/dim cyan] [bold]{done}/{total}[/bold] chunks embedded ({pct}%)...")

    return vectors


def embed_texts(texts: list[str], task_type: str = "RETRIEVAL_DOCUMENT", batch_size: int = 50) -> list[list[float]]:
    # """
    # Multiple chunks ko 768-dim vectors mein convert karta hai.
    # Agar document bada ho (jaise 1000+ chunks) aur Google Free Tier par rate limit aaye,
    # toh baghair kisi terminal error ke live progress bar ke sath FastEmbed chalta hai.
    # """
    if not texts:
        return []

    # Agar fastembed set hai, seedha local model chalao (No 429, No delay)
    if EMBED_PROVIDER == "fastembed" or not _get_client():
        return _embed_with_fastembed(texts)

    # Agar Gemini provider hai
    all_vectors = [] # Gemini se generate hone wale vectors store karega.
    total = len(texts) #total document chunks.

    for i in range(0, total, batch_size):
        batch = texts[i : i + batch_size]

        try:
            response = _get_client().models.embed_content(
                model=EMBED_MODEL,
                contents=batch,
                config=types.EmbedContentConfig(
                    output_dimensionality=EMBED_DIM,
                    task_type=task_type,
                ),
            )
# Gemini ke response mein jitne vectors hain, woh sab all_vectors mein add ho jate hain.
            for emb in response.embeddings:
                all_vectors.append(list(emb.values))

            done = len(all_vectors)
            # pct: completion percentage.
            pct = int((done / total) * 100)
            rich.print(f"  [dim green]↳ Gemini API:[/dim green] [bold]{done}/{total}[/bold] chunks embedded ({pct}%)...")

            # Small pause between batches
        # Agar multiple batches hain, toh har successful batch ke baad 0.3 second pause hota hai
            if total > batch_size:
                time.sleep(0.3)

        except Exception as e:
            # Agar rate limit aaye
            err_str = str(e)
            is_quota = "429" in err_str or "RESOURCE_EXHAUSTED" in err_str.upper() or "QUOTA" in err_str.upper()

            remaining = total - len(all_vectors)
            if is_quota:
                rich.print(
                    f"\n[bold yellow]⚡ [NOTICE][/bold yellow] Google Free Tier limit: max 100 chunks/minute.\n"
                    f"Baqi [bold]{remaining}[/bold] chunks ko high-speed Local Model se generate kar rahe hain..."
                )
            else:
                rich.print(f"\n[bold yellow]⚡ [NOTICE][/bold yellow] Local Model se baqi {remaining} chunks process ho rahe hain...")

# Baqi bache tamam chunks local model Jo chunks Gemini se embed nahi huay, unko select karta hai.
            import importlib.util
            if importlib.util.find_spec("fastembed") is None:
                raise e
            remaining_texts = texts[len(all_vectors):]
            # FastEmbed baqi chunks ko local machine par process karta hai.
            fallback_vectors = _embed_with_fastembed(remaining_texts)
            # Gemini ke vectors ke baad FastEmbed ke vectors add ho jate hain.
            all_vectors.extend(fallback_vectors)
            break
        # Gemini batches process karna stop ho jata hai.

    return all_vectors
