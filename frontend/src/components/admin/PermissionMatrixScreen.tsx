"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Layers,
  Check,
  X,
  Save,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Shield,
  Info,
  Lock,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Role, ModuleName, PermissionMatrixMap } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface PermissionMatrixScreenProps {
  showToast: (type: "success" | "error", message: string) => void;
  canEdit: boolean;
}

const MODULES: ModuleName[] = [
  "User Detail",
  "Knowledge Base",
  "Role Management",
  "Permission Matrix",
];

const ACTIONS: Array<"view" | "insert" | "edit" | "delete"> = [
  "view",
  "insert",
  "edit",
  "delete",
];

const INITIAL_EMPTY_MATRIX: PermissionMatrixMap = {
  "User Detail": { view: false, insert: false, edit: false, delete: false },
  "Knowledge Base": { view: false, insert: false, edit: false, delete: false },
  "Role Management": { view: false, insert: false, edit: false, delete: false },
  "Permission Matrix": { view: false, insert: false, edit: false, delete: false },
};

export default function PermissionMatrixScreen({
  showToast,
  canEdit,
}: PermissionMatrixScreenProps) {
  const [activeRoles, setActiveRoles] = useState<Role[]>([]);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [permissions, setPermissions] = useState<PermissionMatrixMap>(INITIAL_EMPTY_MATRIX);
  const [loadingRoles, setLoadingRoles] = useState(true);
  const [loadingPerms, setLoadingPerms] = useState(false);
  const [saving, setSaving] = useState(false);

  // 1. Fetch active roles only (Inactive roles must never appear in selector)
  const fetchActiveRoles = useCallback(async () => {
    try {
      setLoadingRoles(true);
      const allRoles = await api.getRoles();
      // Strictly filter to active roles only
      const filtered = (allRoles as Role[]).filter((r) => r.is_active);
      setActiveRoles(filtered);

      if (filtered.length > 0) {
        setSelectedRole((prev) => {
          if (prev && filtered.some((r) => r.id === prev.id)) return prev;
          const superRole = filtered.find((r) => r.role_name === "super_admin");
          return superRole || filtered[0];
        });
      }
    } catch (err: any) {
      showToast("error", err?.message || "Failed to load roles for permission matrix.");
    } finally {
      setLoadingRoles(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchActiveRoles();
  }, [fetchActiveRoles]);

  // 2. Fetch permissions for the selected role
  const fetchRolePermissions = useCallback(async (roleId: string, roleName: string) => {
    try {
      setLoadingPerms(true);
      const rawPerms = await api.getRolePermissions(roleId);

      const matrix: PermissionMatrixMap = {
        "User Detail": { view: false, insert: false, edit: false, delete: false },
        "Knowledge Base": { view: false, insert: false, edit: false, delete: false },
        "Role Management": { view: false, insert: false, edit: false, delete: false },
        "Permission Matrix": { view: false, insert: false, edit: false, delete: false },
      };

      rawPerms.forEach((rp) => {
        const m = rp.module_name as ModuleName;
        if (matrix[m]) {
          matrix[m] = {
            view: rp.can_view,
            insert: rp.can_insert,
            edit: rp.can_edit,
            delete: rp.can_delete,
          };
        }
      });

      // Super Admin always has full TRUE
      if (roleName === "super_admin") {
        MODULES.forEach((m) => {
          matrix[m] = { view: true, insert: true, edit: true, delete: true };
        });
      }

      setPermissions(matrix);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to fetch role permissions.");
    } finally {
      setLoadingPerms(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (selectedRole?.id) {
      fetchRolePermissions(selectedRole.id, selectedRole.role_name);
    }
  }, [selectedRole, fetchRolePermissions]);

  // Toggle permission cell
  const handleToggle = (moduleName: ModuleName, action: "view" | "insert" | "edit" | "delete") => {
    if (!canEdit) return;
    if (!selectedRole) return;

    // Super Admin permissions are fixed to TRUE
    if (selectedRole.role_name === "super_admin") {
      showToast("error", "Super Admin permissions are fixed to Full Access and cannot be revoked.");
      return;
    }

    // Admin permanent restrictions: Admin CANNOT DELETE anything. View, Insert, Edit are fully allowed!
    if (selectedRole.role_name === "admin") {
      if (action === "delete") {
        showToast("error", "Security Policy: Admin accounts are permanently restricted from Delete operations.");
        return;
      }
      if (moduleName === "Permission Matrix") {
        showToast("error", "Security Policy: Admin accounts cannot manage the Permission Matrix.");
        return;
      }
    }

    // User permanent restrictions: Knowledge Base Edit/Delete, Role Management, and Permission Matrix
    if (selectedRole.role_name === "user") {
      if (
        (moduleName === "Knowledge Base" && (action === "edit" || action === "delete")) ||
        moduleName === "Role Management" ||
        moduleName === "Permission Matrix"
      ) {
        showToast("error", `Security Policy: Standard users are permanently locked from ${action} on ${moduleName}.`);
        return;
      }
    }

    setPermissions((prev) => {
      const currentVal = prev[moduleName][action];
      return {
        ...prev,
        [moduleName]: {
          ...prev[moduleName],
          [action]: !currentVal,
        },
      };
    });
  };

  // Save changes to database
  const handleSave = async () => {
    if (!selectedRole) return;
    try {
      setSaving(true);

      const payload = MODULES.map((m) => ({
        module_name: m,
        can_view: permissions[m].view,
        can_insert: permissions[m].insert,
        can_edit: permissions[m].edit,
        can_delete: permissions[m].delete,
      }));

      await api.saveRolePermissions(selectedRole.id, payload);
      showToast("success", `Permissions for role '${selectedRole.role_name}' saved successfully.`);
      await fetchRolePermissions(selectedRole.id, selectedRole.role_name);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to save permissions.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 animate-rise">
      {/* Universal Legal Pleading Card Theme */}
      <div className="pleading !p-5 sm:!p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-pak-700 via-pak-600 to-indigo-600 text-white shadow-sm">
              <Layers size={20} />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-ink tracking-wide leading-tight">
                Permission Matrix
              </h2>
              <p className="text-xs text-muted">
                Configure module-level View, Insert, Edit, and Delete access per active role
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchActiveRoles}
              disabled={loadingRoles}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-ink transition-all shadow-sm"
              title="Refresh Roles"
            >
              <RefreshCw size={13} className={cn(loadingRoles && "animate-spin text-indigo-600")} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !selectedRole || selectedRole.role_name === "super_admin"}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pak-700 via-pak-600 to-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-file hover:brightness-105 active:scale-[0.99] transition-all disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save size={13} />
                    <span>Save Changes</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* ================================================================== */}
        {/* TOP ROLE SELECTOR TABS (Active Roles Only)                         */}
        {/* ================================================================== */}
        <div className="mt-4">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-2">
            Select Active Role:
          </span>

          {loadingRoles ? (
            <div className="flex items-center gap-2 py-2 text-xs text-muted">
              <Loader2 size={14} className="animate-spin text-indigo-600" />
              <span>Loading active roles...</span>
            </div>
          ) : activeRoles.length === 0 ? (
            <p className="text-xs text-muted">No active roles found.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {activeRoles.map((r) => {
                const isSelected = selectedRole?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRole(r)}
                    className={cn(
                      "flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all shadow-sm",
                      isSelected
                        ? "bg-pak-900 text-white shadow-file"
                        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-ink"
                    )}
                  >
                    <Shield
                      size={13}
                      className={cn(
                        isSelected
                          ? "text-brass-400"
                          : r.role_name === "super_admin"
                          ? "text-purple-600"
                          : "text-indigo-600"
                      )}
                    />
                    <span className="font-mono">{r.role_name}</span>
                    {isSelected && (
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Role Meta Banner */}
        {selectedRole && (
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold text-ink">Selected Role:</span>
              <span className="font-mono font-semibold text-pak-900 bg-pak-100 border border-pak-200 rounded px-1.5 py-0.5">
                {selectedRole.role_name}
              </span>
              {selectedRole.description && (
                <span className="text-muted hidden md:inline">— {selectedRole.description}</span>
              )}
            </div>

            {selectedRole.role_name === "super_admin" && (
              <div className="flex items-center gap-1.5 rounded-full bg-purple-50 border border-purple-200 px-2.5 py-0.5 text-[10.5px] font-semibold text-purple-700">
                <Lock size={11} />
                <span>Super Admin: Permanent Universal Access</span>
              </div>
            )}

            {selectedRole.role_name === "admin" && (
              <div className="flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-800">
                <Lock size={11} />
                <span>Admin: Full View, Insert, Edit Access | No Deletion Allowed</span>
              </div>
            )}

            {selectedRole.role_name === "user" && (
              <div className="flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-700">
                <Shield size={11} className="text-slate-500" />
                <span>User: Knowledge Base (View &amp; Upload PDF) | Edit &amp; Delete Blocked</span>
              </div>
            )}
          </div>
        )}

        {/* ================================================================== */}
        {/* PERMISSION MATRIX TABLE (Module x Actions)                         */}
        {/* ================================================================== */}
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-muted border-b border-slate-200/80">
              <tr>
                <th className="px-4 py-3.5">Module</th>
                <th className="px-4 py-3.5 text-center">View</th>
                <th className="px-4 py-3.5 text-center">Insert</th>
                <th className="px-4 py-3.5 text-center">Edit</th>
                <th className="px-4 py-3.5 text-center">Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingPerms ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 size={16} className="animate-spin text-indigo-600" />
                      <span>Loading permission matrix for {selectedRole?.role_name}...</span>
                    </div>
                  </td>
                </tr>
              ) : (
                MODULES.map((moduleName) => {
                  return (
                    <tr key={moduleName} className="hover:bg-slate-50/70 transition-colors">
                      {/* Module Column */}
                      <td className="px-4 py-3.5 font-semibold text-ink">
                        <div className="flex items-center gap-2">
                          <span className="h-1.5 w-1.5 rounded-full bg-pak-600" />
                          <span>{moduleName}</span>
                        </div>
                      </td>

                      {/* Action Checkbox Columns */}
                      {ACTIONS.map((action) => {
                        const isChecked = permissions[moduleName][action];
                        const isSuperAdminRole = selectedRole?.role_name === "super_admin";
                        const isAdminRole = selectedRole?.role_name === "admin";
                        const isUserRole = selectedRole?.role_name === "user";
                        
                        // Admin permanent restriction: Admin CANNOT delete anything, cannot touch Permission Matrix
                        const isAdminDeleteRestricted = isAdminRole && action === "delete";
                        const isAdminMatrixRestricted = isAdminRole && moduleName === "Permission Matrix";

                        // User permanent restrictions: KB edit/delete, Role Management, and Permission Matrix
                        const isUserRestricted =
                          isUserRole &&
                          ((moduleName === "Knowledge Base" && (action === "edit" || action === "delete")) ||
                            moduleName === "Role Management" ||
                            moduleName === "Permission Matrix");

                        const isLocked =
                          !canEdit ||
                          isSuperAdminRole ||
                          isAdminDeleteRestricted ||
                          isAdminMatrixRestricted ||
                          isUserRestricted;

                        return (
                          <td key={action} className="px-4 py-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggle(moduleName, action)}
                              disabled={isLocked}
                              title={
                                isSuperAdminRole
                                  ? "Super Admin permissions are fixed to Full Access."
                                  : isAdminDeleteRestricted
                                  ? "Admin is permanently restricted from Delete operations."
                                  : isAdminMatrixRestricted
                                  ? "Admin cannot manage Permission Matrix."
                                  : isUserRestricted
                                  ? `Standard user is permanently locked from ${action} on ${moduleName}.`
                                  : !canEdit
                                  ? "Only Super Admin can edit permissions."
                                  : `${isChecked ? "Revoke" : "Grant"} ${action} on ${moduleName}`
                              }
                              className={cn(
                                "inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all",
                                isChecked
                                  ? "bg-emerald-50 text-emerald-700 border-2 border-emerald-400 ring-2 ring-emerald-500/10 shadow-sm"
                                  : "bg-amber-50/80 text-amber-700 border border-amber-200/90 shadow-sm hover:border-amber-300",
                                isLocked ? "cursor-not-allowed opacity-90" : "cursor-pointer hover:scale-105 active:scale-95"
                              )}
                            >
                              {isChecked ? (
                                <Check size={14} className="stroke-[3]" />
                              ) : (
                                <Lock size={12} className="text-amber-700 stroke-[2.5]" />
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Notes & Legend */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-3 text-[11px] text-muted">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-emerald-50 text-emerald-700 border border-emerald-300 text-[10px] font-bold">
                ✓
              </span>
              <span>Allowed</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                <Lock size={11} className="text-amber-700" />
              </span>
              <span>Locked / Blocked</span>
            </span>
          </div>

          <div className="flex items-center gap-1 text-slate-500">
            <Info size={12} />
            <span>Changes take effect immediately across all active sessions after saving.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
