"use client";

import { useEffect, useState } from "react";
import { api, getApiBase } from "@/lib/api";
import { cn } from "@/lib/utils";

type State = "checking" | "online" | "offline";

export function useBackendStatus(intervalMs = 15000) {
  const [state, setState] = useState<State>("checking");
  const [detail, setDetail] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await api.health();
        if (!cancelled) {
          if (res?.status === "ok") {
            setState("online");
            setDetail("Backend and Qdrant connected");
          } else {
            setState("offline");
            setDetail(res?.qdrant ? `Qdrant: ${res.qdrant}` : "Degraded");
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setState("offline");
          const msg = err instanceof Error ? err.message : "Service unreachable";
          setDetail(msg);
        }
      }
    };

    check();
    const t = setInterval(check, intervalMs);

    // Re-check immediately when the window regains focus
    const onFocus = () => {
      check();
    };
    window.addEventListener("focus", onFocus);

    return () => {
      cancelled = true;
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [intervalMs]);

  return { state, detail };
}

export default function BackendStatus({ className }: { className?: string }) {
  const { state, detail } = useBackendStatus();
  const base = typeof window !== "undefined" ? getApiBase() : "http://localhost:8000";

  const label =
    state === "online"
      ? "Backend and Qdrant connected"
      : state === "offline"
      ? detail
        ? `Backend offline (${base}): ${detail}`
        : `Backend offline (${base})`
      : "Checking backend…";

  return (
    <span
      className={cn("inline-flex items-center gap-2 text-[13px]", className)}
      title={label}
      role="status"
    >
      <span
        className={cn(
          "h-2.5 w-2.5 rounded-full",
          state === "online" && "bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,.25)]",
          state === "offline" && "bg-red-400 shadow-[0_0_0_3px_rgba(248,113,113,.25)]",
          state === "checking" && "animate-pulse bg-brass-300"
        )}
      />
      <span className="hidden sm:inline">
        {state === "online" ? "Online" : state === "offline" ? "Offline" : "Checking"}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
