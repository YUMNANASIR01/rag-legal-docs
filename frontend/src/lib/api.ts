import type {
  AskRequest,
  AskResponse,
  DocumentsResponse,
  HealthResponse,
  IngestMetadata,
  IngestResponse,
  KnowledgeBaseItem,
  KnowledgeBasesResponse,
  ChunkItem,
  ChunksResponse,
} from "./types";
import { supabase } from "./supabase/client";

export function getApiBase(): string {
  if (typeof window !== "undefined") {
    // If the browser visits origin other than http://localhost:3000 (e.g. http://127.0.0.1:3000),
    // direct cross-origin fetch to http://localhost:8000 would be rejected by backend's strict CORS.
    if (window.location.origin !== "http://localhost:3000") {
      return "/api/py";
    }
  }
  return (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");
}

export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  retryable: boolean;
  stage?: string;
  network: boolean;

  constructor(
    message: string,
    opts: { status?: number; retryable?: boolean; stage?: string; network?: boolean } = {}
  ) {
    super(message);
    this.name = "ApiError";
    this.status = opts.status ?? 0;
    this.retryable = opts.retryable ?? false;
    this.stage = opts.stage;
    this.network = opts.network ?? false;
  }
}

// FastAPI returns { detail: string | object | [{loc,msg}] }.
function errorFromBody(status: number, body: unknown): ApiError {
  const detail =
    body && typeof body === "object" && "detail" in body
      ? (body as { detail: unknown }).detail
      : body;

  if (typeof detail === "string") {
    return new ApiError(detail, { status });
  }

  if (Array.isArray(detail)) {
    const msg = detail
      .map((d) => {
        const item = d as { loc?: unknown[]; msg?: string };
        const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : "";
        return field ? `${String(field)}: ${item.msg}` : item.msg;
      })
      .filter(Boolean)
      .join("; ");
    return new ApiError(msg || "Request was rejected by the server.", { status });
  }

  if (detail && typeof detail === "object") {
    const d = detail as {
      message?: string;
      error?: string;
      retryable?: boolean;
      stage?: string;
    };
    const message = [d.message, d.error].filter(Boolean).join(" — ");
    return new ApiError(message || `Request failed (${status}).`, {
      status,
      retryable: d.retryable,
      stage: d.stage,
    });
  }

  return new ApiError(`Request failed (${status}).`, { status });
}

export const BYOK_STORAGE_KEY = "byok_gemini_api_key";

export function getByokGeminiKey(): string {
  if (typeof window === "undefined") return "";
  return (localStorage.getItem(BYOK_STORAGE_KEY) || "").trim();
}

export function setByokGeminiKey(key: string): void {
  if (typeof window === "undefined") return;
  const trimmed = key.trim();
  if (trimmed) {
    localStorage.setItem(BYOK_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(BYOK_STORAGE_KEY);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBase();
  const options: RequestInit = { ...(init || {}) };

  // Attach Supabase bearer token automatically
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) {
      options.headers = {
        ...(options.headers || {}),
        Authorization: `Bearer ${session.access_token}`,
      };
    }
    const byokKey = getByokGeminiKey();
    if (byokKey) {
      options.headers = {
        ...(options.headers || {}),
        "X-Gemini-Api-Key": byokKey,
      };
    }
  } catch (err) {
    console.warn("Could not retrieve Supabase session token:", err);
  }

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, options);
  } catch {
    throw new ApiError(
      `Cannot reach the backend at ${base}. Make sure FastAPI is running (uv run uvicorn main:app --reload) and Qdrant is up (docker compose up -d).`,
      { network: true }
    );
  }

  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* non-JSON error body */
    }
    throw errorFromBody(res.status, body);
  }

  return (await res.json()) as T;
}

