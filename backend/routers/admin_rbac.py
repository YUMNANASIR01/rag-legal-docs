"""
Dynamic RBAC, Permission List, Mandatory 2FA (TOTP), Audit Logs, and Login Logs Router.
"""
import csv
import io
import os
import hmac
import time
import base64
import hashlib
import struct
import secrets
import logging
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from auth import AuthenticatedUser, get_current_user
from config import SUPABASE_URL, SUPABASE_ANON_KEY, get_active_gemini_key, ANSWER_MODEL

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Admin RBAC, 2FA & Logs"])

SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", SUPABASE_ANON_KEY)
TOTP_ENCRYPTION_KEY = os.getenv("TOTP_ENCRYPTION_KEY", "change-me-in-prod-32-byte-secret").encode()


def _sb_headers(user_jwt: Optional[str] = None) -> dict:
    # Agar SUPABASE_SERVICE_ROLE_KEY nahi di gayi toh user ka JWT token use karo
    # taake Supabase RLS 'authenticated' policies sahi kaam karein.
    has_service_role = bool(os.getenv("SUPABASE_SERVICE_ROLE_KEY"))
    bearer = SUPABASE_SERVICE_KEY if has_service_role else (user_jwt or SUPABASE_SERVICE_KEY)
    return {
        "apikey": SUPABASE_SERVICE_KEY if has_service_role else SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {bearer}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }


def _extract_jwt(request: Request) -> Optional[str]:
    auth = request.headers.get("authorization") or request.headers.get("Authorization") or ""
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return None


def _require_super_admin(user: AuthenticatedUser):
    if (user.role_name or "").lower() != "super_admin":
        raise HTTPException(status_code=403, detail="Only super_admin can perform this action.")


async def emit_audit_and_revision(
    *,
    user: AuthenticatedUser,
    jwt_token: Optional[str],
    action: str,
    module: str,
    record_id: str,
    old_values: dict | None = None,
    new_values: dict | None = None,
    description: str = "",
    create_revision: bool = True,
):
    """Best-effort async helper for main.py endpoints to record real Audit Logs and Revisions."""
    import httpx
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            await record_audit_and_revision(
                client,
                user=user,
                jwt_token=jwt_token,
                action=action,
                module=module,
                record_id=record_id,
                old_values=old_values,
                new_values=new_values,
                description=description,
                create_revision=create_revision,
            )
    except Exception as exc:
        logger.warning(f"Audit/revision recording skipped ({module} / {action}): {exc}")


async def record_audit_and_revision(
    client,
    *,
    user: AuthenticatedUser,
    jwt_token: Optional[str] = None,
    action: str,
    module: str,
    record_id: str,
    old_values: dict | None,
    new_values: dict | None,
    description: str = "",
    create_revision: bool = True,
):
    """Record an immutable audit log and (for reversible actions) a dynamic revision snapshot."""
    audit_resp = await client.post(
        f"{SUPABASE_URL}/rest/v1/audit_logs",
        headers=_sb_headers(jwt_token),
        json={
            "performed_by": user.id,
            "user_email": user.email,
            "action": action,
            "module": module,
            "record_id": record_id,
            "old_values": old_values or {},
            "new_values": new_values or {},
            "status": "success",
        },
    )
    if audit_resp.status_code >= 400:
        raise HTTPException(status_code=500, detail=f"Failed to record audit log: {audit_resp.text}")

    if create_revision:
        rev_resp = await client.post(
            f"{SUPABASE_URL}/rest/v1/revisions",
            headers=_sb_headers(jwt_token),
            json={
                "module": module,
                "record_id": record_id,
                "user_id": user.id,
                "modified_by": user.email or user.id,
                "action": action,
                "previous_snapshot": old_values or {},
                "new_snapshot": new_values or {},
                "change_description": description or f"{action} in {module}",
            },
        )
        if rev_resp.status_code >= 400:
            raise HTTPException(status_code=500, detail=f"Failed to record revision snapshot: {rev_resp.text}")


