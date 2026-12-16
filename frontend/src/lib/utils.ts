import clsx, { type ClassValue } from "clsx";

export const cn = (...inputs: ClassValue[]) => clsx(inputs);

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// Cosine similarity from Qdrant, roughly 0..1.
export function relevance(score: number): { label: string; tone: "high" | "mid" | "low" } {
  if (score >= 0.75) return { label: "Strong match", tone: "high" };
  if (score >= 0.6) return { label: "Good match", tone: "mid" };
  return { label: "Loose match", tone: "low" };
}

export function titleCaseType(t?: string | null): string {
  if (!t) return "Unknown";
  return t.toUpperCase();
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function loadJSON<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked */
  }
}
