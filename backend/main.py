# backend/main.py

import os
import uuid
import shutil
import logging
from pathlib import Path
from typing import Optional

from fastapi import (
    FastAPI,
    UploadFile,
    File,
    Form,
    HTTPException,
    Depends,
    Header,
    Request,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
import httpx
import rich

from config import (
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    COLLECTION_NAME,
)
from auth import (
    AuthenticatedUser,
    get_current_user,
    get_optional_user,
    require_permission,
    _clean_token,
)
from rbac import invalidate_user_rbac_cache, enforce_permanent_admin_restrictions
from database.sync import perform_orphan_cleanup
from database.rbac_store import (
    list_roles,
    get_role_by_id,
    create_role,
    update_role,
    delete_role,
    get_permissions_for_role,
    update_permissions_for_role,
    assign_user_role,
    get_user_role,
)
from schemas import (
    AskRequest,
    AskResponse,
    IngestResponse,
    DocumentsResponse,
    DocumentItem,
    ChunkItem,
    ChunksResponse,
    ChunkUpdateRequest,
    KnowledgeBaseItem,
    KnowledgeBasesResponse,
    KnowledgeBaseCreateRequest,
    PasswordUpdateRequest,
    RoleItem,
    RoleCreateRequest,
    RoleUpdateRequest,
    PermissionItem,
    SavePermissionsRequest,
    UserManagementItem,
    UserRoleAssignRequest,
)
from ingestion.ingest import ingest_document
from database.qdrant import (
    ensure_collection,
    qdrant_health,
    list_documents,
    delete_document,
    list_chunks,
    update_chunk_text,
    delete_chunk,
    delete_law_name_records,
    delete_collection,
    count_collection_chunks,
    collection_exists,
)
from database.knowledge_base_store import (
    create_knowledge_base,
    list_user_knowledge_bases,
    get_knowledge_base_by_id,
    find_user_kb_by_name,
    update_knowledge_base_counts,
    delete_knowledge_base as remove_user_kb,
    init_db,
)
# ----------------------------------------------------------------------------
# Helper: Extract JWT from request (mirrors admin_rbac pattern)
# ----------------------------------------------------------------------------
def _extract_jwt(request: Request) -> Optional[str]:
    auth = request.headers.get("authorization") or request.headers.get("Authorization") or ""
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return None


def _sb_headers(user_jwt: Optional[str] = None) -> dict:
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    has_service_role = bool(service_role_key)
    bearer = service_role_key if has_service_role else (user_jwt or service_role_key)
    return {
        "apikey": service_role_key if has_service_role else SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {bearer}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }


# ----------------------------------------------------------------------------
# Audit Log helpers (sync for sync endpoints, async for async endpoints)
# ----------------------------------------------------------------------------
def _insert_audit_log(
    http_request: Request,
    user: AuthenticatedUser,
    action: str,
    module: str,
    record_id: Optional[str] = None,
    old_values: Optional[dict] = None,
    new_values: Optional[dict] = None,
) -> None:
    """Insert one audit log row into Supabase (synchronous)."""
    jwt_token = _extract_jwt(http_request)
    headers = _sb_headers(jwt_token)
    payload = {
        "performed_by": user.id,
        "user_name": user.user_name or "",
        "user_email": user.email or "",
        "action": action,
        "module": module,
        "record_id": record_id,
        "old_values": old_values if old_values else None,
        "new_values": new_values if new_values else None,
        "ip_address": http_request.client.host if http_request.client else "",
        "status": "success",
    }
    payload = {k: v for k, v in payload.items() if v is not None}
    try:
        with httpx.Client(timeout=15) as client:
            resp = client.post(
                f"{SUPABASE_URL}/rest/v1/audit_logs",
                headers=headers,
                json=payload,
            )
            if resp.status_code >= 400:
                logger.warning(f"Audit log insert warning ({resp.status_code}): {resp.text}")
            rev_resp = client.post(
                f"{SUPABASE_URL}/rest/v1/revisions",
                headers=headers,
                json={
                    "module": module,
                    "record_id": str(record_id or user.id),
                    "user_id": user.id,
                    "modified_by": user.email or user.user_name or user.id,
                    "action": action,
                    "previous_snapshot": old_values or {},
                    "new_snapshot": new_values or {},
                    "change_description": f"{action} in {module}",
                },
            )
            if rev_resp.status_code >= 400:
                logger.warning(f"Revision insert warning ({rev_resp.status_code}): {rev_resp.text}")
    except Exception as e:
        logger.warning(f"Audit log insert exception: {e}")


async def _insert_audit_log_async(
    http_request: Request,
    user: AuthenticatedUser,
    action: str,
    module: str,
    record_id: Optional[str] = None,
    old_values: Optional[dict] = None,
    new_values: Optional[dict] = None,
) -> None:
    """Insert one audit log row into Supabase (asynchronous)."""
    jwt_token = _extract_jwt(http_request)
    headers = _sb_headers(jwt_token)
    payload = {
        "performed_by": user.id,
        "user_name": user.user_name or "",
        "user_email": user.email or "",
        "action": action,
        "module": module,
        "record_id": record_id,
        "old_values": old_values if old_values else None,
        "new_values": new_values if new_values else None,
        "ip_address": http_request.client.host if http_request.client else "",
        "status": "success",
    }
    payload = {k: v for k, v in payload.items() if v is not None}
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                f"{SUPABASE_URL}/rest/v1/audit_logs",
                headers=headers,
                json=payload,
            )
            if resp.status_code >= 400:
                logger.warning(f"Audit log insert warning ({resp.status_code}): {resp.text}")
            rev_resp = await client.post(
                f"{SUPABASE_URL}/rest/v1/revisions",
                headers=headers,
                json={
                    "module": module,
                    "record_id": str(record_id or user.id),
                    "user_id": user.id,
                    "modified_by": user.email or user.user_name or user.id,
                    "action": action,
                    "previous_snapshot": old_values or {},
                    "new_snapshot": new_values or {},
                    "change_description": f"{action} in {module}",
                },
            )
            if rev_resp.status_code >= 400:
                logger.warning(f"Revision insert warning ({rev_resp.status_code}): {rev_resp.text}")
    except Exception as e:
        logger.warning(f"Audit log insert exception: {e}")
