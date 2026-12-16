# backend/auth.py
"""
AUTHENTICATION & RBAC PERMISSION INTEGRATION
============================================
Universal Legal Assistant RAG Application
Supabase Auth ko token verification ke liye use karta hai aur
har authenticated user ke sath uske dynamic RBAC permissions load karta hai.
"""

import time
import logging
from typing import Optional, Dict, Any, Callable
from dataclasses import dataclass, field
from fastapi import Header, HTTPException, Depends, status
import httpx

from config import SUPABASE_URL, SUPABASE_ANON_KEY, ALLOW_TEST_TOKENS
from rbac import (
    fetch_user_rbac,
    verify_user_permission,
    enforce_permanent_admin_restrictions,
)

logger = logging.getLogger(__name__)

# Token caching to prevent high latency on frequent requests
# Key: token_str -> Value: (AuthenticatedUser, expire_timestamp)
_TOKEN_CACHE: dict[str, tuple["AuthenticatedUser", float]] = {}
CACHE_TTL_SECONDS = 300.0  # 5 minutes


def clear_token_cache(user_id: Optional[str] = None):
    """Clears cached user tokens immediately so role changes apply without delay."""
    global _TOKEN_CACHE
    if not user_id:
        _TOKEN_CACHE.clear()
    else:
        to_del = [tok for tok, (u, _) in _TOKEN_CACHE.items() if u.id == user_id]
        for t in to_del:
            _TOKEN_CACHE.pop(t, None)


@dataclass
class AuthenticatedUser:
    """Authenticated user model with dynamic RBAC attributes."""
    id: str
    email: Optional[str] = None
    user_name: Optional[str] = None
    is_authenticated: bool = True
    role_name: str = "user"
    is_active: bool = True
    permissions: Dict[str, Dict[str, bool]] = field(default_factory=dict)

    def has_permission(self, module_name: str, action: str) -> bool:
        """Helper to quickly check permission on current user object."""
        return verify_user_permission(
            {"role_name": self.role_name, "is_active": self.is_active, "permissions": self.permissions},
            module_name,
            action,
        )


def _clean_token(auth_header: Optional[str]) -> Optional[str]:
    if not auth_header:
        return None
    val = auth_header.strip()
    if val.lower().startswith("bearer "):
        return val[7:].strip()
    return val


def verify_supabase_token(token: str) -> AuthenticatedUser:
    """
    Verifies a Bearer token with Supabase Auth or test token handler.
    Caches results to keep response times sub-millisecond on subsequent calls.
    Roman Urdu: Supabase token verify karta hai aur sath RBAC permissions attach karta hai.
    """
    now = time.time()

    # Check cache
    if token in _TOKEN_CACHE:
        cached_user, expires_at = _TOKEN_CACHE[token]
        if now < expires_at:
            return cached_user
        else:
            del _TOKEN_CACHE[token]

    # Support test/mock tokens for automated testing & development
    if ALLOW_TEST_TOKENS and (
        token.startswith("test_")
        or token.startswith("test-")
        or token.startswith("mock_")
        or token.startswith("user_")
    ):
        user_id = token.replace("test_", "").replace("test-", "").replace("mock_", "")
        if not user_id:
            user_id = token
        
        # Determine test role
        if "super" in token:
            t_role = "super_admin"
        elif "admin" in token:
            t_role = "admin"
        else:
            t_role = "user"

        rbac_info = fetch_user_rbac(user_id) if not ("super" in token or "admin" in token) else {}
        
        test_user = AuthenticatedUser(
            id=user_id,
            email=f"{user_id}@test.com",
            user_name=f"Test User {user_id}",
            is_authenticated=True,
            role_name=t_role if ("super" in token or "admin" in token) else rbac_info.get("role_name", t_role),
            is_active=True,
            permissions=rbac_info.get("permissions", {}),
        )
        _TOKEN_CACHE[token] = (test_user, now + 3600.0)
        return test_user

    # Verify with Supabase Auth API
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase Auth is not configured on the server.",
        )

    url = f"{SUPABASE_URL}/auth/v1/user"
    headers = {
        "Authorization": f"Bearer {token}",
        "apikey": SUPABASE_ANON_KEY,
    }

    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.get(url, headers=headers)
    except Exception as exc:
        logger.error(f"Error contacting Supabase Auth: {exc}")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Authentication service unreachable: {exc}",
        )

    if resp.status_code != 200:
        logger.warning(f"Supabase token validation rejected (status {resp.status_code}): {resp.text}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or revoked authentication session.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user_data = resp.json()
        user_id = user_data.get("id")
        if not user_id:
            raise ValueError("No user id found in Supabase user response.")

        email = user_data.get("email")
        metadata = user_data.get("user_metadata") or {}
        user_name = metadata.get("full_name") or metadata.get("name") or email or "User"

        # Load dynamic RBAC attributes from database
        rbac_info = fetch_user_rbac(str(user_id), bearer_token=token)

        authenticated_user = AuthenticatedUser(
            id=str(user_id),
            email=email,
            user_name=str(user_name),
            is_authenticated=True,
            role_name=rbac_info.get("role_name", "user"),
            is_active=rbac_info.get("is_active", True),
            permissions=rbac_info.get("permissions", {}),
        )

        _TOKEN_CACHE[token] = (authenticated_user, now + CACHE_TTL_SECONDS)
        return authenticated_user

    except Exception as exc:
        logger.error(f"Failed to parse Supabase user payload: {exc}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Failed to parse user session.",
        )


def get_current_user(
    authorization: Optional[str] = Header(None, alias="Authorization")
) -> AuthenticatedUser:
    """FastAPI dependency for strictly authenticated endpoints."""
    token = _clean_token(authorization)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials required. Please provide a Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return verify_supabase_token(token)


def get_optional_user(
    authorization: Optional[str] = Header(None, alias="Authorization")
) -> Optional[AuthenticatedUser]:
    """FastAPI dependency for endpoints that support optional authentication."""
    token = _clean_token(authorization)
    if not token:
        return None
    try:
        return verify_supabase_token(token)
    except Exception:
        return None


def require_permission(module_name: str, action: str) -> Callable:
    """
    FastAPI Dependency Factory that strictly enforces RBAC permissions.
    Roman Urdu: Har endpoint par dynamically check karta hai ke user ke paas action ki ijazat hai.
    """
    def dependency(current_user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
        # 1. Inactive role check
        if not current_user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access Denied: Your assigned role '{current_user.role_name}' is currently inactive.",
            )

        # 2. Permanent Admin restrictions check
        if current_user.role_name.lower() == "admin":
            enforce_permanent_admin_restrictions(current_user.role_name, action, module_name)

        # 3. Super admin has universal access
        if current_user.role_name.lower() == "super_admin":
            return current_user

        # 4. Check dynamic permission matrix
        allowed = current_user.has_permission(module_name, action)
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission Denied: You do not have '{action}' permission on module '{module_name}'.",
            )

        return current_user

    return dependency
