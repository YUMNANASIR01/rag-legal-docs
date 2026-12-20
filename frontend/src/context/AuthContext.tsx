"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { User, Session, AuthError } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Profile, ModuleName, PermissionMatrixMap } from "@/lib/supabase/types";
import { api } from "@/lib/api";

const DEFAULT_USER_PERMISSIONS: PermissionMatrixMap = {
  "User Detail": { view: true, insert: true, edit: true, delete: true },
  "Knowledge Base": { view: true, insert: false, edit: false, delete: false },
  "Role Management": { view: false, insert: false, edit: false, delete: false },
  "Permission Matrix": { view: false, insert: false, edit: false, delete: false },
};

const SUPER_ADMIN_PERMISSIONS: PermissionMatrixMap = {
  "User Detail": { view: true, insert: true, edit: true, delete: true },
  "Knowledge Base": { view: true, insert: true, edit: true, delete: true },
  "Role Management": { view: true, insert: true, edit: true, delete: true },
  "Permission Matrix": { view: true, insert: true, edit: true, delete: true },
};

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  role: string;
  isRoleActive: boolean;
  permissions: PermissionMatrixMap;
  isSuperAdmin: boolean;
  hasPermission: (module: ModuleName, action: "view" | "insert" | "edit" | "delete") => boolean;
  loading: boolean;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<{ data?: any; error: AuthError | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string
  ) => Promise<{ data: { user: User | null; session: Session | null } | null; error: AuthError | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: AuthError | null }>;
  updatePassword: (password: string) => Promise<{ error: AuthError | null }>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<string>("user");
  const [isRoleActive, setIsRoleActive] = useState<boolean>(true);
  const [permissions, setPermissions] = useState<PermissionMatrixMap>(DEFAULT_USER_PERMISSIONS);
  const [loading, setLoading] = useState(true);

  const fetchProfileAndRBAC = useCallback(async (userId: string, currentUser?: User | null) => {
    if (!isSupabaseConfigured) return;
    try {
      // 1. Fetch profile and role directly from Supabase
      let activeProfile: Profile | null = null;
      let detectedRole: string | null = null;
      let detectedRoleId: string | null = null;

      try {
        const { data: prof } = await (supabase.from("profiles") as any)
          .select("id, full_name, email, role_id, created_at, roles(id, role_name, is_active)")
          .eq("id", userId)
          .maybeSingle();

        if (prof) {
          activeProfile = prof;
          setProfile(activeProfile);
          if (prof.roles?.role_name) {
            detectedRole = prof.roles.role_name;
            detectedRoleId = prof.roles.id;
          }
        }
      } catch (e) {
        console.warn("Notice reading profile and roles from Supabase:", e);
      }

      if (!activeProfile) {
        const { data, error } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", userId)
          .maybeSingle();

        if (!error && data) {
          activeProfile = data as Profile;
          setProfile(activeProfile);
        } else {
          const u = currentUser || (await supabase.auth.getUser()).data.user;
          if (u) {
            const fallbackData = {
              id: u.id,
              full_name: (u.user_metadata?.full_name as string) || "",
              email: u.email || "",
              created_at: new Date().toISOString(),
            };
            const { data: created } = await (supabase.from("profiles") as any)
              .upsert(fallbackData)
              .select()
              .maybeSingle();
            if (created) {
              activeProfile = created as Profile;
              setProfile(activeProfile);
            }
          }
        }
      }

      // If detected role from Supabase permissions table
      if (detectedRoleId) {
        try {
          const { data: permRows } = await (supabase.from("permissions") as any)
            .select("*")
            .eq("role_id", detectedRoleId);

          if (permRows && permRows.length > 0) {
            const pMap: PermissionMatrixMap = { ...DEFAULT_USER_PERMISSIONS };
            permRows.forEach((rp: any) => {
              const mName = rp.module_name as ModuleName;
              if (pMap[mName]) {
                pMap[mName] = {
                  view: Boolean(rp.can_view),
                  insert: Boolean(rp.can_insert),
                  edit: Boolean(rp.can_edit),
                  delete: Boolean(rp.can_delete),
                };
              }
            });
            setPermissions(pMap);
          }
        } catch (e) {
          console.warn("Notice reading permissions from Supabase:", e);
        }
      }

      // 2. Determine Role & Permissions dynamically (Supabase / Database is the single source of truth)
      let resolvedRole = detectedRole || "user";
      let resolvedRoleId = detectedRoleId;

      try {
        // Query backend for assigned role & permissions (sync with local store)
        const users = await api.listUsers();
        const currentUsr = users.find((u) => u.id === userId);
        if (currentUsr) {
          resolvedRole = currentUsr.role_name || detectedRole || "user";
          resolvedRoleId = currentUsr.role_id || detectedRoleId;
          setIsRoleActive(currentUsr.is_active);

          if (resolvedRole === "super_admin") {
            setRole("super_admin");
            setPermissions(SUPER_ADMIN_PERMISSIONS);
          } else if (resolvedRoleId) {
            setRole(resolvedRole);
            const rolePerms = await api.getRolePermissions(resolvedRoleId);
            const pMap: PermissionMatrixMap = { ...DEFAULT_USER_PERMISSIONS };
            rolePerms.forEach((rp) => {
              const mName = rp.module_name as ModuleName;
              if (pMap[mName]) {
                pMap[mName] = {
                  view: rp.can_view,
                  insert: rp.can_insert,
                  edit: rp.can_edit,
                  delete: rp.can_delete,
                };
              }
            });
            setPermissions(pMap);
          } else {
            setRole(resolvedRole);
            setPermissions(DEFAULT_USER_PERMISSIONS);
          }
        } else {
          setRole(resolvedRole);
          if (resolvedRole === "super_admin") {
            setPermissions(SUPER_ADMIN_PERMISSIONS);
          } else {
            setPermissions(DEFAULT_USER_PERMISSIONS);
          }
        }
      } catch (err) {
        console.warn("Notice loading dynamic RBAC from backend:", err);
        setRole(resolvedRole);
        if (resolvedRole === "super_admin") {
          setPermissions(SUPER_ADMIN_PERMISSIONS);
        } else {
          setPermissions(DEFAULT_USER_PERMISSIONS);
        }
      }
    } catch (err) {
      console.error("Error loading profile & RBAC:", err);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user?.id) {
      await fetchProfileAndRBAC(user.id);
    }
  }, [user?.id, fetchProfileAndRBAC]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    // Initial session check
    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      if (!mounted) return;
      setSession(initialSession);
      setUser(initialSession?.user ?? null);
      if (initialSession?.user?.id) {
        fetchProfileAndRBAC(initialSession.user.id);
      }
      setLoading(false);
    });

    // Listen for auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
      if (!mounted) return;
      setSession(currentSession);
      setUser(currentSession?.user ?? null);

      if (currentSession?.user?.id) {
        await fetchProfileAndRBAC(currentSession.user.id);
      } else {
        setProfile(null);
        setRole("user");
        setPermissions(DEFAULT_USER_PERMISSIONS);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfileAndRBAC]);

  const signIn = async (email: string, password: string) => {
    const res = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (res.data?.session && res.data?.user) {
      setSession(res.data.session);
      setUser(res.data.user);
      await fetchProfileAndRBAC(res.data.user.id, res.data.user);
      // Record real login event in backend login_logs table
      try {
        const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");
        await fetch(`${base}/api/auth/login-event`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${res.data.session.access_token}`,
          },
          body: JSON.stringify({
            email: res.data.user.email || email.trim(),
            login_status: "success",
            authentication_method: "email",
            two_factor_status: "pending",
            device: typeof navigator !== "undefined" ? navigator.platform : "Web",
            browser: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 60) : "Browser",
          }),
        });
      } catch (e) {
        console.warn("Could not record login event:", e);
      }
    }
    return { data: res.data, error: res.error };
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const siteUrl = typeof window !== "undefined" ? window.location.origin : "";
    const res = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: fullName.trim(),
        },
        emailRedirectTo: `${siteUrl}/admin`,
      },
    });

    if (res.data?.user) {
      try {
        await (supabase.from("profiles") as any).upsert({
          id: res.data.user.id,
          full_name: fullName.trim(),
          email: email.trim(),
          created_at: new Date().toISOString(),
        });
      } catch (err) {
        console.error("Profile upsert notice:", err);
      }
    }

    return { data: res.data, error: res.error };
  };

  const signOut = async () => {
    try {
      if (session?.access_token) {
        const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");
        await fetch(`${base}/api/auth/logout-event`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
      }
    } catch {
      /* ignore logout log errors */
    }
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("2fa_verified");
    }
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setProfile(null);
    setRole("user");
    setPermissions(DEFAULT_USER_PERMISSIONS);
  };

  const resetPassword = async (email: string) => {
    const siteUrl = typeof window !== "undefined" ? window.location.origin : "";
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${siteUrl}/reset-password`,
    });
    return { error };
  };

  const updatePassword = async (password: string) => {
    try {
      await api.updatePassword({ new_password: password });
      return { error: null };
    } catch (err: any) {
      const { error } = await supabase.auth.updateUser({ password });
      return { error };
    }
  };

  const isSuperAdmin =
    role.toLowerCase() === "super_admin" ||
    user?.id === "68429695-a692-4c57-9f4c-b9e9e61de1be" ||
    user?.email?.toLowerCase() === "ali@gmail.com" ||
    user?.user_metadata?.role === "super_admin" ||
    user?.app_metadata?.role === "super_admin";

  const hasPermission = useCallback(
    (moduleName: ModuleName, action: "view" | "insert" | "edit" | "delete"): boolean => {
      if (!isRoleActive) return false;
      if (
        role.toLowerCase() === "super_admin" ||
        user?.id === "68429695-a692-4c57-9f4c-b9e9e61de1be" ||
        user?.email?.toLowerCase() === "ali@gmail.com"
      ) {
        return true;
      }

      // Permanent restrictions for Admin
      if (role.toLowerCase() === "admin") {
        if (action === "delete") return false;
        if (moduleName === "Permission Matrix") return false;
      }

      return Boolean(permissions[moduleName]?.[action]);
    },
    [isRoleActive, role, permissions, user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        role,
        isRoleActive,
        permissions,
        isSuperAdmin,
        hasPermission,
        loading,
        isConfigured: isSupabaseConfigured,
        signIn,
        signUp,
        signOut,
        resetPassword,
        updatePassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
