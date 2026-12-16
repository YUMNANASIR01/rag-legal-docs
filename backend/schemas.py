# backend/schemas.py
from typing import Optional, Dict
from pydantic import BaseModel, Field


# --------------------------------------------------
# /ask Endpoint Schemas
# --------------------------------------------------
class AskRequest(BaseModel):
    """User question request model."""
    question: str = Field(min_length=3, max_length=3000)
    province: Optional[str] = None
    jurisdiction: Optional[str] = None
    law_name: Optional[str] = None
    document_id: Optional[str] = None
    knowledge_base_id: Optional[str] = None
    top_k: int = Field(default=5, ge=1, le=15)


class AskSource(BaseModel):
    """Citation metadata structure returned with the answer."""
    source_id: str
    document_id: Optional[str] = None
    chunk_id: Optional[str] = None
    chunk_index: Optional[int] = None
    law_name: str
    section: str
    page: int
    score: float
    source_url: Optional[str] = None
    filename: Optional[str] = None
    file_name: Optional[str] = None
    is_ocr_image: bool = False
    ocr_image_id: Optional[str] = None
    collection_name: Optional[str] = None

    class Config:
        extra = "allow"


class AskResponse(BaseModel):
    """AI answer response model with citations and disclaimer."""
    answer: str
    sources: list[AskSource]
    disclaimer: str


# --------------------------------------------------
# /documents Endpoint Schemas
# --------------------------------------------------
class DocumentItem(BaseModel):
    """Single indexed document details."""
    document_id: str
    law_name: Optional[str] = None
    province: Optional[str] = None
    jurisdiction: Optional[str] = None
    country: Optional[str] = None
    document_type: Optional[str] = None
    year: Optional[str] = None
    filename: Optional[str] = None
    file_name: Optional[str] = None
    file_type: Optional[str] = None
    is_ocr_image: bool = False
    ocr_image_id: Optional[str] = None
    user_id: Optional[str] = None
    knowledge_base_id: Optional[str] = None
    collection_name: Optional[str] = None

    class Config:
        extra = "allow"


class DocumentsResponse(BaseModel):
    """List of indexed documents in Qdrant."""
    documents: list[DocumentItem]


# --------------------------------------------------
# /ingest Endpoint Schema
# --------------------------------------------------
class IngestResponse(BaseModel):
    """Document upload & indexing result."""
    status: str
    document_id: str
    ocr_image_id: Optional[str] = None
    file_type: str
    pages: int
    chunks_indexed: int
    cleaning_stats: Optional[Dict[str, int]] = None
    message: Optional[str] = None
    collection_name: Optional[str] = None
    knowledge_base_id: Optional[str] = None


# --------------------------------------------------
# Knowledge Base & Chunk Management Schemas
# --------------------------------------------------
class ChunkItem(BaseModel):
    chunk_id: str
    chunk_number: int
    source_document: str
    file_name: Optional[str] = None
    page: Optional[int] = 1
    section: Optional[str] = "Not identified"
    text: str
    document_id: Optional[str] = None
    law_name: Optional[str] = None
    cleaning_method: Optional[str] = None
    user_id: Optional[str] = None
    knowledge_base_id: Optional[str] = None

    class Config:
        extra = "allow"


class ChunksResponse(BaseModel):
    chunks: list[ChunkItem]
    total: int


class ChunkUpdateRequest(BaseModel):
    text: str = Field(min_length=1)


class KnowledgeBaseItem(BaseModel):
    id: str
    user_id: Optional[str] = None
    user_name: Optional[str] = None
    name: str
    description: Optional[str] = ""
    collection_name: Optional[str] = None
    document_count: int = 0
    chunk_count: int = 0
    total_documents: int = 0
    total_chunks: int = 0
    created_at: str
    updated_at: Optional[str] = None

    class Config:
        extra = "allow"


class KnowledgeBasesResponse(BaseModel):
    knowledge_bases: list[KnowledgeBaseItem]


class KnowledgeBaseCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: Optional[str] = ""


class PasswordUpdateRequest(BaseModel):
    new_password: str = Field(min_length=6)
    confirm_password: Optional[str] = None


# --------------------------------------------------
# RBAC & User Management Schemas
# --------------------------------------------------
class RoleItem(BaseModel):
    id: str
    role_name: str
    description: Optional[str] = ""
    is_active: bool = True
    created_at: Optional[str] = None
    updated_at: Optional[str] = None

    class Config:
        extra = "allow"


class RoleCreateRequest(BaseModel):
    role_name: str = Field(min_length=2, max_length=50)
    description: Optional[str] = ""
    is_active: bool = True


class RoleUpdateRequest(BaseModel):
    role_name: Optional[str] = Field(None, min_length=2, max_length=50)
    description: Optional[str] = None
    is_active: Optional[bool] = None


class PermissionItem(BaseModel):
    id: Optional[str] = None
    role_id: str
    module_name: str
    can_view: bool = False
    can_insert: bool = False
    can_edit: bool = False
    can_delete: bool = False
    created_at: Optional[str] = None
    updated_at: Optional[str] = None

    class Config:
        extra = "allow"


class PermissionUpdateRequest(BaseModel):
    module_name: str
    can_view: bool
    can_insert: bool
    can_edit: bool
    can_delete: bool


class SavePermissionsRequest(BaseModel):
    permissions: list[PermissionUpdateRequest]


class UserManagementItem(BaseModel):
    id: str
    full_name: Optional[str] = ""
    email: Optional[str] = ""
    role_id: Optional[str] = None
    role_name: str = "user"
    is_active: bool = True
    created_at: Optional[str] = None
    updated_at: Optional[str] = None

    class Config:
        extra = "allow"


class UserRoleAssignRequest(BaseModel):
    role_id: str
