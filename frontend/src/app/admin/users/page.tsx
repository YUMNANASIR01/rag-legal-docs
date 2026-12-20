"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Save, Users } from "lucide-react";
import { getApiBase } from "@/lib/api";
import { supabase } from "@/lib/supabase/client";
import ProtectedRoute from "@/components/ProtectedRoute";

interface DirectoryUser {
  id: string;
  full_name: string | null;
  email: string | null;
  role_id: string | null;
  is_active: boolean;
  roles?: { id: string; role_name: string } | null;
}

interface RoleOption {
  id: string;
  role_name: string;
  is_active: boolean;
}

export default function UserDirectoryPage() {
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [edits, setEdits] = useState<Record<string, { full_name: string; role_id: string }>>({});
  const [notice, setNotice] = useState("");

  const authHeaders = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return {
      "Content-Type": "application/json",
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    };
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${getApiBase()}/api/admin/directory/users`, { headers });
      const data = await res.json();
      const uList: DirectoryUser[] = data.users || [];
      setUsers(uList);
      setRoles(data.roles || []);
      const initEdits: Record<string, { full_name: string; role_id: string }> = {};
      uList.forEach((u) => {
        initEdits[u.id] = { full_name: u.full_name || "", role_id: u.role_id || "" };
      });
      setEdits(initEdits);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveUser = async (userId: string) => {
    const payload = edits[userId];
    if (!payload) return;
    const headers = await authHeaders();
    const res = await fetch(`${getApiBase()}/api/admin/directory/users/${userId}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setNotice("User updated and recorded in Audit Logs.");
      load();
    } else {
      const err = await res.json();
      setNotice(err.detail || "Failed to update user.");
    }
  };

  return (
    <ProtectedRoute>
      <div className="mx-auto max-w-5xl px-3 sm:px-5 py-6 sm:py-10">
        <header className="mb-6 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Users size={20} />
          </span>
          <div>
            <h1 className="font-display text-2xl text-slate-900">User Directory</h1>
            <p className="text-xs text-slate-500">View all users, update names, and assign roles.</p>
          </div>
        </header>

        {notice && (
          <p className="mb-4 rounded-lg bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-800">{notice}</p>
        )}

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="animate-spin" size={18} /> Loading users...
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">User ID</th>
                  <th className="px-4 py-3">Full Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Assigned Role</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{u.id.slice(0, 8)}...</td>
                    <td className="px-4 py-3">
                      <input
                        className="field !py-1.5 !text-xs"
                        value={edits[u.id]?.full_name ?? ""}
                        onChange={(e) =>
                          setEdits((prev) => ({
                            ...prev,
                            [u.id]: { ...prev[u.id], full_name: e.target.value },
                          }))
                        }
                      />
                    </td>
                    <td className="px-4 py-3 text-slate-700">{u.email}</td>
                    <td className="px-4 py-3">
                      <select
                        className="field !py-1.5 !text-xs"
                        value={edits[u.id]?.role_id ?? ""}
                        onChange={(e) =>
                          setEdits((prev) => ({
                            ...prev,
                            [u.id]: { ...prev[u.id], role_id: e.target.value },
                          }))
                        }
                      >
                        <option value="">Select Role</option>
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.role_name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => saveUser(u.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        <Save size={13} /> Save
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </ProtectedRoute>
  );
}
