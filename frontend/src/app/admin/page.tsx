"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  User as UserIcon,
  Shield,
  Calendar,
  Mail,
  Edit3,
  Trash2,
  Plus,
  FolderOpen,
  FileText,
  Layers,
  ListFilter,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  Copy,
  Check,
  ArrowLeft,
  Search,
  RefreshCw,
  Clock,
  Sparkles,
  Database,
  Menu,
  ChevronRight,
  LogOut,
  Sliders,
  ExternalLink,
  Eye,
  EyeOff,
  Key,
  Lock,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase/client";
import ProtectedRoute from "@/components/ProtectedRoute";
import { api, ApiError, getApiBase, ingestDocument } from "@/lib/api";
import { getPdfPageCount } from "@/lib/pdfUtils";
import { ALLOWED_EXTENSIONS } from "@/lib/constants";
import type { KnowledgeBaseItem, ChunkItem, IngestResponse } from "@/lib/types";
import { cn } from "@/lib/utils";
import RoleManagementScreen from "@/components/admin/RoleManagementScreen";
import PermissionMatrixScreen from "@/components/admin/PermissionMatrixScreen";
import UserManagementSection from "@/components/admin/UserManagementSection";

import PermissionListPage from "./permission-list/page";
import AdminRbacPage from "./rbac/page";

type AdminNavTab = "user-details" | "knowledge-bases" | "role-management" | "permission-matrix" | "permission-list" | "logs-management";
type UploadPhase = "idle" | "selected" | "uploading" | "processing" | "success" | "error";

function fmtSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso?: string | null) {
  if (!iso) return "Not available";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, profile, role, isSuperAdmin, hasPermission, refreshProfile, signOut, updatePassword } = useAuth();

  // Active navigation tab (Sidebar)
  const [activeTab, setActiveTab] = useState<AdminNavTab>("user-details");

  // Globally disabled modules from Permission List (synced in real time)
  const [disabledModules, setDisabledModules] = useState<Set<string>>(new Set());

  const fetchGlobalModules = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${getApiBase()}/api/admin/modules`, {
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      });
      if (!res.ok) return;
      const data = await res.json();
      const nextDisabled = new Set<string>();
      for (const m of data.modules || []) {
        if (!m.is_active && m.module_key) {
          nextDisabled.add(m.module_key);
        }
      }
      setDisabledModules(nextDisabled);
    } catch {
      /* keep current state */
    }
  }, []);

  useEffect(() => {
    fetchGlobalModules();
    const onUpdated = () => fetchGlobalModules();
    window.addEventListener("modules-updated", onUpdated);
    return () => window.removeEventListener("modules-updated", onUpdated);
  }, [fetchGlobalModules]);

  const isModuleEnabled = useCallback(
    (key: string) => !disabledModules.has(key),
    [disabledModules]
  );

  // Mobile sidebar drawer open/close
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Global notifications
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const showToast = useCallback((type: "success" | "error", message: string) => {
    setNotice({ type, message });
    setTimeout(() => {
      setNotice((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  }, []);

  // Lock outer window scrolling while on Admin Dashboard to prevent double scrollbars
  useEffect(() => {
    const origHtmlOverflow = document.documentElement.style.overflow;
    const origBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = origHtmlOverflow;
      document.body.style.overflow = origBodyOverflow;
    };
  }, []);

  const handleSignOut = async () => {
    await signOut();
    router.replace("/login");
  };

  // ==========================================================================
  // SCREEN 1: USER DETAILS STATE & HANDLERS
  // ==========================================================================
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [editFullName, setEditFullName] = useState("");
  const [updatingProfile, setUpdatingProfile] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (profile?.full_name || user?.user_metadata?.full_name) {
      setEditFullName(profile?.full_name || (user?.user_metadata?.full_name as string) || "");
    }
  }, [profile, user]);

  const handleCopyUserId = () => {
    if (!user?.id) return;
    navigator.clipboard.writeText(user.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    setUpdatingProfile(true);
    try {
      // 1. Update Supabase profiles table
      const { error: profileError } = await (supabase.from("profiles") as any).upsert({
        id: user.id,
        full_name: editFullName.trim(),
        email: user.email || "",
        created_at: profile?.created_at || user.created_at,
      });

      if (profileError) throw profileError;

      // 2. Update Supabase auth metadata
      const { error: authError } = await supabase.auth.updateUser({
        data: { full_name: editFullName.trim() },
      });

      if (authError) throw authError;

      // Record User Details audit log + revision snapshot
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
          await fetch(`${getApiBase()}/api/admin/audit-events`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({
              action: "User Name Updated",
              module: "User Details",
              record_id: user.id,
              old_values: { full_name: profile?.full_name || "" },
              new_values: { full_name: editFullName.trim() },
            }),
          });
        }
      } catch {
        /* non-blocking */
      }

      // 3. Refresh profile state
      await refreshProfile();

      showToast("success", "Profile details updated successfully in Supabase!");
      setIsEditProfileOpen(false);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to update profile details.");
    } finally {
      setUpdatingProfile(false);
    }
  };

  // Password Update State & Handlers (Section 8)
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [pwdError, setPwdError] = useState("");
  const [pwdSuccess, setPwdSuccess] = useState("");

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError("");
    setPwdSuccess("");

    if (!newPassword) {
      setPwdError("Please enter a new password.");
      return;
    }
    if (newPassword.length < 6) {
      setPwdError("Password must be at least 6 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError("New password and confirmation password do not match.");
      return;
    }

    setUpdatingPassword(true);
    try {
      // Use Supabase authenticated updateUser mechanism
      const { error } = await updatePassword(newPassword);
      if (error) {
        setPwdError(error.message || "Failed to update password.");
      } else {
        setPwdSuccess("Password updated successfully! Your account is now secured with the new password.");
        setNewPassword("");
        setConfirmPassword("");
        showToast("success", "Password updated successfully!");
      }
    } catch (err: any) {
      setPwdError(err?.message || "An error occurred while updating password.");
    } finally {
      setUpdatingPassword(false);
    }
  };

  // ==========================================================================
  // SCREEN 2: KNOWLEDGE BASE STATE & HANDLERS
  // ==========================================================================
  const [kbs, setKbs] = useState<KnowledgeBaseItem[]>([]);
  const [kbLoading, setKbLoading] = useState(true);
  const [kbError, setKbError] = useState("");

  // Create Knowledge Base Modal
  const [isCreateKbOpen, setIsCreateKbOpen] = useState(false);
  const [newKbName, setNewKbName] = useState("");
  const [newKbDescription, setNewKbDescription] = useState("");
  const [creatingKb, setCreatingKb] = useState(false);

  // Delete Knowledge Base Confirmation
  const [kbToDelete, setKbToDelete] = useState<KnowledgeBaseItem | null>(null);
  const [deletingKb, setDeletingKb] = useState(false);

  // Selected Knowledge Base (Drilldown into Document Upload & Chunks view)
  const [selectedKb, setSelectedKb] = useState<KnowledgeBaseItem | null>(null);

  // Chunks for the selected Knowledge Base
  const [chunks, setChunks] = useState<ChunkItem[]>([]);
  const [chunksLoading, setChunksLoading] = useState(false);
  const [chunkSearchQuery, setChunkSearchQuery] = useState("");

  // Edit Chunk Modal
  const [chunkToEdit, setChunkToEdit] = useState<ChunkItem | null>(null);
  const [editChunkText, setEditChunkText] = useState("");
  const [updatingChunk, setUpdatingChunk] = useState(false);

  // Delete Chunk Confirmation
  const [chunkToDelete, setChunkToDelete] = useState<ChunkItem | null>(null);
  const [deletingChunk, setDeletingChunk] = useState(false);

  // ==========================================================================
  // DOCUMENT UPLOAD STATE (Inside Selected Knowledge Base)
  // ==========================================================================
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState<number | null>(null);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase>("idle");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatusMsg, setUploadStatusMsg] = useState("");
  const [uploadResult, setUploadResult] = useState<IngestResponse | null>(null);
  const [uploadErrorMsg, setUploadErrorMsg] = useState("");
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortUploadRef = useRef<(() => void) | null>(null);
  const procTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Load Knowledge Bases from Backend
  const loadKnowledgeBases = useCallback(async () => {
    setKbLoading(true);
    setKbError("");
    try {
      const res = await api.knowledgeBases();
      setKbs(res.knowledge_bases || []);
    } catch (err: any) {
      setKbError(err?.message || "Failed to load knowledge bases from backend.");
    } finally {
      setKbLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKnowledgeBases();
  }, [loadKnowledgeBases]);

  // Load Chunks for selected KB
  const loadChunksForKb = useCallback(async (kbName: string, kbId?: string) => {
    setChunksLoading(true);
    try {
      const res = await api.chunks({ lawName: kbName, knowledgeBaseId: kbId });
      setChunks(res.chunks || []);
    } catch (err: any) {
      showToast("error", err?.message || "Could not fetch chunks for this knowledge base.");
    } finally {
      setChunksLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (selectedKb) {
      loadChunksForKb(selectedKb.name, selectedKb.id);
    }
  }, [selectedKb, loadChunksForKb]);

  // Create Knowledge Base Action
  const handleCreateKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKbName.trim()) return;
    setCreatingKb(true);
    try {
      const created = await api.createKnowledgeBase({
        name: newKbName.trim(),
        description: newKbDescription.trim(),
      });
      showToast(
        "success",
        `Knowledge Base "${created.name}" and dedicated collection "${created.collection_name || "created"}" created successfully!`
      );
      setNewKbName("");
      setNewKbDescription("");
      setIsCreateKbOpen(false);
      await loadKnowledgeBases();
    } catch (err: any) {
      showToast("error", err?.message || "Failed to create knowledge base.");
    } finally {
      setCreatingKb(false);
    }
  };

  // Delete Knowledge Base Action
  const handleConfirmDeleteKb = async () => {
    if (!kbToDelete) return;
    setDeletingKb(true);
    try {
      await api.deleteKnowledgeBase(kbToDelete.id || kbToDelete.name);
      showToast(
        "success",
        `Knowledge Base "${kbToDelete.name}" and all associated documents, chunks, and vector records deleted successfully!`
      );
      if (selectedKb?.id === kbToDelete.id || selectedKb?.name === kbToDelete.name) {
        setSelectedKb(null);
      }
      setKbToDelete(null);
      await loadKnowledgeBases();
    } catch (err: any) {
      showToast("error", err?.message || "Failed to delete knowledge base.");
    } finally {
      setDeletingKb(false);
    }
  };

  // ==========================================================================
  // DOCUMENT UPLOAD HANDLERS
  // ==========================================================================
  const handleFilePicked = async (file: File | undefined | null) => {
    if (!file) return;

    const ext = "." + (file.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setUploadErrorMsg(`Unsupported file type: ${ext}. Only PDF, TXT, PNG, JPG, and JPEG documents are allowed.`);
      setSelectedFile(null);
      setPdfPageCount(null);
      setUploadPhase("idle");
      return;
    }

    setUploadErrorMsg("");
    setSelectedFile(file);
    setUploadPhase("selected");

    // For PDF files, extract actual page count client-side
    if (ext === ".pdf") {
      try {
        const pages = await getPdfPageCount(file);
        setPdfPageCount(pages);
      } catch {
        setPdfPageCount(1);
      }
    } else {
      setPdfPageCount(1);
    }
  };

  const handleStartUpload = async () => {
    if (!selectedFile || !selectedKb) return;

    if (procTimerRef.current) clearInterval(procTimerRef.current);

    setUploadPhase("uploading");
    setUploadProgress(0);
    setUploadStatusMsg("Uploading file to server...");
    setUploadErrorMsg("");
    setUploadResult(null);

    const startProcessingSimulation = () => {
      setUploadPhase("processing");
      setUploadProgress(15);
      setUploadStatusMsg("📖 [PDF/FILE LOAD] Reading file & extracting text...");

      let currentPct = 15;
      if (procTimerRef.current) clearInterval(procTimerRef.current);

      procTimerRef.current = setInterval(() => {
        currentPct += Math.floor(Math.random() * 6) + 4;
        if (currentPct >= 95) {
          currentPct = 95;
          setUploadProgress(95);
          setUploadStatusMsg("🔢 [EMBEDDING] Storing 768-dim vectors into Qdrant... (95%)");
        } else if (currentPct >= 70) {
          setUploadProgress(currentPct);
          setUploadStatusMsg(`🔢 [EMBEDDING] Generating 768-dim vectors for chunks... (${currentPct}%)`);
        } else if (currentPct >= 40) {
          setUploadProgress(currentPct);
          setUploadStatusMsg(`✂️ [CHUNKING] Cleaning text & generating legal chunks... (${currentPct}%)`);
        } else {
          setUploadProgress(currentPct);
          setUploadStatusMsg(`📖 [OCR/PARSE] Reading document content... (${currentPct}%)`);
        }
      }, 500);
    };

    const { promise, abort } = ingestDocument(
      selectedFile,
      {
        country: "Pakistan",
        province: "Federal / National",
        law_name: selectedKb.name,
        document_type: "legal_document",
        year: new Date().getFullYear().toString(),
        source_url: "",
        effective_date: new Date().toISOString().split("T")[0],
        version: "1.0",
        knowledge_base_id: selectedKb.id,
      },
      {
        onProgress: (pct) => {
          if (pct < 100) {
            setUploadProgress(Math.min(pct, 99));
            setUploadStatusMsg(`Uploading file: ${pct}% sent to server...`);
          } else {
            startProcessingSimulation();
          }
        },
        onUploaded: () => {
          startProcessingSimulation();
        },
      }
    );

    abortUploadRef.current = abort;

    try {
      const res = await promise;
      if (procTimerRef.current) clearInterval(procTimerRef.current);

      setUploadResult(res);
      setUploadPhase("success");
      setUploadProgress(100);
      setUploadStatusMsg(
        `✅ Complete! ${res.chunks_indexed} legal chunks generated & 768-dim vectors indexed into Qdrant.`
      );
      showToast(
        "success",
        `Document "${selectedFile.name}" ingested! ${res.chunks_indexed} chunks indexed in "${selectedKb.name}".`
      );

      // Refresh KB list & chunks list immediately
      await loadKnowledgeBases();
      await loadChunksForKb(selectedKb.name);
    } catch (err: any) {
      if (procTimerRef.current) clearInterval(procTimerRef.current);

      if (err instanceof ApiError && err.message === "Upload cancelled.") {
        setUploadPhase("idle");
        return;
      }
      setUploadPhase("error");
      setUploadErrorMsg(err?.message || "Ingestion pipeline failed. Check backend connection.");
      showToast("error", err?.message || "Ingestion pipeline failed.");
    }
  };

  const handleResetUpload = () => {
    if (procTimerRef.current) clearInterval(procTimerRef.current);
    setSelectedFile(null);
    setPdfPageCount(null);
    setUploadPhase("idle");
    setUploadProgress(0);
    setUploadStatusMsg("");
    setUploadResult(null);
    setUploadErrorMsg("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ==========================================================================
  // CHUNK EDIT HANDLER
  // ==========================================================================
  const handleOpenEditChunk = (chunk: ChunkItem) => {
    setChunkToEdit(chunk);
    setEditChunkText(chunk.text);
  };

  const handleSaveChunkEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chunkToEdit || !editChunkText.trim()) return;

    setUpdatingChunk(true);
    try {
      await api.updateChunk(chunkToEdit.chunk_id, { text: editChunkText.trim() });
      showToast("success", `Chunk #${chunkToEdit.chunk_number} updated and vector embedding regenerated!`);

      // Update in local state
      setChunks((prev) =>
        prev.map((c) =>
          c.chunk_id === chunkToEdit.chunk_id ? { ...c, text: editChunkText.trim() } : c
        )
      );

      setChunkToEdit(null);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to update chunk in database.");
    } finally {
      setUpdatingChunk(false);
    }
  };

  // ==========================================================================
  // CHUNK DELETE HANDLER
  // ==========================================================================
  const handleConfirmDeleteChunk = async () => {
    if (!chunkToDelete || !selectedKb) return;

    setDeletingChunk(true);
    try {
      await api.deleteChunk(chunkToDelete.chunk_id);
      showToast(
        "success",
        `Chunk #${chunkToDelete.chunk_number} removed from database and vector database permanently!`
      );

      // Remove from chunks state
      setChunks((prev) => prev.filter((c) => c.chunk_id !== chunkToDelete.chunk_id));

      // Refresh Knowledge Base counts
      await loadKnowledgeBases();

      setChunkToDelete(null);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to delete chunk from database or vector database.");
    } finally {
      setDeletingChunk(false);
    }
  };

  // Filtered chunks list
  const filteredChunks = useMemo(() => {
    const q = chunkSearchQuery.trim().toLowerCase();
    if (!q) return chunks;
    return chunks.filter(
      (c) =>
        c.text.toLowerCase().includes(q) ||
        (c.source_document || "").toLowerCase().includes(q) ||
        (c.section || "").toLowerCase().includes(q) ||
        (c.document_id || "").toLowerCase().includes(q) ||
        (c.chunk_id || "").toLowerCase().includes(q) ||
        String(c.chunk_number).includes(q)
    );
  }, [chunks, chunkSearchQuery]);

  const totalChunksCount = chunks.length;
  const uniqueDocsCount = new Set(chunks.map((c) => c.source_document || c.document_id).filter(Boolean)).size;
  const displayName = profile?.full_name || (user?.user_metadata?.full_name as string) || user?.email?.split("@")[0] || "Admin";

  return (
    <ProtectedRoute>
      {/* Viewport Bound One-Screen Layout Container: strict 100dvh - 4rem (header height), zero body scroll */}
      <div className="relative flex h-[calc(100dvh-4rem)] w-full overflow-hidden bg-slate-50/60 font-sans text-ink">
        {/* Global Toast Notification */}
        {notice && (
          <div
            className={cn(
              "fixed bottom-4 right-4 z-50 flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-lg backdrop-blur-md transition-all animate-rise text-xs font-medium",
              notice.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-800"
            )}
          >
            {notice.type === "success" ? (
              <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle size={15} className="shrink-0 text-rose-600" />
            )}
            <span>{notice.message}</span>
            <button
              onClick={() => setNotice(null)}
              className="ml-2 text-muted hover:text-ink transition-colors"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* ================================================================== */}
        {/* MOBILE SIDEBAR BACKDROP                                            */}
        {/* ================================================================== */}
        {mobileSidebarOpen && (
          <div
            onClick={() => setMobileSidebarOpen(false)}
            className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm lg:hidden"
            aria-hidden="true"
          />
        )}

        {/* ================================================================== */}
        {/* LEFT-SIDE NAVIGATION SIDEBAR (Original Legal Theme)                */}
        {/* ================================================================== */}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 top-16 z-40 flex w-64 lg:w-72 flex-col justify-between border-r border-slate-200/90 bg-white/95 backdrop-blur-md transition-transform duration-200 ease-in-out lg:static lg:translate-x-0 shrink-0 h-full overflow-hidden select-none",
            mobileSidebarOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
          )}
        >
          {/* Top of Sidebar */}
          <div className="flex flex-1 flex-col p-3 min-h-0 overflow-y-auto">
            {/* Header in Sidebar */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-pak-900 text-brass-300 shadow-sm">
                  <Sliders size={14} />
                </div>
                <div>
                  <h2 className="font-display text-xs sm:text-sm font-bold text-ink leading-tight">Admin Console</h2>
                  <p className="text-[10px] font-semibold text-brass-600 uppercase tracking-wider">
                    Universal Intelligence
                  </p>
                </div>
              </div>

              {/* Close Button on Mobile */}
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                className="rounded-lg p-1 text-muted hover:bg-slate-100 hover:text-ink lg:hidden"
              >
                <X size={15} />
              </button>
            </div>

            {/* Navigation Section */}
            <div className="mt-2">
              <span className="px-2.5 text-[9.5px] font-bold uppercase tracking-wider text-muted">
                Admin Navigation
              </span>

              <nav className="mt-2 space-y-1.5">
                {/* 1. User Details Navigation Item */}
                {isModuleEnabled("user_details") && hasPermission("User Detail", "view") && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("user-details");
                      setSelectedKb(null);
                      setMobileSidebarOpen(false);
                    }}
                    className={cn(
                      "group flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold transition-all duration-150",
                      activeTab === "user-details"
                        ? "bg-pak-900 text-white shadow-sm"
                        : "text-slate-700 hover:bg-slate-100 hover:text-ink"
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <UserIcon
                        size={15}
                        className={cn(
                          "transition-transform",
                          activeTab === "user-details" ? "text-brass-300" : "text-pak-700"
                        )}
                      />
                      <div className="text-left">
                        <span className="block leading-tight">User Detail</span>
                        <span
                          className={cn(
                            "block text-[10px] font-normal",
                            activeTab === "user-details" ? "text-slate-300" : "text-muted"
                          )}
                        >
                          Accounts &amp; role assignment
                        </span>
                      </div>
                    </div>

                    <ChevronRight
                      size={13}
                      className={cn(
                        "transition-transform",
                        activeTab === "user-details" ? "text-brass-300 rotate-90" : "text-slate-400"
                      )}
                    />
                  </button>
                )}

                {/* 2. Knowledge Base Navigation Item */}
                {isModuleEnabled("knowledge_base") && hasPermission("Knowledge Base", "view") && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("knowledge-bases");
                      setMobileSidebarOpen(false);
                    }}
                    className={cn(
                      "group flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold transition-all duration-150",
                      activeTab === "knowledge-bases"
                        ? "bg-pak-900 text-white shadow-sm"
                        : "text-slate-700 hover:bg-slate-100 hover:text-ink"
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <Database
                        size={15}
                        className={cn(
                          "transition-transform",
                          activeTab === "knowledge-bases" ? "text-brass-300" : "text-pak-700"
                        )}
                      />
                      <div className="text-left">
                        <span className="block leading-tight">Knowledge Base</span>
                        <span
                          className={cn(
                            "block text-[10px] font-normal",
                            activeTab === "knowledge-bases" ? "text-slate-300" : "text-muted"
                          )}
                        >
                          Vector indexes &amp; chunks
                        </span>
                      </div>
                    </div>

                    {kbs.length > 0 && (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold",
                          activeTab === "knowledge-bases"
                            ? "bg-pak-800 text-brass-300 border border-brass-500/30"
                            : "bg-slate-100 text-slate-600"
                        )}
                      >
                        {kbs.length}
                      </span>
                    )}
                  </button>
                )}

                {/* 3. Role Management Navigation Item */}
                {isModuleEnabled("role_management") && (isSuperAdmin || hasPermission("Role Management", "view")) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("role-management");
                    setSelectedKb(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={cn(
                    "group flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold transition-all duration-150",
                    activeTab === "role-management"
                      ? "bg-pak-900 text-white shadow-sm"
                      : "text-slate-700 hover:bg-slate-100 hover:text-ink"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <Sliders
                      size={15}
                      className={cn(
                        "transition-transform",
                        activeTab === "role-management" ? "text-brass-300" : "text-pak-700"
                      )}
                    />
                    <div className="text-left">
                      <span className="block leading-tight">Role Management</span>
                      <span
                        className={cn(
                          "block text-[10px] font-normal",
                          activeTab === "role-management" ? "text-slate-300" : "text-muted"
                        )}
                      >
                        Manage access roles
                      </span>
                    </div>
                  </div>

                  <ChevronRight
                    size={13}
                    className={cn(
                      "transition-transform",
                      activeTab === "role-management" ? "text-brass-300 rotate-90" : "text-slate-400"
                    )}
                  />
                </button>
                )}

                {/* 4. Permission Matrix Navigation Item */}
                {isModuleEnabled("permission_matrix") && (isSuperAdmin || hasPermission("Permission Matrix", "view")) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("permission-matrix");
                    setSelectedKb(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={cn(
                    "group flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold transition-all duration-150",
                    activeTab === "permission-matrix"
                      ? "bg-pak-900 text-white shadow-sm"
                      : "text-slate-700 hover:bg-slate-100 hover:text-ink"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <Layers
                      size={15}
                      className={cn(
                        "transition-transform",
                        activeTab === "permission-matrix" ? "text-brass-300" : "text-pak-700"
                      )}
                    />
                    <div className="text-left">
                      <span className="block leading-tight">Permission Matrix</span>
                      <span
                        className={cn(
                          "block text-[10px] font-normal",
                          activeTab === "permission-matrix" ? "text-slate-300" : "text-muted"
                        )}
                      >
                        Configure module access
                      </span>
                    </div>
                  </div>

                  <ChevronRight
                    size={13}
                    className={cn(
                      "transition-transform",
                      activeTab === "permission-matrix" ? "text-brass-300 rotate-90" : "text-slate-400"
                    )}
                  />
                </button>
                )}

                {/* 5. Permission List (Super Admin Only - Same Page Tab) */}
                {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("permission-list");
                    setSelectedKb(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-all",
                    activeTab === "permission-list"
                      ? "bg-ink text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-50 hover:text-ink"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <ListFilter
                      size={16}
                      className={activeTab === "permission-list" ? "text-brass-300" : "text-indigo-600"}
                    />
                    <div className="text-left">
                      <span className="block leading-tight">Permission List</span>
                      <span
                        className={cn(
                          "block text-[10px] font-normal",
                          activeTab === "permission-list" ? "text-slate-300" : "text-muted"
                        )}
                      >
                        Enable / Disable modules
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    size={13}
                    className={cn(
                      "transition-transform",
                      activeTab === "permission-list" ? "text-brass-300 rotate-90" : "text-slate-400"
                    )}
                  />
                </button>
                )}

                {/* 6. Logs Management (Super Admin Only - Same Page Tab) */}
                {isSuperAdmin && (isModuleEnabled("login_logs") || isModuleEnabled("audit_logs")) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("logs-management");
                    setSelectedKb(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-all",
                    activeTab === "logs-management"
                      ? "bg-ink text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-50 hover:text-ink"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <FileText
                      size={16}
                      className={activeTab === "logs-management" ? "text-brass-300" : "text-indigo-600"}
                    />
                    <div className="text-left">
                      <span className="block leading-tight">Logs Management</span>
                      <span
                        className={cn(
                          "block text-[10px] font-normal",
                          activeTab === "logs-management" ? "text-slate-300" : "text-muted"
                        )}
                      >
                        Login logs &amp; security audit
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    size={13}
                    className={cn(
                      "transition-transform",
                      activeTab === "logs-management" ? "text-brass-300 rotate-90" : "text-slate-400"
                    )}
                  />
                </button>
                )}
              </nav>
            </div>

            {/* Quick Workspace Shortcuts */}
            <div className="mt-4 border-t border-slate-100 pt-3">
              <span className="px-2.5 text-[9.5px] font-bold uppercase tracking-wider text-muted">
                Quick Shortcuts
              </span>

              <div className="mt-1.5 space-y-1">
                <Link
                  href="/ask"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-ink transition-colors"
                >
                  <Sparkles size={13} className="text-brass-600 shrink-0" />
                  <span>Ask AI Assistant</span>
                  <ExternalLink size={10} className="ml-auto text-slate-400" />
                </Link>

                <Link
                  href="/documents"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-ink transition-colors"
                >
                  <FileText size={13} className="text-pak-700 shrink-0" />
                  <span>Document Library</span>
                  <ExternalLink size={10} className="ml-auto text-slate-400" />
                </Link>
              </div>
            </div>
          </div>

          {/* Bottom of Sidebar: Profile & Sign Out (Original Theme) */}
          <div className="border-t border-slate-100 bg-slate-50/80 p-2.5 sm:p-3 shrink-0">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white p-2 shadow-sm">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pak-900 font-display text-xs font-bold text-brass-300 shadow-sm">
                {displayName.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="truncate text-xs font-bold text-ink leading-tight">{displayName}</p>
                <p className="truncate text-[10px] text-muted">{user?.email || "Admin"}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-lg p-1 text-muted hover:bg-rose-50 hover:text-rose-600 transition-colors shrink-0"
                title="Sign out of Dashboard"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </aside>

        {/* ================================================================== */}
        {/* MAIN DASHBOARD CONTENT AREA                                        */}
        {/* ================================================================== */}
        <main className="relative flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          {/* Top Bar inside Dashboard */}
          <div className="h-11 sm:h-12 shrink-0 border-b border-slate-200/80 bg-white/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between z-20">
            <div className="flex items-center gap-2">
              {/* Mobile Hamburger Menu Toggle */}
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-ink lg:hidden shadow-sm"
                aria-label="Toggle sidebar navigation"
              >
                <Menu size={15} />
              </button>

              {/* Breadcrumb Indicator */}
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <span>Dashboard</span>
                <ChevronRight size={12} className="text-slate-400" />
                <span className="font-semibold text-ink">
                  {activeTab === "user-details" && "User Detail"}
                  {activeTab === "knowledge-bases" && "Knowledge Base Management"}
                  {activeTab === "role-management" && "Role Management"}
                  {activeTab === "permission-matrix" && "Permission Matrix"}
                </span>
                {selectedKb && activeTab === "knowledge-bases" && (
                  <>
                    <ChevronRight size={12} className="text-slate-400" />
                    <span className="text-pak-700 font-semibold truncate max-w-[130px] sm:max-w-[180px]">
                      {selectedKb.name}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Quick Status Pill */}
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Session
              </span>
            </div>
          </div>

          {/* Main Body Viewport: Contained vertical scroll ONLY when content exceeds viewport */}
          <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 lg:p-6 overflow-x-hidden min-h-0">
            <div className="max-w-5xl mx-auto space-y-4">
              {/* ============================================================ */}
              {/* SCREEN 1: USER DETAILS SCREEN                                */}
              {/* ============================================================ */}
              {activeTab === "user-details" && (
                <div className="space-y-4 animate-rise">
                  <div className="pleading !p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-pak-900 text-brass-300 shadow-sm">
                          <UserIcon size={20} />
                        </div>
                        <div>
                          <h2 className="font-display text-lg font-bold text-pak-900 leading-tight">
                            {profile?.full_name || (user?.user_metadata?.full_name as string) || "Authenticated User"}
                          </h2>
                          <p className="text-xs text-muted">Supabase Account &amp; Profile Details</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await refreshProfile();
                            showToast("success", "Profile details refreshed.");
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <RefreshCw size={13} />
                          <span>Refresh</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditProfileOpen(true)}
                          className="btn-primary !px-3.5 !py-1.5 !text-xs font-semibold"
                        >
                          <Edit3 size={13} />
                          <span>Update Profile</span>
                        </button>
                      </div>
                    </div>

                    {/* User Details Grid */}
                    <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {/* Full Name */}
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                          Full Name
                        </span>
                        <p className="mt-0.5 text-xs sm:text-sm font-semibold text-ink">
                          {profile?.full_name || (user?.user_metadata?.full_name as string) || "Not provided"}
                        </p>
                      </div>

                      {/* Email Address */}
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                          Email Address
                        </span>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <Mail size={13} className="text-brass-600 shrink-0" />
                          <span className="text-xs sm:text-sm font-semibold text-ink truncate">{user?.email || "No email"}</span>
                        </div>
                      </div>

                      {/* User ID */}
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                          User ID (Supabase UID)
                        </span>
                        <div className="mt-0.5 flex items-center justify-between gap-1.5">
                          <span className="font-mono text-[11px] text-slate-700 truncate" title={user?.id}>
                            {user?.id || "N/A"}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyUserId}
                            className="rounded p-1 text-muted hover:bg-slate-200 hover:text-ink transition-colors shrink-0"
                            title="Copy User ID"
                          >
                            {copiedId ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                          </button>
                        </div>
                      </div>

                      {/* Registration Date */}
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                          Registration Date
                        </span>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <Calendar size={13} className="text-brass-600 shrink-0" />
                          <span className="text-xs font-semibold text-ink">
                            {formatDate(user?.created_at || profile?.created_at)}
                          </span>
                        </div>
                      </div>

                      {/* Verification Status */}
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                          Verification Status
                        </span>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          {user?.email_confirmed_at ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800">
                              <CheckCircle2 size={11} /> Verified
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800">
                              <Clock size={11} /> Pending Verification
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Last Sign In */}
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                          Last Sign In
                        </span>
                        <p className="mt-0.5 text-xs font-semibold text-ink">
                          {formatDate(user?.last_sign_in_at)}
                        </p>
                      </div>

                      {/* Role */}
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 sm:col-span-2 lg:col-span-3">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                          Authentication Boundary &amp; Session State
                        </span>
                        <div className="mt-0.5 flex items-center gap-2">
                          <Shield size={14} className="text-pak-600 shrink-0" />
                          <span className="text-xs font-semibold text-slate-800 capitalize">
                            Role: {user?.role || "Authenticated User"} — Direct Supabase Auth and Legal RAG Session Active
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* ============================================================ */}
                  {/* PASSWORD UPDATE SECTION (Section 8)                          */}
                  {/* ============================================================ */}
                  <div className="pleading !p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-pak-900 text-brass-300 shadow-sm">
                          <Lock size={19} />
                        </div>
                        <div>
                          <h2 className="font-display text-base sm:text-lg font-bold text-pak-900 leading-tight">
                            Security &amp; Password Update
                          </h2>
                          <p className="text-xs text-muted">
                            Safely update your account password using authenticated Supabase security.
                          </p>
                        </div>
                      </div>
                    </div>

                    <form onSubmit={handleUpdatePassword} className="mt-4 space-y-4 max-w-xl">
                      {pwdError && (
                        <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2 animate-rise">
                          <AlertTriangle size={15} className="text-red-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold">Password update failed</p>
                            <p className="mt-0.5">{pwdError}</p>
                          </div>
                        </div>
                      )}

                      {pwdSuccess && (
                        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-start gap-2 animate-rise">
                          <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold">Success</p>
                            <p className="mt-0.5">{pwdSuccess}</p>
                          </div>
                        </div>
                      )}

                      <div className="space-y-3">
                        {/* New Password */}
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">
                            New Password <span className="text-verdict">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type={showPassword ? "text" : "password"}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="Enter minimum 6 characters..."
                              disabled={updatingPassword}
                              className="input w-full pr-10 text-xs sm:text-sm font-mono"
                              autoComplete="new-password"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors p-1"
                              title={showPassword ? "Hide password" : "Show password"}
                            >
                              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>
                          <p className="mt-1 text-[11px] text-muted">
                            Must be at least 6 characters long.
                          </p>
                        </div>

                        {/* Confirm Password */}
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">
                            Confirm New Password <span className="text-verdict">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type={showPassword ? "text" : "password"}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="Re-enter your new password..."
                              disabled={updatingPassword}
                              className="input w-full pr-10 text-xs sm:text-sm font-mono"
                              autoComplete="new-password"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors p-1"
                              title={showPassword ? "Hide password" : "Show password"}
                            >
                              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="pt-1 flex items-center gap-3">
                        <button
                          type="submit"
                          disabled={updatingPassword || !newPassword}
                          className="btn-primary !px-4 !py-2 !text-xs font-semibold flex items-center gap-2"
                        >
                          {updatingPassword ? (
                            <>
                              <Loader2 size={13} className="animate-spin" />
                              <span>Updating Password...</span>
                            </>
                          ) : (
                            <>
                              <Key size={13} />
                              <span>Update Password</span>
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* ============================================================ */}
                  {/* AUTHENTICATED USERS & ROLE ASSIGNMENT SECTION               */}
                  {/* ============================================================ */}
                  <UserManagementSection
                    currentUserId={user?.id || ""}
                    isSuperAdmin={isSuperAdmin}
                    showToast={showToast}
                    onRoleChanged={refreshProfile}
                  />

                  {/* Summary Banner */}
                  <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-xs sm:text-sm font-bold text-pak-900">Manage Legal Knowledge Bases</h3>
                      <p className="text-[11px] text-muted">
                        Inspect indexed laws, upload legal documents, view chunks, and keep vector databases synchronized.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("knowledge-bases")}
                      className="btn-gilt !px-3 !py-1.5 !text-xs font-semibold"
                    >
                      <Layers size={12} /> Go to Knowledge Base
                    </button>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* SCREEN 2: KNOWLEDGE BASE MANAGEMENT SCREEN                   */}
              {/* ============================================================ */}
              {activeTab === "knowledge-bases" && (
                <div className="space-y-4 animate-rise">
                  {!selectedKb ? (
                    // ----------------------------------------------------------
                    // KB LIST OVERVIEW (Exact Visual Cards Preserved)
                    // ----------------------------------------------------------
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/90 pb-3">
                        <div>
                          <h2 className="font-display text-lg sm:text-xl font-bold text-pak-900 leading-tight">
                            Knowledge Base Management
                          </h2>
                          <p className="text-xs text-muted">
                            Create, inspect, and manage legal knowledge bases and their vector embeddings.
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={loadKnowledgeBases}
                            disabled={kbLoading}
                            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-pak-900 transition-colors shadow-sm"
                            title="Refresh Knowledge Bases"
                          >
                            <RefreshCw size={13} className={cn(kbLoading && "animate-spin")} />
                          </button>
                          {hasPermission("Knowledge Base", "insert") && (
                            <button
                              type="button"
                              onClick={() => setIsCreateKbOpen(true)}
                              className="btn-primary !px-3.5 !py-1.5 !text-xs font-semibold"
                            >
                              <Plus size={14} />
                              <span>Create Knowledge Base</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Error Banner */}
                      {kbError && (
                        <div className="rounded-xl border border-red-300 bg-red-50 p-2.5 text-xs text-red-900 flex items-start gap-2">
                          <AlertTriangle size={14} className="text-red-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold">Unable to load Knowledge Bases</p>
                            <p className="mt-0.5">{kbError}</p>
                          </div>
                        </div>
                      )}

                      {/* Loading State */}
                      {kbLoading ? (
                        <div className="flex flex-col items-center justify-center py-14 text-muted">
                          <Loader2 size={28} className="animate-spin text-pak-600" />
                          <p className="mt-2 text-xs font-medium">Fetching Knowledge Bases from backend...</p>
                        </div>
                      ) : kbs.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center">
                          <FolderOpen size={34} className="mx-auto text-muted/60" />
                          <h3 className="mt-2 font-display text-base font-bold text-pak-900">No Knowledge Bases Found</h3>
                          <p className="mt-0.5 text-xs text-muted">
                            Get started by creating your first legal knowledge base.
                          </p>
                          <button
                            type="button"
                            onClick={() => setIsCreateKbOpen(true)}
                            className="btn-primary mt-3.5 !px-3.5 !py-1.5 !text-xs font-semibold"
                          >
                            <Plus size={14} /> Create Knowledge Base
                          </button>
                        </div>
                      ) : (
                        /* Knowledge Base Cards Grid: Visually Preserved, Sized Appropriately */
                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                          {kbs.map((kb) => (
                            <div
                              key={kb.id || kb.name}
                              className="tab-card flex flex-col justify-between p-4"
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-pak-900/5 text-pak-700">
                                    <Database size={16} />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setKbToDelete(kb)}
                                    className="rounded-lg p-1 text-muted hover:bg-red-50 hover:text-verdict transition-colors"
                                    title="Delete Knowledge Base"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>

                                <h3 className="mt-2.5 font-display text-sm sm:text-base font-bold text-pak-900 leading-snug">
                                  {kb.name}
                                </h3>
                                <p className="mt-1 text-[11px] text-muted line-clamp-2">
                                  {kb.description || "Active legal knowledge base repository."}
                                </p>
                              </div>

                              <div className="mt-3.5 border-t border-slate-100 pt-2.5">
                                <div className="flex items-center justify-between text-[10.5px] text-muted">
                                  <span>Created:</span>
                                  <span className="font-medium text-slate-700">{formatDate(kb.created_at)}</span>
                                </div>

                                <div className="mt-2 grid grid-cols-2 gap-2 text-center">
                                  <div className="rounded-lg bg-slate-50 p-1.5">
                                    <span className="block text-[9.5px] font-bold uppercase tracking-wider text-muted">
                                      Documents
                                    </span>
                                    <span className="text-sm font-bold text-pak-900">
                                      {kb.total_documents}
                                    </span>
                                  </div>
                                  <div className="rounded-lg bg-slate-50 p-1.5">
                                    <span className="block text-[9.5px] font-bold uppercase tracking-wider text-muted">
                                      Chunks
                                    </span>
                                    <span className="text-sm font-bold text-pak-900">
                                      {kb.total_chunks}
                                    </span>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setSelectedKb(kb)}
                                  className="btn-primary mt-2.5 w-full !py-1.5 !text-xs font-semibold"
                                >
                                  <span>Open &amp; Manage Chunks</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    // ----------------------------------------------------------
                    // SELECTED KB: DOCUMENT UPLOAD & CHUNKS VIEW
                    // ----------------------------------------------------------
                    <div className="space-y-3.5">
                      {/* Back bar */}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedKb(null);
                            handleResetUpload();
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-pak-900 transition-colors"
                        >
                          <ArrowLeft size={14} />
                          <span>Back to all Knowledge Bases</span>
                        </button>

                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-pak-900">
                            {totalChunksCount} Chunks
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-pak-900">
                            {uniqueDocsCount} Documents
                          </span>
                        </div>
                      </div>

                      {/* KB Info Banner */}
                      <div className="pleading !p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <Database size={16} className="text-brass-600 shrink-0" />
                              <h2 className="font-display text-base sm:text-lg font-bold text-pak-900 leading-tight">
                                {selectedKb.name}
                              </h2>
                            </div>
                            <p className="mt-0.5 text-xs text-muted">
                              {selectedKb.description || "Active legal knowledge base repository."}
                            </p>
                            <p className="mt-0.5 text-[10.5px] text-muted">
                              Created: {formatDate(selectedKb.created_at)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => setKbToDelete(selectedKb)}
                            className="btn-danger !px-3 !py-1.5 !text-xs font-semibold"
                          >
                            <Trash2 size={12} /> Delete Knowledge Base
                          </button>
                        </div>
                      </div>

                      {/* ====================================================== */}
                      {/* SINGLE DOCUMENT UPLOAD ZONE (Frontend Requirement)    */}
                      {/* ====================================================== */}
                      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-file">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                          <div className="flex items-center gap-2">
                            <UploadCloud size={16} className="text-pak-700" />
                            <h3 className="font-display text-sm font-bold text-pak-900">Upload Document</h3>
                          </div>
                          <span className="text-[10.5px] text-muted">
                            Accepted: PDF, TXT, PNG, JPG, JPEG
                          </span>
                        </div>

                        {/* Dropzone */}
                        {!selectedFile ? (
                          <div
                            onDragOver={(e) => {
                              e.preventDefault();
                              setIsDragOver(true);
                            }}
                            onDragLeave={() => setIsDragOver(false)}
                            onDrop={(e) => {
                              e.preventDefault();
                              setIsDragOver(false);
                              const f = e.dataTransfer.files?.[0];
                              handleFilePicked(f);
                            }}
                            onClick={() => fileInputRef.current?.click()}
                            className={cn(
                              "mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition-all",
                              isDragOver
                                ? "border-pak-600 bg-pak-50/50"
                                : "border-slate-300 hover:border-pak-400 hover:bg-slate-50/50"
                            )}
                          >
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept=".pdf,.txt,.png,.jpg,.jpeg"
                              onChange={(e) => handleFilePicked(e.target.files?.[0])}
                              className="hidden"
                            />
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pak-900/5 text-pak-700">
                              <UploadCloud size={18} />
                            </div>
                            <p className="mt-2 text-xs font-bold text-pak-900">
                              Click or drag &amp; drop legal document here
                            </p>
                            <p className="mt-0.5 text-[10.5px] text-muted">
                              PDF contracts, acts, regulations, statutes, or scanned documents
                            </p>
                          </div>
                        ) : (
                          /* Selected File Details & Upload Progress */
                          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="flex items-center gap-2.5">
                                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pak-900 text-brass-300 shadow-sm shrink-0">
                                  <FileText size={16} />
                                </div>
                                <div>
                                  <p className="font-semibold text-ink text-xs sm:text-sm break-all">
                                    {selectedFile.name}
                                  </p>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                                    <span>Size: <strong className="text-slate-800">{fmtSize(selectedFile.size)}</strong></span>
                                    <span>•</span>
                                    <span>
                                      Total Pages:{" "}
                                      <strong className="text-pak-900">
                                        {pdfPageCount !== null ? pdfPageCount : "Analyzing..."}
                                      </strong>
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {uploadPhase !== "uploading" && uploadPhase !== "processing" && (
                                <button
                                  type="button"
                                  onClick={handleResetUpload}
                                  className="rounded-lg p-1 text-muted hover:bg-slate-200 hover:text-ink transition-colors"
                                  title="Remove selected file"
                                >
                                  <X size={15} />
                                </button>
                              )}
                            </div>

                            {/* Upload / Processing Progress Bar (Green) */}
                            {(uploadPhase === "uploading" || uploadPhase === "processing") && (
                              <div className="mt-3 space-y-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
                                <div className="flex items-center justify-between text-[11px] font-semibold">
                                  <span className="text-emerald-950 flex items-center gap-1.5 truncate max-w-[80%]">
                                    <Loader2 size={13} className="animate-spin text-emerald-600 shrink-0" />
                                    <span className="truncate">{uploadStatusMsg}</span>
                                  </span>
                                  <span className="text-emerald-700 font-mono font-bold text-xs bg-emerald-100/80 px-2 py-0.5 rounded-md border border-emerald-300/70 shrink-0">
                                    {uploadProgress}%
                                  </span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 shadow-inner">
                                  <div
                                    className="h-full bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 transition-all duration-300 shadow-sm"
                                    style={{ width: `${uploadProgress}%` }}
                                  />
                                </div>
                              </div>
                            )}

                            {/* Success State with 100% Green Bar */}
                            {uploadPhase === "success" && (
                              <div className="mt-3 space-y-2 rounded-xl border border-emerald-300 bg-emerald-50/90 p-3">
                                <div className="flex items-center justify-between text-[11px] font-bold text-emerald-900">
                                  <div className="flex items-center gap-2">
                                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                                    <span>{uploadStatusMsg}</span>
                                  </div>
                                  <span className="font-mono text-xs bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-md border border-emerald-400 font-bold shrink-0">
                                    100%
                                  </span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-200">
                                  <div className="h-full bg-emerald-600 w-full transition-all duration-300" />
                                </div>
                                {uploadResult && (
                                  <div className="pt-0.5 space-y-1">
                                    <p className="text-[10.5px] text-emerald-700">
                                      Total Pages: <span className="font-semibold text-emerald-900">{uploadResult.pages}</span> • Legal Chunks: <span className="font-semibold text-emerald-900">{uploadResult.chunks_indexed}</span> • Vectors: <span className="font-semibold text-emerald-900">768-dim (Qdrant)</span>
                                    </p>
                                    <p className="text-[10px] font-mono text-emerald-900 bg-emerald-100/80 px-2 py-1 rounded border border-emerald-300 select-all">
                                      Document ID: <span className="font-bold">{uploadResult.document_id}</span>
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Error Message */}
                            {uploadPhase === "error" && (
                              <div className="mt-2.5 flex items-center gap-2 rounded-lg bg-red-50 p-2 text-xs text-red-800 border border-red-200">
                                <AlertTriangle size={14} className="text-red-600 shrink-0" />
                                <span>{uploadErrorMsg}</span>
                              </div>
                            )}

                            {/* Action Buttons */}
                            <div className="mt-3 flex items-center gap-2.5">
                              {uploadPhase === "selected" && (
                                <button
                                  type="button"
                                  onClick={handleStartUpload}
                                  className="btn-primary !px-3.5 !py-1.5 !text-xs font-semibold"
                                >
                                  <UploadCloud size={13} />
                                  <span>Ingest Document into &ldquo;{selectedKb.name}&rdquo;</span>
                                </button>
                              )}

                              {uploadPhase === "success" && (
                                <button
                                  type="button"
                                  onClick={handleResetUpload}
                                  className="btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
                                >
                                  <Plus size={12} /> Upload Another Document
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* ====================================================== */}
                      {/* GENERATED LEGAL CHUNKS                                 */}
                      {/* ====================================================== */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 pb-2">
                          <div>
                            <h3 className="font-display text-sm font-bold text-pak-900 leading-tight">
                              Generated Legal Chunks
                            </h3>
                            <p className="text-[11px] text-muted">
                              Extracted, cleaned, and vectorized chunks from documents in this knowledge base.
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="relative">
                              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
                              <input
                                type="text"
                                value={chunkSearchQuery}
                                onChange={(e) => setChunkSearchQuery(e.target.value)}
                                placeholder="Search in chunks..."
                                className="field !py-1 !pl-7 !text-xs !w-40 sm:!w-56"
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => loadChunksForKb(selectedKb.name)}
                              disabled={chunksLoading}
                              className="btn-ghost !p-1.5 text-xs"
                              title="Refresh chunks list"
                            >
                              <RefreshCw size={12} className={cn(chunksLoading && "animate-spin")} />
                            </button>
                          </div>
                        </div>

                        {/* Chunks State */}
                        {chunksLoading ? (
                          <div className="flex flex-col items-center justify-center py-10 text-muted">
                            <Loader2 size={24} className="animate-spin text-pak-600" />
                            <p className="mt-1.5 text-xs">Retrieving chunks from vector database...</p>
                          </div>
                        ) : filteredChunks.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-6 text-center text-muted">
                            <Layers size={26} className="mx-auto text-muted/50" />
                            <p className="mt-1.5 text-xs font-bold text-slate-700">No chunks available</p>
                            <p className="text-[10.5px] text-muted">
                              {chunkSearchQuery
                                ? "No chunks match your search query."
                                : "Upload a document above to generate legal chunks."}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {filteredChunks.map((chunk, idx) => (
                              <div
                                key={chunk.chunk_id || idx}
                                className="pleading !p-3.5 transition-all hover:border-pak-300"
                              >
                                {/* Chunk Header */}
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded-md bg-pak-900 px-2 py-0.5 text-[11px] font-bold text-brass-300 shadow-sm">
                                      Chunk {chunk.chunk_number || idx + 1}
                                    </span>

                                    <span className="font-mono text-[10px] text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 truncate max-w-[150px] sm:max-w-[200px]" title={`Qdrant Point ID: ${chunk.chunk_id}`}>
                                      Point ID: {chunk.chunk_id}
                                    </span>

                                    {chunk.document_id && (
                                      <span className="font-mono text-[10px] text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 truncate max-w-[150px] sm:max-w-[200px]" title={`Document ID: ${chunk.document_id}`}>
                                        Doc ID: {chunk.document_id}
                                      </span>
                                    )}

                                    {chunk.source_document && (
                                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                        Doc: {chunk.source_document}
                                      </span>
                                    )}

                                    {chunk.page !== undefined && chunk.page !== null && (
                                      <span className="rounded-md bg-brass-100 px-1.5 py-0.5 text-[10px] font-semibold text-brass-800">
                                        Page {chunk.page}
                                      </span>
                                    )}

                                    {chunk.section && chunk.section !== "Not identified" && (
                                      <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                                        {chunk.section}
                                      </span>
                                    )}
                                  </div>

                                  {/* Actions */}
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditChunk(chunk)}
                                      className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:border-pak-400 hover:text-pak-900 transition-colors shadow-sm"
                                    >
                                      <Edit3 size={11} />
                                      <span>Edit</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => setChunkToDelete(chunk)}
                                      className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-verdict hover:bg-red-50 hover:border-verdict transition-colors shadow-sm"
                                    >
                                      <Trash2 size={11} />
                                      <span>Delete</span>
                                    </button>
                                  </div>
                                </div>

                                {/* Actual Extracted Legal Text */}
                                <div className="mt-2 rounded-xl bg-slate-50/90 p-3 border border-slate-200/70 font-sans text-xs leading-relaxed text-slate-800 whitespace-pre-wrap selection:bg-brass-300">
                                  {chunk.text}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ============================================================ */}
              {/* SCREEN 3: ROLE MANAGEMENT SCREEN                             */}
              {/* ============================================================ */}
              {activeTab === "role-management" && isModuleEnabled("role_management") && (isSuperAdmin || hasPermission("Role Management", "view")) && (
                <RoleManagementScreen
                  showToast={showToast}
                  canInsert={isSuperAdmin || hasPermission("Role Management", "insert")}
                  canEdit={isSuperAdmin || hasPermission("Role Management", "edit")}
                  canDelete={isSuperAdmin || hasPermission("Role Management", "delete")}
                />
              )}

              {/* ============================================================ */}
              {/* SCREEN 4: PERMISSION MATRIX SCREEN                           */}
              {/* ============================================================ */}
              {activeTab === "permission-matrix" && isModuleEnabled("permission_matrix") && (isSuperAdmin || hasPermission("Permission Matrix", "view")) && (
                <PermissionMatrixScreen
                  showToast={showToast}
                  canEdit={isSuperAdmin || hasPermission("Permission Matrix", "edit")}
                  disabledModules={disabledModules}
                />
              )}

              {activeTab === "permission-list" && isSuperAdmin && <PermissionListPage />}

              {activeTab === "logs-management" && isSuperAdmin && (isModuleEnabled("login_logs") || isModuleEnabled("audit_logs")) && <AdminRbacPage />}
            </div>
          </div>
        </main>

        {/* ================================================================== */}
        {/* MODAL 1: EDIT PROFILE MODAL (SCREEN 1)                             */}
        {/* ================================================================== */}
        {isEditProfileOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-pak-950/60 p-4 backdrop-blur-sm animate-rise">
            <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-lift">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="font-display text-sm sm:text-base font-bold text-pak-900">Update Profile Details</h3>
                <button
                  onClick={() => setIsEditProfileOpen(false)}
                  className="rounded-lg p-1 text-muted hover:bg-slate-100 hover:text-ink transition-colors"
                >
                  <X size={15} />
                </button>
              </div>

              <form onSubmit={handleSaveProfile} className="mt-3 space-y-3">
                <div>
                  <label className="label">Full Name</label>
                  <input
                    type="text"
                    required
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    placeholder="Enter full name"
                    className="field !py-1.5 !text-xs"
                  />
                </div>

                <div>
                  <label className="label">Email Address (Read-only)</label>
                  <input
                    type="email"
                    disabled
                    value={user?.email || ""}
                    className="field !py-1.5 !text-xs bg-slate-100 text-muted cursor-not-allowed"
                  />
                  <p className="hint text-[10.5px]">Email address cannot be changed here.</p>
                </div>

                <div>
                  <label className="label">User ID (Read-only)</label>
                  <input
                    type="text"
                    disabled
                    value={user?.id || ""}
                    className="field !py-1.5 bg-slate-100 font-mono text-[10.5px] text-muted cursor-not-allowed"
                  />
                </div>

                <div className="mt-4 flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsEditProfileOpen(false)}
                    className="btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updatingProfile}
                    className="btn-primary !px-3.5 !py-1.5 !text-xs font-semibold"
                  >
                    {updatingProfile ? (
                      <>
                        <Loader2 size={12} className="animate-spin" /> Saving...
                      </>
                    ) : (
                      "Save Changes"
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* MODAL 2: CREATE KNOWLEDGE BASE MODAL (SCREEN 2)                    */}
        {/* ================================================================== */}
        {isCreateKbOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-pak-950/60 p-4 backdrop-blur-sm animate-rise">
            <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-lift">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="font-display text-sm sm:text-base font-bold text-pak-900">Create Knowledge Base</h3>
                <button
                  onClick={() => setIsCreateKbOpen(false)}
                  className="rounded-lg p-1 text-muted hover:bg-slate-100 hover:text-ink transition-colors"
                >
                  <X size={15} />
                </button>
              </div>

              <form onSubmit={handleCreateKb} className="mt-3 space-y-3">
                <div>
                  <label className="label">Knowledge Base Name *</label>
                  <input
                    type="text"
                    required
                    value={newKbName}
                    onChange={(e) => setNewKbName(e.target.value)}
                    placeholder="e.g. Pakistan Penal Code & Criminal Statutes"
                    className="field !py-1.5 !text-xs"
                  />
                </div>

                <div>
                  <label className="label">Description (Optional)</label>
                  <textarea
                    rows={3}
                    value={newKbDescription}
                    onChange={(e) => setNewKbDescription(e.target.value)}
                    placeholder="Brief description of the legal subject matter..."
                    className="field !py-1.5 !text-xs resize-none"
                  />
                </div>

                <div className="mt-4 flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsCreateKbOpen(false)}
                    className="btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingKb || !newKbName.trim()}
                    className="btn-primary !px-3.5 !py-1.5 !text-xs font-semibold"
                  >
                    {creatingKb ? (
                      <>
                        <Loader2 size={12} className="animate-spin" /> Creating...
                      </>
                    ) : (
                      "Create"
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* MODAL 3: DELETE KNOWLEDGE BASE CONFIRMATION (SCREEN 2)             */}
        {/* ================================================================== */}
        {kbToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-pak-950/60 p-4 backdrop-blur-sm animate-rise">
            <div className="relative w-full max-w-md rounded-2xl border border-red-200 bg-white p-5 shadow-lift">
              <div className="flex items-center gap-2 text-verdict">
                <AlertTriangle size={20} />
                <h3 className="font-display text-sm sm:text-base font-bold text-pak-900">Delete Knowledge Base?</h3>
              </div>

              <p className="mt-2 text-xs sm:text-sm text-slate-700 leading-relaxed">
                Are you sure you want to delete <strong className="text-pak-900">&ldquo;{kbToDelete.name}&rdquo;</strong>?
                This will permanently remove all associated documents, legal chunks, and vector database embeddings through the backend.
              </p>

              <div className="mt-4 flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100">
                <button
                  type="button"
                  disabled={deletingKb}
                  onClick={() => setKbToDelete(null)}
                  className="btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingKb}
                  onClick={handleConfirmDeleteKb}
                  className="btn-danger !px-3.5 !py-1.5 !text-xs font-semibold"
                >
                  {deletingKb ? (
                    <>
                      <Loader2 size={12} className="animate-spin" /> Deleting...
                    </>
                  ) : (
                    "Delete Knowledge Base"
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* MODAL 4: EDIT CHUNK MODAL (SCREEN 2)                               */}
        {/* ================================================================== */}
        {chunkToEdit && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-pak-950/60 p-4 backdrop-blur-sm animate-rise">
            <div className="relative w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-lift">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div>
                  <h3 className="font-display text-sm sm:text-base font-bold text-pak-900">
                    Edit Legal Chunk #{chunkToEdit.chunk_number}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                    <span>Source: <strong className="text-ink">{chunkToEdit.source_document || "Document"}</strong></span>
                    <span>Qdrant Point ID: <code className="font-mono text-pak-900 bg-slate-100 px-1 py-0.5 rounded border border-slate-200">{chunkToEdit.chunk_id}</code></span>
                    {chunkToEdit.document_id && (
                      <span>Document ID: <code className="font-mono text-emerald-800 bg-emerald-50 px-1 py-0.5 rounded border border-emerald-200">{chunkToEdit.document_id}</code></span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => setChunkToEdit(null)}
                  className="rounded-lg p-1 text-muted hover:bg-slate-100 hover:text-ink transition-colors"
                >
                  <X size={15} />
                </button>
              </div>

              <form onSubmit={handleSaveChunkEdit} className="mt-3 space-y-3">
                <div>
                  <label className="label">Chunk Legal Text Content</label>
                  <textarea
                    rows={8}
                    required
                    value={editChunkText}
                    onChange={(e) => setEditChunkText(e.target.value)}
                    placeholder="Enter updated legal text..."
                    className="field font-sans text-xs leading-relaxed"
                  />
                  <p className="hint text-[10.5px]">
                    Saving will regenerate its 768-dim vector embedding using the existing embedding service and synchronize Qdrant.
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setChunkToEdit(null)}
                    className="btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updatingChunk || !editChunkText.trim()}
                    className="btn-primary !px-3.5 !py-1.5 !text-xs font-semibold"
                  >
                    {updatingChunk ? (
                      <>
                        <Loader2 size={12} className="animate-spin" /> Regenerating &amp; Syncing...
                      </>
                    ) : (
                      "Update Chunk"
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* MODAL 5: DELETE CHUNK CONFIRMATION (SCREEN 2)                      */}
        {/* ================================================================== */}
        {chunkToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-pak-950/60 p-4 backdrop-blur-sm animate-rise">
            <div className="relative w-full max-w-md rounded-2xl border border-red-200 bg-white p-5 shadow-lift">
              <div className="flex items-center gap-2 text-verdict">
                <AlertTriangle size={20} />
                <h3 className="font-display text-sm sm:text-base font-bold text-pak-900">Delete Chunk?</h3>
              </div>

              <p className="mt-2 text-xs sm:text-sm text-slate-700 leading-relaxed">
                Are you sure you want to delete <strong className="text-pak-900">Chunk #{chunkToDelete.chunk_number}</strong>?
                This chunk and its corresponding vector embedding will be removed from the database and vector database so it cannot be retrieved by semantic search.
              </p>

              <div className="mt-4 flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100">
                <button
                  type="button"
                  disabled={deletingChunk}
                  onClick={() => setChunkToDelete(null)}
                  className="btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingChunk}
                  onClick={handleConfirmDeleteChunk}
                  className="btn-danger !px-3.5 !py-1.5 !text-xs font-semibold"
                >
                  {deletingChunk ? (
                    <>
                      <Loader2 size={12} className="animate-spin" /> Deleting...
                    </>
                  ) : (
                    "Delete"
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ProtectedRoute>
  );
}
