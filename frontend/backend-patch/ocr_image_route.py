# ---------------------------------------------------------------------------
# OPTIONAL BACKEND PATCH — enables scanned-page previews in the frontend.
#
# Why: your API already returns `ocr_image_id` for image uploads, but main.py
# has no route that serves the stored file, so the browser cannot display it.
# Files are saved as uploads/legal_files/<document_id>_<original name>.
#
# Usage in backend/main.py:
#   from frontend.backend_patch.ocr_image_route import router as ocr_router
#   app.include_router(ocr_router)
#
# Or simply copy the route below into backend/main.py after `app = FastAPI(...)`.
# ---------------------------------------------------------------------------

import uuid
from pathlib import Path
from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.responses import FileResponse

# Upload directory where legal files are stored (matches backend/main.py)
UPLOAD_DIR = Path("uploads/legal_files")

router = APIRouter()


@router.get("/ocr-image/{document_id}")
def ocr_image(document_id: str):
    """
    Serve uploaded OCR image files by document ID.
    Validates UUID to prevent directory traversal attacks.
    """
    # Only allow UUID-like ids so nobody can traverse the filesystem.
    try:
        uuid.UUID(document_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid document id.")

    image_exts = {".png", ".jpg", ".jpeg"}
    for path in UPLOAD_DIR.glob(f"{document_id}_*"):
        if path.suffix.lower() in image_exts:
            return FileResponse(path)

    raise HTTPException(status_code=404, detail="Image not found.")


def register_ocr_image_route(app: FastAPI) -> None:
    """Helper to attach this route to any FastAPI app instance."""
    app.include_router(router)
