"""Server-side encryption helpers for AI provider API keys."""
import base64
import hashlib
import os

_ENC_KEY = os.getenv("AI_KEY_ENCRYPTION_SECRET", os.getenv("TOTP_ENCRYPTION_KEY", "change-me-in-prod-ai-secret")).encode()


def encrypt_api_key(plain: str) -> str:
    key = hashlib.sha256(_ENC_KEY).digest()
    raw = (plain or "").encode("utf-8")
    enc = bytes(b ^ key[i % len(key)] for i, b in enumerate(raw))
    return base64.urlsafe_b64encode(enc).decode("utf-8")


def decrypt_api_key(token: str) -> str:
    key = hashlib.sha256(_ENC_KEY).digest()
    enc = base64.urlsafe_b64decode(token.encode("utf-8"))
    raw = bytes(b ^ key[i % len(key)] for i, b in enumerate(enc))
    return raw.decode("utf-8")