// ============================================================================
// FRONTEND API CLIENT:
// Complete multi-user isolated API client
// ============================================================================
export const api = {
  // Backend /health endpoint
  health: () => request<HealthResponse>("/health", { cache: "no-store" }),

  // Backend /ask endpoint (question, filters)
  ask: (body: AskRequest) =>
    request<AskResponse>("/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  // Backend /documents endpoint
  documents: () => request<DocumentsResponse>("/documents", { cache: "no-store" }),

  // Backend DELETE /documents/{id} endpoint
  deleteDocument: (id: string) =>
    request<{ status: string; document_id: string; knowledge_base?: string }>(
      `/documents/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),

  // Knowledge Bases endpoints
  knowledgeBases: () =>
    request<KnowledgeBasesResponse>("/knowledge-bases", { cache: "no-store" }),

  createKnowledgeBase: (body: { name: string; description?: string }) =>
    request<KnowledgeBaseItem>("/knowledge-bases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  getKnowledgeBase: (id: string) =>
    request<KnowledgeBaseItem>(`/knowledge-bases/${encodeURIComponent(id)}`, { cache: "no-store" }),

  deleteKnowledgeBase: (idOrName: string) =>
    request<{ status: string; knowledge_base: string; collection_name?: string; message?: string }>(
      `/knowledge-bases/${encodeURIComponent(idOrName)}`,
      { method: "DELETE" }
    ),

  getKnowledgeBaseDocuments: (kbId: string) =>
    request<DocumentsResponse>(`/knowledge-bases/${encodeURIComponent(kbId)}/documents`, {
      cache: "no-store",
    }),

  // Chunks endpoints
  chunks: (params: { documentId?: string; lawName?: string; knowledgeBaseId?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.documentId) sp.set("document_id", params.documentId);
    if (params.lawName) sp.set("law_name", params.lawName);
    if (params.knowledgeBaseId) sp.set("knowledge_base_id", params.knowledgeBaseId);
    const qs = sp.toString();
    return request<ChunksResponse>(`/chunks${qs ? `?${qs}` : ""}`, { cache: "no-store" });
  },

  updateChunk: (chunkId: string, body: { text: string }) =>
    request<{ status: string; message: string; chunk: ChunkItem }>(
      `/chunks/${encodeURIComponent(chunkId)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    ),

  deleteChunk: (chunkId: string) =>
    request<{ status: string; chunk_id: string; message: string }>(
      `/chunks/${encodeURIComponent(chunkId)}`,
      { method: "DELETE" }
    ),

  updatePassword: (body: { new_password: string; confirm_password?: string }) =>
    request<{ status: string; message: string }>("/auth/update-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  // ============================================================================
  // RBAC & USER SYNCHRONIZATION ENDPOINTS
  // ============================================================================
  getRoles: () =>
    request<Array<{
      id: string;
      role_name: string;
      description?: string;
      is_active: boolean;
      created_at?: string;
      updated_at?: string;
    }>>("/rbac/roles", { cache: "no-store" }),

  createRole: (body: { role_name: string; description?: string; is_active?: boolean }) =>
    request<{
      id: string;
      role_name: string;
      description?: string;
      is_active: boolean;
      created_at?: string;
      updated_at?: string;
    }>("/rbac/roles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  updateRole: (roleId: string, body: { role_name?: string; description?: string; is_active?: boolean }) =>
    request<{
      id: string;
      role_name: string;
      description?: string;
      is_active: boolean;
      updated_at?: string;
    }>(`/rbac/roles/${encodeURIComponent(roleId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  deleteRole: (roleId: string) =>
    request<{ status: string; message: string }>(`/rbac/roles/${encodeURIComponent(roleId)}`, {
      method: "DELETE",
    }),

  getRolePermissions: (roleId: string) =>
    request<Array<{
      id?: string;
      role_id: string;
      module_name: string;
      can_view: boolean;
      can_insert: boolean;
      can_edit: boolean;
      can_delete: boolean;
      created_at?: string;
      updated_at?: string;
    }>>(`/rbac/permissions/${encodeURIComponent(roleId)}`, { cache: "no-store" }),

  saveRolePermissions: (
    roleId: string,
    permissions: Array<{
      module_name: string;
      can_view: boolean;
      can_insert: boolean;
      can_edit: boolean;
      can_delete: boolean;
    }>
  ) =>
    request<Array<{
      id?: string;
      role_id: string;
      module_name: string;
      can_view: boolean;
      can_insert: boolean;
      can_edit: boolean;
      can_delete: boolean;
    }>>(`/rbac/permissions/${encodeURIComponent(roleId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permissions }),
    }),

  listUsers: () =>
    request<Array<{
      id: string;
      full_name: string;
      email: string;
      role_id: string | null;
      role_name: string;
      is_active: boolean;
      created_at?: string | null;
      updated_at?: string | null;
    }>>("/admin/users", { cache: "no-store" }),

  assignUserRole: (userId: string, roleId: string) =>
    request<{ status: string; message: string; assignment?: any }>(
      `/admin/users/${encodeURIComponent(userId)}/role`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role_id: roleId }),
      }
    ),

  syncUsers: () =>
    request<{
      status: string;
      cleaned_kbs_count?: number;
      cleaned_kbs?: any[];
      cleaned_qdrant_collections?: string[];
      cleaned_disk_files?: string[];
      active_users_protected?: string[];
    }>("/admin/sync-users", {
      method: "POST",
    }),
};

/**
 * Document Ingestion (File Upload):
 * Supports both /ingest and /knowledge-bases/{id}/upload
 */
export function ingestDocument(
  file: File,
  meta: IngestMetadata,
  handlers: { onProgress?: (pct: number) => void; onUploaded?: () => void } = {}
): { promise: Promise<IngestResponse>; abort: () => void } {
  const xhr = new XMLHttpRequest();

  const promise = new Promise<IngestResponse>(async (resolve, reject) => {
    const base = getApiBase();
    const form = new FormData();
    form.append("file", file);
    (Object.keys(meta) as (keyof IngestMetadata)[]).forEach((k) => {
      const v = meta[k];
      if (v !== undefined) {
        form.append(k, v);
      }
    });

    const endpoint = meta.knowledge_base_id
      ? `${base}/knowledge-bases/${encodeURIComponent(meta.knowledge_base_id)}/upload`
      : `${base}/ingest`;

    xhr.open("POST", endpoint);

    // Attach token
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        xhr.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
      }
      const byokKey = getByokGeminiKey();
      if (byokKey) {
        xhr.setRequestHeader("X-Gemini-Api-Key", byokKey);
      }
    } catch (err) {
      console.warn("Could not retrieve session token for upload:", err);
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) handlers.onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.upload.onload = () => handlers.onUploaded?.();

    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as IngestResponse);
      else reject(errorFromBody(xhr.status, body));
    };

    xhr.onerror = () =>
      reject(
        new ApiError(`Cannot reach the backend at ${base}. Is FastAPI running?`, {
          network: true,
        })
      );
    xhr.onabort = () => reject(new ApiError("Upload cancelled."));

    xhr.send(form);
  });

  return { promise, abort: () => xhr.abort() };
}

/**
 * Scanned Image Preview URL
 */
export const ocrImageUrl = (id: string) =>
  `${getApiBase()}/ocr-image/${encodeURIComponent(id)}`;
