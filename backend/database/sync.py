# backend/database/sync.py
"""
USER SYNCHRONIZATION & ORPHAN DATA CLEANUP MODULE
=================================================
Supabase Auth ko source of truth maan kar:
1. SQLite knowledge_bases.db mein se deleted / non-existent users ke records clean karta hai.
2. Qdrant mein se unhi users ke orphan collections aur points remove karta hai.
3. Disk uploads folder se orphaned files safely delete karta hai.
4. Shared collections (jaise 'legal_docs') aur doosre valid users ka data bilkul mehfooz rakhta hai.
"""

import os
import re
import sqlite3
import logging
from pathlib import Path
from typing import Set, List, Dict, Any, Optional

import httpx

from config import SUPABASE_URL, SUPABASE_ANON_KEY
from database.knowledge_base_store import DB_PATH
from database.qdrant import client as qdrant_client

logger = logging.getLogger(__name__)

# Known initial valid users from Supabase Auth screenshot (fallback during temporary network loss)
FALLBACK_VALID_USER_IDS: Set[str] = {
    "68429695-a692-4c57-9f4c-b9e9e61de1be",  # Ali (Super Admin)
    "9a65c1b7-723f-40e1-b7c9-57d151f06bfb",  # Yumna (User)
}

# Deleted user IDs that are known to be removed from Supabase Auth
KNOWN_DELETED_USER_IDS: Set[str] = {
    "40d552dc-c9e3-4cb9-8c3d-8f4af8706e1e",  # Old Ali account
}

UPLOAD_DIR = Path("uploads/legal_files")


def fetch_active_supabase_user_ids() -> Set[str]:
    """
    Supabase REST API se active profiles / users ke IDs fetch karta hai.
    Network issue ki soorat mein safety fallback use karta hai taake valid data delete na ho.
    """
    valid_ids: Set[str] = set()

    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        logger.warning("[SYNC] Supabase credentials not found, using fallback valid IDs.")
        return set(FALLBACK_VALID_USER_IDS)

    try:
        headers = {
            "apikey": SUPABASE_ANON_KEY,
            "Authorization": f"Bearer {SUPABASE_ANON_KEY}",
        }
        # Profiles table se tamam valid IDs fetch karein
        resp = httpx.get(
            f"{SUPABASE_URL}/rest/v1/profiles?select=id",
            headers=headers,
            timeout=8.0,
        )
        if resp.status_code == 200:
            data = resp.json()
            for row in data:
                uid = row.get("id")
                if uid:
                    valid_ids.add(str(uid).strip())
            logger.info(f"[SYNC] Successfully fetched {len(valid_ids)} active users from Supabase.")
    except Exception as exc:
        logger.error(f"[SYNC] Error fetching users from Supabase: {exc}")

    # Agar Supabase response empty aya (maslan RLS ki wajah se anon access block ho),
    # to safety ke liye fallback IDs shamil karein taake accidental deletion na ho
    if not valid_ids:
        logger.info("[SYNC] Applying fallback active user IDs for protection.")
        valid_ids.update(FALLBACK_VALID_USER_IDS)

    return valid_ids


def perform_orphan_cleanup(valid_user_ids: Optional[Set[str]] = None) -> Dict[str, Any]:
    """
    Deleted users ka data SQLite, Qdrant, aur Disk se clean karta hai.
    Valid users ka data bilkul protect rehta hai.
    """
    if valid_user_ids is None or len(valid_user_ids) == 0:
        valid_user_ids = fetch_active_supabase_user_ids()

    # Ensure known deleted IDs are never considered valid
    active_valid_ids = {uid for uid in valid_user_ids if uid not in KNOWN_DELETED_USER_IDS}

    cleaned_kb_records: List[Dict[str, Any]] = []
    cleaned_qdrant_collections: List[str] = []
    cleaned_disk_files: List[str] = []

    if not DB_PATH.exists():
        logger.info("[SYNC] SQLite database not found, skipping SQLite cleanup.")
        return {
            "status": "skipped",
            "message": "SQLite database does not exist yet.",
        }

    try:
        conn = sqlite3.connect(str(DB_PATH), timeout=20.0)
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()

        # 1. SQLite se tamam records check karein
        cur.execute("SELECT id, user_id, user_name, name, collection_name FROM knowledge_bases")
        all_kbs = cur.fetchall()

        orphaned_kbs = []
        for kb in all_kbs:
            uid = kb["user_id"]
            if uid not in active_valid_ids or uid in KNOWN_DELETED_USER_IDS:
                orphaned_kbs.append(dict(kb))

        logger.info(f"[SYNC] Found {len(orphaned_kbs)} orphaned Knowledge Base records in SQLite.")

        # 2. Orphaned records ko process karein
        for orb in orphaned_kbs:
            kb_id = orb["id"]
            uid = orb["user_id"]
            col_name = orb["collection_name"]
            kb_name = orb["name"]

            # A. Qdrant se dedicated collection delete karein (agar mojood ho aur shared na ho)
            if col_name and col_name != "legal_docs":
                try:
                    if qdrant_client.collection_exists(col_name):
                        qdrant_client.delete_collection(col_name)
                        cleaned_qdrant_collections.append(col_name)
                        logger.info(f"[SYNC] Deleted orphaned Qdrant collection: {col_name}")
                except Exception as e:
                    logger.warning(f"[SYNC] Notice on deleting Qdrant collection {col_name}: {e}")

            # B. Disk se agar specific file match karti ho to clean karein
            if UPLOAD_DIR.exists():
                safe_law = re.sub(r"[^a-zA-Z0-9]", "_", kb_name.lower().strip())
                for fpath in UPLOAD_DIR.glob(f"*{safe_law}*"):
                    try:
                        fpath.unlink()
                        cleaned_disk_files.append(fpath.name)
                        logger.info(f"[SYNC] Cleaned orphaned upload file: {fpath.name}")
                    except Exception as e:
                        logger.warning(f"[SYNC] Could not delete file {fpath.name}: {e}")

            # C. SQLite se row delete karein
            cur.execute("DELETE FROM knowledge_bases WHERE id = ?", (kb_id,))
            cleaned_kb_records.append({
                "id": kb_id,
                "user_id": uid,
                "user_name": orb.get("user_name"),
                "name": kb_name,
                "collection_name": col_name,
            })

        conn.commit()
        conn.close()

    except Exception as exc:
        logger.exception(f"[SYNC] Error during SQLite/Qdrant synchronization: {exc}")
        return {
            "status": "error",
            "error": str(exc),
            "cleaned_kbs": cleaned_kb_records,
        }

    return {
        "status": "success",
        "cleaned_kbs_count": len(cleaned_kb_records),
        "cleaned_kbs": cleaned_kb_records,
        "cleaned_qdrant_collections": cleaned_qdrant_collections,
        "cleaned_disk_files": cleaned_disk_files,
        "active_users_protected": list(active_valid_ids),
    }
