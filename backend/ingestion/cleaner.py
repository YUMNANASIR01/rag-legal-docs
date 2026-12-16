# backend/ingestion/cleaner.py

# PDF aur OCR se nikle hue text ko saaf karta hai taake
# faltu blank spaces, duplicate lines aur garbage characters remove ho sakein.
# Jo cheezein use ho rahi hain, unhein rehne dete hain.
# Jo cheezein bilkul use nahi ho rahi, unhein hata dete hain.
# space khali ho jati hai.

# Pehle Python ki built-in re library se text clean aur check hota hai.
#  re Python library ha allows you to search, match, extract, and manipulate text based
# Sirf zaroorat par Gemini LLM use hota hai.

import re #Python ki regular expression library hai Text mein patterns search karne ke kaam aati hai.
import logging
from google import genai
from config import GEMINI_API_KEY, CLEAN_MODEL, MIN_TEXT_CHARS_PER_PAGE

logger = logging.getLogger(__name__)

CLEAN_PROMPT = """
You are a legal document text cleaning assistant.
Clean native PDF text and OCR text while preserving legal meaning.

Rules:
1. Preserve every unique legal sentence, heading, clause and section numbers.
2. Correct OCR spelling only when certain. Do not summarize or invent text.
3. Keep original legal wording and paragraph order. Return only cleaned text.

Native PDF Text:
{native_text}

OCR Text:
{ocr_text}
"""
# Matlab abhi Gemini ka connection object create nahi hua.
_gemini_client = None

def _get_gemini_client():
#Python ko bataya ja raha hai ke function ke andar global variable _gemini_client use aur update karna hai.
    global _gemini_client
    # Gemini client abhi create nahi hua. API key available hai.
    if _gemini_client is None and GEMINI_API_KEY:
# Har page ke liye naya Gemini client nahi banega. Pehli baar create hoga aur baad mein existing client reuse hoga.
        _gemini_client = genai.Client(api_key=GEMINI_API_KEY)
    return _gemini_client

# Is function ka kaam text ko comparison ke liye standard format mein lana hai.
def normalize_for_compare(text: str) -> str:
    # """Text ko lowercase karke extra spaces hatata hai taake duplicate lines match ho sakein."""
    # re Python library ha allows you to search, match, extract, and manipulate text based
    # . sub means text
    return re.sub(r"\s+", " ", (text or "").lower()).strip()

# Ab dono texts ko merge kiya ja raha hai aur duplicate lines remove ho rahi hain.
def merge_unique_text(native_text: str, ocr_text: str) -> str:
    # """Native PDF text aur OCR text ko milata hai, duplicate lines ko ignore karta hai."""
    native = (native_text or "").strip()
    ocr = (ocr_text or "").strip()

    if not native:
        return ocr
    if not ocr:
        return native
    
    # Native text ko individual lines mein divide karna hai. Ye har line ko standard format mein convert karta hai.
    existing_lines = {normalize_for_compare(line) for line in native.splitlines() if normalize_for_compare(line)}
    unique_ocr_lines = [] #OCR ki woh lines store karna jo Native PDF mein already available nahi hain.

# Ye OCR text ko individual lines mein divide karta hai.
    for line in ocr.splitlines():
        normalized = normalize_for_compare(line)
        if normalized and normalized not in existing_lines:
            unique_ocr_lines.append(line.strip())
            existing_lines.add(normalized)

    if unique_ocr_lines:
        return native + "\n\n" + "\n".join(unique_ocr_lines)
    	# Original Native PDF text   Unique OCR lines ko newline se join karna
    return native


def clean_page(native_text: str, ocr_text: str) -> tuple[str, str]:
    # """
    # Ek page ke text ko fast aur efficiently clean karta hai.
    # Returns: (cleaned_text, method_used)
    # """
    native = (native_text or "").strip()
    ocr = (ocr_text or "").strip()

    if not native and not ocr:
        return "", "empty"

    # Fast Path 1: Agar native text kaafi hai aur OCR ki zaroorat nahi
    if len(native) >= MIN_TEXT_CHARS_PER_PAGE and not ocr:
        return native, "native_direct"

    # Fast Path 2: Agar sirf OCR text hai aur usme garbage characters nahi hain
#     Jo cheezein use ho rahi hain, unhein rehne dete hain.
# Jo cheezein bilkul use nahi ho rahi, unhein hata dete hain.
# Room mein space khali ho jati hai.

# Native text available nahi hai.
# OCR text available hai.
# OCR text mein repeated garbage characters nahi hain.
    if not native and ocr:
        has_garbage = bool(re.search(r"(.)\1{6,}", ocr))
        if not has_garbage:
            return ocr, "ocr_direct"

    # Dono ko merge karo
    merged_text = merge_unique_text(native, ocr)

    # Check karo agar text mein garbage characters (e.g. 'aaaaaaa') hain toh Gemini clean kare
    needs_ai = bool(re.search(r"(.)\1{6,}", merged_text))
    if not needs_ai or not GEMINI_API_KEY:
        return merged_text, "python_fast_merge"

    try:
        client = _get_gemini_client()
        prompt = CLEAN_PROMPT.format(
            native_text=native or "[No native text]",
            ocr_text=ocr or "[No OCR text]"
        )
        response = client.models.generate_content(
            model=CLEAN_MODEL or "gemini-2.5-flash",
            contents=prompt,
        )
        cleaned = (response.text or "").strip()
        if cleaned:
            return cleaned, "gemini_cleaned"
    except Exception as exc:
        logger.warning(f"Gemini cleaning skip hui: {exc}")

    return merged_text, "fallback_merged"
# Agar Gemini fail ho jaye ya cleaned text empty ho, toh original merged text return hoga.
