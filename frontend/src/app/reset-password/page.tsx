"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, Loader2, AlertCircle, ArrowRight, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import Logo from "@/components/Logo";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { updatePassword, isConfigured } = useAuth();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password) {
      setError("Please enter a new password.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!isConfigured) {
      setError("Supabase credentials are not configured.");
      return;
    }

    try {
      setLoading(true);
      const { error: updateError } = await updatePassword(password);

      if (updateError) {
        setError(updateError.message);
        return;
      }

      setSuccess(true);
      setTimeout(() => {
        router.replace("/login");
      }, 3000);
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
          <h1 className="mt-4 font-display text-2xl text-pak-900 sm:text-3xl">Set new password</h1>
          <p className="mt-1 text-sm text-muted">Enter and confirm your new secure password</p>
        </div>

        {error && (
          <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-verdict/25 bg-red-50 p-3.5 text-xs text-verdict">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success ? (
          <div className="mt-5 rounded-lg border border-pak-600/30 bg-pak-50 p-5 text-center text-xs text-pak-900">
            <CheckCircle2 className="mx-auto h-8 w-8 text-pak-600" />
            <h2 className="mt-3 font-display text-base text-pak-900">Password Updated!</h2>
            <p className="mt-2 text-muted leading-relaxed">
              Your password has been reset successfully. Redirecting you to the sign in page…
            </p>
            <div className="mt-5">
              <Link href="/login" className="btn-primary !px-5 !py-2.5 !text-xs">
                Sign in now
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="label" htmlFor="password">
                New password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-muted/70" />
                <input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="field !pl-10"
                  disabled={loading}
                />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="confirmPassword">
                Confirm new password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-muted/70" />
                <input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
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
                  <Loader2 className="h-4 w-4 animate-spin" /> Updating password…
                </>
              ) : (
                <>
                  Update password <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

