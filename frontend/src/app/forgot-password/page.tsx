"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Mail, Loader2, AlertCircle, ArrowRight, ArrowLeft, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import Logo from "@/components/Logo";

export default function ForgotPasswordPage() {
  const { resetPassword, isConfigured } = useAuth();

  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError("Please enter your registered email address.");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setError("Please provide a valid email address.");
      return;
    }

    if (!isConfigured) {
      setError("Supabase credentials are not configured in .env.local.");
      return;
    }

    try {
      setLoading(true);
      const { error: resetError } = await resetPassword(email);

      if (resetError) {
        setError(resetError.message);
        return;
      }

      setSent(true);
    } catch (err: any) {
      setError(err?.message || "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative mx-auto my-12 max-w-md px-5 sm:my-16">
      <div className="pleading p-7 sm:p-9 shadow-file">
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-pak-900 shadow-sm">
            <Logo size={36} />
          </div>
          <h1 className="mt-4 font-display text-2xl text-pak-900 sm:text-3xl">Reset your password</h1>
          <p className="mt-1 text-sm text-muted">
            Enter your email and we&apos;ll send you a password reset link
          </p>
        </div>

        {error && (
          <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-verdict/25 bg-red-50 p-3.5 text-xs text-verdict">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {sent ? (
          <div className="mt-5 rounded-lg border border-pak-600/30 bg-pak-50 p-5 text-center text-xs text-pak-900">
            <CheckCircle2 className="mx-auto h-8 w-8 text-pak-600" />
            <h2 className="mt-3 font-display text-base text-pak-900">Check your inbox</h2>
            <p className="mt-2 text-muted leading-relaxed">
              We have sent a password reset link to <strong>{email}</strong>. Please follow the instructions in the email to set a new password.
            </p>
            <div className="mt-5">
              <Link href="/login" className="btn-primary !px-5 !py-2.5 !text-xs">
                Back to Sign in
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="label" htmlFor="email">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-muted/70" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="advocate@example.pk"
                  className="field !pl-10"
                  disabled={loading}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary mt-2 w-full !py-3.5"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Sending link…
                </>
              ) : (
                <>
                  Send reset link <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}

        <div className="mt-6 border-t border-pak-800/10 pt-5 text-center text-xs text-muted">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 font-semibold text-pak-700 hover:text-pak-900 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