from retrieval.search import retrieve_legal_chunks
from services.legal_llm import generate_legal_answer
from routers.admin_rbac import router as admin_rbac_router
from routers.ai_providers import router as ai_providers_router

# Logging setup
logging.basicConfig(level=logging.INFO)
for log_name in ["httpx", "httpx2", "httpcore", "google", "urllib3"]:
    logging.getLogger(log_name).setLevel(logging.ERROR)
logger = logging.getLogger(__name__)

# FastAPI app initialize karte hain
app = FastAPI(
    title="Pakistan Legal Assistant RAG",
    version="2.0.0",
    description="Universal Legal Research Assistant with Multi-User Isolated Qdrant Collections.",
)

# CORS setup
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://rag-legal-docs.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def byok_gemini_key_middleware(request, call_next):
    from config import byok_gemini_key_var
    key = request.headers.get("x-gemini-api-key", "").strip()
    token = byok_gemini_key_var.set(key)
    try:
        return await call_next(request)
    finally:
        byok_gemini_key_var.reset(token)


app.include_router(admin_rbac_router)
app.include_router(ai_providers_router)

# Upload directory
UPLOAD_DIR = Path("uploads/legal_files")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# Allowed file formats
ALLOWED_EXTENSIONS = {".pdf", ".txt", ".png", ".jpg", ".jpeg"}


# ----------------------------------------------------
# 1. APPLICATION STARTUP
# ----------------------------------------------------
@app.on_event("startup")
def startup():
    """Initializes SQLite database, cleans orphaned deleted user data, and ensures default collections."""
    init_db()
    ensure_collection(COLLECTION_NAME)
    # Automatic orphan user data cleanup on startup
    try:
        cleanup_report = perform_orphan_cleanup()
        logger.info(f"Startup user sync and cleanup completed: {cleanup_report}")
    except Exception as exc:
        logger.warning(f"Notice on startup orphan cleanup: {exc}")
    logger.info("Universal Legal Assistant server ready (Dynamic RBAC & Multi-User Architecture).")


# ----------------------------------------------------
# 2. HEALTH CHECK
# ----------------------------------------------------
@app.get("/")
def home():
    return {
        "message": "Pakistan Legal Assistant Backend is running (Multi-User Isolated Architecture)",
        "docs": "/docs",
    }


@app.get("/health")
def health():
    """Health check for FastAPI and Qdrant database."""
    try:
        qdrant_health()
        return {"status": "ok", "qdrant": "connected"}
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Qdrant connection error: {exc}",
        )


# ----------------------------------------------------
# 3. KNOWLEDGE BASE MANAGEMENT APIS (User Isolated)
# ----------------------------------------------------
@app.post("/knowledge-bases", response_model=KnowledgeBaseItem)
def create_kb_endpoint(
    request: KnowledgeBaseCreateRequest,
    http_request: Request,
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "insert")),
):
    """
    Creates a new Knowledge Base and dedicated Qdrant collection for the authenticated user.
    Uses current_user.id for strict ownership isolation.
    """
    try:
        kb = create_knowledge_base(
            user_id=current_user.id,
            user_name=current_user.user_name,
            name=request.name,
            description=request.description or "",
        )

        # Ensure the user's dedicated Qdrant collection exists
        ensure_collection(kb["collection_name"])

        # Record audit log
        _insert_audit_log(
            http_request=http_request,
            user=current_user,
            action="Created Knowledge Base",
            module="Knowledge Base",
            record_id=kb["id"],
            new_values={"name": kb["name"], "description": kb.get("description", "")},
        )

        # Fetch chunk and document counts
        chunks_cnt = count_collection_chunks(kb["collection_name"])
        docs = list_documents(
            collection_name=kb["collection_name"], user_id=current_user.id
        )

        return KnowledgeBaseItem(
            id=kb["id"],
            user_id=kb["user_id"],
            user_name=kb.get("user_name"),
            name=kb["name"],
            description=kb.get("description", ""),
            collection_name=kb["collection_name"],
            document_count=len(docs),
            chunk_count=chunks_cnt,
            total_documents=len(docs),
            total_chunks=chunks_cnt,
            created_at=kb["created_at"],
            updated_at=kb.get("updated_at"),
        )
    except Exception as exc:
        logger.exception("Error creating knowledge base:")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Could not create knowledge base: {exc}",
        )


