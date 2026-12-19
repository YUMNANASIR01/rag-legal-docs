# backend\config.py
import os
from contextvars import ContextVar
from dotenv import load_dotenv

# Per-request BYOK Gemini API key (falls back to default GEMINI_API_KEY when empty)
byok_gemini_key_var: ContextVar[str] = ContextVar("byok_gemini_key", default="")


def get_active_gemini_key() -> str:
    return byok_gemini_key_var.get().strip() or GEMINI_API_KEY

# Environment variables load karein (override=True ensures .env takes precedence over system variables).
load_dotenv(override=True)

# Agar Windows / session me purani conflicting GOOGLE_API_KEY mojood ho to use remove karein
if "GOOGLE_API_KEY" in os.environ and os.environ.get("GOOGLE_API_KEY") != os.getenv("GEMINI_API_KEY"):
    del os.environ["GOOGLE_API_KEY"]

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
# Agar API key available hai to usko environment variables mein save kar do.
if GEMINI_API_KEY:
    os.environ["GEMINI_API_KEY"] = GEMINI_API_KEY

# Provider configuration: 
# LLM_PROVIDER: AI se answers generate karwane ke liye provider.
LLM_PROVIDER = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
# EMBED_PROVIDER: Text embeddings generate karne ke liye provider
EMBED_PROVIDER = os.getenv("EMBED_PROVIDER", "gemini").strip().lower()

# Gemini models
#  (vector number mai convert)
EMBED_MODEL = os.getenv("GEMINI_EMBED_MODEL", "gemini-embedding-001")
# Embedding vector ki dimensions 
EMBED_DIM = int(os.getenv("GEMINI_EMBED_DIM", "768"))
# Text cleaning ke liye AI model
CLEAN_MODEL = os.getenv("GEMINI_CLEAN_MODEL", "gemini-3.5-flash-lite")
# User ke questions ke answers generate karne ke liye model
ANSWER_MODEL = os.getenv("GEMINI_ANSWER_MODEL", "gemini-3.5-flash-lite")

# Qdrant configuration
# QDRANT_URL: Qdrant database ka address.
QDRANT_URL = os.getenv("QDRANT_URL", "http://localhost:6333")
# COLLECTION_NAME: Database mein default collection ka naam (legacy fallback).
COLLECTION_NAME = os.getenv("QDRANT_COLLECTION", "legal_docs")

# Supabase Auth & DB configuration
SUPABASE_URL = os.getenv("SUPABASE_URL", "https://gtgwyamzozrnxcpkferx.supabase.co").strip().rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "sb_publishable_sc1sTEuXEBf8DFgUjuQrlA_7YoGzXlJ").strip()
ALLOW_TEST_TOKENS = os.getenv("ALLOW_TEST_TOKENS", "true").strip().lower() in {"true", "1", "yes"}

# Tesseract executable path
TESSERACT_CMD = os.getenv(
    "TESSERACT_CMD",
    r"C:\Program Files\Tesseract-OCR\tesseract.exe"
).strip()

# OCR ke liye language define karta hai. Default English hai.
OCR_LANG = os.getenv("OCR_LANG", "eng")
# Har page par minimum kitne characters hone chahiye, ye define karta hai.
MIN_TEXT_CHARS_PER_PAGE = int(os.getenv("MIN_TEXT_CHARS_PER_PAGE", "80"))
# Text cleaning ke waqt similarity threshold define karta hai.(Limit) ya Minimum Required Value.
CLEANING_SIMILARITY_THRESHOLD = float(os.getenv("CLEANING_SIMILARITY_THRESHOLD", "0.72")) #Threshold = Woh limit jiske against system kisi value ko compare karta hai.
# CHUNK_SIZE: Document ko kitne characters ke chunks mein divide karna hai.
CHUNK_SIZE = int(os.getenv("CHUNK_SIZE", "1200"))
# CHUNK_OVERLAP: Ek chunk ke end ke kitne characters next chunk mein repeat honge.
CHUNK_OVERLAP = int(os.getenv("CHUNK_OVERLAP", "180"))
