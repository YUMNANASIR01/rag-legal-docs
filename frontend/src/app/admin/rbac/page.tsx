"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { getApiBase } from "@/lib/api";
import { supabase } from "@/lib/supabase/client";
import ProtectedRoute from "@/components/ProtectedRoute";

type LogTab = "login" | "user_details" | "knowledge_base" | "role_management" | "revisions";

interface LoginLogRow {
  id: string;
  user_id?: string;
  email: string;
  login_at: string;
  logout_at?: string;
  ip_address?: string;
  device?: string;
  browser?: string;
  operating_system?: string;
  authentication_method?: string;
  two_factor_status?: string;
  login_status: string;
  failure_reason?: string;
}

interface AuditLogRow {
  id: string;
  performed_by?: string;
  user_name?: string;
  user_email?: string;
  action: string;
  module: string;
  record_id?: string;
  old_values?: Record<string, unknown> | null;
  new_values?: Record<string, unknown> | null;
  ip_address?: string;
  status?: string;
  created_at: string;
}

interface RevisionRow {
  id: string;
  revision_number: string;
  module: string;
  record_id: string;
  modified_by: string;
  action: string;
  previous_snapshot?: Record<string, unknown> | null;
  new_snapshot?: Record<string, unknown> | null;
  change_description?: string;
  created_at: string;
}

const PAGE_SIZE = 10;

const TABS: { id: LogTab; label: string; icon: React.ComponentType<{ size?: number | string }> }[] = [
  { id: "login", label: "Login & Logout Logs", icon: Activity },
  { id: "user_details", label: "User Details Logs", icon: Users },
  { id: "knowledge_base", label: "Knowledge Base Logs", icon: BookOpen },
  { id: "role_management", label: "Role Management Logs", icon: Shield },
  { id: "revisions", label: "Revision History & Diff", icon: History },
];