# ---------------------------------------------------------------------------
# TOTP (RFC 6238) + Secret Encryption Helpers (No external dependencies)
# ---------------------------------------------------------------------------
def _encrypt_secret(secret: str) -> str:
    key = hashlib.sha256(TOTP_ENCRYPTION_KEY).digest()
    raw = secret.encode("utf-8")
    enc = bytes(b ^ key[i % len(key)] for i, b in enumerate(raw))
    return base64.urlsafe_b64encode(enc).decode("utf-8")


def _decrypt_secret(token: str) -> str:
    key = hashlib.sha256(TOTP_ENCRYPTION_KEY).digest()
    enc = base64.urlsafe_b64decode(token.encode("utf-8"))
    raw = bytes(b ^ key[i % len(key)] for i, b in enumerate(enc))
    return raw.decode("utf-8")


def _totp_code(secret_b32: str, step: int) -> str:
    key = base64.b32decode(secret_b32.upper() + "=" * ((8 - len(secret_b32) % 8) % 8))
    msg = struct.pack(">Q", step)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return f"{code_int % 1_000_000:06d}"


def verify_totp(secret_b32: str, code: str, window: int = 1) -> Optional[int]:
    """Return matching time-step if valid, else None."""
    clean = (code or "").strip()
    if len(clean) != 6 or not clean.isdigit():
        return None
    now_step = int(time.time()) // 30
    for delta in range(-window, window + 1):
        step = now_step + delta
        if hmac.compare_digest(_totp_code(secret_b32, step), clean):
            return step
    return None


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------
class ModuleCreateRequest(BaseModel):
    name: str
    module_key: Optional[str] = None
    description: Optional[str] = ""
    is_active: bool = True


class ModuleUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None


class TwoFactorVerifyRequest(BaseModel):
    code: str


class LoginEventRequest(BaseModel):
    email: str
    login_status: str = "success"
    authentication_method: str = "password"
    two_factor_status: str = "pending"
    failure_reason: Optional[str] = None
    device: Optional[str] = None
    browser: Optional[str] = None
    operating_system: Optional[str] = None


class LoginAiQueryRequest(BaseModel):
    question: str
    email_filter: Optional[str] = None
    status_filter: Optional[str] = None


# ---------------------------------------------------------------------------
# 1. DYNAMIC PERMISSION LIST (Modules)
# ---------------------------------------------------------------------------
@router.get("/api/admin/modules")
async def list_modules(request: Request, user: AuthenticatedUser = Depends(get_current_user)):
    import httpx
    jwt_token = _extract_jwt(request)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/modules?select=*&order=id.asc",
            headers=_sb_headers(jwt_token),
        )
    if resp.status_code >= 400:
        raise HTTPException(status_code=500, detail=f"Failed to fetch modules: {resp.text}")
    return {"modules": resp.json()}


@router.post("/api/admin/modules")
async def create_module(
    payload: ModuleCreateRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    # Sirf super_admin naya module register kar sakta hai
    _require_super_admin(user)
    import httpx
    jwt_token = _extract_jwt(request)
    key = (payload.module_key or payload.name).strip().lower().replace(" ", "_")
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            f"{SUPABASE_URL}/rest/v1/modules",
            headers=_sb_headers(jwt_token),
            json={
                "name": payload.name.strip(),
                "module_key": key,
                "description": payload.description or "",
                "is_active": payload.is_active,
            },
        )
    if resp.status_code >= 400:
        raise HTTPException(status_code=400, detail=resp.text)
    return {"module": resp.json()[0]}


@router.patch("/api/admin/modules/{module_id}")
async def update_module(
    module_id: str,
    payload: ModuleUpdateRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    # Sirf super_admin module enable/disable kar sakta hai
    _require_super_admin(user)
    import httpx
    jwt_token = _extract_jwt(request)
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    updates["updated_at"] = datetime.now(timezone.utc).isoformat()
    async with httpx.AsyncClient(timeout=15) as client:
        old_resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/modules?id=eq.{module_id}&select=id,name,module_key,is_active",
            headers=_sb_headers(jwt_token),
        )
        old_row = old_resp.json()[0] if old_resp.status_code == 200 and old_resp.json() else {}
        resp = await client.patch(
            f"{SUPABASE_URL}/rest/v1/modules?id=eq.{module_id}",
            headers=_sb_headers(jwt_token),
            json=updates,
        )
        if resp.status_code >= 400:
            raise HTTPException(status_code=400, detail=resp.text)
        updated = resp.json()[0] if resp.json() else None
        if updated and "is_active" in updates:
            try:
                await client.post(
                    f"{SUPABASE_URL}/rest/v1/audit_logs",
                    headers=_sb_headers(jwt_token),
                    json={
                        "performed_by": user.id,
                        "user_email": user.email,
                        "action": f"Module {'enabled' if updates['is_active'] else 'disabled'}",
                        "module": "Permission List",
                        "record_id": module_id,
                        "old_values": {"is_active": old_row.get("is_active"), "name": old_row.get("name")},
                        "new_values": {"is_active": updates["is_active"], "name": updated.get("name")},
                        "status": "success",
                    },
                )
            except Exception as e:
                logger.warning(f"Audit log warning on module update: {e}")
    return {"module": updated}