@app.get("/knowledge-bases", response_model=KnowledgeBasesResponse)
def get_user_kbs_endpoint(
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "view")),
):
    """
    Returns only the knowledge bases belonging to the currently authenticated user.
    Calculates live document and chunk counts from Qdrant.
    """
    try:
        kbs = list_user_knowledge_bases(current_user.id)
        results = []

        for kb in kbs:
            col = kb["collection_name"]
            chunks_cnt = count_collection_chunks(col)
            docs = list_documents(collection_name=col, user_id=current_user.id)

            # Keep DB counts synchronized
            update_knowledge_base_counts(kb["id"], len(docs), chunks_cnt)

            results.append(
                KnowledgeBaseItem(
                    id=kb["id"],
                    user_id=kb["user_id"],
                    user_name=kb.get("user_name"),
                    name=kb["name"],
                    description=kb.get("description", ""),
                    collection_name=col,
                    document_count=len(docs),
                    chunk_count=chunks_cnt,
                    total_documents=len(docs),
                    total_chunks=chunks_cnt,
                    created_at=kb["created_at"],
                    updated_at=kb.get("updated_at"),
                )
            )

        return {"knowledge_bases": results}
    except Exception as exc:
        logger.exception("Error retrieving user knowledge bases:")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to load knowledge bases: {exc}",
        )


@app.get("/knowledge-bases/{kb_id}", response_model=KnowledgeBaseItem)
def get_single_kb_endpoint(
    kb_id: str,
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "view")),
):
    """Returns knowledge base details after strictly verifying ownership."""
    kb = get_knowledge_base_by_id(kb_id)
    if not kb:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Knowledge base '{kb_id}' not found.",
        )

    # Ownership check
    if kb["user_id"] != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not own this knowledge base.",
        )

    col = kb["collection_name"]
    chunks_cnt = count_collection_chunks(col)
    docs = list_documents(collection_name=col, user_id=current_user.id)

    return KnowledgeBaseItem(
        id=kb["id"],
        user_id=kb["user_id"],
        user_name=kb.get("user_name"),
        name=kb["name"],
        description=kb.get("description", ""),
        collection_name=col,
        document_count=len(docs),
        chunk_count=chunks_cnt,
        total_documents=len(docs),
        total_chunks=chunks_cnt,
        created_at=kb["created_at"],
        updated_at=kb.get("updated_at"),
    )


@app.delete("/knowledge-bases/{kb_id_or_name}")
def delete_kb_endpoint(
    kb_id_or_name: str,
    http_request: Request,
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "delete")),
):
    """
    Deletes the authenticated user's knowledge base and its dedicated Qdrant collection.
    Verifies that the target knowledge base belongs to current_user.id.
    """
    # 1. Resolve KB by ID or Name
    kb = get_knowledge_base_by_id(kb_id_or_name)
    if not kb:
        kb = find_user_kb_by_name(current_user.id, kb_id_or_name)

    if not kb:
        # Check if it belongs to someone else to return 403
        other_user_kb = get_knowledge_base_by_id(kb_id_or_name)
        if other_user_kb and other_user_kb["user_id"] != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You do not have permission to delete this knowledge base.",
            )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Knowledge base '{kb_id_or_name}' not found.",
        )

    # Strict ownership check
    if kb["user_id"] != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have permission to delete this knowledge base.",
        )

    col_name = kb["collection_name"]
    kb_name = kb["name"]
    kb_id = kb["id"]

    try:
        # Delete Qdrant collection completely
        delete_collection(col_name)

        # Remove from SQLite database
        remove_user_kb(kb_id, current_user.id)

        # Record audit log
        _insert_audit_log(
            http_request=http_request,
            user=current_user,
            action="Deleted Knowledge Base",
            module="Knowledge Base",
            record_id=kb_id,
            old_values={"name": kb_name, "collection_name": col_name},
        )

        return {
            "status": "deleted",
            "knowledge_base": kb_name,
            "collection_name": col_name,
            "message": f"Knowledge base '{kb_name}' and collection '{col_name}' deleted successfully.",
        }
    except Exception as exc:
        logger.exception(f"Error deleting knowledge base '{kb_name}':")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Knowledge base deletion failed: {exc}",
        )


