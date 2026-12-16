"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Shield,
  Plus,
  Edit3,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  Lock,
  RefreshCw,
  Sliders,
  Sparkles,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { Role } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface RoleManagementScreenProps {
  showToast: (type: "success" | "error", message: string) => void;
  canInsert: boolean;
  canEdit: boolean;
  canDelete: boolean;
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

export default function RoleManagementScreen({
  showToast,
  canInsert,
  canEdit,
  canDelete,
}: RoleManagementScreenProps) {
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);

  // Add Role Modal
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addName, setAddName] = useState("");
  const [addDesc, setAddDesc] = useState("");
  const [addActive, setAddActive] = useState(true);
  const [addingLoading, setAddingLoading] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Edit Role Modal
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editActive, setEditActive] = useState(true);
  const [editingLoading, setEditingLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete Role Modal
  const [deletingRole, setDeletingRole] = useState<Role | null>(null);
  const [deletingLoading, setDeletingLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const fetchRoles = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getRoles();
      setRoles(data as Role[]);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to fetch roles.");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

  // Handle Add Role
  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    const cleanName = addName.trim().toLowerCase();
    if (!cleanName) {
      setAddError("Role name is required.");
      return;
    }

    if (roles.some((r) => r.role_name.toLowerCase() === cleanName)) {
      setAddError(`Role '${cleanName}' already exists. Please choose a unique name.`);
      return;
    }

    try {
      setAddingLoading(true);
      await api.createRole({
        role_name: cleanName,
        description: addDesc.trim(),
        is_active: addActive,
      });

      showToast("success", `Role '${cleanName}' created successfully.`);
      setIsAddOpen(false);
      setAddName("");
      setAddDesc("");
      setAddActive(true);
      await fetchRoles();
    } catch (err: any) {
      setAddError(err?.message || "Failed to create role.");
    } finally {
      setAddingLoading(false);
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (r: Role) => {
    setEditingRole(r);
    setEditName(r.role_name);
    setEditDesc(r.description || "");
    setEditActive(r.is_active);
    setEditError(null);
  };

  // Handle Update Role
  const handleUpdateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole) return;
    setEditError(null);

    const isSystem = ["super_admin", "admin", "user"].includes(editingRole.role_name);
    const cleanName = isSystem ? editingRole.role_name : editName.trim().toLowerCase();

    if (!cleanName) {
      setEditError("Role name cannot be empty.");
      return;
    }

    try {
      setEditingLoading(true);
      await api.updateRole(editingRole.id, {
        role_name: cleanName,
        description: editDesc.trim(),
        is_active: editActive,
      });

      showToast("success", `Role '${cleanName}' updated successfully.`);
      setEditingRole(null);
      await fetchRoles();
    } catch (err: any) {
      setEditError(err?.message || "Failed to update role.");
    } finally {
      setEditingLoading(false);
    }
  };

  // Handle Delete Role
  const handleDeleteRole = async () => {
    if (!deletingRole) return;
    setDeleteError(null);

    try {
      setDeletingLoading(true);
      await api.deleteRole(deletingRole.id);
      showToast("success", `Role '${deletingRole.role_name}' deleted successfully.`);
      setDeletingRole(null);
      await fetchRoles();
    } catch (err: any) {
      setDeleteError(err?.message || "Failed to delete role.");
    } finally {
      setDeletingLoading(false);
    }
  };

  return (
    <div className="space-y-4 animate-rise">
      {/* Universal Legal Pleading Card Theme */}
      <div className="pleading !p-5 sm:!p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-pak-700 via-pak-600 to-indigo-600 text-white shadow-sm">
              <Sliders size={20} />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-ink tracking-wide leading-tight">
                Role Management
              </h2>
              <p className="text-xs text-muted">
                Create, configure, and maintain system and custom database access roles
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchRoles}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-ink transition-all shadow-sm"
              title="Refresh Roles"
            >
              <RefreshCw size={13} className={cn(loading && "animate-spin text-indigo-600")} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            {canInsert && (
              <button
                type="button"
                onClick={() => {
                  setIsAddOpen(true);
                  setAddError(null);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pak-700 via-pak-600 to-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-file hover:brightness-105 active:scale-[0.99] transition-all"
              >
                <Plus size={14} />
                <span>Add Role</span>
              </button>
            )}
          </div>
        </div>

        {/* Roles Table */}
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-muted border-b border-slate-200/80">
              <tr>
                <th className="px-4 py-3">Role Name</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 hidden md:table-cell">Created At</th>
                <th className="px-4 py-3 hidden md:table-cell">Updated At</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 size={16} className="animate-spin text-indigo-600" />
                      <span>Loading roles from database...</span>
                    </div>
                  </td>
                </tr>
              ) : roles.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted">
                    No roles found in database.
                  </td>
                </tr>
              ) : (
                roles.map((r) => {
                  const isSystem = ["super_admin", "admin", "user"].includes(r.role_name);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Shield size={14} className={isSystem ? "text-purple-600" : "text-indigo-600"} />
                          <span className="font-semibold text-ink font-mono">{r.role_name}</span>
                          {isSystem && (
                            <span className="rounded-md bg-purple-100 border border-purple-200 px-1.5 py-0.2 text-[9px] font-bold text-purple-800 uppercase">
                              System
                            </span>
                          )}
                        </div>
                        {r.description && (
                          <p className="mt-0.5 text-[11px] text-muted line-clamp-1">{r.description}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {r.is_active ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-600">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                            Inactive
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted hidden md:table-cell">
                        {formatDate(r.created_at)}
                      </td>
                      <td className="px-4 py-3 text-muted hidden md:table-cell">
                        {formatDate(r.updated_at || r.created_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(r)}
                              className="rounded-lg p-1.5 text-muted hover:bg-slate-100 hover:text-ink transition-colors"
                              title="Edit Role"
                            >
                              <Edit3 size={13} />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeletingRole(r);
                                setDeleteError(null);
                              }}
                              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                              title={`Delete Role: ${r.role_name}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* ADD ROLE MODAL (Clean Light Legal Theme)                             */}
      {/* ==================================================================== */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm animate-rise">
          <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-lift text-ink">
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
              <div className="flex items-center gap-2">
                <Shield size={18} className="text-indigo-600" />
                <h3 className="font-display text-base font-bold text-ink">Add New Role</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="rounded-lg p-1 text-muted hover:bg-slate-100 hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            {addError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700 flex items-start gap-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5 text-rose-600" />
                <span>{addError}</span>
              </div>
            )}

            <form onSubmit={handleCreateRole} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Role Name <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="e.g. legal_auditor, paralegal..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-ink placeholder:text-muted/60 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 font-mono"
                  required
                />
                <p className="mt-1 text-[11px] text-muted">
                  Must be unique. Automatically receives all 4 module permissions set to false.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Description
                </label>
                <textarea
                  value={addDesc}
                  onChange={(e) => setAddDesc(e.target.value)}
                  placeholder="Describe this role's purpose and scope..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-ink placeholder:text-muted/60 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 h-20 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">Status</label>
                <div className="flex items-center gap-4 text-xs font-medium text-slate-700">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="addActive"
                      checked={addActive === true}
                      onChange={() => setAddActive(true)}
                      className="accent-indigo-600"
                    />
                    <span>Active</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="addActive"
                      checked={addActive === false}
                      onChange={() => setAddActive(false)}
                      className="accent-indigo-600"
                    />
                    <span>Inactive</span>
                  </label>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-200/80 pt-3.5">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  disabled={addingLoading}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingLoading || !addName.trim()}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pak-700 via-pak-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-file hover:brightness-105 active:scale-[0.99]"
                >
                  {addingLoading && <Loader2 size={13} className="animate-spin" />}
                  <span>Create Role</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* EDIT ROLE MODAL (Clean Light Legal Theme)                            */}
      {/* ==================================================================== */}
      {editingRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm animate-rise">
          <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-lift text-ink">
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
              <div className="flex items-center gap-2">
                <Edit3 size={18} className="text-indigo-600" />
                <h3 className="font-display text-base font-bold text-ink">
                  Edit Role: {editingRole.role_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingRole(null)}
                className="rounded-lg p-1 text-muted hover:bg-slate-100 hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            {editError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700 flex items-start gap-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5 text-rose-600" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleUpdateRole} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">Role Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  disabled={editingRole.role_name === "super_admin"}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-ink disabled:bg-slate-100 disabled:text-muted font-mono"
                  required
                />
                {editingRole.role_name === "super_admin" && (
                  <p className="mt-1 text-[11px] text-muted">
                    Root super_admin role name is immutable. Description and status can be edited.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">Description</label>
                <textarea
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-ink placeholder:text-muted/60 h-20 resize-none focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">Status</label>
                <div className="flex items-center gap-4 text-xs font-medium text-slate-700">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="editActive"
                      checked={editActive === true}
                      onChange={() => setEditActive(true)}
                      className="accent-indigo-600"
                    />
                    <span>Active</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="editActive"
                      checked={editActive === false}
                      onChange={() => setEditActive(false)}
                      disabled={editingRole.role_name === "super_admin"}
                      className="accent-indigo-600"
                    />
                    <span>Inactive</span>
                  </label>
                </div>
                {editingRole.role_name === "super_admin" && (
                  <p className="mt-1 text-[11px] text-muted">
                    Super Admin role cannot be deactivated.
                  </p>
                )}
              </div>

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-200/80 pt-3.5">
                <button
                  type="button"
                  onClick={() => setEditingRole(null)}
                  disabled={editingLoading}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editingLoading}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pak-700 via-pak-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-file hover:brightness-105 active:scale-[0.99]"
                >
                  {editingLoading && <Loader2 size={13} className="animate-spin" />}
                  <span>Update Role</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* DELETE ROLE MODAL (Clean Light Legal Theme)                          */}
      {/* ==================================================================== */}
      {deletingRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm animate-rise">
          <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-lift text-ink">
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
              <div className="flex items-center gap-2 text-rose-600">
                <AlertTriangle size={18} />
                <h3 className="font-display text-base font-bold text-ink">Confirm Role Deletion</h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletingRole(null)}
                className="rounded-lg p-1 text-muted hover:bg-slate-100 hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            {deleteError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700 flex items-start gap-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5 text-rose-600" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="mt-4 space-y-3 text-xs text-slate-700">
              <p className="text-sm">
                Are you sure you want to delete role:{" "}
                <span className="font-bold text-ink font-mono bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                  {deletingRole.role_name}
                </span>?
              </p>

              {deletingRole.role_name === "super_admin" ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-900 text-xs">
                  <p className="font-semibold flex items-center gap-1.5">
                    <Lock size={13} className="text-rose-700" /> Root System Administrator Role
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-rose-800">
                    The <strong>super_admin</strong> role is the root administrative identity and cannot be deleted to prevent locking out all system administrators.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 text-xs">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle size={13} className="text-amber-700" /> Super Admin Full Deletion Authority
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-amber-800">
                    This action will permanently delete the <strong>{deletingRole.role_name}</strong> role and its permission matrix from the database. Any users currently assigned to this role will be safely reassigned to the default user role.
                  </p>
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-200/80 pt-3.5">
              <button
                type="button"
                onClick={() => setDeletingRole(null)}
                disabled={deletingLoading}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-ink transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteRole}
                disabled={deletingLoading || deletingRole.role_name === "super_admin"}
                className="flex items-center gap-1.5 rounded-xl bg-verdict px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-red-700 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deletingLoading && <Loader2 size={13} className="animate-spin" />}
                <span>Delete Role</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