# ---------------------------------------------------------------------------
# 2. MANDATORY 2FA (TOTP)
# ---------------------------------------------------------------------------
@router.get("/api/2fa/status")
async def get_2fa_status(request: Request, user: AuthenticatedUser = Depends(get_current_user)):
    import httpx
    jwt_token = _extract_jwt(request)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/user_2fa?user_id=eq.{user.id}&select=is_enabled",
            headers=_sb_headers(jwt_token),
        )
    rows = resp.json() if resp.status_code == 200 else []
    enabled = bool(rows and rows[0].get("is_enabled"))
    return {"is_enabled": enabled, "mandatory": True}


@router.post("/api/2fa/setup")
async def setup_2fa(request: Request, user: AuthenticatedUser = Depends(get_current_user)):
    import httpx
    jwt_token = _extract_jwt(request)
    raw_secret = base64.b32encode(secrets.token_bytes(20)).decode("utf-8").rstrip("=")
    encrypted = _encrypt_secret(raw_secret)
    recovery_codes = [secrets.token_hex(4).upper() for _ in range(8)]
    recovery_hashes = [hashlib.sha256(c.encode()).hexdigest() for c in recovery_codes]
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            f"{SUPABASE_URL}/rest/v1/user_2fa?on_conflict=user_id",
            headers={**_sb_headers(jwt_token), "Prefer": "resolution=merge-duplicates,return=representation"},
            json={
                "user_id": user.id,
                "encrypted_secret": encrypted,
                "recovery_codes_hash": recovery_hashes,
                "is_enabled": False,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        if resp.status_code >= 400:
            raise HTTPException(status_code=500, detail=f"Failed to save 2FA setup: {resp.text}")
    issuer = "LegalAssistant"
    otpauth_url = f"otpauth://totp/{issuer}:{user.email}?secret={raw_secret}&issuer={issuer}"
    return {"secret": raw_secret, "otpauth_url": otpauth_url, "recovery_codes": recovery_codes}


@router.post("/api/2fa/verify")
async def verify_2fa_code(
    request: Request,
    payload: TwoFactorVerifyRequest,
    user: AuthenticatedUser = Depends(get_current_user),
):
    import httpx
    jwt_token = _extract_jwt(request)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/user_2fa?user_id=eq.{user.id}&select=*",
            headers=_sb_headers(jwt_token),
        )
        rows = resp.json() if resp.status_code == 200 else []
        if not rows:
            raise HTTPException(status_code=400, detail="2FA is not initialized for this user.")
        record = rows[0]
        clean_code = "".join((payload.code or "").split()).replace("-", "").upper()
        secret = _decrypt_secret(record["encrypted_secret"])
        step = verify_totp(secret, clean_code)

        # Fallback: check 8-char backup recovery code
        used_recovery = False
        recovery_hashes = list(record.get("recovery_codes_hash") or [])
        if step is None and len(clean_code) == 8:
            code_hash = hashlib.sha256(clean_code.encode()).hexdigest()
            if code_hash in recovery_hashes:
                recovery_hashes.remove(code_hash)
                used_recovery = True

        if step is None and not used_recovery:
            raise HTTPException(status_code=400, detail="Invalid 6-digit code or backup recovery code.")
        if step is not None and record.get("last_used_step") == step:
            raise HTTPException(status_code=400, detail="Code already used. Wait for the next code.")

        patch_resp = await client.patch(
            f"{SUPABASE_URL}/rest/v1/user_2fa?user_id=eq.{user.id}",
            headers=_sb_headers(jwt_token),
            json={
                "is_enabled": True,
                "last_used_step": step if step is not None else record.get("last_used_step"),
                "recovery_codes_hash": recovery_hashes,
                "failed_attempts": 0,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        if patch_resp.status_code >= 400:
            raise HTTPException(status_code=500, detail=f"Failed to activate 2FA: {patch_resp.text}")
        # Update latest login_log row for this user to mark 2FA as verified
        try:
            latest_resp = await client.get(
                f"{SUPABASE_URL}/rest/v1/login_logs?user_id=eq.{user.id}&select=id&order=created_at.desc&limit=1",
                headers=_sb_headers(jwt_token),
            )
            latest_rows = latest_resp.json() if latest_resp.status_code == 200 else []
            if latest_rows:
                await client.patch(
                    f"{SUPABASE_URL}/rest/v1/login_logs?id=eq.{latest_rows[0]['id']}",
                    headers=_sb_headers(jwt_token),
                    json={"two_factor_status": "verified"},
                )
        except Exception as exc:
            logger.warning(f"Could not update 2FA status in login_logs: {exc}")
    return {"verified": True, "is_enabled": True, "used_recovery_code": used_recovery}


# ---------------------------------------------------------------------------
# 3. AUDIT LOGS
# ---------------------------------------------------------------------------
class ProfileAuditRequest(BaseModel):
    action: str = "User Profile Updated"
    module: str = "User Details"
    record_id: str
    old_values: dict = {}
    new_values: dict = {}


@router.post("/api/admin/audit-events")
async def create_audit_event(
    payload: ProfileAuditRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    import httpx
    jwt_token = _extract_jwt(request)
    async with httpx.AsyncClient(timeout=15) as client:
        await record_audit_and_revision(
            client,
            user=user,
            jwt_token=jwt_token,
            action=payload.action,
            module=payload.module,
            record_id=payload.record_id,
            old_values=payload.old_values,
            new_values=payload.new_values,
            description=f"{payload.action} in {payload.module}",
            create_revision=True,
        )
    return {"recorded": True}


@router.get("/api/admin/audit-logs")
async def get_audit_logs(
    request: Request,
    action: Optional[str] = Query(None),
    module: Optional[str] = Query(None),
    limit: int = Query(50, le=200),
    offset: int = Query(0, ge=0),
    user: AuthenticatedUser = Depends(get_current_user),
):
    _require_super_admin(user)
    import httpx
    jwt_token = _extract_jwt(request)
    url = f"{SUPABASE_URL}/rest/v1/audit_logs?select=*&order=created_at.desc&limit={limit}&offset={offset}"
    if action:
        url += f"&action=ilike.*{action}*"
    if module:
        url += f"&module=ilike.*{module}*"
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(url, headers=_sb_headers(jwt_token))
    if resp.status_code >= 400:
        raise HTTPException(status_code=500, detail=f"Failed to fetch audit logs: {resp.text}")
    return {"logs": resp.json()}


# ---------------------------------------------------------------------------
# 4. LOGIN LOGS + CSV EXPORT + AI ANALYSIS
# ---------------------------------------------------------------------------
@router.post("/api/auth/login-event")
async def record_login_event(
    payload: LoginEventRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    import httpx
    jwt_token = _extract_jwt(request)
    ip = request.client.host if request.client else ""
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            f"{SUPABASE_URL}/rest/v1/login_logs",
            headers=_sb_headers(jwt_token),
            json={
                "user_id": user.id,
                "email": payload.email,
                "ip_address": ip,
                "device": payload.device or "Web",
                "browser": payload.browser or "Browser",
                "operating_system": payload.operating_system or "OS",
                "authentication_method": payload.authentication_method,
                "two_factor_status": payload.two_factor_status,
                "login_status": payload.login_status,
                "failure_reason": payload.failure_reason,
            },
        )
        if resp.status_code >= 400:
            logger.error(f"Failed to insert login_log ({resp.status_code}): {resp.text}")
            raise HTTPException(status_code=500, detail=f"Failed to save login log: {resp.text}")
    return {"recorded": True}


@router.post("/api/auth/logout-event")
async def record_logout_event(
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    import httpx
    jwt_token = _extract_jwt(request)
    now_iso = datetime.now(timezone.utc).isoformat()
    async with httpx.AsyncClient(timeout=15) as client:
        latest_resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/login_logs?user_id=eq.{user.id}&logout_at=is.null&select=id&order=created_at.desc&limit=1",
            headers=_sb_headers(jwt_token),
        )
        latest_rows = latest_resp.json() if latest_resp.status_code == 200 else []
        if latest_rows:
            await client.patch(
                f"{SUPABASE_URL}/rest/v1/login_logs?id=eq.{latest_rows[0]['id']}",
                headers=_sb_headers(jwt_token),
                json={"logout_at": now_iso},
            )
    return {"recorded": True}


@router.get("/api/admin/login-logs")
async def get_login_logs(
    request: Request,
    email: Optional[str] = Query(None),
    login_status: Optional[str] = Query(None),
    limit: int = Query(50, le=500),
    offset: int = Query(0, ge=0),
    user: AuthenticatedUser = Depends(get_current_user),
):
    # Sirf super_admin aur admin login logs dekh sakte hain
    role_lower = (user.role_name or "").lower()
    if role_lower not in {"super_admin", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied.")

    import httpx
    jwt_token = _extract_jwt(request)
    url = f"{SUPABASE_URL}/rest/v1/login_logs?select=*&order=created_at.desc&limit={limit}&offset={offset}"
    # Agar admin hai toh sirf uske apne login logs dikhao
    if role_lower == "admin":
        url += f"&user_id=eq.{user.id}"
    elif email:
        url += f"&email=ilike.*{email}*"
    if login_status:
        url += f"&login_status=eq.{login_status}"
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(url, headers=_sb_headers(jwt_token))
    if resp.status_code >= 400:
        raise HTTPException(status_code=500, detail=f"Failed to fetch login logs: {resp.text}")
    return {"logs": resp.json()}


@router.delete("/api/admin/login-logs/{log_id}")
async def delete_login_log(
    log_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
):
    # Sirf super_admin hi login log delete kar sakta hai
    _require_super_admin(user)
    import httpx
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.delete(
            f"{SUPABASE_URL}/rest/v1/login_logs?id=eq.{log_id}",
            headers=_sb_headers(),
        )
    if resp.status_code >= 400:
        raise HTTPException(status_code=400, detail="Failed to delete login log.")
    return {"deleted": True, "id": log_id}


@router.post("/api/2fa/regenerate-recovery-codes")
async def regenerate_recovery_codes(
    request: Request,
    payload: TwoFactorVerifyRequest,
    user: AuthenticatedUser = Depends(get_current_user),
):
    """Verify current 6-digit TOTP code and issue a fresh set of 8 hashed recovery codes."""
    import httpx
    jwt_token = _extract_jwt(request)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/user_2fa?user_id=eq.{user.id}&select=*",
            headers=_sb_headers(jwt_token),
        )
        rows = resp.json() if resp.status_code == 200 else []
        if not rows or not rows[0].get("is_enabled"):
            raise HTTPException(status_code=400, detail="2FA is not enabled for this account.")
        secret = _decrypt_secret(rows[0]["encrypted_secret"])
        if verify_totp(secret, payload.code) is None:
            raise HTTPException(status_code=400, detail="Invalid 6-digit authenticator code.")

        recovery_codes = [secrets.token_hex(4).upper() for _ in range(8)]
        recovery_hashes = [hashlib.sha256(c.encode()).hexdigest() for c in recovery_codes]
        await client.patch(
            f"{SUPABASE_URL}/rest/v1/user_2fa?user_id=eq.{user.id}",
            headers=_sb_headers(jwt_token),
            json={
                "recovery_codes_hash": recovery_hashes,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
        )
    return {"recovery_codes": recovery_codes}


@router.get("/api/admin/login-logs/export")
async def export_login_logs_csv(
    request: Request,
    email: Optional[str] = Query(None),
    login_status: Optional[str] = Query(None),
    from_date: Optional[str] = Query(None),
    to_date: Optional[str] = Query(None),
    user: AuthenticatedUser = Depends(get_current_user),
):
    role_lower = (user.role_name or "").lower()
    if role_lower not in {"super_admin", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied.")
    import httpx
    jwt_token = _extract_jwt(request)
    url = f"{SUPABASE_URL}/rest/v1/login_logs?select=*&order=created_at.desc&limit=5000"
    if role_lower == "admin":
        url += f"&user_id=eq.{user.id}"
    elif email:
        url += f"&email=ilike.*{email}*"
    if login_status and login_status != "all":
        url += f"&login_status=eq.{login_status}"
    if from_date:
        url += f"&login_at=gte.{from_date}T00:00:00Z"
    if to_date:
        url += f"&login_at=lte.{to_date}T23:59:59Z"
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.get(url, headers=_sb_headers(jwt_token))
    rows = resp.json() if resp.status_code == 200 else []

    buf = io.StringIO()
    writer = csv.writer(buf)
    headers = [
        "id", "user_id", "email", "login_at", "logout_at", "ip_address",
        "device", "browser", "operating_system", "authentication_method",
        "two_factor_status", "login_status", "failure_reason",
    ]
    writer.writerow(headers)
    for r in rows:
        writer.writerow([r.get(h, "") for h in headers])
    buf.seek(0)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=login_logs_{today}.csv"},
    )


@router.post("/api/admin/login-logs/ai-analyze")
async def ai_analyze_login_logs(
    request: Request,
    payload: LoginAiQueryRequest,
    user: AuthenticatedUser = Depends(get_current_user),
):
    role_lower = (user.role_name or "").lower()
    if role_lower not in {"super_admin", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied.")
    import httpx
    from google import genai
    jwt_token = _extract_jwt(request)

    url = f"{SUPABASE_URL}/rest/v1/login_logs?select=email,login_at,logout_at,login_status,two_factor_status,failure_reason,ip_address,browser,device&order=created_at.desc&limit=300"
    if role_lower == "admin":
        url += f"&user_id=eq.{user.id}"
    elif payload.email_filter:
        url += f"&email=ilike.*{payload.email_filter}*"
    if payload.status_filter and payload.status_filter != "all":
        url += f"&login_status=eq.{payload.status_filter}"

    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(url, headers=_sb_headers(jwt_token))
    rows = resp.json() if resp.status_code == 200 else []

    if not rows:
        return {"answer": "No matching login records were found.", "records_analyzed": 0}

    api_key = get_active_gemini_key()
    if not api_key:
        raise HTTPException(status_code=400, detail="Gemini API key is required for AI log analysis.")

    g_client = genai.Client(api_key=api_key)
    prompt = (
        "You are a security analyst. Answer the administrator's question strictly using the "
        "actual login log records below. Do not invent numbers, users, or timestamps.\n\n"
        f"Question: {payload.question}\n\n"
        f"Login Logs ({len(rows)} records):\n{rows}"
    )
    ai_resp = g_client.models.generate_content(model=ANSWER_MODEL, contents=prompt)
    return {"answer": ai_resp.text or "No analysis generated.", "records_analyzed": len(rows)}


# ---------------------------------------------------------------------------
# 5. USER DIRECTORY & REVISION RESTORE (Super Admin)
# ---------------------------------------------------------------------------
class DirectoryUserUpdateRequest(BaseModel):
    full_name: Optional[str] = None
    role_id: Optional[str] = None


@router.get("/api/admin/directory/users")
async def list_directory_users(request: Request, user: AuthenticatedUser = Depends(get_current_user)):
    _require_super_admin(user)
    import httpx
    jwt_token = _extract_jwt(request)
    async with httpx.AsyncClient(timeout=15) as client:
        p_resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/profiles?select=id,full_name,email,role_id,is_active,created_at,updated_at,roles(id,role_name)&order=created_at.desc",
            headers=_sb_headers(jwt_token),
        )
        r_resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/roles?select=id,role_name,is_active&order=role_name.asc",
            headers=_sb_headers(jwt_token),
        )
    return {
        "users": p_resp.json() if p_resp.status_code == 200 else [],
        "roles": r_resp.json() if r_resp.status_code == 200 else [],
    }


@router.patch("/api/admin/directory/users/{target_user_id}")
async def update_directory_user(
    target_user_id: str,
    payload: DirectoryUserUpdateRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    _require_super_admin(user)
    import httpx
    jwt_token = _extract_jwt(request)
    async with httpx.AsyncClient(timeout=15) as client:
        old_resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/profiles?id=eq.{target_user_id}&select=id,full_name,role_id",
            headers=_sb_headers(jwt_token),
        )
        old_rows = old_resp.json() if old_resp.status_code == 200 else []
        old_vals = old_rows[0] if old_rows else {}

        updates = {k: v for k, v in payload.model_dump().items() if v is not None}
        updates["updated_at"] = datetime.now(timezone.utc).isoformat()
        upd_resp = await client.patch(
            f"{SUPABASE_URL}/rest/v1/profiles?id=eq.{target_user_id}",
            headers=_sb_headers(jwt_token),
            json=updates,
        )
        if upd_resp.status_code >= 400:
            raise HTTPException(status_code=400, detail=upd_resp.text)

        await record_audit_and_revision(
            client,
            user=user,
            jwt_token=jwt_token,
            action="User updated",
            module="User Details",
            record_id=target_user_id,
            old_values=old_vals,
            new_values=updates,
            description=f"Updated user {target_user_id}",
            create_revision=True,
        )
    return {"user": upd_resp.json()[0] if upd_resp.json() else None}


@router.get("/api/admin/revisions")
async def list_revisions(
    request: Request,
    revision_number: Optional[str] = Query(None),
    module: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    modified_by: Optional[str] = Query(None),
    date: Optional[str] = Query(None),
    limit: int = Query(25, le=100),
    offset: int = Query(0, ge=0),
    user: AuthenticatedUser = Depends(get_current_user),
):
    _require_super_admin(user)
    import httpx
    jwt_token = _extract_jwt(request)
    url = f"{SUPABASE_URL}/rest/v1/revisions?select=*&order=created_at.desc&limit={limit}&offset={offset}"
    if revision_number:
        url += f"&revision_number=ilike.*{revision_number}*"
    if module:
        url += f"&module=eq.{module}"
    if action:
        url += f"&action=ilike.*{action}*"
    if modified_by:
        url += f"&modified_by=ilike.*{modified_by}*"
    if date:
        url += f"&created_at=gte.{date}T00:00:00Z&created_at=lte.{date}T23:59:59Z"
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(url, headers=_sb_headers(jwt_token))
    if resp.status_code >= 400:
        raise HTTPException(status_code=500, detail=f"Failed to fetch revisions: {resp.text}")
    return {"revisions": resp.json()}


@router.post("/api/admin/revisions/{revision_id}/restore")
async def restore_revision(
    revision_id: str,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    _require_super_admin(user)
    import httpx
    jwt_token = _extract_jwt(request)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{SUPABASE_URL}/rest/v1/revisions?id=eq.{revision_id}&select=*",
            headers=_sb_headers(jwt_token),
        )
        rows = resp.json() if resp.status_code == 200 else []
        if not rows:
            raise HTTPException(status_code=404, detail="Revision not found.")
        rev = rows[0]
        old_values = rev.get("previous_snapshot") or {}
        record_id = rev.get("record_id")
        if not record_id or not old_values:
            raise HTTPException(status_code=400, detail="No previous snapshot available to restore.")

        if rev.get("module") == "User Details":
            restore_payload = {
                k: v for k, v in old_values.items() if k in {"full_name", "role_id", "is_active"}
            }
            restore_payload["updated_at"] = datetime.now(timezone.utc).isoformat()
            await client.patch(
                f"{SUPABASE_URL}/rest/v1/profiles?id=eq.{record_id}",
                headers=_sb_headers(jwt_token),
                json=restore_payload,
            )
            await record_audit_and_revision(
                client,
                user=user,
                jwt_token=jwt_token,
                action=f"Restored {rev.get('revision_number')}",
                module="User Details",
                record_id=record_id,
                old_values=rev.get("new_snapshot") or {},
                new_values=restore_payload,
                description=f"Restored previous state from {rev.get('revision_number')}",
                create_revision=True,
            )
            return {"restored": True, "revision_number": rev.get("revision_number"), "restored_values": restore_payload}

    raise HTTPException(status_code=400, detail="Restore is currently supported for User Details revisions.")
