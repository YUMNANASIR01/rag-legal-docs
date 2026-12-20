"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, KeyRound, Loader2, AlertTriangle, Download, Copy, Check } from "lucide-react";
import { getApiBase } from "@/lib/api";
import { supabase } from "@/lib/supabase/client";
import ProtectedRoute from "@/components/ProtectedRoute";

export default function TwoFactorPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [isEnabled, setIsEnabled] = useState(false);
  const [secret, setSecret] = useState("");
  const [otpauthUrl, setOtpauthUrl] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const authHeaders = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return {
      "Content-Type": "application/json",
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    };
  };

  useEffect(() => {
    (async () => {
      try {
        const headers = await authHeaders();
        const res = await fetch(`${getApiBase()}/api/2fa/status`, { headers });
        const data = await res.json();
        setIsEnabled(Boolean(data.is_enabled));
        if (!data.is_enabled) {
          const setupRes = await fetch(`${getApiBase()}/api/2fa/setup`, {
            method: "POST",
            headers,
          });
          const setupData = await setupRes.json();
          setSecret(setupData.secret || "");
          setOtpauthUrl(setupData.otpauth_url || "");
          setRecoveryCodes(setupData.recovery_codes || []);
        }
      } catch {
        setError("Could not load 2FA status.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const downloadRecoveryCodes = () => {
    const content = [
      "Legal Assistant - 2FA Backup Recovery Codes",
      "Keep these codes safe. Each code can be used once if you lose your authenticator app.",
      "",
      ...recoveryCodes.map((c, i) => `${i + 1}. ${c}`),
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "2fa-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${getApiBase()}/api/2fa/verify`, {
        method: "POST",
        headers,
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Invalid code.");
      }
      sessionStorage.setItem("2fa_verified", "true");
      router.push("/admin");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ProtectedRoute>
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] items-center justify-center px-5 py-8">
        <div
          className={`relative w-full overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 shadow-sm ${
            !isEnabled ? "max-w-3xl" : "max-w-md"
          }`}
        >
          {/* Left accent bar matching Admin Console theme */}
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-400 via-indigo-500 to-indigo-600"
          />

          {/* Header */}
          <div className="flex items-center gap-3.5 border-b border-slate-100 pb-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0b0e28] text-[#d7bc92] shadow-sm">
              <ShieldCheck size={22} />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                {isEnabled ? "Two-Factor Verification" : "Mandatory 2FA Setup"}
              </h1>
              <p className="text-xs text-slate-500">
                Protect your account with Google or Microsoft Authenticator
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 className="animate-spin" size={18} /> Loading 2FA configuration...
            </div>
          ) : !isEnabled && secret ? (
            <div className="mt-5 grid gap-6 md:grid-cols-2">
              {/* Left Column: QR Code + Setup Key */}
              <div className="flex flex-col items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-center">
                <div className="w-full text-left">
                  <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                    Step 1
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-slate-900">
                    Scan QR Code or Enter Key
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Open your authenticator app and scan the code below.
                  </p>
                </div>

                {otpauthUrl && (
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=168x168&data=${encodeURIComponent(
                      otpauthUrl
                    )}`}
                    alt="2FA QR Code"
                    className="my-4 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm"
                  />
                )}

                <div className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="flex-1 truncate font-mono text-[11px] font-semibold text-slate-800" title={secret}>
                    {secret}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(secret);
                      setCopiedSecret(true);
                      setTimeout(() => setCopiedSecret(false), 1800);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    {copiedSecret ? <Check size={12} /> : <Copy size={12} />}
                    {copiedSecret ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              {/* Right Column: Backup Recovery Codes + Verification Form */}
              <div className="flex flex-col justify-between gap-4">
                {recoveryCodes.length > 0 && (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                          Step 2
                        </span>
                        <p className="mt-1 text-sm font-semibold text-slate-900">
                          Backup Recovery Codes
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(recoveryCodes.join("\n"));
                            setCopiedCodes(true);
                            setTimeout(() => setCopiedCodes(false), 1800);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {copiedCodes ? <Check size={12} /> : <Copy size={12} />}
                          {copiedCodes ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          onClick={downloadRecoveryCodes}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          <Download size={12} /> .txt
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Save these one-time codes safely in case you lose your authenticator app.
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-xs">
                      {recoveryCodes.map((c) => (
                        <span
                          key={c}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center font-semibold tracking-wider text-slate-800"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleVerify} className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4">
                  <div>
                    <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                      Step 3
                    </span>
                    <label className="mt-1.5 block text-sm font-semibold text-slate-900">
                      Enter 6-Digit Verification Code
                    </label>
                    <div className="relative mt-2">
                      <KeyRound
                        size={16}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                        placeholder="123456"
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 font-mono text-base font-semibold tracking-[0.25em] text-slate-900 placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {error && (
                    <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                      <AlertTriangle size={14} /> {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={busy || code.length !== 6}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {busy && <Loader2 className="animate-spin" size={16} />}
                    Enable 2FA &amp; Continue
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <form onSubmit={handleVerify} className="mt-5 space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-semibold text-slate-900">
                    {useRecovery ? "8-Char Backup Recovery Code" : "6-Digit Authenticator Code"}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setUseRecovery((v) => !v);
                      setCode("");
                      setError("");
                    }}
                    className="text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    {useRecovery ? "Use 6-digit code" : "Lost app? Use recovery code"}
                  </button>
                </div>
                <div className="relative mt-2">
                  <KeyRound
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    maxLength={useRecovery ? 8 : 6}
                    required
                    value={code}
                    onChange={(e) =>
                      setCode(
                        useRecovery
                          ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                          : e.target.value.replace(/\D/g, "")
                      )
                    }
                    placeholder={useRecovery ? "A1B2C3D4" : "123456"}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 font-mono text-base font-semibold tracking-[0.25em] text-slate-900 placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  <AlertTriangle size={14} /> {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy || (useRecovery ? code.length !== 8 : code.length !== 6)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy && <Loader2 className="animate-spin" size={16} />}
                Verify &amp; Continue
              </button>
            </form>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
