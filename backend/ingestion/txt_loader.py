# backend/ingestion/txt_loader.py
# """
# TXT FILE LOADER:
# Uploaded .txt legal files ko read karta hai aur text extract karta hai.
# """

def extract_txt_pages(file_path):
    # """TXT file ko read karke page dictionary return karta hai."""
    try:
        # Pehle UTF-8 encoding se read karne ki koshish karte hain
        with open(file_path, "r", encoding="utf-8-sig") as f:
            text = f.read()
    except UnicodeDecodeError:
        # Agar error aaye toh Windows CP1252 encoding try karte hain
        with open(file_path, "r", encoding="cp1252") as f:
            text = f.read()

    return [{"page": 1, "native_text": text.strip()}]
