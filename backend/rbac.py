# backend/rbac.py
"""
ROLE-BASED ACCESS CONTROL (RBAC) CORE ENGINE
============================================
Universal Legal Assistant RAG Application

Modules:
1. 'User Detail'
2. 'Knowledge Base'
3. 'Role Management'
4. 'Permission Matrix'

Actions: 'view', 'insert', 'edit', 'delete'

Permanent Security Restrictions for Admin:
- Admin cannot delete any user.
- Admin cannot delete any role.
- Admin cannot delete the Super Admin account.
- Admin cannot remove Super Admin privileges.
- Admin cannot modify Permission Matrix.
- Admin cannot grant itself or others Super Admin privileges.
"""

import time
import logging
from typing import Dict, Any, Optional, List
from fastapi import HTTPException, status
import httpx

from config import SUPABASE_URL, SUPABASE_ANON_KEY
from database.rbac_store import (
    MODULES,
    get_user_role,
    get_permissions_for_role,
    list_roles,
    get_role_by_name,
)

logger = logging.getLogger(__name__)

# RBAC Cache: user_id -> (rbac_dict, expire_timestamp)
_RBAC_CACHE: Dict[str, tuple[Dict[str, Any], float]] = {}
RBAC_CACHE_TTL = 180.0  # 3 minutes


def invalidate_user_rbac_cache(user_id: Optional[str] = None):
    """
    Clears cache for a user or all users when roles/permissions are updated.
    Roman Urdu: Jab bhi role ya permissions change hon, cache invalidate karta hai.
    """
    global _RBAC_CACHE
    if user_id:
        _RBAC_CACHE.pop(user_id, None)
    else:
        _RBAC_CACHE.clear()

    # Clear auth token cache as well
    try:
        from auth import clear_token_cache
        clear_token_cache(user_id)
    except Exception:
        pass


def fetch_user_rbac(user_id: str, bearer_token: Optional[str] = None) -> Dict[str, Any]:
    """
    Database se user ka role aur dynamic permissions load karta hai.
    Roman Urdu: User ka actual assigned role aur permissions load karta hai.
    """
    now = time.time()
    if user_id in _RBAC_CACHE:
        cached, exp = _RBAC_CACHE[user_id]
        if now < exp:
            return cached

    # 1. Fetch from local ACID RBAC store
    role_obj = get_user_role(user_id)
    role_name = role_obj.get("role_name", "user")
    is_active = bool(role_obj.get("is_active", True))
    role_id = role_obj.get("id")

    # Inactive role check: 0 permissions
    if not is_active:
        zero_perms = {
            m: {"view": False, "insert": False, "edit": False, "delete": False}
            for m in MODULES
        }
        rbac_data = {
            "role_name": role_name,
            "is_active": False,
            "permissions": zero_perms,
        }
        _RBAC_CACHE[user_id] = (rbac_data, now + RBAC_CACHE_TTL)
        return rbac_data

    # Load permissions
    perms_dict: Dict[str, Dict[str, bool]] = {}
    if role_id:
        raw_perms = get_permissions_for_role(role_id)
        for p in raw_perms:
            m = p["module_name"]
            perms_dict[m] = {
                "view": bool(p["can_view"]),
                "insert": bool(p["can_insert"]),
                "edit": bool(p["can_edit"]),
                "delete": bool(p["can_delete"]),
            }

    # Ensure all 4 modules are present in dictionary
    for m in MODULES:
        if m not in perms_dict:
            perms_dict[m] = {"view": False, "insert": False, "edit": False, "delete": False}

    # Super admin has universal access
    if role_name == "super_admin":
        for m in MODULES:
            perms_dict[m] = {"view": True, "insert": True, "edit": True, "delete": True}

    rbac_data = {
        "role_name": role_name,
        "is_active": is_active,
        "permissions": perms_dict,
    }
    _RBAC_CACHE[user_id] = (rbac_data, now + RBAC_CACHE_TTL)
    return rbac_data


def verify_user_permission(
    rbac_data: Dict[str, Any],
    module_name: str,
    action: str,
) -> bool:
    """
    Checks if the user has specific permission.
    Roman Urdu: Check karta hai ke user ke paas module aur action ki ijazat hai ya nahi.
    """
    if not rbac_data.get("is_active", True):
        return False

    role_name = rbac_data.get("role_name", "user").lower()
    if role_name == "super_admin":
        return True

    # Permanent security restrictions for Admin
    # Admin cannot delete ANY entity anywhere in the system
    if role_name == "admin":
        if action == "delete":
            return False
        if module_name == "Permission Matrix":
            return False

    perms = rbac_data.get("permissions", {}).get(module_name, {})
    return bool(perms.get(action, False))


def enforce_permanent_admin_restrictions(
    current_role: str,
    action: str,
    target_description: str = "",
):
    """
    Enforces non-negotiable permanent security rules for Admin accounts.
    Roman Urdu: Admin account par permanent pabandiyan lagata hai.
    """
    if current_role.lower() == "admin":
        if action == "delete":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Security Policy Violation: Admin accounts are permanently restricted from delete operations ({target_description}). Only Super Admin can perform deletions.",
            )
        if target_description in ["Permission Matrix", "Role Management"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Security Policy Violation: Admin cannot access or modify {target_description}.",
            )
