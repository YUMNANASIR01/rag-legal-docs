# backend/database/qdrant.py
"""
QDRANT VECTOR DATABASE MODULE:
Provides low-level interaction with Qdrant Vector DB with full support for:
1. Dynamic multi-user collection creation & management
2. Payload indexing for user_id, knowledge_base_id, document_id, chunk_id
3. User-isolated upsert, search, listing, and deletion
"""

import logging
from typing import Optional, List, Dict, Any
from qdrant_client import QdrantClient, models
from config import QDRANT_URL, COLLECTION_NAME, EMBED_DIM

logger = logging.getLogger(__name__)

# Qdrant Database local embedded mode (no external Qdrant server needed)
client = QdrantClient(path="./qdrant_data")


def ensure_collection(collection_name: str = COLLECTION_NAME):
    """
    Checks if the specified collection exists in Qdrant.
    If not, creates it with EMBED_DIM dimensions and COSINE distance.
    Creates payload indexes for efficient filtering on user_id, document_id, chunk_id, etc.
    """
    try:
        if not client.collection_exists(collection_name):
            client.create_collection(
                collection_name=collection_name,
                vectors_config=models.VectorParams(
                    size=EMBED_DIM,
                    distance=models.Distance.COSINE,
                ),
            )
            logger.info(f"Created Qdrant collection: {collection_name}")
    except Exception as e:
        logger.warning(f"Notice on create collection '{collection_name}': {e}")

    # Payload indexes for filtering and Qdrant dashboard search
    keyword_fields = [
        "document_id",
        "chunk_id",
        "law_name",
        "file_name",
        "original_filename",
        "user_id",
        "knowledge_base_id",
    ]
    for field_name in keyword_fields:
        try:
            client.create_payload_index(
                collection_name=collection_name,
                field_name=field_name,
                field_schema=models.PayloadSchemaType.KEYWORD,
            )
        except Exception:
            pass

    try:
        client.create_payload_index(
            collection_name=collection_name,
            field_name="chunk_index",
            field_schema=models.PayloadSchemaType.INTEGER,
        )
    except Exception:
        pass


def collection_exists(collection_name: str) -> bool:
    """Checks if a collection exists in Qdrant."""
    try:
        return client.collection_exists(collection_name)
    except Exception:
        return False


def qdrant_health():
    """Returns collection list to verify Qdrant health."""
    return client.get_collections()


def upsert_chunks(chunks: list, collection_name: str = COLLECTION_NAME):
    """
    Upserts document chunks (PointStruct: ID + Vector + Payload)
    into the specified collection.
    """
    if chunks:
        ensure_collection(collection_name)
        client.upsert(
            collection_name=collection_name,
            points=chunks,
            wait=True,
        )


def list_documents(
    collection_name: str = COLLECTION_NAME, user_id: Optional[str] = None
) -> List[Dict[str, Any]]:
    """
    Lists unique indexed documents from the specified Qdrant collection.
    Optionally filters by user_id payload condition.
    """
    if not collection_exists(collection_name):
        return []

    scroll_filter = None
    if user_id:
        scroll_filter = models.Filter(
            must=[
                models.FieldCondition(
                    key="user_id", match=models.MatchValue(value=user_id)
                )
            ]
        )

    records, _ = client.scroll(
        collection_name=collection_name,
        scroll_filter=scroll_filter,
        limit=1000,
        with_payload=True,
        with_vectors=False,
    )

    found_documents = {}
    for point in records:
        payload = point.payload or {}
        doc_id = payload.get("document_id")

        if doc_id and doc_id not in found_documents:
            filename = payload.get("original_filename") or payload.get("file_name") or ""
            extension = filename.split(".")[-1].lower() if "." in filename else ""
            is_image = extension in {"png", "jpg", "jpeg"} or payload.get("is_ocr_image", False)
            ocr_id = payload.get("ocr_image_id") or (doc_id if is_image else None)

            found_documents[doc_id] = {
                "document_id": doc_id,
                "law_name": payload.get("law_name"),
                "province": payload.get("province"),
                "jurisdiction": payload.get("jurisdiction") or payload.get("province"),
                "country": payload.get("country"),
                "document_type": payload.get("document_type"),
                "year": payload.get("year"),
                "filename": filename,
                "file_name": filename,
                "file_type": extension or payload.get("document_type") or "unknown",
                "is_ocr_image": is_image,
                "ocr_image_id": ocr_id,
                "user_id": payload.get("user_id"),
                "knowledge_base_id": payload.get("knowledge_base_id"),
            }

    return list(found_documents.values())


def delete_document(
    document_id: str,
    collection_name: str = COLLECTION_NAME,
    user_id: Optional[str] = None,
) -> int:
    """
    Deletes all chunks/vectors for a document_id within the collection.
    If user_id is provided, strictly requires user_id match.
    """
    if not collection_exists(collection_name):
        return 0

    must_conditions = [
        models.FieldCondition(
            key="document_id", match=models.MatchValue(value=document_id)
        )
    ]
    if user_id:
        must_conditions.append(
            models.FieldCondition(
                key="user_id", match=models.MatchValue(value=user_id)
            )
        )

    client.delete(
        collection_name=collection_name,
        points_selector=models.FilterSelector(
            filter=models.Filter(must=must_conditions)
        ),
        wait=True,
    )
    return 1


