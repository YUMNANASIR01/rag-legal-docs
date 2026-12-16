# backend/ingestion/image_loader.py
# """
# IMAGE LOADER:
# PNG, JPG ya JPEG scanned legal images ko OCR function ke zariye
# read karke text extract karta hai.
# """
from ingestion.ocr import ocr_image

def extract_image_pages(image_path):
    # """Image par OCR chala kar extracted text return karta hai."""
    extracted_text = ocr_image(image_path)
    return [
        {
            "page": 1,
            "native_text": "",
            "ocr_text": extracted_text,
        }
    ]
