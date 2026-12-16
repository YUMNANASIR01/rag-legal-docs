// ============================================================================
// FRONTEND TYPES (backend/schemas.py ke sath 100% match karte hain)
// ============================================================================

// User jab /ask par question bhejta hai
export interface AskRequest {
  question: string;
  province?: string | null;
  jurisdiction?: string | null;
  law_name?: string | null;
  document_id?: string | null;
  knowledge_base_id?: string | null;
  top_k?: number;
}

// Answer ke sath aane wala single source/citation
export interface AskSource {
  source_id: string;
  document_id?: string | null;
  chunk_id?: string | null;
  chunk_index?: number | null;
  law_name: string;
  section: string;
  page: number;
  score: number;
  source_url?: string | null;
  filename?: string | null;
  file_name?: string | null;
  is_ocr_image: boolean;
  ocr_image_id?: string | null;
  collection_name?: string | null;
}

// /ask ka complete response (Answer + Sources + Disclaimer)
export interface AskResponse {
  answer: string;
  sources: AskSource[];
  disclaimer: string;
}

// Qdrant mein mojood ek indexed document ka metadata
export interface DocumentItem {
  document_id: string;
  law_name?: string | null;
  province?: string | null;
  jurisdiction?: string | null;
  country?: string | null;
  document_type?: string | null;
  year?: string | null;
  filename?: string | null;
  file_name?: string | null;
  file_type?: string | null;
  is_ocr_image: boolean;
  ocr_image_id?: string | null;
  user_id?: string | null;
  knowledge_base_id?: string | null;
  collection_name?: string | null;
}

// /documents endpoint ka response
export interface DocumentsResponse {
  documents: DocumentItem[];
}

// /ingest endpoint ka upload response
export interface IngestResponse {
  status: string;
  document_id: string;
  ocr_image_id?: string | null;
  file_type: string;
  pages: number;
  chunks_indexed: number;
  cleaning_stats?: Record<string, number> | null;
  message?: string | null;
  collection_name?: string | null;
  knowledge_base_id?: string | null;
}

// /health endpoint ka status
export interface HealthResponse {
  status: string;
  qdrant: string;
}

// Document upload ke waqt form ka metadata
export interface IngestMetadata {
  country: string;
  province: string;
  jurisdiction?: string;
  law_name: string;
  year: string;
  document_type: string;
  source_url: string;
  effective_date: string;
  version: string;
  knowledge_base_id?: string;
}

// Ask page par chat history maintain karne ke liye
export interface Turn {
  id: string;
  question: string;
  province: string;
  jurisdiction?: string;
  law_name: string;
  top_k: number;
  status: "loading" | "done" | "error";
  answer?: string;
  sources?: AskSource[];
  disclaimer?: string;
  error?: string;
  createdAt: number;
  knowledge_base_id?: string;
}

// ============================================================================
// ADMIN DASHBOARD & KNOWLEDGE BASE TYPES
// ============================================================================
export interface KnowledgeBaseItem {
  id: string;
  user_id?: string;
  user_name?: string;
  name: string;
  description?: string;
  collection_name?: string;
  created_at: string;
  updated_at?: string;
  document_count?: number;
  chunk_count?: number;
  total_documents: number;
  total_chunks: number;
}

export interface KnowledgeBasesResponse {
  knowledge_bases: KnowledgeBaseItem[];
}

export interface ChunkItem {
  chunk_id: string;
  chunk_number: number;
  source_document: string;
  file_name?: string;
  page?: number;
  section?: string;
  text: string;
  document_id?: string;
  law_name?: string;
  cleaning_method?: string;
  user_id?: string;
  knowledge_base_id?: string;
}

export interface ChunksResponse {
  chunks: ChunkItem[];
  total: number;
}



