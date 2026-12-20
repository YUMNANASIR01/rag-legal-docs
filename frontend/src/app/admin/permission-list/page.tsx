"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { getApiBase } from "@/lib/api";
import { supabase } from "@/lib/supabase/client";
import ProtectedRoute from "@/components/ProtectedRoute";

interface ModuleRow {
  id: string;
  name: string;
  module_key: string;
  description: string;
  is_active: boolean;
}

export default function PermissionListPage() {
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [notice, setNotice] = useState("");

  const authHeaders = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return {
      "Content-Type": "application/json",
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    };
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${getApiBase()}/api/admin/modules`, { headers });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.detail || "Failed to load modules from backend.");
        setModules([]);
      } else {
        setModules(data.modules || []);
      }
    } catch {
      setNotice("Could not load modules from backend.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const registerFeature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const headers = await authHeaders();
    const res = await fetch(`${getApiBase()}/api/admin/modules`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: newName.trim(), description: newDesc.trim(), is_active: true }),
    });
    if (res.ok) {
      setNewName("");
      setNewDesc("");
      setShowAdd(false);
      setNotice(`Module "${newName.trim()}" registered and enabled.`);
      window.dispatchEvent(new CustomEvent("modules-updated"));
      load();
    } else {
      const err = await res.json();
      setNotice(err.detail || "Failed to register module.");
    }
  };

  const setModuleStatus = async (m: ModuleRow, enable: boolean) => {
    if (m.is_active === enable) return;
    const headers = await authHeaders();
    const res = await fetch(`${getApiBase()}/api/admin/modules/${m.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ is_active: enable }),
    });
    if (res.ok) {
      setModules((prev) =>
        prev.map((row) => (row.id === m.id ? { ...row, is_active: enable } : row))
      );
      setNotice(`Module "${m.name}" is now globally ${enable ? "Active" : "Disabled"}.`);
      window.dispatchEvent(new CustomEvent("modules-updated"));
    } else {
      const err = await res.json();
      setNotice(err.detail || "Only Super Admin can update modules.");
    }
  };

  return (
    <ProtectedRoute>
      <div className="mx-auto max-w-6xl px-3 sm:px-5 py-5 sm:py-8 space-y-5">
        {/* Header Card */}
        <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-2xl border border-slate-200/80 bg-white px-6 py-5 shadow-sm">
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-400 via-indigo-500 to-indigo-600"
          />
          <div className="flex items-center gap-4">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0b0e28] text-[#d7bc92] shadow-sm">
              <svg
                width="20"
                height="14"
                viewBox="0 0 20 14"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M1 1.5H19M4.5 7H15.5M7.5 12.5H12.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Permission List
              </h1>
              <p className="text-xs text-slate-500">
                Control which application modules and features are enabled or disabled globally.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={14} /> Refresh
            </button>
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shadow-sm"
            >
              <Plus size={14} /> Register Feature
            </button>
          </div>
        </div>

        {showAdd && (
          <form
            onSubmit={registerFeature}
            className="flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <input
              className="field max-w-xs"
              placeholder="Module Name (e.g. AI Chatbot)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
            />
            <input
              className="field flex-1"
              placeholder="Description"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
            <button type="submit" className="btn-primary">
              Save
            </button>
          </form>
        )}

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            {notice}
          </div>
        )}

        {/* Table / Mobile Cards */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 className="animate-spin" size={18} /> Loading modules...
            </div>
          ) : (
            <>
              {/* Mobile Card View (< md) */}
              <div className="divide-y divide-slate-100 md:hidden">
                {modules
                  .filter((m) =>
                    [
                      "user_details",
                      "knowledge_base",
                      "role_management",
                      "permission_matrix",
                      "audit_logs",
                      "login_logs",
                    ].includes(m.module_key)
                  )
                  .map((m) => (
                    <div key={m.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{m.name}</p>
                          <p className="font-mono text-[11px] text-slate-400">({m.module_key})</p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            m.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${m.is_active ? "bg-emerald-500" : "bg-slate-400"}`} />
                          {m.is_active ? "Active" : "Disabled"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">{m.description || "-"}</p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setModuleStatus(m, true)}
                          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-semibold ${
                            m.is_active
                              ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                              : "border-slate-200 text-slate-600"
                          }`}
                        >
                          <Check size={14} /> Enable
                        </button>
                        <button
                          type="button"
                          onClick={() => setModuleStatus(m, false)}
                          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-semibold ${
                            !m.is_active
                              ? "border-red-400 bg-red-50 text-red-700"
                              : "border-slate-200 text-slate-600"
                          }`}
                        >
                          <X size={14} /> Disable
                        </button>
                      </div>
                    </div>
                  ))}
              </div>

              {/* Desktop / Tablet Table View (>= md) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-4">Module Name</th>
                  <th className="px-6 py-4">Description</th>
                  <th className="px-6 py-4">Global Status</th>
                  <th className="px-6 py-4 text-center">Enable</th>
                  <th className="px-6 py-4 text-center">Disable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {modules
                  .filter((m) =>
                    [
                      "user_details",
                      "knowledge_base",
                      "role_management",
                      "permission_matrix",
                      "audit_logs",
                      "login_logs",
                    ].includes(m.module_key)
                  )
                  .map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/60">
                    <td className="px-6 py-4">
                      <span className="font-semibold text-slate-900">{m.name}</span>{" "}
                      <span className="font-mono text-xs text-slate-400">({m.module_key})</span>
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-500">{m.description || "-"}</td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${m.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                          }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${m.is_active ? "bg-emerald-500" : "bg-slate-400"
                            }`}
                        />
                        {m.is_active ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <button
                        type="button"
                        onClick={() => setModuleStatus(m, true)}
                        aria-label={`Enable ${m.name}`}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${m.is_active
                            ? "border-emerald-500 bg-emerald-50 text-emerald-600"
                            : "border-slate-200 text-slate-400 hover:border-emerald-400 hover:text-emerald-600"
                          }`}
                      >
                        <Check size={15} />
                      </button>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <button
                        type="button"
                        onClick={() => setModuleStatus(m, false)}
                        aria-label={`Disable ${m.name}`}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${!m.is_active
                            ? "border-red-400 bg-red-50 text-red-600"
                            : "border-slate-200 text-slate-400 hover:border-red-400 hover:text-red-600"
                          }`}
                      >
                        <X size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
                {modules.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-xs text-slate-500">
                      No modules found in Supabase. Run <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">001_rbac_2fa_logs.sql</code> in Supabase SQL Editor or click <strong>+ Register Feature</strong>.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
              </div>
            </>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
