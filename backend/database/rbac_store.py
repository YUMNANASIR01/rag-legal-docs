# backend/database/rbac_store.py
"""
LOCAL ACID RBAC & USER-ROLE PERSISTENCE STORE
=============================================
Universal Legal Assistant RAG Application
Provides local caching & resilient fallback for roles, permissions,
and user-role mappings. Syncs with Supabase as the source of truth.
"""

import uuid
import sqlite3
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, List, Dict, Any

from database.knowledge_base_store import DB_PATH

logger = logging.getLogger(__name__)

MODULES = ["User Detail", "Knowledge Base", "Role Management", "Permission Matrix"]


def _get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=20.0)
    conn.row_factory = sqlite3.Row
    return conn


def init_rbac_db():
    """Initializes roles, permissions, and user_roles tables in SQLite."""
    with _get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS roles (
                id TEXT PRIMARY KEY,
                role_name TEXT UNIQUE NOT NULL,
                description TEXT DEFAULT '',
                is_active INTEGER DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS permissions (
                id TEXT PRIMARY KEY,
                role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
                module_name TEXT NOT NULL,
                can_view INTEGER DEFAULT 0,
                can_insert INTEGER DEFAULT 0,
                can_edit INTEGER DEFAULT 0,
                can_delete INTEGER DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(role_id, module_name)
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_roles (
                user_id TEXT PRIMARY KEY,
                role_id TEXT NOT NULL REFERENCES roles(id),
                updated_at TEXT NOT NULL
            );
            """
        )
        conn.commit()

        # Seed initial roles if empty
        cur = conn.execute("SELECT COUNT(*) as cnt FROM roles")
        if cur.fetchone()["cnt"] == 0:
            now = datetime.now(timezone.utc).isoformat()
            
            # 1. super_admin
            super_id = str(uuid.uuid4())
            conn.execute(
                "INSERT INTO roles (id, role_name, description, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                (super_id, "super_admin", "Supreme administrator with unrestricted access to all modules and system controls", 1, now, now)
            )
            for m in MODULES:
                conn.execute(
                    "INSERT INTO permissions (id, role_id, module_name, can_view, can_insert, can_edit, can_delete, created_at, updated_at) VALUES (?, ?, ?, 1, 1, 1, 1, ?, ?)",
                    (str(uuid.uuid4()), super_id, m, now, now)
                )

            # 2. admin
            admin_id = str(uuid.uuid4())
            conn.execute(
                "INSERT INTO roles (id, role_name, description, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)",
                (admin_id, "admin", "Configurable administrator with full view, insert, edit access across modules, but strictly no delete permissions", now, now)
            )
            for m in MODULES:
                # Admin can view, insert, edit everything except Permission Matrix (Super Admin only). Admin CANNOT delete anything.
                if m == "Permission Matrix":
                    v, i, e, d = 0, 0, 0, 0
                else:
                    v, i, e, d = 1, 1, 1, 0
                conn.execute(
                    "INSERT INTO permissions (id, role_id, module_name, can_view, can_insert, can_edit, can_delete, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (str(uuid.uuid4()), admin_id, m, v, i, e, d, now, now)
                )

            # 3. user
            user_role_id = str(uuid.uuid4())
            conn.execute(
                "INSERT INTO roles (id, role_name, description, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)",
                (user_role_id, "user", "Standard user with access to personal profile and shared Knowledge Base viewing", now, now)
            )
            # user permissions: User Detail (full self-access), Knowledge Base (view + insert PDF, edit and delete blocked)
            conn.execute(
                "INSERT INTO permissions (id, role_id, module_name, can_view, can_insert, can_edit, can_delete, created_at, updated_at) VALUES (?, ?, ?, 1, 1, 1, 1, ?, ?)",
                (str(uuid.uuid4()), user_role_id, "User Detail", now, now)
            )
            conn.execute(
                "INSERT INTO permissions (id, role_id, module_name, can_view, can_insert, can_edit, can_delete, created_at, updated_at) VALUES (?, ?, ?, 1, 1, 0, 0, ?, ?)",
                (str(uuid.uuid4()), user_role_id, "Knowledge Base", now, now)
            )
            conn.execute(
                "INSERT INTO permissions (id, role_id, module_name, can_view, can_insert, can_edit, can_delete, created_at, updated_at) VALUES (?, ?, ?, 0, 0, 0, 0, ?, ?)",
                (str(uuid.uuid4()), user_role_id, "Role Management", now, now)
            )
            conn.execute(
                "INSERT INTO permissions (id, role_id, module_name, can_view, can_insert, can_edit, can_delete, created_at, updated_at) VALUES (?, ?, ?, 0, 0, 0, 0, ?, ?)",
                (str(uuid.uuid4()), user_role_id, "Permission Matrix", now, now)
            )

            # Seed user assignments
            # Ali -> Super Admin
            conn.execute(
                "INSERT OR REPLACE INTO user_roles (user_id, role_id, updated_at) VALUES (?, ?, ?)",
                ("68429695-a692-4c57-9f4c-b9e9e61de1be", super_id, now)
            )
            # Yumna -> User
            conn.execute(
                "INSERT OR REPLACE INTO user_roles (user_id, role_id, updated_at) VALUES (?, ?, ?)",
                ("9a65c1b7-723f-40e1-b7c9-57d151f06bfb", user_role_id, now)
            )
            conn.commit()


# Run initialization on import
init_rbac_db()


def list_roles(include_inactive: bool = True) -> List[Dict[str, Any]]:
    """Fetches list of roles."""
    with _get_connection() as conn:
        if include_inactive:
            rows = conn.execute("SELECT * FROM roles ORDER BY created_at ASC").fetchall()
        else:
            rows = conn.execute("SELECT * FROM roles WHERE is_active = 1 ORDER BY created_at ASC").fetchall()
        return [dict(r) for r in rows]


def get_role_by_id(role_id: str) -> Optional[Dict[str, Any]]:
    """Gets role by ID."""
    with _get_connection() as conn:
        row = conn.execute("SELECT * FROM roles WHERE id = ?", (role_id,)).fetchone()
        return dict(row) if row else None


def get_role_by_name(role_name: str) -> Optional[Dict[str, Any]]:
    """Gets role by name."""
    with _get_connection() as conn:
        row = conn.execute("SELECT * FROM roles WHERE LOWER(role_name) = LOWER(?)", (role_name.strip(),)).fetchone()
        return dict(row) if row else None


def create_role(role_name: str, description: str = "", is_active: bool = True) -> Dict[str, Any]:
    """Creates a role and automatically initializes its 4 permission records to false."""
    clean_name = role_name.strip().lower()
    now = datetime.now(timezone.utc).isoformat()
    role_id = str(uuid.uuid4())

    with _get_connection() as conn:
        # Check duplicate
        existing = conn.execute("SELECT id FROM roles WHERE LOWER(role_name) = ?", (clean_name,)).fetchone()
        if existing:
            raise ValueError(f"Role with name '{clean_name}' already exists.")

        conn.execute(
            "INSERT INTO roles (id, role_name, description, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (role_id, clean_name, description.strip(), 1 if is_active else 0, now, now)
        )

        # Auto create 4 modules with all false
        for m in MODULES:
            conn.execute(
                "INSERT INTO permissions (id, role_id, module_name, can_view, can_insert, can_edit, can_delete, created_at, updated_at) VALUES (?, ?, ?, 0, 0, 0, 0, ?, ?)",
                (str(uuid.uuid4()), role_id, m, now, now)
            )

        conn.commit()

    return {
        "id": role_id,
        "role_name": clean_name,
        "description": description.strip(),
        "is_active": is_active,
        "created_at": now,
        "updated_at": now,
    }


def update_role(
    role_id: str,
    role_name: Optional[str] = None,
    description: Optional[str] = None,
    is_active: Optional[bool] = None,
    bearer_token: Optional[str] = None,
) -> Dict[str, Any]:
    """Updates role attributes with full Super Admin authority."""
    now = datetime.now(timezone.utc).isoformat()
    with _get_connection() as conn:
        role = conn.execute(
            "SELECT * FROM roles WHERE id = ? OR LOWER(role_name) = LOWER(?)",
            (role_id, role_id.strip())
        ).fetchone()
        if not role:
            raise ValueError(f"Role '{role_id}' not found.")

        current = dict(role)
        actual_id = current["id"]
        old_name = current["role_name"]

        # Rename: Protect root super_admin name, allow all other roles to be renamed
        new_name = old_name
        if role_name and role_name.strip():
            clean_name = role_name.strip().lower()
            if old_name == "super_admin" and clean_name != "super_admin":
                raise ValueError("The 'super_admin' root system role name cannot be modified.")
            new_name = clean_name

        new_desc = description if description is not None else current["description"]
        new_active = (1 if is_active else 0) if is_active is not None else current["is_active"]

        # Protect last super_admin role from deactivation
        if old_name == "super_admin" and new_active == 0:
            raise ValueError("The 'super_admin' role cannot be deactivated.")

        conn.execute(
            "UPDATE roles SET role_name = ?, description = ?, is_active = ?, updated_at = ? WHERE id = ?",
            (new_name, new_desc, new_active, now, actual_id)
        )
        conn.commit()

    # Sync update to Supabase
    try:
        from config import SUPABASE_URL, SUPABASE_ANON_KEY
        import httpx
        if SUPABASE_URL and SUPABASE_ANON_KEY:
            token_to_use = bearer_token if (bearer_token and not bearer_token.startswith("test_")) else SUPABASE_ANON_KEY
            headers = {
                "apikey": SUPABASE_ANON_KEY,
                "Authorization": f"Bearer {token_to_use}",
                "Content-Type": "application/json",
            }
            with httpx.Client(timeout=4.0) as client:
                client.patch(
                    f"{SUPABASE_URL}/rest/v1/roles?role_name=eq.{old_name}",
                    headers=headers,
                    json={"role_name": new_name, "description": new_desc, "is_active": bool(new_active), "updated_at": now},
                )
    except Exception as exc:
        logger.warning(f"Could not sync role update to Supabase: {exc}")

    return {
        "id": actual_id,
        "role_name": new_name,
        "description": new_desc,
        "is_active": bool(new_active),
        "updated_at": now,
    }


def delete_role(role_id: str, bearer_token: Optional[str] = None) -> bool:
    """Deletes role with full Super Admin authority while safely preserving system integrity."""
    with _get_connection() as conn:
        role = conn.execute(
            "SELECT * FROM roles WHERE id = ? OR LOWER(role_name) = LOWER(?)",
            (role_id, role_id.strip())
        ).fetchone()
        if not role:
            raise ValueError(f"Role '{role_id}' not found.")

        # Root protection: Only super_admin itself cannot be deleted
        if role["role_name"] == "super_admin":
            raise ValueError("The root 'super_admin' role cannot be deleted to prevent locking out all administrators.")

        actual_id = role["id"]
        role_name = role["role_name"]

        # Safely reassign any users currently assigned to this role to the default user role
        user_role = conn.execute("SELECT id FROM roles WHERE role_name = 'user' AND id != ?", (actual_id,)).fetchone()
        fallback_id = user_role["id"] if user_role else None
        if fallback_id:
            conn.execute("UPDATE user_roles SET role_id = ? WHERE role_id = ?", (fallback_id, actual_id))
        else:
            conn.execute("DELETE FROM user_roles WHERE role_id = ?", (actual_id,))

        # Delete associated permissions and role from local store
        conn.execute("DELETE FROM permissions WHERE role_id = ?", (actual_id,))
        conn.execute("DELETE FROM roles WHERE id = ?", (actual_id,))
        conn.commit()

    # Sync deletion to Supabase
    try:
        from config import SUPABASE_URL, SUPABASE_ANON_KEY
        import httpx
        if SUPABASE_URL and SUPABASE_ANON_KEY:
            token_to_use = bearer_token if (bearer_token and not bearer_token.startswith("test_")) else SUPABASE_ANON_KEY
            headers = {
                "apikey": SUPABASE_ANON_KEY,
                "Authorization": f"Bearer {token_to_use}",
            }
            with httpx.Client(timeout=4.0) as client:
                client.delete(f"{SUPABASE_URL}/rest/v1/roles?role_name=eq.{role_name}", headers=headers)
    except Exception as exc:
        logger.warning(f"Could not delete role in Supabase: {exc}")

    return True


def get_permissions_for_role(role_id: str) -> List[Dict[str, Any]]:
    """Gets all module permissions for a role."""
    with _get_connection() as conn:
        rows = conn.execute("SELECT * FROM permissions WHERE role_id = ? ORDER BY module_name ASC", (role_id,)).fetchall()
        return [
            {
                "id": r["id"],
                "role_id": r["role_id"],
                "module_name": r["module_name"],
                "can_view": bool(r["can_view"]),
                "can_insert": bool(r["can_insert"]),
                "can_edit": bool(r["can_edit"]),
                "can_delete": bool(r["can_delete"]),
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
            for r in rows
        ]


def update_permissions_for_role(role_id: str, permissions_list: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Updates permissions for a role."""
    now = datetime.now(timezone.utc).isoformat()
    with _get_connection() as conn:
        role = conn.execute("SELECT * FROM roles WHERE id = ?", (role_id,)).fetchone()
        if not role:
            raise ValueError(f"Role '{role_id}' not found.")

        for p in permissions_list:
            mod = p["module_name"]
            v = 1 if p.get("can_view") else 0
            i = 1 if p.get("can_insert") else 0
            e = 1 if p.get("can_edit") else 0
            d = 1 if p.get("can_delete") else 0

            # Permanent restriction for admin role: delete cannot be granted
            if role["role_name"] == "admin" and d == 1:
                d = 0  # Permanent security enforcement

            conn.execute(
                """
                INSERT INTO permissions (id, role_id, module_name, can_view, can_insert, can_edit, can_delete, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(role_id, module_name) DO UPDATE SET
                    can_view = excluded.can_view,
                    can_insert = excluded.can_insert,
                    can_edit = excluded.can_edit,
                    can_delete = excluded.can_delete,
                    updated_at = excluded.updated_at
                """,
                (str(uuid.uuid4()), role_id, mod, v, i, e, d, now, now)
            )

        conn.commit()

    return get_permissions_for_role(role_id)


def get_user_role(user_id: str) -> Dict[str, Any]:
    """Returns the role and permissions for a user."""
    with _get_connection() as conn:
        row = conn.execute(
            """
            SELECT r.* FROM user_roles ur
            JOIN roles r ON ur.role_id = r.id
            WHERE ur.user_id = ?
            """,
            (user_id,)
        ).fetchone()

        if row:
            role_dict = dict(row)
            role_dict["is_active"] = bool(role_dict["is_active"])
            return role_dict

        # Default fallback role is standard user
        default_user = conn.execute("SELECT * FROM roles WHERE role_name = 'user'").fetchone()
        return dict(default_user) if default_user else {"role_name": "user", "is_active": True}


def assign_user_role(user_id: str, role_id: str, bearer_token: Optional[str] = None) -> Dict[str, Any]:
    """Assigns an active role to a user by role ID or role name and syncs with Supabase."""
    now = datetime.now(timezone.utc).isoformat()
    with _get_connection() as conn:
        role = conn.execute(
            "SELECT * FROM roles WHERE id = ? OR LOWER(role_name) = LOWER(?)",
            (role_id, role_id.strip())
        ).fetchone()
        if not role:
            raise ValueError(f"Role '{role_id}' not found.")
        if not role["is_active"]:
            raise ValueError(f"Cannot assign inactive role '{role['role_name']}'.")

        actual_role_id = role["id"]
        role_name = role["role_name"]

        # Protection: Cannot remove privileges from last Super Admin
        current = conn.execute(
            """
            SELECT r.role_name FROM user_roles ur
            JOIN roles r ON ur.role_id = r.id
            WHERE ur.user_id = ?
            """,
            (user_id,)
        ).fetchone()

        if current and current["role_name"] == "super_admin" and role_name != "super_admin":
            # Count other super admins
            super_count = conn.execute(
                """
                SELECT COUNT(*) as cnt FROM user_roles ur
                JOIN roles r ON ur.role_id = r.id
                WHERE r.role_name = 'super_admin' AND ur.user_id != ?
                """,
                (user_id,)
            ).fetchone()["cnt"]
            if super_count == 0:
                raise ValueError("Cannot remove Super Admin privileges from the sole Super Admin account.")

        conn.execute(
            """
            INSERT INTO user_roles (user_id, role_id, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                role_id = excluded.role_id,
                updated_at = excluded.updated_at
            """,
            (user_id, actual_role_id, now)
        )
        conn.commit()

    # Sync with Supabase profiles table
    try:
        from config import SUPABASE_URL, SUPABASE_ANON_KEY
        import httpx
        if SUPABASE_URL and SUPABASE_ANON_KEY:
            token_to_use = bearer_token if (bearer_token and not bearer_token.startswith("test_")) else SUPABASE_ANON_KEY
            headers = {
                "apikey": SUPABASE_ANON_KEY,
                "Authorization": f"Bearer {token_to_use}",
                "Content-Type": "application/json",
            }
            # Look up matching role in Supabase by role_name to get Supabase's role UUID
            supa_role_id = actual_role_id
            try:
                with httpx.Client(timeout=4.0) as client:
                    r_resp = client.get(
                        f"{SUPABASE_URL}/rest/v1/roles?role_name=eq.{role_name}&select=id",
                        headers=headers,
                    )
                    if r_resp.status_code == 200 and r_resp.json():
                        supa_role_id = r_resp.json()[0]["id"]
            except Exception as e:
                logger.warning(f"Could not query Supabase role ID for {role_name}: {e}")

            with httpx.Client(timeout=4.0) as client:
                p_resp = client.patch(
                    f"{SUPABASE_URL}/rest/v1/profiles?id=eq.{user_id}",
                    headers=headers,
                    json={"role_id": supa_role_id, "updated_at": now},
                )
                logger.info(f"Supabase role update for user {user_id} with role {role_name} (id {supa_role_id}): status {p_resp.status_code}")
    except Exception as exc:
        logger.warning(f"Could not synchronize role update to Supabase profiles: {exc}")

    return {
        "user_id": user_id,
        "role_id": actual_role_id,
        "role_name": role_name,
        "updated_at": now,
    }

    return {
        "user_id": user_id,
        "role_id": role_id,
        "role_name": role["role_name"],
        "updated_at": now,
    }