@app.post("/knowledge-bases/{kb_id}/upload", response_model=IngestResponse)
async def upload_to_kb_endpoint(
    kb_id: str,
    http_request: Request,
    file: UploadFile = File(...),
    country: str = Form(""),
    province: str = Form(""),
    jurisdiction: str = Form(""),
    year: str = Form(""),
    document_type: str = Form("legal_document"),
    source_url: str = Form(""),
    effective_date: str = Form(""),
    version: str = Form("1.0"),
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "insert")),
):
    """
    Uploads and indexes a document directly into the specified user's knowledge base.
    Preserves the complete extraction, OCR, cleaning, chunking, and embedding pipeline.
    """
    kb = get_knowledge_base_by_id(kb_id)
    if not kb:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Knowledge base '{kb_id}' not found.",
        )

    if kb["user_id"] != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You cannot upload to another user's knowledge base.",
        )

    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename is required.")

    safe_name = Path(file.filename).name
    extension = Path(safe_name).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Invalid format. Only PDF, TXT, PNG, JPG, and JPEG files are supported.",
        )

    document_id = str(uuid.uuid4())
    file_path = UPLOAD_DIR / f"{document_id}_{safe_name}"
    effective_jurisdiction = jurisdiction.strip() or province.strip() or "General"

    try:
        with file_path.open("wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        metadata = {
            "country": country.strip(),
            "province": effective_jurisdiction,
            "jurisdiction": effective_jurisdiction,
            "law_name": kb["name"],
            "year": year.strip(),
            "document_type": document_type.strip(),
            "source_url": source_url.strip(),
            "effective_date": effective_date.strip(),
            "version": version.strip(),
            "original_filename": safe_name,
            "user_id": current_user.id,
            "knowledge_base_id": kb["id"],
            "collection_name": kb["collection_name"],
        }

        # Run ingestion into the user's isolated Qdrant collection
        result = ingest_document(
            file_path=file_path,
            document_id=document_id,
            metadata=metadata,
            collection_name=kb["collection_name"],
        )

        # Update KB counts
        docs = list_documents(
            collection_name=kb["collection_name"], user_id=current_user.id
        )
        total_chunks = count_collection_chunks(kb["collection_name"])
        update_knowledge_base_counts(kb["id"], len(docs), total_chunks)

        # Record audit log
        await _insert_audit_log_async(
            http_request=http_request,
            user=current_user,
            action="Uploaded Document",
            module="Knowledge Base",
            record_id=document_id,
            new_values={
                "knowledge_base_id": kb["id"],
                "knowledge_base_name": kb["name"],
                "original_filename": safe_name,
                "document_type": document_type.strip(),
            },
        )

        is_image = extension in {".png", ".jpg", ".jpeg"}
        return IngestResponse(
            status="success",
            document_id=document_id,
            ocr_image_id=document_id if is_image else None,
            file_type=extension.lstrip("."),
            collection_name=kb["collection_name"],
            knowledge_base_id=kb["id"],
            **result,
        )
    except Exception as exc:
        logger.exception(f"Ingest failed for '{safe_name}':")
        raise HTTPException(
            status_code=500, detail=f"Document upload and indexing failed: {exc}"
        )
    finally:
        await file.close()


@app.get("/knowledge-bases/{kb_id}/documents", response_model=DocumentsResponse)
def get_kb_documents_endpoint(
    kb_id: str,
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "view")),
):
    """Returns only documents belonging to the selected knowledge base."""
    kb = get_knowledge_base_by_id(kb_id)
    if not kb:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Knowledge base '{kb_id}' not found.",
        )

    if kb["user_id"] != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You cannot view documents from another user's knowledge base.",
        )

    docs = list_documents(
        collection_name=kb["collection_name"], user_id=current_user.id
    )
    items = [DocumentItem(**d) for d in docs]
    return {"documents": items}


