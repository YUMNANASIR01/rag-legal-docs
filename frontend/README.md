# Legal Assistant — Frontend

Next.js 14 (App Router) + TypeScript + Tailwind CSS frontend for the
**Legal Assistant RAG** FastAPI backend.

## Run it

```bash
# 1. Backend (in your backend folder)
docker compose up -d                 # Qdrant on :6333
uv run uvicorn main:app --reload     # FastAPI on :8000

# 2. Frontend (in this folder)
npm install
npm run dev                          # http://localhost:3000
```

The backend's CORS list allows `http://localhost:3000`, so keep the dev server on that port.
If your API is elsewhere, change `NEXT_PUBLIC_API_URL` in `.env.local`.

## Pages

| Route        | Backend endpoint(s)                  | What it does |
|--------------|--------------------------------------|--------------|
| `/`          | `GET /documents`                     | Landing page with live library statistics |
| `/ask`       | `POST /ask`, `GET /documents`        | Q&A with clickable `[S1]` citations, source cards, jurisdiction / document / top-k filters, saved history. Supports `?q=`, `?law=`, `?province=` |
| `/documents` | `GET /documents`, `DELETE /documents/{id}` | Browse, search, filter and delete indexed documents |
| `/upload`    | `POST /ingest`                       | Upload PDF / TXT / PNG / JPG with universal metadata fields, upload progress, and real-time indexing |
| header dot   | `GET /health`                        | Live backend + Qdrant status |
