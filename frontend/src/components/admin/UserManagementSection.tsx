"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Users,
  Shield,
  UserCheck,
  Calendar,
  Mail,
  Copy,
  Check,
  RefreshCw,
  Loader2,
  Trash2,
  Sparkles,
  AlertTriangle,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase/client";
import type { UserManagementRecord, Role } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface UserManagementSectionProps {
  currentUserId: string;
  isSuperAdmin: boolean;
  showToast: (type: "success" | "error", message: string) => void;
  onRoleChanged?: () => void;
}

function formatDate(iso?: string | null) {
  if (!iso) return "Not available";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

export default function UserManagementSection({
  currentUserId,
  isSuperAdmin,
  showToast,
  onRoleChanged,
}: UserManagementSectionProps) {
  const [users, setUsers] = useState<UserManagementRecord[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Assign Role Modal
  const [targetUser, setTargetUser] = useState<UserManagementRecord | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [assigningLoading, setAssigningLoading] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  const fetchUsersAndRoles = useCallback(async () => {
    try {
      setLoading(true);
      const [uList, rList] = await Promise.all([
        api.listUsers(),
        api.getRoles(),
      ]);

      // Enrich users with live Supabase profiles and role relations
      try {
        const { data: profs } = await (supabase.from("profiles") as any)
          .select("id, full_name, email, role_id, created_at, updated_at, roles(id, role_name, is_active)");

        if (profs && profs.length > 0) {
          const pMap = new Map<string, any>(profs.map((p: any) => [p.id, p]));
          const enriched = uList.map((u) => {
            const p: any = pMap.get(u.id);
            if (p) {
              return {
                ...u,
                role_id: p.role_id || p.roles?.id || u.role_id,
                role_name: p.roles?.role_name || u.role_name,
              };
            }
            return u;
          });
          setUsers(enriched);
        } else {
          setUsers(uList);
        }
      } catch {
        setUsers(uList);
      }

      // Active roles only for assignment
      setRoles((rList as Role[]).filter((r) => r.is_active));
    } catch (err: any) {
      showToast("error", err?.message || "Failed to load authenticated users.");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchUsersAndRoles();
  }, [fetchUsersAndRoles]);

  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Open Assign Role Modal
  const handleOpenAssignModal = (u: UserManagementRecord) => {
    setTargetUser(u);
    setAssignError(null);
    const existing = roles.find((r) => r.role_name.toLowerCase() === u.role_name.toLowerCase());
    setSelectedRoleId(existing ? existing.id : (roles[0]?.id || ""));
  };

  // Assign Role submit
  const handleAssignRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUser || !selectedRoleId) return;
    setAssignError(null);

    const targetRole = roles.find((r) => r.id === selectedRoleId);
    if (!targetRole) return;

    // Protection: Prevent demoting last Super Admin
    if (
      targetUser.role_name.toLowerCase() === "super_admin" &&
      targetRole.role_name.toLowerCase() !== "super_admin"
    ) {
      const superAdmins = users.filter((u) => u.role_name.toLowerCase() === "super_admin");
      if (superAdmins.length <= 1) {
        setAssignError("Cannot demote the only remaining Super Admin account.");
        return;
      }
    }

    try {
      setAssigningLoading(true);

      // 1. Resolve exact role ID in Supabase by matching role_name
      let supaRoleId: string = targetRole.id;
      try {
        const { data: supaRole } = await (supabase.from("roles") as any)
          .select("id")
          .ilike("role_name", targetRole.role_name)
          .maybeSingle();

        if (supaRole?.id) {
          supaRoleId = supaRole.id;
        }
      } catch (err) {
        console.warn("Could not query Supabase role ID:", err);
      }

      // 2. Direct sync with Supabase profiles table (Updates role_id in cloud DB)
      try {
        const { error: supaErr } = await (supabase.from("profiles") as any)
          .update({
            role_id: supaRoleId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", targetUser.id);

        if (supaErr) {
          console.warn("Supabase profiles update notice:", supaErr);
        }
      } catch (supaErr) {
        console.warn("Notice syncing role to Supabase directly:", supaErr);
      }

      // 3. Sync with FastAPI Backend & local SQLite store
      await api.assignUserRole(targetUser.id, targetRole.role_name);

      showToast("success", `Role '${targetRole.role_name}' assigned to ${targetUser.full_name}.`);
      setTargetUser(null);
      await fetchUsersAndRoles();
      onRoleChanged?.();
    } catch (err: any) {
      setAssignError(err?.message || "Failed to assign role.");
    } finally {
      setAssigningLoading(false);
    }
  };

  // Sync and clean deleted users
  const handleSyncCleanup = async () => {
    if (!isSuperAdmin) return;
    try {
      setSyncing(true);
      const res = await api.syncUsers();
      showToast(
        "success",
        `User sync complete. Protected users: ${res.active_users_protected?.length ?? 0}, Purged KB records: ${res.cleaned_kbs_count ?? 0}`
      );
      await fetchUsersAndRoles();
    } catch (err: any) {
      showToast("error", err?.message || "Failed to sync users.");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header and Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pak-100 text-pak-900 border border-pak-200">
            <Users size={18} />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-ink">
              System Registered Users
            </h3>
            <p className="text-xs text-muted">
              Live Supabase authenticated users, profiles, and their assigned roles
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchUsersAndRoles}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-ink transition-all shadow-sm"
            title="Refresh Users"
          >
            <RefreshCw size={13} className={cn(loading && "animate-spin text-indigo-600")} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={handleSyncCleanup}
              disabled={syncing}
              className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 shadow-sm transition-all"
              title="Clean deleted user records from SQLite and Qdrant"
            >
              <Sparkles size={13} className={cn("text-indigo-600", syncing && "animate-spin")} />
              <span>{syncing ? "Syncing..." : "Sync & Clean Deleted Users"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Users Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-muted border-b border-slate-200/80">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Assigned Role</th>
              <th className="px-4 py-3 hidden md:table-cell">User ID (Supabase UID)</th>
              <th className="px-4 py-3 hidden lg:table-cell">Registered</th>
              {isSuperAdmin && <th className="px-4 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  <div className="flex items-center justify-center gap-2">
                    <Loader2 size={16} className="animate-spin text-indigo-600" />
                    <span>Loading authenticated users from Supabase...</span>
                  </div>
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  No active users found.
                </td>
              </tr>
            ) : (
              users.map((u) => {
                const isSelf = u.id === currentUserId;
                const isSuper = u.role_name === "super_admin";

                return (
                  <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                    {/* User Name & Email */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-pak-900 text-white font-bold text-xs uppercase shadow-sm">
                          {u.full_name.charAt(0) || "U"}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 font-semibold text-ink">
                            <span>{u.full_name}</span>
                            {isSelf && (
                              <span className="rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.2 text-[9px] font-bold text-indigo-700">
                                You
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 text-[11px] text-muted">
                            <Mail size={11} className="text-slate-400 shrink-0" />
                            <span className="truncate max-w-[180px]">{u.email}</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Assigned Role */}
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border",
                          isSuper
                            ? "bg-purple-100 text-purple-800 border-purple-200"
                            : u.role_name === "admin"
                            ? "bg-indigo-100 text-indigo-800 border-indigo-200"
                            : "bg-slate-100 text-slate-700 border-slate-200"
                        )}
                      >
                        <Shield
                          size={11}
                          className={cn(
                            isSuper
                              ? "text-purple-600"
                              : u.role_name === "admin"
                              ? "text-indigo-600"
                              : "text-slate-500"
                          )}
                        />
                        <span className="font-mono">{u.role_name}</span>
                      </span>
                    </td>

                    {/* UID */}
                    <td className="px-4 py-3 hidden md:table-cell">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-slate-600 truncate max-w-[170px]" title={u.id}>
                          {u.id}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyId(u.id)}
                          className="rounded p-1 text-muted hover:bg-slate-100 hover:text-ink transition-colors"
                          title="Copy UID"
                        >
                          {copiedId === u.id ? (
                            <Check size={11} className="text-emerald-600" />
                          ) : (
                            <Copy size={11} />
                          )}
                        </button>
                      </div>
                    </td>

                    {/* Registered Date */}
                    <td className="px-4 py-3 text-muted hidden lg:table-cell">
                      {formatDate(u.created_at)}
                    </td>

                    {/* Actions */}
                    {isSuperAdmin && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenAssignModal(u)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-ink shadow-sm transition-all"
                        >
                          <Shield size={12} className="text-indigo-600" />
                          <span>Change Role</span>
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ==================================================================== */}
      {/* CHANGE ROLE MODAL (Clean Light Legal Theme)                         */}
      {/* ==================================================================== */}
      {targetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm animate-rise">
          <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-lift text-ink">
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
              <div className="flex items-center gap-2">
                <Shield size={18} className="text-indigo-600" />
                <h3 className="font-display text-base font-bold text-ink">
                  Assign Role to {targetUser.full_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTargetUser(null)}
                className="rounded-lg p-1 text-muted hover:bg-slate-100 hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            {assignError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700 flex items-start gap-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5 text-rose-600" />
                <span>{assignError}</span>
              </div>
            )}

            <form onSubmit={handleAssignRole} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">User Email</label>
                <input
                  type="text"
                  value={targetUser.email}
                  disabled
                  className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs text-muted"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Select Role <span className="text-rose-600">*</span>
                </label>
                <select
                  value={selectedRoleId}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-ink focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 font-mono"
                  required
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.role_name} {r.role_name === "super_admin" ? "(Universal Access)" : ""}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-muted">
                  Role assignments determine which modules and operations the user can perform.
                </p>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-200/80 pt-3.5">
                <button
                  type="button"
                  onClick={() => setTargetUser(null)}
                  disabled={assigningLoading}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assigningLoading || !selectedRoleId}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pak-700 via-pak-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-file hover:brightness-105 active:scale-[0.99]"
                >
                  {assigningLoading && <Loader2 size={13} className="animate-spin" />}
                  <span>Save Role Assignment</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
