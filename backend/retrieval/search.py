# backend/retrieval/search.py
"""
SEMANTIC RETRIEVAL MODULE:
Searches user-specific or specified Qdrant collections.
Enforces strict user isolation and case-insensitive metadata filters.
"""

import rich
from typing import Optional, List, Dict, Any
from rich.panel import Panel
from qdrant_client import models
from database.qdrant import client, list_documents, collection_exists
from embeddings.embedding import embed_text
from config import COLLECTION_NAME


def clean_filter_value(value):
    """Filter string ko saaf karta hai (extra spaces ya invalid values ko None banata hai)."""
    if value is None:
        return None
    val_str = str(value).strip()
    if not val_str or val_str.lower() in {"string", "null", "none"}:
        return None
    return val_str


def retrieve_legal_chunks(
    question: str,
    top_k: int = 5,
    province: str = None,
    law_name: str = None,
    jurisdiction: str = None,
    document_id: str = None,
    collection_name: Optional[str] = None,
    collection_names: Optional[List[str]] = None,
    user_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    Retrieves the top_k most semantically relevant chunks for a question.
    Searches only within the specified user collection(s).
    """
    if not question or not question.strip():
        raise ValueError("Question empty nahi ho sakta.")

    # Determine which collections to search
    target_collections: List[str] = []
    if collection_name:
        target_collections = [collection_name]
    elif collection_names is not None:
        target_collections = [c for c in collection_names if collection_exists(c)]
        if not target_collections:
            # User has no active collections, return empty results immediately
            return []
    else:
        target_collections = [COLLECTION_NAME]

    jur_val = clean_filter_value(jurisdiction) or clean_filter_value(province)
    law_name = clean_filter_value(law_name)
    doc_id_val = clean_filter_value(document_id)

    # Step 1: User ke question ki embedding generate karo
    query_vector = embed_text(question, task_type="RETRIEVAL_QUERY")

    # Step 2: Filters set karo
    base_filter_conditions = []

    if user_id:
        base_filter_conditions.append(
            models.FieldCondition(key="user_id", match=models.MatchValue(value=user_id))
        )

    if doc_id_val:
        base_filter_conditions.append(
            models.FieldCondition(key="document_id", match=models.MatchValue(value=doc_id_val))
        )
    else:
        q_clean = question.strip()
        try:
            import uuid as _uuid
            _uuid.UUID(q_clean)
            base_filter_conditions.append(
                models.Filter(
                    should=[
                        models.FieldCondition(key="document_id", match=models.MatchValue(value=q_clean)),
                        models.FieldCondition(key="chunk_id", match=models.MatchValue(value=q_clean)),
                    ]
                )
            )
        except ValueError:
            pass

    # Step 3: Search each target collection and combine results
    all_points = []

    for col in target_collections:
        if not collection_exists(col):
            continue

        col_conditions = list(base_filter_conditions)
        stored_docs = list_documents(collection_name=col, user_id=user_id)

        if jur_val:
            jur_vars = {jur_val, jur_val.lower(), jur_val.title(), jur_val.upper()}
            for doc in stored_docs:
                p = doc.get("jurisdiction") or doc.get("province")
                if p and p.lower() == jur_val.lower():
                    jur_vars.add(p)

            col_conditions.append(
                models.Filter(
                    should=[
                        models.FieldCondition(key="jurisdiction", match=models.MatchAny(any=list(jur_vars))),
                        models.FieldCondition(key="province", match=models.MatchAny(any=list(jur_vars))),
                    ]
                )
            )

        if law_name:
            law_vars = {law_name, law_name.lower(), law_name.title(), law_name.upper()}
            for doc in stored_docs:
                l = doc.get("law_name")
                if l and (
                    l.lower() == law_name.lower()
                    or law_name.lower() in l.lower()
                    or l.lower() in law_name.lower()
                ):
                    law_vars.add(l)

            col_conditions.append(
                models.FieldCondition(key="law_name", match=models.MatchAny(any=list(law_vars)))
            )

        search_filter = models.Filter(must=col_conditions) if col_conditions else None

        try:
            search_result = client.query_points(
                collection_name=col,
                query=query_vector,
                query_filter=search_filter,
                limit=top_k,
                with_payload=True,
                with_vectors=False,
            )
            for pt in search_result.points:
                all_points.append((pt, col))
        except Exception as e:
            rich.print(f"[yellow]Warning searching collection '{col}': {e}[/yellow]")

    # Sort all points across collections by score descending
    all_points.sort(key=lambda x: x[0].score, reverse=True)
    top_points = all_points[:top_k]

    # Step 4: Chunks organize karo
    results = []
    matches_summary = []
    for idx, (point, col) in enumerate(top_points, start=1):
        meta = point.payload or {}
        chunk_id = str(point.id)
        doc_id = meta.get("document_id", "")
        results.append({
            "chunk_id": chunk_id,
            "document_id": doc_id,
            "chunk_index": meta.get("chunk_index", idx),
            "file_name": meta.get("file_name") or meta.get("original_filename") or "",
            "score": point.score,
            "metadata": meta,
            "collection_name": col,
        })
        text_preview = (meta.get("text", "")[:80] + "...").replace("\n", " ")
        matches_summary.append(
            f"  {idx}. [bold]Score: {round(point.score, 4)}[/bold] | Col: {col} | Law: {meta.get('law_name')} | DocID: {doc_id} | ChunkID: {chunk_id} | Sec: {meta.get('section')} | Pg: {meta.get('page')}\n     [dim]Text: {text_preview}[/dim]"
        )

    # Terminal Print: Semantic Search Result
    matches_text = "\n".join(matches_summary) if matches_summary else "  [red]No matching chunks found in Qdrant.[/red]"
    rich.print(Panel.fit(
        f"[bold blue]🔍 QDRANT SEMANTIC VECTOR SEARCH[/bold blue]\n"
        f"[yellow]User Question:[/yellow] \"{question}\"\n"
        f"[yellow]Collections Searched:[/yellow] {', '.join(target_collections)}\n"
        f"[yellow]User ID Filter:[/yellow] {user_id or 'None'}\n"
        f"[yellow]Retrieved Matches ({len(results)} of top {top_k}):[/yellow]\n{matches_text}",
        border_style="blue"
    ))

    return results
