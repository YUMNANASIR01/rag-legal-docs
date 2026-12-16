# Legal Assistant RAG

A full-stack Legal Research and Document Analysis Assistant powered by **FastAPI**, **Qdrant** (vector database), **Next.js**, and **LLM/Embedding providers** (OpenRouter / Google Gemini / FastEmbed). Upload legal documents (PDF, TXT, PNG, JPG, JPEG), automatically extract and clean text (with OCR support for scanned pages), chunk by legal sections, index into Qdrant, and ask questions with cited sources.

---

## Project Structure

```text
legal docs/
├── backend/                  # FastAPI backend, ingestion pipeline, Qdrant & LLM services
│   ├── database/             # Qdrant client & collection management
│   ├── embeddings/           # Embedding generation (FastEmbed / Gemini)
│   ├── ingestion/            # PDF, TXT, Image loaders, OCR, cleaner & chunker
│   ├── retrieval/            # Semantic search over Qdrant
│   ├── services/             # Legal LLM answer generation
│   ├── uploads/              # Uploaded legal files & OCR images
│   ├── main.py               # FastAPI app & API routes
│   ├── config.py             # Environment & model configuration
│   ├── schemas.py            # Pydantic request/response models
│   ├── docker-compose.yml    # Qdrant Docker service
│   └── .env.example          # Backend environment variables template
└── frontend/                 # Next.js 14 (App Router) + Tailwind CSS + Supabase Auth
    ├── src/app/              # Pages (ask, upload, documents, login, signup, etc.)
    ├── src/components/       # UI components (AnswerRenderer, SourceCard, ImageViewer, etc.)
    ├── src/context/          # AuthContext
    └── src/lib/              # API client, types, constants & Supabase client
```

---

## Tech Stack

- **Backend:** Python, FastAPI, Uvicorn, Qdrant Client, Tesseract OCR
- **Vector Database:** Qdrant (`qdrant/qdrant:v1.13.6` via Docker)
- **LLM & Embeddings:** OpenRouter / Google Gemini / FastEmbed (`BAAI/bge-base-en-v1.5`)
- **Frontend:** Next.js 14, React 18, TypeScript, Tailwind CSS, Supabase JS

---

## Prerequisites

- **Docker & Docker Compose** (for Qdrant)
- **Python 3.10+** and `uv` (or `pip`)
- **Node.js 18+** and `npm`
- **Tesseract OCR** (optional, required for scanned PDFs/images)

---

## Getting Started

### 1. Start Qdrant Vector Database

```bash
cd backend
docker compose up -d
```

- Qdrant REST API & Dashboard: `http://localhost:6333/dashboard`
- Qdrant gRPC: `localhost:6334`

### 2. Configure & Run the Backend

```bash
cd backend
cp .env.example .env
```

Edit `backend/.env` and set your API keys and provider preferences (`OPENROUTER_API_KEY` or `GEMINI_API_KEY`, `LLM_PROVIDER`, `EMBED_PROVIDER`, `QDRANT_URL`, `QDRANT_COLLECTION`, etc.).

Run the FastAPI server:

```bash
uv run uvicorn main:app --reload
```

- Backend API: `http://localhost:8000`
- Interactive Swagger Docs: `http://localhost:8000/docs`

### 3. Configure & Run the Frontend

```bash
cd frontend
npm install
npm run dev
```

- Frontend App: `http://localhost:3000`

*(If using Supabase authentication, configure your Supabase environment variables in `frontend/.env.local`.)*

---

## Main API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Backend status check |
| `GET` | `/health` | Qdrant connection health check |
| `POST` | `/ingest` | Upload & index a legal document (`PDF`, `TXT`, `PNG`, `JPG`, `JPEG`) |
| `POST` | `/ask` | Ask a legal question and get an AI answer with citations |
| `GET` | `/documents` | List all indexed documents |
| `DELETE` | `/documents/{document_id}` | Delete a document and its vectors from Qdrant |
| `GET` | `/ocr-image/{document_id}` | Preview an uploaded scanned image |
