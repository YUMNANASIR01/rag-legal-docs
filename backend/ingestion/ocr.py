# backend/ingestion/ocr.py
# # Yeh file scanned PDF aur images se text nikalti hai.
# Pytesseract + Tesseract: Pehle image ka text read karne ki koshish karta hai.
# ocr confidence low ho
# Extracted text empty 
# OCR result error
# Agar text sahi read na ho, Gemini Vision:toh Gemini AI se text extract karwata hai.

import logging
from PIL import Image, ImageEnhance
import pymupdf as fitz
import pytesseract
from google import genai
from config import TESSERACT_CMD, OCR_LANG, GEMINI_API_KEY, CLEAN_MODEL

logger = logging.getLogger(__name__)

# Tesseract path configure karte hain
if TESSERACT_CMD:
    pytesseract.pytesseract.tesseract_cmd = TESSERACT_CMD

# Gemini Vision Client
_gemini_ocr_client = None

def _get_gemini_client():
    global _gemini_ocr_client
    if _gemini_ocr_client is None and GEMINI_API_KEY:
        _gemini_ocr_client = genai.Client(api_key=GEMINI_API_KEY)
    return _gemini_ocr_client

# Yeh function Gemini Vision ki help se image ka text extract karta hai.
def _gemini_ocr_image(image_input) -> str:
    # """Mushkil ya scanned images se Gemini Vision AI ke zariye text nikalta hai."""
    client = _get_gemini_client()
    if not client:
        return ""

    try:
        img = Image.open(image_input) if isinstance(image_input, str) else image_input
        prompt = (
            "Extract all readable text from this legal document image exactly as written. "
            "Preserve sections, numbers, clauses, and line breaks. "
            "Return ONLY the extracted text with no introductory remarks."
        )

        response = client.models.generate_content(
            model=CLEAN_MODEL or "gemini-2.5-flash",
            contents=[img, prompt],
        )
        return (response.text or "").strip()
    except Exception as exc:
        logger.warning(f"[GEMINI VISION OCR FAILED] {exc}")
        return ""

# Yeh function specifically single image file ke liye hai.
def ocr_image(image_path: str) -> str:
    # """Single image (PNG/JPG) par OCR chala kar text return karta hai."""
    extracted_text = ""   # Abhi koi text extract nahi hua.

    # Step 1: Tesseract OCR try karo
    try:
        # Image open hoti hai.
        with Image.open(image_path) as img:
            # Image RGB format mein convert hoti hai.
            rgb_img = img.convert("RGB")
            try:
                # Image ka contrast 1.4 times improve karne ki koshish hoti hai.
                enhancer = ImageEnhance.Contrast(rgb_img)
                enhanced_img = enhancer.enhance(1.4)
                
                # Agar enhancement fail ho jaye toh original RGB image use hogi.
            except Exception:
                enhanced_img = rgb_img

            tesseract_text = pytesseract.image_to_string(enhanced_img, lang=OCR_LANG).strip()
            if len(tesseract_text) >= 30:
                extracted_text = tesseract_text
    except Exception as exc:
        logger.warning(f"[TESSERACT OCR FAILED] {image_path}: {exc}")

    # Step 2: Agar Tesseract se text na nikle toh Gemini Vision use karo
    if len(extracted_text.strip()) < 30 and GEMINI_API_KEY:
        logger.info(f"Tesseract se text kam mila. Gemini Vision use kar rahe hain: {image_path}")
        gemini_text = _gemini_ocr_image(image_path)
        if len(gemini_text.strip()) > len(extracted_text.strip()):
            extracted_text = gemini_text

    return extracted_text.strip()


def ocr_pdf_pages(pdf_path: str, pages_to_ocr: list[int]) -> dict[int, str]:
    # """PDF ke scanned pages ko image mein convert karke un par OCR chalata hai."""
    output = {}

    with fitz.open(pdf_path) as doc:
        for page_number in pages_to_ocr:
            if page_number < 1 or page_number > len(doc):
                continue

            page = doc[page_number - 1]
            # Agar page par koi drawing ya image nahi toh skip karo
            if len(page.get_images()) == 0 and len(page.get_drawings()) == 0:
                output[page_number] = ""
                continue

            # PDF page ko high quality image mein render karo
            pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
            image = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

            page_text = ""
            # Tesseract try karo
            try:
                page_text = pytesseract.image_to_string(image, lang=OCR_LANG).strip()
            except Exception as exc:
                logger.warning(f"PDF page {page_number} Tesseract error: {exc}")

            # Agar Tesseract se kam text nikla toh Gemini Vision use karo
            if len(page_text) < 30 and GEMINI_API_KEY:
                vision_text = _gemini_ocr_image(image)
                if len(vision_text) > len(page_text):
                    page_text = vision_text

            output[page_number] = page_text

    return output
