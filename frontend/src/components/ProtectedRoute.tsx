"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, KeyRound } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import WelcomeScreen from "@/components/WelcomeScreen";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export default function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, loading, isConfigured } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  // If unauthenticated user attempts to access /admin, immediately redirect to login
  useEffect(() => {
    if (!loading && !user && isConfigured && pathname?.startsWith("/admin")) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [loading, user, isConfigured, router, pathname]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-pak-900 shadow-file">
          <Loader2 className="h-8 w-8 animate-spin text-brass-300" />
        </div>
        <p className="mt-4 font-display text-lg text-pak-900">Verifying session…</p>
        <p className="mt-1 text-sm text-muted">Checking authentication credentials</p>
      </div>
    );
  }

  if (!isConfigured) {
    return (
      <div className="mx-auto max-w-xl px-5 py-16">
        <div className="pleading p-6 sm:p-8">
          <div className="flex items-center gap-3 text-verdict">
            <KeyRound size={26} />
            <h2 className="font-display text-xl text-pak-900">Supabase Configuration Required</h2>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Supabase authentication environment variables are not configured in your frontend. To protect the RAG screen and enable user accounts:
          </p>
          <div className="mt-4 rounded-lg bg-pak-950 p-4 font-mono text-xs text-pak-100">
            <div className="text-muted/80"># Add to frontend/.env.local:</div>
            <div className="text-brass-300">NEXT_PUBLIC_SUPABASE_URL=https://xyz.supabase.co</div>
            <div className="text-brass-300">NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJh...</div>
          </div>
          <p className="mt-4 text-xs text-muted">
            See the migration file at <code className="rounded bg-pak-100 px-1 py-0.5 text-pak-900">supabase/schema.sql</code> to create the user profile database tables.
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    if (pathname?.startsWith("/admin")) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-pak-900 shadow-file">
            <Loader2 className="h-7 w-7 animate-spin text-brass-300" />
          </div>
          <p className="mt-4 font-display text-lg text-pak-900">Redirecting to login…</p>
        </div>
      );
    }
    return <WelcomeScreen redirectPath={pathname || "/"} />;
  }

  return <>{children}</>;
}