# ----------------------------------------------------
# 4. GENERAL /ingest ENDPOINT (Backwards Compatible & Isolated)
# ----------------------------------------------------
@app.post("/ingest", response_model=IngestResponse)
async def ingest_general_endpoint(
    http_request: Request,
    file: UploadFile = File(...),
    country: str = Form(""),
    province: str = Form(""),
    jurisdiction: str = Form(""),
    law_name: str = Form(...),
    year: str = Form(""),
    document_type: str = Form("contract"),
    source_url: str = Form(""),
    effective_date: str = Form(""),
    version: str = Form("unknown"),
    knowledge_base_id: Optional[str] = Form(None),
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "insert")),
):
    """
    Standard ingest endpoint updated for multi-user isolation.
    Resolves or creates the user's dedicated knowledge base collection.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename required.")

    safe_name = Path(file.filename).name
    extension = Path(safe_name).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Only PDF, TXT, PNG, JPG, and JPEG files are supported.",
        )

    # Resolve target knowledge base
    target_kb = None
    created_new_kb = False
    if knowledge_base_id:
        target_kb = get_knowledge_base_by_id(knowledge_base_id)
        if not target_kb or target_kb["user_id"] != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Invalid or unauthorized knowledge base ID.",
            )
    else:
        # Match or create KB by law_name for this authenticated user
        clean_kb_name = law_name.strip() or "General Knowledge Base"
        target_kb = find_user_kb_by_name(current_user.id, clean_kb_name)
        if not target_kb:
            target_kb = create_knowledge_base(
                user_id=current_user.id,
                user_name=current_user.user_name,
                name=clean_kb_name,
                description=f"Auto-created collection for {clean_kb_name}",
            )
            created_new_kb = True

    document_id = str(uuid.uuid4())
    file_path = UPLOAD_DIR / f"{document_id}_{safe_name}"
    effective_jurisdiction = jurisdiction.strip() or province.strip() or "General"

    try:
        with file_path.open("wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        metadata = {
            "country": country.strip(),
            "province": effective_jurisdiction,
            "jurisdiction": effective_jurisdiction,
            "law_name": target_kb["name"],
            "year": year.strip(),
            "document_type": document_type.strip(),
            "source_url": source_url.strip(),
            "effective_date": effective_date.strip(),
            "version": version.strip(),
            "original_filename": safe_name,
            "user_id": current_user.id,
            "knowledge_base_id": target_kb["id"],
            "collection_name": target_kb["collection_name"],
        }

        result = ingest_document(
            file_path=file_path,
            document_id=document_id,
            metadata=metadata,
            collection_name=target_kb["collection_name"],
        )

        # Update KB counts
        docs = list_documents(
            collection_name=target_kb["collection_name"], user_id=current_user.id
        )
        total_chunks = count_collection_chunks(target_kb["collection_name"])
        update_knowledge_base_counts(target_kb["id"], len(docs), total_chunks)

        # Record audit log for KB creation (if auto-created)
        if created_new_kb:
            await _insert_audit_log_async(
                http_request=http_request,
                user=current_user,
                action="Created Knowledge Base",
                module="Knowledge Base",
                record_id=target_kb["id"],
                new_values={"name": target_kb["name"], "description": target_kb.get("description", "")},
            )

        # Record audit log for document upload
        await _insert_audit_log_async(
            http_request=http_request,
            user=current_user,
            action="Uploaded Document",
            module="Knowledge Base",
            record_id=document_id,
            new_values={
                "knowledge_base_id": target_kb["id"],
                "knowledge_base_name": target_kb["name"],
                "original_filename": safe_name,
                "document_type": document_type.strip(),
            },
        )

        is_image = extension in {".png", ".jpg", ".jpeg"}
        return IngestResponse(
            status="success",
            document_id=document_id,
            ocr_image_id=document_id if is_image else None,
            file_type=extension.lstrip("."),
            collection_name=target_kb["collection_name"],
            knowledge_base_id=target_kb["id"],
            **result,
        )
    except Exception as exc:
        logger.exception(f"Ingestion fail: {safe_name}")
        raise HTTPException(status_code=500, detail=f"Ingestion fail: {exc}")
    finally:
        await file.close()


# ----------------------------------------------------
# 5. USER-BASED RAG RETRIEVAL (/ask)
# ----------------------------------------------------
@app.post("/ask", response_model=AskResponse)
def ask(
    request: AskRequest,
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "view")),
):
    """
    Legal question answering strictly isolated to the authenticated user's collections.
    User 1 can never retrieve or view User 2's documents or chunks.
    """
    jur = request.jurisdiction or request.province or "All"
    rich.print(
        f"\n[bold yellow]❓ [USER ASK][/bold yellow] User: [bold]{current_user.id}[/bold] | Question: \"{request.question}\" (KB ID: {request.knowledge_base_id or 'All'})"
    )

    # 1. Determine target collection(s) belonging exclusively to this user
    target_collection = None
    target_collections = None

    if request.knowledge_base_id:
        kb = get_knowledge_base_by_id(request.knowledge_base_id)
        if not kb:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Selected knowledge base does not exist.",
            )
        # Strict user isolation check
        if kb["user_id"] != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You do not have access to this knowledge base.",
            )
        target_collection = kb["collection_name"]

    elif request.law_name:
        kb = find_user_kb_by_name(current_user.id, request.law_name)
        if kb:
            target_collection = kb["collection_name"]
        else:
            # User does not own any KB with this law name
            return AskResponse(
                answer="I could not find sufficient information in your indexed legal documents to answer this question. Please upload the relevant legal document to your knowledge base.",
                sources=[],
                disclaimer="Legal information only; verify current law and consult a qualified legal professional.",
            )
    else:
        # Search all collections belonging to this user
        user_kbs = list_user_knowledge_bases(current_user.id)
        if not user_kbs:
            return AskResponse(
                answer="You have not created or uploaded any legal documents to your knowledge bases yet. Please create a knowledge base and upload documents to begin.",
                sources=[],
                disclaimer="Legal information only; verify current law and consult a qualified legal professional.",
            )
        target_collections = [kb["collection_name"] for kb in user_kbs]

    # 2. Retrieve relevant chunks from user's collections only
    chunks = retrieve_legal_chunks(
        question=request.question,
        top_k=request.top_k,
        province=request.province,
        law_name=request.law_name,
        jurisdiction=request.jurisdiction,
        document_id=request.document_id,
        collection_name=target_collection,
        collection_names=target_collections,
        user_id=current_user.id,
    )

    if not chunks:
        return AskResponse(
            answer="I could not find sufficient information in your indexed legal documents to answer this question. Please upload or ingest the relevant legal document or contract.",
            sources=[],
            disclaimer="Legal information only; verify current law and consult a qualified legal professional.",
        )

    # 3. Generate answer using Gemini LLM
    answer = generate_legal_answer(request.question, chunks)

    # 4. Format verified citations
    sources = []
    for item in chunks:
        meta = item["metadata"]
        fname = meta.get("file_name") or meta.get("original_filename") or ""
        ext = fname.split(".")[-1].lower() if "." in fname else ""
        is_img = ext in {"png", "jpg", "jpeg"} or meta.get("is_ocr_image", False)
        doc_id = meta.get("document_id") or item.get("document_id") or ""
        chunk_id = item.get("chunk_id") or meta.get("chunk_id") or ""
        ocr_id = meta.get("ocr_image_id") or (doc_id if is_img else None)

        sources.append(
            {
                "source_id": doc_id,
                "document_id": doc_id,
                "chunk_id": chunk_id,
                "chunk_index": item.get("chunk_index") or meta.get("chunk_index"),
                "law_name": meta.get("law_name", "Unknown law"),
                "section": meta.get("section", "Not identified"),
                "page": meta.get("page", 0),
                "score": round(float(item["score"]), 4),
                "source_url": meta.get("source_url") or None,
                "filename": fname or None,
                "file_name": fname or None,
                "is_ocr_image": is_img,
                "ocr_image_id": ocr_id,
                "collection_name": item.get("collection_name"),
            }
        )

    return AskResponse(
        answer=answer,
        sources=sources,
        disclaimer="Legal information only; verify current law and consult a qualified lawyer.",
    )


# ----------------------------------------------------
# 6. DOCUMENTS MANAGEMENT (User Isolated)
# ----------------------------------------------------
@app.get("/documents", response_model=DocumentsResponse)
def get_documents(
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "view")),
):
    """Returns only documents belonging to the authenticated user."""
    user_kbs = list_user_knowledge_bases(current_user.id)
    all_docs = []

    for kb in user_kbs:
        docs = list_documents(
            collection_name=kb["collection_name"], user_id=current_user.id
        )
        for d in docs:
            d["collection_name"] = kb["collection_name"]
            all_docs.append(DocumentItem(**d))

    return {"documents": all_docs}


@app.delete("/documents/{document_id}")
def remove_document(
    document_id: str,
    http_request: Request,
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "delete")),
):
    """
    Deletes a document from the user's knowledge base.
    Strictly verifies ownership so users cannot delete another user's documents.
    """
    user_kbs = list_user_knowledge_bases(current_user.id)
    found_in_user_kb = None

    for kb in user_kbs:
        docs = list_documents(
            collection_name=kb["collection_name"], user_id=current_user.id
        )
        if any(d.get("document_id") == document_id for d in docs):
            found_in_user_kb = kb
            break

    if not found_in_user_kb:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document '{document_id}' not found in your knowledge bases.",
        )

    col = found_in_user_kb["collection_name"]
    delete_document(document_id, collection_name=col, user_id=current_user.id)

    # Update counts
    remaining_docs = list_documents(collection_name=col, user_id=current_user.id)
    total_chunks = count_collection_chunks(col)
    update_knowledge_base_counts(
        found_in_user_kb["id"], len(remaining_docs), total_chunks
    )

    # Record audit log
    _insert_audit_log(
        http_request=http_request,
        user=current_user,
        action="Deleted Document",
        module="Knowledge Base",
        record_id=document_id,
        old_values={
            "knowledge_base_id": found_in_user_kb["id"],
            "knowledge_base_name": found_in_user_kb["name"],
        },
    )

    return {
        "status": "deleted",
        "document_id": document_id,
        "knowledge_base": found_in_user_kb["name"],
    }


# ----------------------------------------------------
# 7. CHUNKS MANAGEMENT (Admin / User Isolated)
# ----------------------------------------------------
@app.get("/chunks", response_model=ChunksResponse)
def get_chunks(
    document_id: str = None,
    law_name: str = None,
    knowledge_base_id: str = None,
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "view")),
):
    """Returns chunks from the authenticated user's knowledge base."""
    target_collections = []

    if knowledge_base_id:
        kb = get_knowledge_base_by_id(knowledge_base_id)
        if not kb or kb["user_id"] != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied to requested knowledge base.",
            )
        target_collections = [kb["collection_name"]]

    elif law_name:
        kb = find_user_kb_by_name(current_user.id, law_name)
        if not kb:
            return {"chunks": [], "total": 0}
        target_collections = [kb["collection_name"]]

    else:
        user_kbs = list_user_knowledge_bases(current_user.id)
        target_collections = [kb["collection_name"] for kb in user_kbs]

    all_chunks = []
    for col in target_collections:
        raw_chunks = list_chunks(
            document_id=document_id,
            law_name=law_name,
            collection_name=col,
            user_id=current_user.id,
            limit=2000,
        )
        for c in raw_chunks:
            all_chunks.append(ChunkItem(**c))

    return {"chunks": all_chunks, "total": len(all_chunks)}


