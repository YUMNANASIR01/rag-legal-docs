"use client";

import { useEffect, useState } from "react";
import { KeyRound, X } from "lucide-react";
import { getByokGeminiKey, setByokGeminiKey } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function ByokKeyButton() {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [hasKey, setHasKey] = useState(false);

  useEffect(() => {
    const saved = getByokGeminiKey();
    setKey(saved);
    setHasKey(Boolean(saved));
  }, []);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setByokGeminiKey(key);
    setHasKey(Boolean(key.trim()));
    setOpen(false);
  };

  const clear = () => {
    setKey("");
    setByokGeminiKey("");
    setHasKey(false);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={hasKey ? "Using your own Gemini API key (BYOK)" : "Using default Gemini API key (click to set your own)"}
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
        <div className="absolute right-0 top-full z-50 mt-2 w-80 rounded-xl border border-pak-900/15 bg-white p-4 text-pak-900 shadow-xl">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-pak-900">Gemini API Key (BYOK)</h3>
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
            Optional: Enter your own Gemini API key. Leave empty to use the default server key.
          </p>
          <form onSubmit={save} className="mt-3 space-y-2.5">
            <input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Paste your Gemini API key..."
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
