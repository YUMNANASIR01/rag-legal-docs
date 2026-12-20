"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Trash2, Zap } from "lucide-react";
import { getApiBase } from "@/lib/api";
import { supabase } from "@/lib/supabase/client";
import ProtectedRoute from "@/components/ProtectedRoute";

interface ProviderMeta {
  name: string;
  label: string;
  base_url: string;
  default_model: string;
  models: string[];
}

interface SavedConfig {
  provider_name: string;
  selected_model: string;
  base_url: string;
  is_active: boolean;
  connection_status: string;
  updated_at?: string;
}

export default function AiProvidersPage() {
  const [providers, setProviders] = useState<ProviderMeta[]>([]);
  const [configs, setConfigs] = useState<SavedConfig[]>([]);
  const [selectedProvider, setSelectedProvider] = useState("deepseek");
  const [selectedModel, setSelectedModel] = useState("deepseek-chat");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const authHeaders = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return {
      "Content-Type": "application/json",
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    };
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await authHeaders();
      const base = getApiBase();
      const [mRes, cRes] = await Promise.all([
        fetch(`${base}/api/admin/ai-providers/models`),
        fetch(`${base}/api/admin/ai-providers`, { headers }),
      ]);
      const mData = await mRes.json();
      setProviders(mData.providers || []);
      if (cRes.ok) {
        const cData = await cRes.json();
        setConfigs(cData.configs || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const currentMeta = providers.find((p) => p.name === selectedProvider);

  const handleProviderChange = (name: string) => {
    setSelectedProvider(name);
    const meta = providers.find((p) => p.name === name);
    if (meta) setSelectedModel(meta.default_model);
    setApiKey("");
    setNotice(null);
  };

  const testConnection = async () => {
    setTesting(true);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${getApiBase()}/api/admin/ai-providers/test`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          provider_name: selectedProvider,
          api_key: apiKey.trim() || undefined,
          selected_model: selectedModel,
        }),
      });
      const data = await res.json();
      setNotice({ type: data.ok ? "ok" : "err", text: data.message || data.detail || "Test failed." });
    } finally {
      setTesting(false);
    }
  };

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim()) {
      setNotice({ type: "err", text: "Please enter an API key." });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${getApiBase()}/api/admin/ai-providers`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          provider_name: selectedProvider,
          api_key: apiKey.trim(),
          selected_model: selectedModel,
          is_active: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.detail || "Failed to save configuration." });
      } else {
        setApiKey("");
        setNotice({ type: "ok", text: `${selectedProvider.toUpperCase()} configuration saved and activated.` });
        load();
      }
    } finally {
      setSaving(false);
    }
  };

  const deleteConfig = async (name: string) => {
    if (!confirm(`Delete saved configuration for ${name}?`)) return;
    const headers = await authHeaders();
    await fetch(`${getApiBase()}/api/admin/ai-providers/${name}`, {
      method: "DELETE",
      headers,
    });
    load();
  };

  return (
    <ProtectedRoute>
      <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-sm">
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-400 via-indigo-500 to-indigo-600"
          />
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0b0e28] text-[#d7bc92]">
              <KeyRound size={20} />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                AI Provider &amp; Model Configuration
              </h1>
              <p className="text-xs text-slate-500">
                Configure DeepSeek (default), OpenAI, or Google Gemini with encrypted server-side API key storage.
              </p>
            </div>
          </div>
        </div>

        {notice && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium ${
              notice.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {notice.text}
          </div>
        )}

        <form onSubmit={saveConfig} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">AI Provider</label>
              <select
                value={selectedProvider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="field"
              >
                {providers.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">Model</label>
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="field"
              >
                {(currentMeta?.models || [selectedModel]).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label">API Key</label>
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={`Enter ${currentMeta?.label || selectedProvider} API key...`}
                className="field !pr-10"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label={showKey ? "Hide API key" : "Show API key"}
              >
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={testConnection}
              disabled={testing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
            >
              {testing ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
              Test Connection
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
              Save &amp; Activate
            </button>
          </div>
        </form>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Saved Provider Configurations</h2>
          {loading ? (
            <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
              <Loader2 size={15} className="animate-spin" /> Loading...
            </div>
          ) : configs.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">No providers configured yet.</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {configs.map((c) => (
                <div key={c.provider_name} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <p className="font-semibold uppercase text-slate-900">
                      {c.provider_name}{" "}
                      {c.is_active && (
                        <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Active
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {c.selected_model} • {c.base_url}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteConfig(c.provider_name)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
