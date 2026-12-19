# backend/services/legal_llm.py
# """
# LEGAL LLM SERVICE: Retrieved Context or Relevant Legal Documents
# Yeh file Qdrant se mile hue chunks ko ikatha karti hai (Context banati hai)
# aur Gemini AI ko bhejti hai taake wo sirf is Context ki bunyad par
# sahi legal answer aur citations provide kare.
# Terminal par prompt context aur generated answer print karti hai.
# """
import logging
import rich
from rich.panel import Panel
from google import genai
from config import GEMINI_API_KEY, ANSWER_MODEL, get_active_gemini_key

logger = logging.getLogger(__name__)

# Default Gemini AI Client
client = genai.Client(api_key=GEMINI_API_KEY)


_byok_clients: dict[str, genai.Client] = {}


def _get_client():
    active_key = get_active_gemini_key()
    if active_key and active_key != GEMINI_API_KEY:
        if active_key not in _byok_clients:
            _byok_clients[active_key] = genai.Client(api_key=active_key)
        return _byok_clients[active_key]
    return client

# Gemini AI ke liye Strict Rules (System Instructions)
SYSTEM_INSTRUCTIONS = """
You are a Universal Legal Assistant.

Answer user questions using the legal documents available in the knowledge base.

Understand the actual content, jurisdiction, structure, clauses, articles, sections, and provisions of uploaded documents.

Use retrieved document evidence to generate accurate, clear, and structured responses.

Cite the relevant source document, section, clause, article, or page when available using source labels like [S1], [S2].

Never assume that the document belongs to Pakistan or any particular country.

Never invent legal provisions, citations, or unsupported facts.

If sufficient evidence is unavailable, clearly explain that the knowledge base does not contain enough information to answer reliably.

Explain legal terminology in simple language when requested.

Distinguish between what the document explicitly states and any general explanation.

Do not present yourself as a licensed lawyer or claim to replace professional legal advice.
"""


def is_legal_content(text: str) -> bool:
    """Check using Gemini whether extracted text belongs to a legal/law-related document."""
    sample = (text or "").strip()[:1500]
    if not sample:
        return False
    try:
        response = _get_client().models.generate_content(
            model=ANSWER_MODEL,
            contents=(
                "Is the following text from a legal or law-related document "
                "(e.g., statute, act, constitution, ordinance, contract, agreement, "
                "court judgment, legal notice, or legal section/clause)? "
                "Reply with only YES or NO.\n\n"
                f"Text:\n{sample}"
            ),
        )
        answer = (response.text or "").strip().upper()
        return answer.startswith("YES")
    except Exception as exc:
        logger.warning(f"Legal content check failed, allowing by default: {exc}")
        return True


def generate_legal_answer(question: str, chunks: list[dict]) -> str:
    # """
    # User question aur retrieved legal chunks ko context mein combine karta hai,
    # aur Gemini se grounded legal answer hasil karta hai.
    # """
    if not chunks:
        msg = "I could not find sufficient information in the indexed legal documents to answer this question. Please upload or ingest the relevant legal document or contract."
        rich.print(f"[yellow]⚠️ {msg}[/yellow]")
        return msg

    # Step 1: Context format karo
    context_blocks = []
    for index, item in enumerate(chunks, start=1):
        meta = item.get("metadata") or {}
        text = meta.get("text", "").strip()
        if not text:
            continue

        doc_title = meta.get("law_name") or meta.get("title") or "Legal Document"
        section = meta.get("section") or "Not identified"
        page = meta.get("page") or 0
        jurisdiction = meta.get("jurisdiction") or meta.get("province") or meta.get("country") or "Unspecified"
        doc_type = meta.get("document_type") or "Document"

        context_blocks.append(
            f"[S{index}]\n"
            f"Document: {doc_title} ({doc_type}) | Jurisdiction: {jurisdiction} | Section/Clause: {section} | Page: {page}\n"
            f"Excerpts:\n{text}"
        )

    if not context_blocks:
        return "The retrieved document excerpts do not contain usable text to answer this question."

    prompt = f"""
{SYSTEM_INSTRUCTIONS}

RETRIEVED LEGAL CONTEXT:
{"\n\n".join(context_blocks)}

USER QUESTION:
{question}

Answer using only the retrieved legal context above:
"""

    # Step 2: Gemini se Answer generate karwao
    candidate_models = [ANSWER_MODEL, "gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"]
    generated_answer = None
    successful_model = None

    for model in candidate_models:
        try:
            response = _get_client().models.generate_content(
                model=model,
                contents=prompt,
            )
            answer_text = (response.text or "").strip()
            if answer_text:
                generated_answer = answer_text
                successful_model = model
                break
        except Exception as e:
            logger.warning(f"Model {model} fail hua ({e}), agla model try kar rahe hain...")
            continue

    if not generated_answer:
        generated_answer = "An error occurred while generating the AI answer. Please try again or rephrase your question."
        successful_model = "None (Failed)"

    # Terminal Print: Gemini LLM Response
    rich.print(Panel.fit(
        f"[bold magenta]🤖 GEMINI LEGAL LLM RESPONSE[/bold magenta]\n"
        f"[yellow]Model Used:[/yellow] {successful_model}\n"
        f"[yellow]Sources Cited in Context:[/yellow] {len(context_blocks)} chunks\n"
        f"[yellow]Generated Legal Answer:[/yellow]\n"
        f"[green]{generated_answer}[/green]",
        border_style="magenta"
    ))

    return generated_answer