export default function AdminRbacPage() {
  const [activeTab, setActiveTab] = useState<LogTab>("login");
  const [loginLogs, setLoginLogs] = useState<LoginLogRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [revisions, setRevisions] = useState<RevisionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  // AI Log Analysis
  const [showAi, setShowAi] = useState(false);
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  // Diff Viewer / View Modal
  const [selectedRev, setSelectedRev] = useState<RevisionRow | null>(null);
  const [modalMode, setModalMode] = useState<"view" | "compare">("compare");
  const [restoring, setRestoring] = useState(false);

  const authHeaders = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return {
      "Content-Type": "application/json",
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    };
  };

  const loadData = useCallback(async (tab: LogTab) => {
    setLoading(true);
    setNotice("");
    try {
      const headers = await authHeaders();
      const base = getApiBase();
      if (tab === "login") {
        const res = await fetch(`${base}/api/admin/login-logs?limit=500`, { headers });
        const data = await res.json();
        if (!res.ok) {
          setNotice(data.detail || "Could not load login logs.");
          setLoginLogs([]);
        } else {
          setLoginLogs(data.logs || []);
        }
      } else if (tab === "revisions") {
        const res = await fetch(`${base}/api/admin/revisions?limit=100`, { headers });
        const data = await res.json();
        if (!res.ok) {
          setNotice(data.detail || "Could not load revision history.");
          setRevisions([]);
        } else {
          setRevisions(data.revisions || []);
        }
      } else {
        const modMap: Record<string, string> = {
          user_details: "User Details",
          knowledge_base: "Knowledge Base",
          role_management: "Role Management",
        };
        const res = await fetch(
          `${base}/api/admin/audit-logs?module=${encodeURIComponent(modMap[tab])}&limit=200`,
          { headers }
        );
        const data = await res.json();
        if (!res.ok) {
          setNotice(data.detail || "Could not load activity logs.");
          setAuditLogs([]);
        } else {
          setAuditLogs(data.logs || []);
        }
      }
    } catch {
      setNotice("Backend server se connection nahi ho saka.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(activeTab);
    setPage(1);
    setSearch("");
    setStatusFilter("all");
  }, [activeTab, loadData]);

  const filteredLogin = useMemo(() => {
    const q = search.trim().toLowerCase();
    return loginLogs.filter((l) => {
      if (q) {
        const hay = `${l.email || ""} ${l.user_id || ""} ${l.id || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== "all" && (l.login_status || "").toLowerCase() !== statusFilter) {
        return false;
      }
      if (fromDate && new Date(l.login_at) < new Date(`${fromDate}T00:00:00`)) return false;
      if (toDate && new Date(l.login_at) > new Date(`${toDate}T23:59:59`)) return false;
      return true;
    });
  }, [loginLogs, search, statusFilter, fromDate, toDate]);

  const filteredAudit = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (q) {
        const hay = `${l.action || ""} ${l.user_email || ""} ${l.record_id || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (fromDate && new Date(l.created_at) < new Date(`${fromDate}T00:00:00`)) return false;
      if (toDate && new Date(l.created_at) > new Date(`${toDate}T23:59:59`)) return false;
      return true;
    });
  }, [auditLogs, search, fromDate, toDate]);

  const filteredRevisions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return revisions.filter((r) => {
      if (q) {
        const hay = `${r.revision_number || ""} ${r.module || ""} ${r.action || ""} ${r.modified_by || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (fromDate && new Date(r.created_at) < new Date(`${fromDate}T00:00:00`)) return false;
      if (toDate && new Date(r.created_at) > new Date(`${toDate}T23:59:59`)) return false;
      return true;
    });
  }, [revisions, search, fromDate, toDate]);

  const activeListLength =
    activeTab === "login"
      ? filteredLogin.length
      : activeTab === "revisions"
      ? filteredRevisions.length
      : filteredAudit.length;
  const totalPages = Math.max(1, Math.ceil(activeListLength / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIdx = (currentPage - 1) * PAGE_SIZE;

  const exportCsv = async () => {
    const headers = await authHeaders();
    const params = new URLSearchParams();
    if (search.trim()) params.set("email", search.trim());
    if (statusFilter !== "all") params.set("login_status", statusFilter);
    if (fromDate) params.set("from_date", fromDate);
    if (toDate) params.set("to_date", toDate);
    const qs = params.toString() ? `?${params.toString()}` : "";
    const res = await fetch(`${getApiBase()}/api/admin/login-logs/export${qs}`, { headers });
    if (!res.ok) {
      setNotice("Only authorized administrators can export CSV.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `login_logs_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const askAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuestion.trim()) return;
    setAiBusy(true);
    setAiAnswer("");
    try {
      const headers = await authHeaders();
      const res = await fetch(`${getApiBase()}/api/admin/login-logs/ai-analyze`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          question: aiQuestion.trim(),
          email_filter: search.trim() || undefined,
          status_filter: statusFilter !== "all" ? statusFilter : undefined,
        }),
      });
      const data = await res.json();
      setAiAnswer(data.answer || data.detail || "No analysis generated.");
    } catch {
      setAiAnswer("Could not connect to AI analysis endpoint.");
    } finally {
      setAiBusy(false);
    }
  };

  const handleRestore = async (rev: RevisionRow) => {
    if (!confirm(`Restore previous state from ${rev.revision_number}? A new revision will be recorded.`)) {
      return;
    }
    setRestoring(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${getApiBase()}/api/admin/revisions/${rev.id}/restore`, {
        method: "POST",
        headers,
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.detail || "Could not restore revision.");
      } else {
        setNotice(`Restored previous values from ${rev.revision_number}.`);
        setSelectedRev(null);
        loadData("revisions");
      }
    } finally {
      setRestoring(false);
    }
  };

  const formatDateTime = (iso?: string) => {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  const getDiffKeys = (
    oldObj?: Record<string, unknown> | null,
    newObj?: Record<string, unknown> | null
  ) => {
    const keys = new Set([...Object.keys(oldObj || {}), ...Object.keys(newObj || {})]);
    return Array.from(keys);
  };

  return (
    <ProtectedRoute>
      <div className="mx-auto max-w-6xl px-3 sm:px-5 py-5 sm:py-8 space-y-5">
        {/* 1. Header Card */}
        <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-2xl border border-slate-200/80 bg-white px-6 py-5 shadow-sm">
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-400 via-indigo-500 to-indigo-600"
          />
          <div className="flex items-center gap-4">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0b0e28] text-[#d7bc92] shadow-sm">
              <FileText size={20} />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">Logs Management</h1>
              <p className="text-xs text-slate-500">
                Audit trail of logins, user changes, knowledge base activity, roles, and revision history.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadData(activeTab)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={14} /> Refresh
            </button>
            {activeTab === "login" && (
              <>
                <button
                  type="button"
                  onClick={() => setShowAi((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Sparkles size={14} /> Analyze Logs with AI
                </button>
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
                >
                  <Download size={14} /> Export CSV
                </button>
              </>
            )}
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-2">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                activeTab === id
                  ? "bg-[#0b0e28] text-white shadow-sm"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>

        {showAi && activeTab === "login" && (
          <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm space-y-3">
            <form onSubmit={askAi} className="flex flex-wrap gap-2.5">
              <input
                type="text"
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="Ask AI about login logs (e.g., How many failed logins occurred today?)"
                className="flex-1 min-w-[220px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={aiBusy || !aiQuestion.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {aiBusy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                {aiBusy ? "Analyzing..." : "Ask AI"}
              </button>
            </form>
            {aiAnswer && (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3.5 text-xs text-slate-800 whitespace-pre-wrap">
                {aiAnswer}
              </div>
            )}
          </div>
        )}

        {notice && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
            {notice}
          </div>
        )}

        {/* Filter Card */}
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  activeTab === "login"
                    ? "Search by Email, User ID..."
                    : activeTab === "revisions"
                    ? "Search by RV-01, module, action..."
                    : "Search by action, user email..."
                }
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {activeTab === "login" && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Login Statuses</option>
                <option value="success">Success</option>
                <option value="failed">Failed</option>
                <option value="pending">Pending</option>
              </select>
            )}

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Total matching records: <span className="font-semibold text-slate-900">{activeListLength}</span>
          </p>
        </div>

        {/* Table Card */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 className="animate-spin" size={18} /> Loading records...
            </div>
          ) : (
            <>
              {activeTab === "login" && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-4">ID / User ID</th>
                        <th className="px-4 py-4">User Email</th>
                        <th className="px-4 py-4">Login Time</th>
                        <th className="px-4 py-4">Logout Time</th>
                        <th className="px-4 py-4">Provider</th>
                        <th className="px-4 py-4">Login Status</th>
                        <th className="px-4 py-4">2FA Status</th>
                        <th className="px-4 py-4">Client &amp; IP</th>
                        <th className="px-5 py-4">Failure Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredLogin.slice(startIdx, startIdx + PAGE_SIZE).map((l) => {
                        const statusLower = (l.login_status || "").toLowerCase();
                        const isSuccess = statusLower === "success";
                        const isFailed = statusLower === "failed";
                        const tfa = (l.two_factor_status || "Pending").toLowerCase();
                        const isVerified = tfa === "verified" || tfa === "enabled";
                        return (
                          <tr key={l.id} className="hover:bg-slate-50/60">
                            <td className="px-5 py-4">
                              <p className="font-mono text-[11px] font-semibold text-slate-800">
                                {(l.id || "").slice(0, 7)}…
                              </p>
                              <p className="font-mono text-[10px] text-slate-400">
                                {(l.user_id || "—").slice(0, 8)}…
                              </p>
                            </td>
                            <td className="px-4 py-4 font-semibold text-slate-900">{l.email}</td>
                            <td className="px-4 py-4 text-slate-600">{formatDateTime(l.login_at)}</td>
                            <td className="px-4 py-4 text-slate-600">
                              {l.logout_at ? (
                                formatDateTime(l.logout_at)
                              ) : (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  Active
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-4">
                              <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                                {(l.authentication_method || "EMAIL").toUpperCase()}
                              </span>
                            </td>
                            <td className="px-4 py-4">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                  isSuccess
                                    ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                                    : isFailed
                                    ? "border border-red-200 bg-red-50 text-red-700"
                                    : "border border-amber-200 bg-amber-50 text-amber-700"
                                }`}
                              >
                                {isSuccess ? <CheckCircle2 size={12} /> : isFailed ? <XCircle size={12} /> : null}
                                {isSuccess ? "Success" : isFailed ? "Failed" : l.login_status || "Pending"}
                              </span>
                            </td>
                            <td className="px-4 py-4">
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                  isVerified ? "text-emerald-700" : "text-slate-500"
                                }`}
                              >
                                <ShieldCheck size={13} />
                                {isVerified ? "Verified" : l.two_factor_status || "Pending"}
                              </span>
                            </td>
                            <td className="px-4 py-4">
                              <p className="text-slate-700">
                                {l.browser || "Browser"} • {l.operating_system || l.device || "Desktop"}
                              </p>
                              <p className="font-mono text-[10px] text-slate-400">{l.ip_address || "—"}</p>
                            </td>
                            <td className="px-5 py-4 text-slate-400">
                              {l.failure_reason ? <span className="text-red-600">{l.failure_reason}</span> : "—"}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredLogin.length === 0 && (
                        <tr>
                          <td colSpan={9} className="px-5 py-10 text-center text-xs text-slate-500">
                            No login logs found matching your filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {(activeTab === "user_details" ||
                activeTab === "knowledge_base" ||
                activeTab === "role_management") && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-4">Action</th>
                        <th className="px-4 py-4">Module</th>
                        <th className="px-4 py-4">Performed By</th>
                        <th className="px-4 py-4">Record ID</th>
                        <th className="px-5 py-4">Date &amp; Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAudit.slice(startIdx, startIdx + PAGE_SIZE).map((l) => (
                        <tr key={l.id} className="hover:bg-slate-50/60">
                          <td className="px-5 py-4 font-semibold text-slate-900">{l.action}</td>
                          <td className="px-4 py-4 text-slate-600">{l.module}</td>
                          <td className="px-4 py-4 text-slate-700">{l.user_email || l.performed_by || "—"}</td>
                          <td className="px-4 py-4 font-mono text-[10px] text-slate-500">
                            {l.record_id ? `${l.record_id.slice(0, 8)}…` : "—"}
                          </td>
                          <td className="px-5 py-4 text-slate-500">{formatDateTime(l.created_at)}</td>
                        </tr>
                      ))}
                      {filteredAudit.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-5 py-10 text-center text-xs text-slate-500">
                            No activity logs found for this module yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {activeTab === "revisions" && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-4">Revision</th>
                        <th className="px-4 py-4">Module</th>
                        <th className="px-4 py-4">Action</th>
                        <th className="px-4 py-4">Modified By</th>
                        <th className="px-4 py-4">Date &amp; Time</th>
                        <th className="px-5 py-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRevisions.slice(startIdx, startIdx + PAGE_SIZE).map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/60">
                          <td className="px-5 py-4">
                            <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700">
                              {r.revision_number}
                            </span>
                          </td>
                          <td className="px-4 py-4 text-slate-700">{r.module}</td>
                          <td className="px-4 py-4 font-semibold text-slate-900">{r.action}</td>
                          <td className="px-4 py-4 text-slate-600">{r.modified_by}</td>
                          <td className="px-4 py-4 text-slate-500">{formatDateTime(r.created_at)}</td>
                          <td className="px-5 py-4 text-right space-x-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setModalMode("view");
                                setSelectedRev(r);
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setModalMode("compare");
                                setSelectedRev(r);
                              }}
                              className="rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                            >
                              Compare
                            </button>
                          </td>
                        </tr>
                      ))}
                      {filteredRevisions.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-500">
                            No revisions recorded yet. Changes to users, roles, or documents appear here automatically.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Pagination Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-xs text-slate-500">
                <span>
                  Showing Page <strong className="text-slate-800">{currentPage}</strong> of{" "}
                  <strong className="text-slate-800">{totalPages}</strong> ({activeListLength} total events)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <ChevronLeft size={13} /> Previous
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Next <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* View / Diff Viewer Modal */}
        {selectedRev && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-2xl">
              <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {modalMode === "view" ? "Revision Details" : "Diff Viewer"} — {selectedRev.revision_number} ({selectedRev.module})
                  </h2>
                  <p className="text-xs text-slate-500">
                    {selectedRev.action} by {selectedRev.modified_by} on {formatDateTime(selectedRev.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRev(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X size={18} />
                </button>
              </div>

              {modalMode === "view" ? (
                <div className="mt-4 max-h-[55vh] overflow-y-auto space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400">Record ID</span>
                      <p className="font-mono font-semibold text-slate-800 break-all">{selectedRev.record_id}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400">Description</span>
                      <p className="font-medium text-slate-800">{selectedRev.change_description || selectedRev.action}</p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Applied Snapshot</p>
                    <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-3 font-mono text-[11px] text-slate-800">
                      {JSON.stringify(selectedRev.new_snapshot || {}, null, 2)}
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="mt-4 max-h-[55vh] overflow-y-auto space-y-2">
                  <div className="hidden sm:grid grid-cols-3 gap-2 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <span>Field</span>
                    <span className="text-red-700">Previous Version</span>
                    <span className="text-emerald-700">New Version</span>
                  </div>
                  {getDiffKeys(selectedRev.previous_snapshot, selectedRev.new_snapshot).map((key) => {
                    const oldVal = selectedRev.previous_snapshot?.[key];
                    const newVal = selectedRev.new_snapshot?.[key];
                    const changed = JSON.stringify(oldVal) !== JSON.stringify(newVal);
                    return (
                      <div
                        key={key}
                        className={`grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl border p-3 text-xs ${
                          changed ? "border-amber-200 bg-amber-50/40" : "border-slate-100 bg-slate-50/50"
                        }`}
                      >
                        <span className="font-mono font-semibold text-slate-800">{key}</span>
                        <span className={changed ? "rounded bg-red-50 px-2 py-0.5 text-red-800 break-all" : "text-slate-600 break-all"}>
                          {oldVal !== undefined ? String(oldVal) : "—"}
                        </span>
                        <span className={changed ? "rounded bg-emerald-50 px-2 py-0.5 text-emerald-800 break-all" : "text-slate-600 break-all"}>
                          {newVal !== undefined ? String(newVal) : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setSelectedRev(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                {modalMode === "compare" && selectedRev.module === "User Details" && (
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => handleRestore(selectedRev)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    {restoring ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                    Restore Previous Version
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </ProtectedRoute>
  );
}
