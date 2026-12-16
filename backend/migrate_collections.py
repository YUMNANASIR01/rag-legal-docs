# backend/migrate_collections.py
"""
Safe Migration Script for Existing Legal Documents.
Fulfills Objective 9:
1. Inspects the existing shared Qdrant collection ('legal_docs').
2. Identifies all existing documents and checks for associated user ownership.
3. If ownership is known or provided via assignment, creates user-specific collections
   and safely copies vectors & payloads.
4. Preserves original document IDs, chunk IDs, and metadata.
5. Verifies vector counts and document counts after migration.
6. Keeps the original 'legal_docs' collection completely intact.
7. If ownership is unknown, flags records into unassigned_documents.json for manual assignment.
"""

import json
import argparse
import logging
from pathlib import Path
from qdrant_client import QdrantClient, models
from config import QDRANT_URL, COLLECTION_NAME, EMBED_DIM
from database.qdrant import ensure_collection, count_collection_chunks
from database.knowledge_base_store import (
    create_knowledge_base,
    update_knowledge_base_counts,
    init_db,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

UNASSIGNED_FILE = Path(__file__).parent / "database" / "unassigned_documents.json"


def inspect_existing_collection(collection_name: str = COLLECTION_NAME):
    """Inspects the existing Qdrant collection and groups chunks by document."""
    client = QdrantClient(url=QDRANT_URL, timeout=30, check_compatibility=False)

    if not client.collection_exists(collection_name):
        print(f"[!] Collection '{collection_name}' does not exist in Qdrant.")
        return {}

    total_chunks = client.count(collection_name=collection_name, exact=True).count
    print(f"[*] Found {total_chunks} total chunks in collection '{collection_name}'.")

    # Scroll all points
    offset = None
    docs_map = {}
    total_fetched = 0

    while True:
        records, next_offset = client.scroll(
            collection_name=collection_name,
            limit=250,
            offset=offset,
            with_payload=True,
            with_vectors=True,
        )
        if not records:
            break

        for record in records:
            payload = record.payload or {}
            doc_id = payload.get("document_id") or "unknown_doc"
            if doc_id not in docs_map:
                docs_map[doc_id] = {
                    "document_id": doc_id,
                    "law_name": payload.get("law_name", "Untitled Law"),
                    "original_filename": payload.get("original_filename") or payload.get("file_name"),
                    "user_id": payload.get("user_id"),  # Check if user_id was stored
                    "chunks": [],
                }
            docs_map[doc_id]["chunks"].append(record)

        total_fetched += len(records)
        if not next_offset:
            break
        offset = next_offset

    print(f"[*] Identified {len(docs_map)} unique documents across {total_fetched} chunks.")
    return docs_map


def run_migration(assign_user_id: str = None, assign_user_name: str = "Admin"):
    """
    Executes the safe migration workflow.
    """
    init_db()
    client = QdrantClient(url=QDRANT_URL, timeout=60, check_compatibility=False)
    docs_map = inspect_existing_collection()

    unassigned_docs = []
    migrated_count = 0

    for doc_id, doc_info in docs_map.items():
        law_name = doc_info["law_name"]
        filename = doc_info["original_filename"]
        user_id = doc_info["user_id"] or assign_user_id
        chunk_records = doc_info["chunks"]

        # Rule 8: Never guess ownership. If unknown and no assignment passed, flag record.
        if not user_id:
            print(f"[?] Ownership unknown for document '{law_name}' (ID: {doc_id}). Flagging for manual assignment.")
            unassigned_docs.append({
                "document_id": doc_id,
                "law_name": law_name,
                "filename": filename,
                "chunk_count": len(chunk_records),
                "status": "UNASSIGNED",
                "notes": "Requires user_id assignment before migrating to isolated collection.",
            })
            continue

        print(f"\n[+] Migrating '{law_name}' to user '{user_id}'...")

        # 1. Create knowledge base record in SQLite database
        kb = create_knowledge_base(
            user_id=user_id,
            user_name=assign_user_name,
            name=law_name,
            description=f"Migrated legal document collection for {law_name}",
        )
        target_collection = kb["collection_name"]

        # 2. Ensure new isolated user collection exists in Qdrant
        ensure_collection(target_collection)

        # 3. Copy points with vectors & preserved metadata into the new collection
        points_to_upsert = []
        for rec in chunk_records:
            updated_payload = dict(rec.payload or {})
            updated_payload["user_id"] = user_id
            updated_payload["knowledge_base_id"] = kb["id"]
            updated_payload["collection_name"] = target_collection

            points_to_upsert.append(
                models.PointStruct(
                    id=rec.id,
                    vector=rec.vector,
                    payload=updated_payload,
                )
            )

        # Batch upsert into target collection
        batch_size = 100
        for i in range(0, len(points_to_upsert), batch_size):
            batch = points_to_upsert[i : i + batch_size]
            client.upsert(
                collection_name=target_collection,
                points=batch,
                wait=True,
            )

        # 4. Verify vector counts and document counts after migration
        new_count = client.count(collection_name=target_collection, exact=True).count
        expected_count = len(chunk_records)

        if new_count == expected_count:
            print(f" [OK] Verification successful! Collection '{target_collection}' has {new_count}/{expected_count} chunks.")
            update_knowledge_base_counts(kb["id"], 1, new_count)
            migrated_count += 1
        else:
            print(f" [!] Verification mismatch for '{target_collection}': expected {expected_count}, found {new_count}!")

    # Save unassigned documents report
    UNASSIGNED_FILE.parent.mkdir(parents=True, exist_ok=True)
    with UNASSIGNED_FILE.open("w", encoding="utf-8") as f:
        json.dump(unassigned_docs, f, indent=2)

    print(f"\n[+] Migration summary: {migrated_count} documents migrated to isolated collections.")
    print(f"[+] {len(unassigned_docs)} unassigned documents recorded in '{UNASSIGNED_FILE}'.")
    print(f"[+] Original collection '{COLLECTION_NAME}' preserved intact.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Safely migrate legacy legal documents to user collections.")
    parser.add_argument("--assign-user", type=str, help="User ID to assign legacy unassigned documents to (e.g. admin UUID).")
    parser.add_argument("--user-name", type=str, default="System Admin", help="Display name for assigned user.")
    args = parser.parse_args()

    run_migration(assign_user_id=args.assign_user, assign_user_name=args.user_name)
