"use client";

import { useEffect, useState } from "react";
import { KeyRound, X } from "lucide-react";
import { getByokGeminiKey, setByokGeminiKey } from "@/lib/api";
import { cn } from "@/lib/utils";

const PROVIDERS = {
  gemini: { label: "Google Gemini", models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"] },
  openai: { label: "OpenAI", models: ["gpt-4.1", "gpt-4.1-mini", "gpt-4o-mini"] },
  deepseek: { label: "DeepSeek", models: ["deepseek-chat", "deepseek-reasoner"] },
} as const;

type ProviderKey = keyof typeof PROVIDERS;

export default function ByokKeyButton() {
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<ProviderKey>("gemini");
  const [model, setModel] = useState<string>(PROVIDERS.gemini.models[0]);
  const [key, setKey] = useState("");
  const [hasKey, setHasKey] = useState(false);

  useEffect(() => {
    const saved = getByokGeminiKey();
    setKey(saved);
    setHasKey(Boolean(saved));
    if (typeof window !== "undefined") {
      const sp = (localStorage.getItem("byok_ai_provider") || "gemini") as ProviderKey;
      if (sp in PROVIDERS) {
        setProvider(sp);
        setModel(localStorage.getItem("byok_ai_model") || PROVIDERS[sp].models[0]);
      }
    }
  }, []);

  const handleProviderChange = (next: ProviderKey) => {
    setProvider(next);
    setModel(PROVIDERS[next].models[0]);
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setByokGeminiKey(key);
    if (typeof window !== "undefined") {
      localStorage.setItem("byok_ai_provider", provider);
      localStorage.setItem("byok_ai_model", model);
    }
    setHasKey(Boolean(key.trim()));
    setOpen(false);
  };

  const clear = () => {
    setKey("");
    setByokGeminiKey("");
    if (typeof window !== "undefined") {
      localStorage.removeItem("byok_ai_provider");
      localStorage.removeItem("byok_ai_model");
    }
    setHasKey(false);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={hasKey ? `BYOK Active (${PROVIDERS[provider].label})` : "Use default server key or set your own"}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
          hasKey
            ? "bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
            : "bg-white/10 text-white/80 hover:bg-white/15 hover:text-white"
        )}
      >
        <KeyRound size={14} />
        <span className="hidden xl:inline">{hasKey ? "BYOK Active" : "API Key"}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-pak-900/15 bg-white p-4 text-pak-900 shadow-xl">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-pak-900">AI Provider Key (BYOK)</h3>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-1 text-muted hover:bg-pak-50"
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>
          <p className="mt-1 text-xs text-muted">
            Select Gemini, OpenAI, or DeepSeek and enter your own API key. Leave empty to use the default server key.
          </p>
          <form onSubmit={save} className="mt-3 space-y-2.5">
            <select
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value as ProviderKey)}
              className="field !py-1.5 !text-xs"
            >
              {Object.entries(PROVIDERS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="field !py-1.5 !text-xs"
            >
              {PROVIDERS[provider].models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={`Paste your ${PROVIDERS[provider].label} API key...`}
              className="field !py-1.5 !text-xs"
            />
            <div className="flex items-center justify-end gap-2">
              {hasKey && (
                <button
                  type="button"
                  onClick={clear}
                  className="rounded-md px-2.5 py-1.5 text-xs font-medium text-verdict hover:bg-red-50"
                >
                  Use Default
                </button>
              )}
              <button
                type="submit"
                className="rounded-md bg-pak-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-pak-800"
              >
                Save Key
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