def list_chunks(
    document_id: Optional[str] = None,
    law_name: Optional[str] = None,
    collection_name: str = COLLECTION_NAME,
    user_id: Optional[str] = None,
    limit: int = 2000,
) -> List[Dict[str, Any]]:
    """Lists chunks from the specified collection with optional filters."""
    if not collection_exists(collection_name):
        return []

    filter_conditions = []
    if document_id:
        filter_conditions.append(
            models.FieldCondition(
                key="document_id", match=models.MatchValue(value=document_id)
            )
        )
    if law_name:
        filter_conditions.append(
            models.FieldCondition(
                key="law_name", match=models.MatchValue(value=law_name)
            )
        )
    if user_id:
        filter_conditions.append(
            models.FieldCondition(
                key="user_id", match=models.MatchValue(value=user_id)
            )
        )

    scroll_filter = (
        models.Filter(must=filter_conditions) if filter_conditions else None
    )

    records, _ = client.scroll(
        collection_name=collection_name,
        scroll_filter=scroll_filter,
        limit=limit,
        with_payload=True,
        with_vectors=False,
    )

    chunks = []
    for idx, point in enumerate(records):
        payload = point.payload or {}
        fname = (
            payload.get("file_name")
            or payload.get("original_filename")
            or payload.get("law_name")
            or "Document"
        )
        chunks.append(
            {
                "chunk_id": str(point.id),
                "chunk_number": payload.get("chunk_index") or (idx + 1),
                "source_document": fname,
                "file_name": fname,
                "page": payload.get("page", 1),
                "section": payload.get("section", "Not identified"),
                "text": payload.get("text", ""),
                "document_id": payload.get("document_id", ""),
                "law_name": payload.get("law_name", ""),
                "cleaning_method": payload.get("cleaning_method", ""),
                "user_id": payload.get("user_id", ""),
                "knowledge_base_id": payload.get("knowledge_base_id", ""),
            }
        )

    return chunks


def update_chunk_text(
    chunk_id: str,
    new_text: str,
    collection_name: str = COLLECTION_NAME,
    user_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Updates chunk text and regenerates embedding in the collection."""
    from embeddings.embedding import embed_text

    if not collection_exists(collection_name):
        raise ValueError(f"Collection '{collection_name}' does not exist.")

    points = client.retrieve(
        collection_name=collection_name,
        ids=[chunk_id],
        with_payload=True,
        with_vectors=False,
    )

    if not points:
        raise ValueError(f"Chunk ID '{chunk_id}' not found in collection '{collection_name}'.")

    point = points[0]
    payload = dict(point.payload or {})

    # Security check: if user_id is provided, verify payload ownership
    if user_id and payload.get("user_id") and payload.get("user_id") != user_id:
        raise PermissionError("Access denied: You do not own this chunk.")

    payload["text"] = new_text
    new_vector = embed_text(new_text, task_type="RETRIEVAL_DOCUMENT")

    client.upsert(
        collection_name=collection_name,
        points=[
            models.PointStruct(
                id=chunk_id,
                vector=new_vector,
                payload=payload,
            )
        ],
        wait=True,
    )

    return {
        "chunk_id": chunk_id,
        "text": new_text,
        "source_document": (
            payload.get("original_filename")
            or payload.get("law_name")
            or "Document"
        ),
        "page": payload.get("page", 1),
        "section": payload.get("section", "Not identified"),
        "document_id": payload.get("document_id", ""),
        "law_name": payload.get("law_name", ""),
    }


def delete_chunk(
    chunk_id: str,
    collection_name: str = COLLECTION_NAME,
    user_id: Optional[str] = None,
) -> int:
    """Deletes individual chunk from the specified collection."""
    if not collection_exists(collection_name):
        return 0

    if user_id:
        points = client.retrieve(
            collection_name=collection_name,
            ids=[chunk_id],
            with_payload=True,
            with_vectors=False,
        )
        if points:
            payload = points[0].payload or {}
            if payload.get("user_id") and payload.get("user_id") != user_id:
                raise PermissionError("Access denied: You do not own this chunk.")

    client.delete(
        collection_name=collection_name,
        points_selector=models.PointIdsList(points=[chunk_id]),
        wait=True,
    )
    return 1


def delete_law_name_records(
    law_name: str,
    collection_name: str = COLLECTION_NAME,
    user_id: Optional[str] = None,
) -> int:
    """Deletes all records matching law_name from collection."""
    if not collection_exists(collection_name):
        return 0

    must_conds = [
        models.FieldCondition(
            key="law_name", match=models.MatchValue(value=law_name)
        )
    ]
    if user_id:
        must_conds.append(
            models.FieldCondition(
                key="user_id", match=models.MatchValue(value=user_id)
            )
        )

    client.delete(
        collection_name=collection_name,
        points_selector=models.FilterSelector(
            filter=models.Filter(must=must_conds)
        ),
        wait=True,
    )
    return 1


def delete_collection(collection_name: str) -> bool:
    """Permanently deletes the entire Qdrant collection."""
    try:
        if client.collection_exists(collection_name):
            client.delete_collection(collection_name=collection_name)
            logger.info(f"Deleted Qdrant collection: {collection_name}")
            return True
        return False
    except Exception as e:
        logger.error(f"Error deleting collection '{collection_name}': {e}")
        return False


def count_collection_chunks(collection_name: str) -> int:
    """Returns total chunk/vector count in the specified collection."""
    try:
        if not client.collection_exists(collection_name):
            return 0
        res = client.count(collection_name=collection_name, exact=True)
        return res.count
    except Exception:
        return 0
