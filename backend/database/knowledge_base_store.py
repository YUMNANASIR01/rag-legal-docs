# backend/database/knowledge_base_store.py
"""
Multi-User Knowledge Base Store.
Uses an ACID relational SQLite database to store user knowledge base metadata.
Enforces strict ownership isolation using authenticated user_id.
"""

import re
import uuid
import sqlite3
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, List, Dict, Any

logger = logging.getLogger(__name__)

DB_PATH = Path(__file__).parent / "knowledge_bases.db"


def _get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=20.0)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Initializes the knowledge_bases table, indexes, and constraints."""
    with _get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS knowledge_bases (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                user_name TEXT,
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                collection_name TEXT NOT NULL UNIQUE,
                document_count INTEGER DEFAULT 0,
                chunk_count INTEGER DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_kb_user_id ON knowledge_bases(user_id);"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_kb_collection_name ON knowledge_bases(collection_name);"
        )
        conn.commit()


# Run DB initialization at module import time
init_db()


def generate_collection_name(user_id: str, name: str, kb_id: str) -> str:
    """
    Generates a consistent, unique, and safe Qdrant collection name.
    Example: user_001_legal_docs_a1b2c3d4
    """
    safe_uid = re.sub(r"[^a-zA-Z0-9]", "_", user_id.lower()).strip("_")
    safe_name = re.sub(r"[^a-zA-Z0-9]", "_", name.lower().strip())
    safe_name = re.sub(r"_+", "_", safe_name).strip("_")[:40] or "kb"
    short_id = kb_id.replace("-", "")[:8]
    return f"{safe_uid}_{safe_name}_{short_id}"


def create_knowledge_base(
    user_id: str,
    user_name: Optional[str],
    name: str,
    description: Optional[str] = "",
    collection_name: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Creates a new knowledge base for the authenticated user.
    If a knowledge base with the same name already exists for this user,
    returns the existing record to prevent duplicate collections.
    """
    if not user_id or not user_id.strip():
        raise ValueError("user_id is required to create a knowledge base.")

    clean_name = name.strip()
    if not clean_name:
        raise ValueError("Knowledge base name cannot be empty.")

    with _get_connection() as conn:
        # Check if already exists for this user (case-insensitive name match)
        cur = conn.execute(
            """
            SELECT * FROM knowledge_bases 
            WHERE user_id = ? AND LOWER(name) = LOWER(?)
            """,
            (user_id, clean_name),
        )
        existing = cur.fetchone()
        if existing:
            return dict(existing)

        kb_id = str(uuid.uuid4())
        col_name = collection_name or generate_collection_name(user_id, clean_name, kb_id)
        now_iso = datetime.now(timezone.utc).isoformat()

        conn.execute(
            """
            INSERT INTO knowledge_bases (
                id, user_id, user_name, name, description, 
                collection_name, document_count, chunk_count, 
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
            """,
            (
                kb_id,
                user_id,
                (user_name or "User").strip(),
                clean_name,
                (description or "").strip(),
                col_name,
                now_iso,
                now_iso,
            ),
        )
        conn.commit()

        cur = conn.execute("SELECT * FROM knowledge_bases WHERE id = ?", (kb_id,))
        row = cur.fetchone()
        return dict(row)


def list_user_knowledge_bases(user_id: str) -> List[Dict[str, Any]]:
    """Returns only knowledge bases owned by the authenticated user."""
    if not user_id:
        return []
    with _get_connection() as conn:
        cur = conn.execute(
            """
            SELECT * FROM knowledge_bases 
            WHERE user_id = ? 
            ORDER BY created_at DESC
            """,
            (user_id,),
        )
        return [dict(row) for row in cur.fetchall()]


def get_knowledge_base_by_id(
    kb_id: str, user_id: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    """
    Returns knowledge base by ID.
    If user_id is provided, enforces that the record belongs to that user.
    """
    if not kb_id:
        return None
    with _get_connection() as conn:
        cur = conn.execute("SELECT * FROM knowledge_bases WHERE id = ?", (kb_id,))
        row = cur.fetchone()
        if not row:
            return None
        kb = dict(row)
        if user_id and kb["user_id"] != user_id:
            # Does not belong to this user
            return None
        return kb


def find_user_kb_by_name(user_id: str, name: str) -> Optional[Dict[str, Any]]:
    """Finds a user's knowledge base by its name (case-insensitive)."""
    if not user_id or not name:
        return None
    with _get_connection() as conn:
        cur = conn.execute(
            """
            SELECT * FROM knowledge_bases 
            WHERE user_id = ? AND LOWER(name) = LOWER(?)
            """,
            (user_id, name.strip()),
        )
        row = cur.fetchone()
        return dict(row) if row else None


def update_knowledge_base_counts(
    kb_id: str, document_count: int, chunk_count: int
) -> bool:
    """Updates document and chunk count and updated_at timestamp."""
    now_iso = datetime.now(timezone.utc).isoformat()
    with _get_connection() as conn:
        cur = conn.execute(
            """
            UPDATE knowledge_bases 
            SET document_count = ?, chunk_count = ?, updated_at = ?
            WHERE id = ?
            """,
            (document_count, chunk_count, now_iso, kb_id),
        )
        conn.commit()
        return cur.rowcount > 0


def delete_knowledge_base(kb_id: str, user_id: str) -> Optional[Dict[str, Any]]:
    """
    Deletes knowledge base record only if it belongs to user_id.
    Returns the deleted record details, or None if not found/unauthorized.
    """
    kb = get_knowledge_base_by_id(kb_id, user_id=user_id)
    if not kb:
        return None

    with _get_connection() as conn:
        conn.execute(
            "DELETE FROM knowledge_bases WHERE id = ? AND user_id = ?",
            (kb_id, user_id),
        )
        conn.commit()
    return kb


# =====================================================================
# Backward-compatibility layer for legacy callers
# =====================================================================
def list_knowledge_bases_meta(user_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if user_id:
        return list_user_knowledge_bases(user_id)
    with _get_connection() as conn:
        cur = conn.execute("SELECT * FROM knowledge_bases ORDER BY created_at DESC")
        return [dict(row) for row in cur.fetchall()]


def create_knowledge_base_meta(
    name: str,
    description: Optional[str] = "",
    user_id: str = "default_user",
    user_name: str = "Default User",
) -> Dict[str, Any]:
    return create_knowledge_base(
        user_id=user_id, user_name=user_name, name=name, description=description
    )


def delete_knowledge_base_meta(
    kb_id_or_name: str, user_id: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    with _get_connection() as conn:
        query = "SELECT * FROM knowledge_bases WHERE id = ? OR LOWER(name) = LOWER(?)"
        params = [kb_id_or_name, kb_id_or_name]
        if user_id:
            query += " AND user_id = ?"
            params.append(user_id)
        cur = conn.execute(query, tuple(params))
        row = cur.fetchone()
        if not row:
            return None
        kb = dict(row)
        conn.execute("DELETE FROM knowledge_bases WHERE id = ?", (kb["id"],))
        conn.commit()
        return kb
