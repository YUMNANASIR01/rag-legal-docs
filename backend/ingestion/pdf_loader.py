# backend/ingestion/pdf_loader.py
# """
# PDF LOADER:
# PyMuPDF Python ki library(fitz)ke zariye PDF documents ke har page se readable text extract karta hai.
# """
import pymupdf as fitz

# MuPDF ke internal unnecessary logs mute karte hain
fitz.TOOLS.mupdf_display_errors(False)


def extract_native_pages(pdf_path):
    # """
    # PDF ke har page se text extract karta hai.
    # Returns: [{"page": 1, "native_text": "..."}, {"page": 2, "native_text": "..."}]
    # """
    pages = []
    with fitz.open(pdf_path) as doc:
        for page_no, page in enumerate(doc, start=1):
            native_text = page.get_text("text").strip()
            pages.append({
                "page": page_no,
                "native_text": native_text
            })
    return pages
