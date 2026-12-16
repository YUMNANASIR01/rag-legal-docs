# backend/ingestion/chunker.py
# """
# LEGAL TEXT CHUNKING :
# Yeh file lambay kanooni text ko chhote aur meaningful tukron (chunks) mein todti hai.
# Is file mein 2 ahem functions hain:
# 1.split_by_sections(): Pura document parh kar alag alag sections (jaise 302, 303) alag karta hai.
# 2.chunk_text():Har section ko 1200 characters ke chote pieces mein divide hai 
# taake AI search accurate ho.
# """



import re
from config import CHUNK_SIZE, CHUNK_OVERLAP

# Regex pattern jo section ki heading pehchanta hai:
# Examples jo yeh pakadta hai: "302. Punishment of qatl-i-amd", "Section 302A", "Article 25."
# Group 1 = Section number (e.g. "302")
# Group 2 = Section title (e.g. "Punishment of qatl-i-amd")
SECTION_RE = re.compile(
    r"(?im)^\s*(?:(?:section|sec\.?|article|art\.?|clause)\s+)?"
    r"(\d+[a-z]?(?:\([0-9a-z]+\))?)"
    r"(?:\s*[.)—–:-]\s*|\s+)"
    r"([^\n]*)"
)


def split_by_sections(text: str) -> list[tuple[str, str, str]]:
    # Yeh function pure kanooni document ko scan karta hai aur har section ko alag karta hai.
    # Misaal ke tor par agar document mein Section 302 aur Section 303 hain,
# toh yeh Section 302 ke shuru se le kar Section 303 ke shuru hone tak ka text ek jagah jama karega.

    # Returns:
    # [(section_number, section_title, section_full_text), ...]
    # Misaal: [("302", "Punishment of qatl-i-amd", "302. Punishment... poora text"), ...]
    text = text or ""

    # Poore text mein dhoondo ke kahan kahan section headings mojood hain
    matches = list(SECTION_RE.finditer(text))

    # Agar koi section heading nahi mili (maslan aam text file hai) toh poora text ek hissa banega
    if not matches:
        return [("Not identified", "", text.strip())] if text.strip() else []

    parts = [] #  Yeh list final Sections store karegi.

# Agar pehli heading (jaise Section 1) se pehle koi introductory text ho,
    # toh usay alag se "Preamble"  قانون bana kar save karo.
    if matches[0].start() > 0:
        intro = text[:matches[0].start()].strip()
        if intro:
            parts.append(("Preamble", "Preamble", intro))

    # 3. Har match ko loop mein chala kar uska shuru aur aakhir (start aur end) nikaalo
    for index, match in enumerate(matches):
        # Current section kahan khatam hoga? Agle section ke shuru hone par!
        # Agar yeh aakhri section hai, toh poore document ke end tak jayega.
        if index + 1 < len(matches):
            end = matches[index + 1].start()
        else:
            end = len(text)

        section_number = match.group(1).strip()  # Misaal: "302"
        section_title = match.group(2).strip()   # Misaal: "Punishment of qatl-i-amd"
        section_text = text[match.start():end].strip()  # Us section ka shuru se aakhir tak ka text

        parts.append((section_number, section_title, section_text))

    return parts


def chunk_text(text: str) -> list[dict]:
    # Agar koi section bohot lamba ho (maslan 4,000 characters), toh embedding model
    # itne lambay text ko sahi tarah yaad nahi rakh sakta aur search kharab ho jati hai.

    # Isliye yeh function:
    # 1. Pehle split_by_sections() se har section nikaalta hai.
    # 2. Phir us section ko 1200 characters (CHUNK_SIZE) ke chhote tukron mein kaat-ta hai.
    # 3. Agle tukray mein pichle tukray ke aakhri 180 characters (CHUNK_OVERLAP) shamil karta hai
    #    taake sentences beech mein se tootne par meaning kharab na ho!

    # Returns:
    # [
    #     {"section": "302", "section_title": "Punishment...", "text": "Chunk 1 ka text..."},
    #     {"section": "302", "section_title": "Punishment...", "text": "Chunk 2 ka text..."}
    # ]
    # """
    chunks = []

    # Step 1: Document ke saare sections alag alag haasil karo
    for section, section_title, section_text in split_by_sections(text):
        #  Pura document parh kar alag alag sections (jaise 302, 303) alag karta hai.
        start = 0

        # Step 2: Us section ko 1200-1200 characters ke tukron mein kaato
        while start < len(section_text):
            # Tukray ka aakhir (maximum 1200 characters aage)
            end = min(start + CHUNK_SIZE, len(section_text))
            piece = section_text[start:end].strip()

            # Agar piece mein text mojood hai toh chunk list mein daalo
            if piece:
                chunks.append({
                    "section": section,
                    "section_title": section_title,
                    "text": piece,
                })

            # Agar yeh section ka bilkul aakhri hissa tha, toh loop khatam karo
            if end >= len(section_text):
                break

            # Step 3: Overlap lagao!
            # Agla tukra start hone ke liye hum thoda peeche (180 characters) se shuru karte hain
            # taake koi kanooni sentence beech mein se aadha na reh jaye!
            start = max(end - CHUNK_OVERLAP, start + 1)

    return chunks
