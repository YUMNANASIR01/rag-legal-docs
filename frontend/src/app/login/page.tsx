"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, Lock, Loader2, AlertCircle, ArrowRight, ShieldCheck, UserPlus, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import Logo from "@/components/Logo";

interface ErrorInfo {
  title?: string;
  message: string;
  showRegisterLink?: boolean;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramRedirect = searchParams.get("redirect");
  const redirectPath = paramRedirect && paramRedirect !== "/" ? paramRedirect : "/admin";
  const verifiedNotice = searchParams.get("verified");
  const registeredNotice = searchParams.get("registered") || searchParams.get("signup");

  const { signIn, user, loading: authLoading, isConfigured } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ErrorInfo | null>(null);

  // If already authenticated, redirect immediately
  useEffect(() => {
    if (!authLoading && user) {
      router.replace(`/2fa?redirect=${encodeURIComponent(redirectPath)}`);
    }
  }, [user, authLoading, router, redirectPath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validation
    if (!email.trim() || !password) {
      setError({
        title: "Missing Information",
        message: "Please enter both email and password.",
      });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setError({
        title: "Invalid Email",
        message: "Please provide a valid email address.",
      });
      return;
    }

    if (!isConfigured) {
      setError({
        title: "Configuration Missing",
        message: "Supabase credentials are not configured in .env / .env.local.",
      });
      return;
    }

    try {
      setLoading(true);
      const { error: signInError } = await signIn(email, password);

      if (signInError) {
        const msg = signInError.message.toLowerCase();
        if (msg.includes("invalid login credentials")) {
          setError({
            title: "Account Not Found / Invalid Credentials",
            message: "Is email ya password ka koi account database mein nahi hai. Pehle apna account register karein.",
            showRegisterLink: true,
          });
        } else if (msg.includes("email not confirmed")) {
          setError({
            title: "Email Not Verified",
            message: "Email verify nahi hua. Apne inbox mein confirmation link check karein.",
          });
        } else if (msg.includes("failed to fetch") || msg.includes("network")) {
          setError({
            title: "Connection Error",
            message: "Supabase server se connection nahi ho saka. Terminal mein server restart karein (npm run dev).",
          });
        } else {
          setError({
            title: "Login Failed",
            message: signInError.message,
          });
        }
        return;
      }

      router.replace(`/2fa?redirect=${encodeURIComponent(redirectPath)}`);
    } catch (err: any) {
      setError({
        title: "Unexpected Error",
        message: err?.message || "An unexpected error occurred during login.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] w-full items-center justify-center px-4 py-4 sm:px-6">
      <div className="relative w-full max-w-[420px] my-auto">
        <div className="pleading p-5 sm:p-7 shadow-file">
          <div className="text-center">
            <div className="mx-auto flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-xl bg-pak-900 shadow-sm">
              <Logo size={28} />
            </div>
            <h1 className="mt-2.5 sm:mt-3 font-display text-xl sm:text-2xl text-pak-900">Sign in to your account</h1>
            <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-muted">Access Universal Legal Research & RAG Assistant</p>
          </div>

          {/* Tab switch between Sign In and Sign Up */}
          <div className="mt-3.5 sm:mt-4 flex rounded-lg bg-pak-900/5 p-1">
            <span className="flex-1 rounded-md bg-pak-700 py-1.5 text-center text-xs font-semibold text-white shadow-sm">
              Sign in
            </span>
            <Link
              href={`/signup${redirectPath !== "/" ? `?redirect=${encodeURIComponent(redirectPath)}` : ""}`}
              className="flex-1 rounded-md py-1.5 text-center text-xs font-semibold text-muted hover:text-pak-900 transition-colors"
            >
              Create account
            </Link>
          </div>

          {registeredNotice && (
            <div className="mt-3.5 flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-50 p-3 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <span className="font-semibold">Account created successfully. Please log in.</span>
            </div>
          )}

          {verifiedNotice && (
            <div className="mt-3.5 flex items-start gap-2.5 rounded-lg border border-pak-600/30 bg-pak-50 p-3 text-xs text-pak-800">
              <ShieldCheck className="h-4 w-4 shrink-0 text-pak-600 mt-0.5" />
              <span>Email verified successfully. You can now sign in with your credentials.</span>
            </div>
          )}

          {error && (
            <div className="mt-3.5 rounded-lg border border-verdict/30 bg-red-50 p-3 sm:p-3.5 text-xs text-verdict">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="flex-1">
                  {error.title && <p className="font-semibold text-verdict">{error.title}</p>}
                  <p className="mt-1 leading-relaxed text-red-900/90">{error.message}</p>
                  {error.showRegisterLink && (
                    <div className="mt-2.5">
                      <Link
                        href={`/signup${redirectPath !== "/" ? `?redirect=${encodeURIComponent(redirectPath)}` : ""}`}
                        className="inline-flex items-center gap-1.5 rounded-md bg-pak-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-pak-800 transition-colors"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>1. Register your account first</span>
                        <ArrowRight className="h-3.5 w-3.5 ml-0.5" />
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {!isConfigured && (
            <div className="mt-3.5 rounded-lg border border-brass-400/40 bg-brass-100/40 p-2.5 text-xs text-pak-950">
              <strong>Notice:</strong> Supabase environment variables are missing. Configure{" "}
              <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-3.5 sm:mt-4 space-y-3 sm:space-y-3.5">
            <div>
              <label className="label !mb-1 text-xs sm:text-sm" htmlFor="email">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted/70" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="advocate@example.pk"
                  className="field !pl-11 !py-2 sm:!py-2.5 text-sm"
                  disabled={loading}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label !mb-0 text-xs sm:text-sm" htmlFor="password">
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-semibold text-pak-700 hover:text-pak-900 hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted/70" />
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="field !pl-11 !py-2 sm:!py-2.5 text-sm"
                  disabled={loading}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || authLoading}
              className="btn-primary !mt-3 sm:!mt-3.5 w-full !py-2.5 sm:!py-3 text-sm font-semibold"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Signing in…
                </>
              ) : (
                <>
                  Sign in <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-3.5 sm:mt-4 border-t border-pak-800/10 pt-3 text-center text-xs text-muted">
            Don&apos;t have an account yet?{" "}
            <Link
              href={`/signup${redirectPath !== "/" ? `?redirect=${encodeURIComponent(redirectPath)}` : ""}`}
              className="font-semibold text-pak-700 hover:text-pak-900 hover:underline"
            >
              Create an account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100dvh-4rem)] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-pak-700" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
