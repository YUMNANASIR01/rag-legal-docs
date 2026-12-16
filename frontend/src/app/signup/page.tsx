"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { User, Mail, Lock, Loader2, AlertCircle, ArrowRight, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import Logo from "@/components/Logo";

function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramRedirect = searchParams.get("redirect");
  const redirectPath = paramRedirect && paramRedirect !== "/" ? paramRedirect : "/admin";

  const { signUp, signOut, user, loading: authLoading, isConfigured } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // If already authenticated, redirect
  useEffect(() => {
    if (!authLoading && user) {
      router.replace(redirectPath);
    }
  }, [user, authLoading, router, redirectPath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);

    // Validation
    if (!fullName.trim()) {
      setError("Please enter your full name.");
      return;
    }

    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setError("Please provide a valid email address.");
      return;
    }

    if (!password) {
      setError("Please enter a password.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match. Please re-enter.");
      return;
    }

    if (!isConfigured) {
      setError("Supabase credentials are not configured in .env.local.");
      return;
    }

    try {
      setLoading(true);
      const { data, error: signUpError } = await signUp(email, password, fullName);

      if (signUpError) {
        const msg = signUpError.message.toLowerCase();
        if (msg.includes("rate limit")) {
          setError(
            "Supabase email rate limit exceed ho gayi hai. Is maslay ke hal ke liye Supabase Dashboard > Authentication > Providers > Email mein ja kar 'Confirm email' ko OFF (disable) kar dein, taake user direct bina email wait kiye register ho sake."
          );
        } else if (msg.includes("database error saving new user")) {
          setError("Database error: Profiles table trigger mein issue aya hai. Schema check karein.");
        } else {
          setError(signUpError.message);
        }
        return;
      }

      // Ensure session is cleared so user logs in afresh on the Login page
      await signOut();

      // Redirect user directly to the Login page with success indicator and admin target
      router.replace("/login?registered=true&redirect=/admin");
    } catch (err: any) {
      setError(err?.message || "An unexpected error occurred during signup.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] w-full items-center justify-center px-4 py-3 sm:px-6">
      <div className="relative w-full max-w-[420px] my-auto">
        <div className="pleading p-4.5 sm:p-6 md:p-7 shadow-file">
          <div className="text-center">
            <div className="mx-auto flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-pak-900 shadow-sm">
              <Logo size={26} />
            </div>
            <h1 className="mt-2 font-display text-xl sm:text-2xl text-pak-900">Create your account</h1>
            <p className="mt-0.5 text-xs text-muted">Join Universal Legal Assistant</p>
          </div>

          {/* Tab switch between Sign In and Sign Up */}
          <div className="mt-3 flex rounded-lg bg-pak-900/5 p-1">
            <Link
              href={`/login${redirectPath !== "/" ? `?redirect=${encodeURIComponent(redirectPath)}` : ""}`}
              className="flex-1 rounded-md py-1.5 text-center text-xs font-semibold text-muted hover:text-pak-900 transition-colors"
            >
              Sign in
            </Link>
            <span className="flex-1 rounded-md bg-pak-700 py-1.5 text-center text-xs font-semibold text-white shadow-sm">
              Create account
            </span>
          </div>

          {error && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-verdict/25 bg-red-50 p-2.5 sm:p-3 text-xs text-verdict">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successNotice && (
            <div className="mt-3.5 rounded-lg border border-pak-600/30 bg-pak-50 p-3 sm:p-4 text-xs text-pak-900">
              <div className="flex items-center gap-2 font-semibold text-pak-700">
                <CheckCircle2 className="h-4 w-4" /> Check your email
              </div>
              <p className="mt-1 leading-relaxed">{successNotice}</p>
              <div className="mt-3">
                <Link href="/login" className="btn-primary !px-4 !py-2 !text-xs">
                  Go to Sign in
                </Link>
              </div>
            </div>
          )}

          {!isConfigured && (
            <div className="mt-3 rounded-lg border border-brass-400/40 bg-brass-100/40 p-2.5 text-xs text-pak-950">
              <strong>Notice:</strong> Supabase environment variables are missing. Configure{" "}
              <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
            </div>
          )}

          {!successNotice && (
            <form onSubmit={handleSubmit} className="mt-3 space-y-2.5 sm:space-y-3">
              <div>
                <label className="label !mb-0.5 text-xs sm:text-sm" htmlFor="fullName">
                  Full name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted/70" />
                  <input
                    id="fullName"
                    type="text"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Muhammad Ali Jinnah"
                    className="field !pl-11 !py-1.5 sm:!py-2 text-sm"
                    disabled={loading}
                  />
                </div>
              </div>

              <div>
                <label className="label !mb-0.5 text-xs sm:text-sm" htmlFor="email">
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
                    className="field !pl-11 !py-1.5 sm:!py-2 text-sm"
                    disabled={loading}
                  />
                </div>
              </div>

              <div>
                <label className="label !mb-0.5 text-xs sm:text-sm" htmlFor="password">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted/70" />
                  <input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="field !pl-11 !py-1.5 sm:!py-2 text-sm"
                    disabled={loading}
                  />
                </div>
              </div>

              <div>
                <label className="label !mb-0.5 text-xs sm:text-sm" htmlFor="confirmPassword">
                  Confirm password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted/70" />
                  <input
                    id="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="field !pl-11 !py-1.5 sm:!py-2 text-sm"
                    disabled={loading}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || authLoading}
                className="btn-primary !mt-2.5 sm:!mt-3 w-full !py-2.5 sm:!py-3 text-sm font-semibold"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Creating account…
                  </>
                ) : (
                  <>
                    Create account <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          )}

          <div className="mt-3 border-t border-pak-800/10 pt-2.5 sm:pt-3 text-center text-xs text-muted">
            Already have an account?{" "}
            <Link
              href={`/login${redirectPath !== "/" ? `?redirect=${encodeURIComponent(redirectPath)}` : ""}`}
              className="font-semibold text-pak-700 hover:text-pak-900 hover:underline"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100dvh-4rem)] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-pak-700" />
        </div>
      }
    >
      <SignupForm />
    </Suspense>
  );
}

