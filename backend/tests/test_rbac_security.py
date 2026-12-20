"""
RBAC, 2FA (TOTP), and Security Tests.
Run: pytest backend/tests/test_rbac_security.py
"""
import time
from fastapi.testclient import TestClient

from main import app
from routers.admin_rbac import _encrypt_secret, _decrypt_secret, _totp_code, verify_totp

client = TestClient(app)


def test_totp_encryption_roundtrip():
    secret = "JBSWY3DPEHPK3PXP"
    encrypted = _encrypt_secret(secret)
    assert encrypted != secret
    assert _decrypt_secret(encrypted) == secret


def test_totp_verification_valid_and_invalid():
    secret = "JBSWY3DPEHPK3PXP"
    step = int(time.time()) // 30
    valid_code = _totp_code(secret, step)
    assert verify_totp(secret, valid_code) == step
    assert verify_totp(secret, "000000") is None
    assert verify_totp(secret, "abc") is None


def test_unauthenticated_admin_endpoints_rejected():
    for path in [
        "/api/admin/modules",
        "/api/admin/audit-logs",
        "/api/admin/login-logs",
        "/api/admin/login-logs/export",
        "/api/2fa/status",
    ]:
        resp = client.get(path)
        assert resp.status_code in (401, 403), f"{path} returned {resp.status_code}"