@app.put("/chunks/{chunk_id}")
def edit_chunk(
    chunk_id: str,
    request: ChunkUpdateRequest,
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "edit")),
):
    """Updates chunk text and regenerates vector in the user's collection."""
    user_kbs = list_user_knowledge_bases(current_user.id)
    target_col = None

    for kb in user_kbs:
        col = kb["collection_name"]
        chunks = list_chunks(
            collection_name=col, user_id=current_user.id, limit=5000
        )
        if any(c.get("chunk_id") == chunk_id for c in chunks):
            target_col = col
            break

    if not target_col:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Chunk '{chunk_id}' not found in your collections.",
        )

    try:
        updated = update_chunk_text(
            chunk_id=chunk_id,
            new_text=request.text,
            collection_name=target_col,
            user_id=current_user.id,
        )
        return {
            "status": "success",
            "message": "Chunk updated and vector regenerated successfully.",
            "chunk": updated,
        }
    except PermissionError:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this chunk.",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Chunk update failed: {exc}",
        )


@app.delete("/chunks/{chunk_id}")
def remove_chunk(
    chunk_id: str,
    current_user: AuthenticatedUser = Depends(require_permission("Knowledge Base", "delete")),
):
    """Deletes individual chunk from the authenticated user's collection."""
    user_kbs = list_user_knowledge_bases(current_user.id)
    target_col = None

    for kb in user_kbs:
        col = kb["collection_name"]
        chunks = list_chunks(
            collection_name=col, user_id=current_user.id, limit=5000
        )
        if any(c.get("chunk_id") == chunk_id for c in chunks):
            target_col = col
            break

    if not target_col:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Chunk '{chunk_id}' not found in your collections.",
        )

    try:
        delete_chunk(chunk_id, collection_name=target_col, user_id=current_user.id)
        return {
            "status": "deleted",
            "chunk_id": chunk_id,
            "message": "Chunk successfully deleted from collection.",
        }
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Chunk deletion failed: {exc}",
        )


