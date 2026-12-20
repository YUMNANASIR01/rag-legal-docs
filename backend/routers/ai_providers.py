"""
Dynamic AI Provider & Model Configuration Router (Gemini, OpenAI, DeepSeek).
Never returns plaintext API keys in any response.
"""
import os
import logging
from datetime import datetime, timezone
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from auth import AuthenticatedUser, get_current_user
from config import SUPABASE_URL, SUPABASE_ANON_KEY
from services.configuration.provider_config import encrypt_api_key, decrypt_api_key
from services.providers.provider_factory import PROVIDER_DEFAULTS, create_provider, get_supported_models

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/admin/ai-providers", tags=["AI Provider Configuration"])

SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", SUPABASE_ANON_KEY)


def _extract_jwt(request: Request) -> Optional[str]:
    auth = request.headers.get("authorization") or ""
    return auth[7:].strip() if auth.lower().startswith("bearer ") else None


def _sb_headers(user_jwt: Optional[str] = None) -> dict:
    has_service = bool(os.getenv("SUPABASE_SERVICE_ROLE_KEY"))
    bearer = SUPABASE_SERVICE_KEY if has_service else (user_jwt or SUPABASE_SERVICE_KEY)
    return {
        "apikey": SUPABASE_SERVICE_KEY if has_service else SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {bearer}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }


def _require_super_admin(user: AuthenticatedUser):
    if (user.role_name or "").lower() != "super_admin":
        raise HTTPException(status_code=403, detail="Only Super Admin can manage AI provider settings.")


class ProviderSaveRequest(BaseModel):
    provider_name: str
    api_key: str
    selected_model: str
    base_url: Optional[str] = None
    is_active: bool = True


class ProviderTestRequest(BaseModel):
    provider_name: str
    api_key: Optional[str] = None
    selected_model: str
    base_url: Optional[str] = None


@router.get("/models")
async def list_supported_models():
    """Public metadata list of supported providers and models."""
    return {
        "providers": [
            {
                "name": key,
                "label": meta["label"],
                "base_url": meta["base_url"],
                "default_model": meta["default_model"],
                "models": meta["models"],
            }
            for key, meta in PROVIDER_DEFAULTS.items()
        ],
        "models_by_provider": get_supported_models(),
    }


@router.get("")
async def list_provider_configs(request: Request, user: AuthenticatedUser = Depends(get_current_user)):
    _require_super_admin(user)
    jwt_token = _extract_jwt(request)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/ai_provider_config"
            "?select=id,provider_name,selected_model,base_url,is_active,connection_status,created_at,updated_at"
            "&order=provider_name.asc",
            headers=_sb_headers(jwt_token),
        )
    if resp.status_code >= 400:
        raise HTTPException(status_code=500, detail="Failed to fetch AI provider configurations.")
    return {"configs": resp.json()}


@router.post("/test")
async def test_provider_connection(
    payload: ProviderTestRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    _require_super_admin(user)
    provider_name = payload.provider_name.strip().lower()
    if provider_name not in PROVIDER_DEFAULTS:
        raise HTTPException(status_code=400, detail="Unsupported AI provider.")

    api_key = (payload.api_key or "").strip()
    if not api_key:
        jwt_token = _extract_jwt(request)
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(
                f"{SUPABASE_URL}/rest/v1/ai_provider_config?provider_name=eq.{provider_name}&select=encrypted_api_key",
                headers=_sb_headers(jwt_token),
            )
        rows = resp.json() if resp.status_code == 200 else []
        if not rows:
            return {
                "ok": False,
                "message": "No AI provider is configured. Please add an API key and select a model.",
                "error_category": "missing_config",
            }
        api_key = decrypt_api_key(rows[0]["encrypted_api_key"])

    adapter = create_provider(
        provider=provider_name,
        api_key=api_key,
        model=payload.selected_model,
        base_url=payload.base_url or "",
    )
    ok, message, category = adapter.test_connection()
    return {"ok": ok, "message": message, "error_category": category}


@router.post("")
async def save_provider_config(
    payload: ProviderSaveRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    _require_super_admin(user)
    provider_name = payload.provider_name.strip().lower()
    if provider_name not in PROVIDER_DEFAULTS:
        raise HTTPException(status_code=400, detail="Unsupported AI provider.")

    meta = PROVIDER_DEFAULTS[provider_name]
    api_key = payload.api_key.strip()
    if not api_key:
        raise HTTPException(status_code=400, detail="API key is required.")

    encrypted = encrypt_api_key(api_key)
    base_url = (payload.base_url or meta["base_url"]).strip()
    now_iso = datetime.now(timezone.utc).isoformat()
    jwt_token = _extract_jwt(request)

    async with httpx.AsyncClient(timeout=15) as client:
        if payload.is_active:
            await client.patch(
                f"{SUPABASE_URL}/rest/v1/ai_provider_config?provider_name=neq.{provider_name}",
                headers=_sb_headers(jwt_token),
                json={"is_active": False, "updated_at": now_iso},
            )
        resp = await client.post(
            f"{SUPABASE_URL}/rest/v1/ai_provider_config?on_conflict=provider_name",
            headers={**_sb_headers(jwt_token), "Prefer": "resolution=merge-duplicates,return=representation"},
            json={
                "provider_name": provider_name,
                "encrypted_api_key": encrypted,
                "selected_model": payload.selected_model.strip(),
                "base_url": base_url,
                "is_active": payload.is_active,
                "connection_status": "configured",
                "created_by": user.id,
                "updated_at": now_iso,
            },
        )
        if resp.status_code >= 400:
            raise HTTPException(status_code=400, detail="Failed to save AI provider configuration.")

        await client.post(
            f"{SUPABASE_URL}/rest/v1/ai_provider_logs",
            headers=_sb_headers(jwt_token),
            json={
                "provider_name": provider_name,
                "selected_model": payload.selected_model.strip(),
                "action": "provider_saved",
                "status": "success",
                "performed_by": user.id,
            },
        )

    saved = resp.json()[0] if resp.json() else {}
    saved.pop("encrypted_api_key", None)
    return {"config": saved}


@router.delete("/{provider_name}")
async def delete_provider_config(
    provider_name: str,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    _require_super_admin(user)
    name = provider_name.strip().lower()
    jwt_token = _extract_jwt(request)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.delete(
            f"{SUPABASE_URL}/rest/v1/ai_provider_config?provider_name=eq.{name}",
            headers=_sb_headers(jwt_token),
        )
    if resp.status_code >= 400:
        raise HTTPException(status_code=400, detail="Failed to delete provider configuration.")
    return {"deleted": True, "provider_name": name}
