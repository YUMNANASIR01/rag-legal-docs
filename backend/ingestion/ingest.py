# backend/ingestion/ingest.py
# """
# Document Ingestion Pipeline.
# PDF, TXT aur Images ko process karta hai:
# 1. File Load & Text Extraction
# 2. Legal Section Chunking
# 3. Vector Embeddings Generation (Gemini + Local fallback)
# 4. Qdrant Vector DB Upsert
# Terminal par clean progress, status aur processing time display karta hai.
# """
import time
import uuid
import logging
from pathlib import Path
import rich
from rich.panel import Panel
from qdrant_client.models import PointStruct
from ingestion.pdf_loader import extract_native_pages
from ingestion.ocr import ocr_pdf_pages
from ingestion.image_loader import extract_image_pages
from ingestion.txt_loader import extract_txt_pages
from ingestion.cleaner import clean_page
from ingestion.chunker import chunk_text
from embeddings.embedding import embed_texts
from database.qdrant import upsert_chunks, ensure_collection
from config import MIN_TEXT_CHARS_PER_PAGE, COLLECTION_NAME

#  Python ka built-in special variable hai __name__ automatically current Python module ka naam provide karta hai.
# # logger variable mein woh logger store ho jata hai.
logger = logging.getLogger(__name__)

PDF_EXTENSIONS = {".pdf"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg"}
TXT_EXTENSIONS = {".txt"}


def ingest_document(
    file_path: Path,
    document_id: str,
    metadata: dict,
    collection_name: str = None,
) -> dict:
    # """PDF, Image ya TXT document ko process karke Qdrant mein save karta hai."""
    total_start_time = time.time()
    file_path = Path(file_path)
    extension = file_path.suffix.lower()

    # Target Qdrant collection
    target_collection = collection_name or metadata.get("collection_name") or COLLECTION_NAME

    # Qdrant collection ready karo
    ensure_collection(target_collection)

    pages = []  # Ismein baad mein document ke pages aur unka extracted text store hoga.
    ocr_map = {} # Ismein OCR se extract hone wala text page number ke against store hoga.

    # ----------------------------------------------------
    # STEP 1: Text extraction based on file type
    # ----------------------------------------------------
    step1_start = time.time()
    if extension in PDF_EXTENSIONS:
        # /ingestion/pdf_loader.py
        pages = extract_native_pages(file_path)
        if len(pages) < 2 or len(pages) > 5:
            raise ValueError(f"PDF must have between 2 and 5 pages (uploaded PDF has {len(pages)} pages).")
        needs_ocr = [
            p["page"] for p in pages
            if len(p["native_text"].strip()) < MIN_TEXT_CHARS_PER_PAGE
        ]
        if needs_ocr:
            # /ingestion/ocr.py
            ocr_map = ocr_pdf_pages(file_path, needs_ocr)

    elif extension in IMAGE_EXTENSIONS:
        # /ingestion/image_loader.py
        pages = extract_image_pages(file_path)
        ocr_map = {p["page"]: p.get("ocr_text", "") for p in pages}

    elif extension in TXT_EXTENSIONS:
        # /ingestion/txt_loader.py
        pages = extract_txt_pages(file_path)

    else:
        raise ValueError(f"Unsupported file format '{extension}'. Allowed: PDF, TXT, PNG, JPG, JPEG.")

    load_duration = time.time() - step1_start
    rich.print(f"[bold cyan]📖 [PDF/FILE LOAD][/bold cyan] ✅ File read successfully | Total Pages: [bold]{len(pages)}[/bold] (Time: {load_duration:.2f}s)")

    # ----------------------------------------------------
    # STEP 2: Cleaning & Chunking
    # ----------------------------------------------------
    step2_start = time.time() # Ye calculate karta hai ke file loading aur extraction mein kitna time laga.
    cleaning_stats = {} #Ye step document ke extracted text ko clean aur divide karta hai.
    all_chunks = [] #Saare generated chunks store karne ke liye empty list.

    for page in pages:
        page_no = page["page"]  #	Current page ka number
        native = page.get("native_text", "") 	#PDF se normally extracted text
        ocr = ocr_map.get(page_no, "") #OCR se extracted text

    # Yahan system check karta hai ke file TXT hai ya nahi.
        if extension in TXT_EXTENSIONS:
            cleaned = native.strip()
            method = "txt_direct"
        else:
            cleaned, method = clean_page(native, ocr)  #/ingestion/cleaner.py
            #TXT file ka text directly clean kiya jata hai. Extra spaces remove ki jati hain.

        cleaning_stats[method] = cleaning_stats.get(method, 0) + 1
        if not cleaned:
            continue

        page_chunks = chunk_text(cleaned)
        for chunk in page_chunks:
            all_chunks.append({
                "page": page_no,
                "section": chunk.get("section", "Not identified"),
                "section_title": chunk.get("section_title", ""),
                "text": chunk["text"],
                "cleaning_method": method,
            })

    chunk_duration = time.time() - step2_start
    rich.print(f"[bold cyan]✂️ [CHUNKING][/bold cyan] ✅ Generated [bold]{len(all_chunks)}[/bold] legal chunks (Time: {chunk_duration:.2f}s)")

    if not all_chunks:
        rich.print(f"[red]❌ No extractable text found in {file_path.name}[/red]")
        return {
            "pages": len(pages),
            "chunks_indexed": 0,
            "cleaning_stats": cleaning_stats,
            "message": "No extractable text found in uploaded file.",
        }

    from services.legal_llm import is_legal_content
    sample_text = "\n".join(c["text"] for c in all_chunks[:3])
    if not is_legal_content(sample_text):
        raise ValueError("Only legal or law-related documents and images are allowed.")

    # ----------------------------------------------------
    # STEP 3: Embeddings generation
    # ----------------------------------------------------
    step3_start = time.time()
    chunk_texts = [c["text"] for c in all_chunks]
    rich.print(f"[bold green]🔢 [EMBEDDING][/bold green] Generating 768-dim vectors for {len(chunk_texts)} chunks...")

    vectors = embed_texts(texts=chunk_texts, task_type="RETRIEVAL_DOCUMENT", batch_size=50)

    if len(vectors) != len(all_chunks):
        raise RuntimeError("Chunk count and vector count do not match.")

    embed_duration = time.time() - step3_start
    rich.print(f"[bold green]🔢 [EMBEDDING DONE][/bold green] ✅ {len(vectors)} vectors ready (Time: {embed_duration:.2f}s)")

    # ----------------------------------------------------
    # STEP 4: Prepare Qdrant Points
    # ----------------------------------------------------
    is_image = extension in IMAGE_EXTENSIONS
    ocr_image_id = document_id if is_image else None
    filename_str = metadata.get("original_filename") or file_path.name
    points = []

    for idx, (chunk, vector) in enumerate(zip(all_chunks, vectors), start=1):
        # Generate a stable chunk identifier for both Qdrant point ID and payload
        chunk_id = str(uuid.uuid4())
        payload = {
            **metadata,
            "document_id": document_id,
            "chunk_id": chunk_id,
            "chunk_index": idx,
            "file_name": filename_str,
            "original_filename": filename_str,
            "user_id": metadata.get("user_id", ""),
            "knowledge_base_id": metadata.get("knowledge_base_id", ""),
            "is_ocr_image": is_image,
            "ocr_image_id": ocr_image_id,
            "page": chunk["page"],
            "section": chunk["section"],
            "section_title": chunk.get("section_title", ""),
            "text": chunk["text"],
            "cleaning_method": chunk["cleaning_method"],
        }

        point = PointStruct(
            id=chunk_id,
            vector=vector,
            payload=payload,
        )
        points.append(point)

    # ----------------------------------------------------
    # STEP 5: Save points to Qdrant Vector DB
    # ----------------------------------------------------
    step5_start = time.time()
    upsert_chunks(points, collection_name=target_collection)
    upsert_duration = time.time() - step5_start
    total_duration = time.time() - total_start_time

    # Final Summary Panel
    rich.print(Panel.fit(
        f"[bold green]🎉 DOCUMENT INDEXING COMPLETE[/bold green]\n"
        f"[yellow]Collection:[/yellow] {target_collection}\n"
        f"[yellow]Law Name:[/yellow] {metadata.get('law_name')}\n"
        f"[yellow]File:[/yellow] {file_path.name}\n"
        f"[yellow]Pages Read:[/yellow] {len(pages)} | [yellow]Chunks Saved in Qdrant:[/yellow] {len(points)}\n"
        f"[yellow]Total Processing Time:[/yellow] [bold green]{total_duration:.2f} seconds[/bold green] "
        f"[dim](Load: {load_duration:.1f}s | Chunk: {chunk_duration:.1f}s | Embed: {embed_duration:.1f}s | Upsert: {upsert_duration:.1f}s)[/dim]",
        border_style="green"
    ))

    return {
        "pages": len(pages),
        "chunks_indexed": len(points),
        "cleaning_stats": cleaning_stats,
    }


def ingest_pdf(pdf_path, document_id, metadata):
    # """Backward compatibility wrapper for ingest_document."""
    return ingest_document(file_path=pdf_path, document_id=document_id, metadata=metadata)