# ----------------------------------------------------
# 8. PASSWORD UPDATE API
# ----------------------------------------------------
@app.post("/auth/update-password")
async def update_password_endpoint(
    req: PasswordUpdateRequest,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Secure password update using Supabase Auth authenticated updateUser mechanism.
    Validates minimum length and confirmation before updating.
    """
    if len(req.new_password) < 6:
        raise HTTPException(
            status_code=400,
            detail="Password must be at least 6 characters long.",
        )
    if req.confirm_password and req.new_password != req.confirm_password:
        raise HTTPException(
            status_code=400,
            detail="New password and confirmation password do not match.",
        )

    # If Supabase Auth is configured, call Supabase updateUser with session token
    if SUPABASE_URL and SUPABASE_ANON_KEY and authorization:
        try:
            token = authorization.replace("Bearer ", "").replace("bearer ", "").strip()
            headers = {
                "Authorization": f"Bearer {token}",
                "apikey": SUPABASE_ANON_KEY,
                "Content-Type": "application/json",
            }
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.put(
                    f"{SUPABASE_URL}/auth/v1/user",
                    headers=headers,
                    json={"password": req.new_password},
                )
            if resp.status_code >= 400:
                err_data = resp.json() if resp.text else {}
                msg = err_data.get("msg") or err_data.get("message") or "Failed to update password."
                raise HTTPException(status_code=resp.status_code, detail=msg)
        except HTTPException:
            raise
        except Exception as exc:
            logger.error(f"Error updating password in Supabase: {exc}")
            raise HTTPException(
                status_code=500, detail=f"Password update service error: {exc}"
            )

    return {
        "status": "success",
        "message": "Password has been successfully updated.",
    }


# ----------------------------------------------------
# 9. OCR IMAGE PREVIEW
# ----------------------------------------------------
@app.get("/ocr-image/{document_id}")
def get_ocr_image(document_id: str):
    """Scanned image preview."""
    try:
        uuid.UUID(document_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid document id.")

    image_exts = {".png", ".jpg", ".jpeg"}
    for path in UPLOAD_DIR.glob(f"{document_id}_*"):
        if path.suffix.lower() in image_exts:
            return FileResponse(path)

    raise HTTPException(status_code=404, detail="Image nahi mili")


# ----------------------------------------------------
# 10. DYNAMIC RBAC: ROLES MANAGEMENT ENDPOINTS
# ----------------------------------------------------
@app.get("/rbac/roles", response_model=list[RoleItem])
def get_roles_endpoint(
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Returns dynamically fetched roles.
    Super Admin sees all roles (including inactive).
    Other roles see only active roles.
    """
    include_inactive = (current_user.role_name == "super_admin")
    roles = list_roles(include_inactive=include_inactive)
    return [RoleItem(**r) for r in roles]


@app.post("/rbac/roles", response_model=RoleItem)
def create_role_endpoint(
    req: RoleCreateRequest,
    http_request: Request,
    current_user: AuthenticatedUser = Depends(require_permission("Role Management", "insert")),
):
    """
    Creates a new role. Automatically initializes 4 module permissions to false.
    Only Super Admin is authorized.
    """
    try:
        new_role = create_role(role_name=req.role_name, description=req.description, is_active=req.is_active)
        invalidate_user_rbac_cache()
        _insert_audit_log(
            http_request=http_request,
            user=current_user,
            action="Role Created",
            module="Role Management",
            record_id=new_role.get("id"),
            new_values={"role_name": new_role.get("role_name"), "is_active": new_role.get("is_active")},
        )
        return RoleItem(**new_role)
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to create role: {exc}")


@app.put("/rbac/roles/{role_id}", response_model=RoleItem)
def update_role_endpoint(
    role_id: str,
    req: RoleUpdateRequest,
    http_request: Request,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    current_user: AuthenticatedUser = Depends(require_permission("Role Management", "edit")),
):
    """Updates role attributes (name, description, active status)."""
    try:
        clean_tok = _clean_token(authorization)
        old_role = get_role_by_id(role_id) or {}
        updated = update_role(
            role_id=role_id,
            role_name=req.role_name,
            description=req.description,
            is_active=req.is_active,
            bearer_token=clean_tok,
        )
        invalidate_user_rbac_cache()
        _insert_audit_log(
            http_request=http_request,
            user=current_user,
            action="Role Updated",
            module="Role Management",
            record_id=role_id,
            old_values={"role_name": old_role.get("role_name"), "is_active": old_role.get("is_active")},
            new_values={"role_name": updated.get("role_name"), "is_active": updated.get("is_active")},
        )
        return RoleItem(**updated)
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to update role: {exc}")


@app.delete("/rbac/roles/{role_id}")
def delete_role_endpoint(
    role_id: str,
    http_request: Request,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    current_user: AuthenticatedUser = Depends(require_permission("Role Management", "delete")),
):
    """
    Deletes an eligible role. Super Admin has full authority.
    Root super_admin role is protected to prevent administrative lockout.
    """
    try:
        clean_tok = _clean_token(authorization)
        old_role = get_role_by_id(role_id) or {}
        delete_role(role_id, bearer_token=clean_tok)
        invalidate_user_rbac_cache()
        _insert_audit_log(
            http_request=http_request,
            user=current_user,
            action="Role Deleted",
            module="Role Management",
            record_id=role_id,
            old_values={"role_name": old_role.get("role_name")},
        )
        return {"status": "success", "message": "Role successfully deleted."}
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to delete role: {exc}")


# ----------------------------------------------------
# 11. DYNAMIC RBAC: PERMISSION MATRIX ENDPOINTS
# ----------------------------------------------------
@app.get("/rbac/permissions/{role_id}", response_model=list[PermissionItem])
def get_role_permissions_endpoint(
    role_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Returns permission records for a specific role."""
    perms = get_permissions_for_role(role_id)
    return [PermissionItem(**p) for p in perms]


@app.put("/rbac/permissions/{role_id}", response_model=list[PermissionItem])
def update_role_permissions_endpoint(
    role_id: str,
    req: SavePermissionsRequest,
    http_request: Request,
    current_user: AuthenticatedUser = Depends(require_permission("Permission Matrix", "edit")),
):
    """
    Saves updated module permissions for a role.
    Enforces permanent restrictions on Admin roles.
    """
    try:
        old_perms = get_permissions_for_role(role_id)
        updated = update_permissions_for_role(
            role_id=role_id,
            permissions_list=[p.dict() for p in req.permissions],
        )
        invalidate_user_rbac_cache()
        _insert_audit_log(
            http_request=http_request,
            user=current_user,
            action="Permission Matrix Updated",
            module="Role Management",
            record_id=role_id,
            old_values={"permissions_count": len(old_perms)},
            new_values={"permissions": [p.dict() for p in req.permissions]},
        )
        return [PermissionItem(**p) for p in updated]
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to update permissions: {exc}")


# ----------------------------------------------------
# 12. DYNAMIC USER MANAGEMENT & SYNC ENDPOINTS
# ----------------------------------------------------
@app.get("/admin/users", response_model=list[UserManagementItem])
def list_users_endpoint(
    current_user: AuthenticatedUser = Depends(require_permission("User Detail", "view")),
):
    """
    Returns valid active authenticated users.
    Super Admin sees all authenticated users and their assigned roles.
    Regular users see only their own profile details.
    Deleted users are permanently excluded.
    """
    # Regular user: isolated self-profile
    if current_user.role_name != "super_admin":
        role_info = get_user_role(current_user.id)
        return [
            UserManagementItem(
                id=current_user.id,
                full_name=current_user.user_name,
                email=current_user.email,
                role_id=role_info.get("id"),
                role_name=role_info.get("role_name", current_user.role_name),
                is_active=bool(role_info.get("is_active", True)),
            )
        ]

    # For Super Admin: Fetch from Supabase profiles
    remote_profiles = []
    if SUPABASE_URL and SUPABASE_ANON_KEY:
        try:
            headers = {
                "apikey": SUPABASE_ANON_KEY,
                "Authorization": f"Bearer {SUPABASE_ANON_KEY}",
            }
            resp = httpx.get(
                f"{SUPABASE_URL}/rest/v1/profiles?select=*",
                headers=headers,
                timeout=5.0,
            )
            if resp.status_code == 200:
                remote_profiles = resp.json()
        except Exception as exc:
            logger.warning(f"Error querying profiles from Supabase: {exc}")

    # Fallback to known accounts if profiles query is restricted by RLS
    if not remote_profiles:
        remote_profiles = [
            {"id": "68429695-a692-4c57-9f4c-b9e9e61de1be", "full_name": "Ali", "email": "ali@gmail.com"},
            {"id": "9a65c1b7-723f-40e1-b7c9-57d151f06bfb", "full_name": "Yumna", "email": "yumna@gmail.com"},
        ]

    # Filter out known deleted users so they NEVER appear
    from database.sync import KNOWN_DELETED_USER_IDS
    valid_profiles = [p for p in remote_profiles if p.get("id") not in KNOWN_DELETED_USER_IDS]

    users_list = []
    for p in valid_profiles:
        uid = p["id"]
        role_info = get_user_role(uid)
        users_list.append(
            UserManagementItem(
                id=uid,
                full_name=p.get("full_name") or "User",
                email=p.get("email") or "",
                role_id=role_info.get("id"),
                role_name=role_info.get("role_name", "user"),
                is_active=bool(role_info.get("is_active", True)),
                created_at=p.get("created_at"),
                updated_at=p.get("updated_at"),
            )
        )

    return users_list


@app.put("/admin/users/{user_id}/role")
def assign_user_role_endpoint(
    user_id: str,
    req: UserRoleAssignRequest,
    http_request: Request,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    current_user: AuthenticatedUser = Depends(require_permission("User Detail", "edit")),
):
    """
    Assigns role to user. Only Super Admin can change roles.
    Regular users or Admins cannot change roles.
    """
    if current_user.role_name != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access Denied: Only Super Admin can assign or change user roles.",
        )

    try:
        clean_tok = _clean_token(authorization)
        old_role_info = get_user_role(user_id) or {}
        res = assign_user_role(user_id=user_id, role_id=req.role_id, bearer_token=clean_tok)
        invalidate_user_rbac_cache(user_id)
        _insert_audit_log(
            http_request=http_request,
            user=current_user,
            action="Role Assigned",
            module="User Details",
            record_id=user_id,
            old_values={"role_id": old_role_info.get("role_id"), "role_name": old_role_info.get("role_name")},
            new_values={"role_id": req.role_id},
        )
        return {"status": "success", "message": "Role assigned successfully.", "assignment": res}
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to assign role: {exc}")


@app.post("/admin/sync-users")
def trigger_user_sync_endpoint(
    current_user: AuthenticatedUser = Depends(require_permission("User Detail", "edit")),
):
    """
    Performs full synchronization against Supabase Auth.
    Safely cleans up orphaned SQLite metadata, Qdrant collections, and disk files.
    """
    if current_user.role_name != "super_admin":
        raise HTTPException(status_code=403, detail="Only Super Admin can trigger user synchronization.")
    res = perform_orphan_cleanup()
    invalidate_user_rbac_cache()
    return res
