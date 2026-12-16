"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowUp,
  Check,
  Copy,
  FilePlus2,
  Loader2,
  RefreshCw,
  Scale,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { PROVINCES, SAMPLE_QUESTIONS } from "@/lib/constants";
import type { Turn } from "@/lib/types";
import { cn, formatTime, loadJSON, saveJSON, uid } from "@/lib/utils";
import AnswerRenderer from "@/components/AnswerRenderer";
import SourceCard from "@/components/SourceCard";
import { Lightbox } from "@/components/ImageViewer";
import ArchImage from "@/components/ArchImage";

const TURNS_KEY = "pla.turns.v1";
const FILTERS_KEY = "pla.filters.v1";
const MAX_SAVED = 20;

interface Filters {
  province: string;
  law: string;
  topK: number;
}

const STAGES = [
  "Searching indexed legal documents…",
  "Analyzing relevant clauses and sections…",
  "Synthesizing answer with verified citations…",
];

function Thinking() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => Math.min(v + 1, STAGES.length - 1)), 2600);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="flex items-center gap-4 py-2" role="status" aria-live="polite">
      <svg width="46" height="40" viewBox="0 0 46 40" aria-hidden="true" className="shrink-0">
        <g className="origin-[23px_8px] animate-beam">
          <path d="M3 9 Q23 3 43 9" fill="none" stroke="#B98B2E" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M5 10 L1 22 H11 Z M41 10 L35 22 H45 Z" fill="#D2A649" />
        </g>
        <rect x="21.8" y="6" width="2.4" height="28" fill="#B98B2E" />
        <rect x="13" y="34" width="20" height="3.5" rx="1.5" fill="#B98B2E" />
      </svg>
      <p className="text-[15.5px] text-muted">{STAGES[i]}</p>
    </div>
  );
}

export default function AskClient() {
  const params = useSearchParams();

  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [filters, setFilters] = useState<Filters>({ province: "", law: "", topK: 5 });
  const [showFilters, setShowFilters] = useState(false);
  const [laws, setLaws] = useState<string[]>([]);
  const [formError, setFormError] = useState("");
  const [lightbox, setLightbox] = useState<{ src: string; title: string } | null>(null);
  const [active, setActive] = useState<{ turnId: string; n: number } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const [ready, setReady] = useState(false);
  const autoAsked = useRef(false);
  const taRef = useRef<HTMLTextAreaElement>(null);

  // ---- hydrate saved history + filters, then apply URL presets -------------
  useEffect(() => {
    const saved = loadJSON<Turn[]>(TURNS_KEY, []);
    setTurns(saved);

    const f = loadJSON<Filters>(FILTERS_KEY, { province: "", law: "", topK: 5 });
    const urlLaw = params?.get("law");
    const urlProvince = params?.get("province");
    const next: Filters = {
      province: urlProvince ?? f.province,
      law: urlLaw ?? f.law,
      topK: f.topK || 5,
    };
    setFilters(next);
    if (urlLaw || urlProvince) setShowFilters(true);
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Only persist after hydration, otherwise the empty initial state would
  // overwrite what is saved in localStorage.
  useEffect(() => {
    if (!ready) return;
    saveJSON(
      TURNS_KEY,
      turns.filter((t) => t.status === "done").slice(-MAX_SAVED)
    );
  }, [turns, ready]);

  useEffect(() => {
    if (ready) saveJSON(FILTERS_KEY, filters);
  }, [filters, ready]);

  // ---- law names for the filter dropdown ------------------------------------
  useEffect(() => {
    api
      .documents()
      .then((r) => {
        const names = Array.from(
          new Set(r.documents.map((d) => (d.law_name || "").trim()).filter(Boolean))
        ).sort();
        setLaws(names);
      })
      .catch(() => setLaws([]));
  }, []);

  // ---- ask ------------------------------------------------------------------
  const patchTurn = useCallback((id: string, patch: Partial<Turn>) => {
    setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const submit = useCallback(
    async (raw: string, f: Filters) => {
      const q = raw.trim();
      if (q.length < 3) {
        setFormError("Type at least 3 characters.");
        return;
      }
      setFormError("");

      const id = uid();
      const turn: Turn = {
        id,
        question: q,
        province: f.province,
        law_name: f.law,
        top_k: f.topK,
        status: "loading",
        createdAt: Date.now(),
      };
      setTurns((all) => [...all, turn]);
      setQuestion("");
      if (taRef.current) taRef.current.style.height = "auto";

      requestAnimationFrame(() =>
        document.getElementById(`turn-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
      );

      try {
        const res = await api.ask({
          question: q,
          province: f.province || null,
          law_name: f.law || null,
          top_k: f.topK,
        });
        patchTurn(id, {
          status: "done",
          answer: res.answer,
          sources: res.sources,
          disclaimer: res.disclaimer,
        });
      } catch (e) {
        const msg =
          e instanceof ApiError
            ? e.message
            : "Something went wrong while asking. Please try again.";
        patchTurn(id, { status: "error", error: msg });
      }
    },
    [patchTurn]
  );

  // auto-ask from ?q=
  useEffect(() => {
    const q = params?.get("q");
    if (!ready || !q || autoAsked.current) return;
    autoAsked.current = true;
    submit(q, filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, params, submit]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit(question, filters);
    }
  };

  const autosize = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 168) + "px";
  };

  // ---- source interaction ---------------------------------------------------
  const jumpToSource = (turnId: string, n: number) => {
    setActive({ turnId, n });
    document
      .getElementById(`${turnId}-s${n}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => setActive(null), 1400);
  };

  const copyTurn = async (t: Turn) => {
    const refs = (t.sources || [])
      .map((s, i) => `[S${i + 1}] ${s.law_name}, section ${s.section}, page ${s.page}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(`Q: ${t.question}\n\n${t.answer}\n\nSources:\n${refs}`);
      setCopied(t.id);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      /* clipboard blocked */
    }
  };

  const activeFilterCount = [filters.province, filters.law].filter(Boolean).length;

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-4xl flex-col px-5">
      <div className="flex-1 pb-6 pt-10">
        {/* ---------- empty state ---------- */}
        {turns.length === 0 && (
          <section className="animate-rise pt-4">
            <div className="grid items-center gap-10 md:grid-cols-[1fr_200px]">
              <div>
                <p className="text-[13px] font-semibold uppercase tracking-wider text-brass-600">
                  Universal Legal Assistant
                </p>
                <h1 className="mt-1 font-display text-[clamp(2rem,5vw,3rem)] leading-[1.1] text-pak-900">
                  What would you like to know?
                </h1>
                <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted">
                  Ask questions about your uploaded contracts, statutes, constitutions, agreements, or judgments. Every answer is grounded in your library with verifiable section and page citations.
                </p>
              </div>
              <ArchImage
                src="/images/legal-courthouse.svg"
                alt="Universal Court of Justice"
                className="hidden w-[200px] md:block"
              />
            </div>

            <h2 className="mb-3 mt-8 font-display text-lg text-pak-900">Try one of these</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {SAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submit(q, filters)}
                  className="tab-card p-4 text-left text-[15.5px] font-medium leading-snug text-pak-900 transition hover:border-pak-600 hover:bg-pak-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* ---------- conversation ---------- */}
        {turns.length > 0 && (
          <div className="mb-6 flex items-center justify-between">
            <h1 className="font-display text-2xl text-pak-900">Your questions</h1>
            <button
              type="button"
              onClick={() => setTurns([])}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted hover:bg-white hover:text-verdict"
            >
              <Trash2 size={15} /> Clear history
            </button>
          </div>
        )}

        <div className="space-y-12">
          {turns.map((t) => (
            <section key={t.id} id={`turn-${t.id}`} className="scroll-mt-24">
              {/* question */}
              <header className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-[22px] leading-snug text-pak-900">{t.question}</h2>
                  <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-muted">
                    <span>{formatTime(t.createdAt)}</span>
                    <span>{t.province || "All jurisdictions"}</span>
                    <span>{t.law_name || "All documents"}</span>
                    <span>top {t.top_k} sources</span>
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Remove this question"
                  onClick={() => setTurns((all) => all.filter((x) => x.id !== t.id))}
                  className="rounded-md p-1.5 text-muted hover:bg-white hover:text-verdict"
                >
                  <X size={17} />
                </button>
              </header>

              {/* answer */}
              <div className="pleading mt-4 px-6 py-5 pl-8">
                {t.status === "loading" && <Thinking />}

                {t.status === "error" && (
                  <div role="alert" className="flex gap-3">
                    <AlertTriangle className="mt-0.5 shrink-0 text-verdict" size={20} />
                    <div>
                      <p className="font-semibold text-verdict">Could not get an answer</p>
                      <p className="mt-1 text-[15px] leading-relaxed text-muted">{t.error}</p>
                      <button
                        type="button"
                        className="btn-ghost mt-4 !py-2"
                        onClick={() => {
                          setTurns((all) => all.filter((x) => x.id !== t.id));
                          submit(t.question, {
                            province: t.province,
                            law: t.law_name,
                            topK: t.top_k,
                          });
                        }}
                      >
                        <RefreshCw size={15} /> Try again
                      </button>
                    </div>
                  </div>
                )}

                {t.status === "done" && t.answer && (
                  <>
                    <AnswerRenderer
                      text={t.answer}
                      sources={t.sources || []}
                      onCite={(n) => jumpToSource(t.id, n)}
                    />

                    {(t.sources || []).length === 0 && (
                      <Link
                        href="/upload"
                        className="mt-5 inline-flex items-center gap-2 text-[15px] font-semibold text-lapis-600 hover:underline"
                      >
                        <FilePlus2 size={16} /> Add the relevant law to the library
                      </Link>
                    )}

                    <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-pak-900/10 pt-4">
                      <button type="button" className="btn-ghost !px-3.5 !py-2 !text-sm" onClick={() => copyTurn(t)}>
                        {copied === t.id ? <Check size={15} /> : <Copy size={15} />}
                        {copied === t.id ? "Copied" : "Copy answer"}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost !px-3.5 !py-2 !text-sm"
                        onClick={() => {
                          setTurns((all) => all.filter((x) => x.id !== t.id));
                          submit(t.question, { province: t.province, law: t.law_name, topK: t.top_k });
                        }}
                      >
                        <RefreshCw size={15} /> Ask again
                      </button>
                    </div>

                    {t.disclaimer && (
                      <p className="mt-4 flex gap-2.5 rounded-lg bg-brass-100/60 px-3.5 py-3 text-[13.5px] leading-snug text-brass-700">
                        <Scale size={17} className="mt-px shrink-0" />
                        {t.disclaimer}
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* sources */}
              {t.status === "done" && (t.sources || []).length > 0 && (
                <div className="mt-6">
                  <h3 className="mb-3 font-display text-lg text-pak-900">
                    Sources <span className="text-muted">({t.sources!.length})</span>
                  </h3>
                  <div className="space-y-3">
                    {t.sources!.map((s, i) => (
                      <SourceCard
                        key={`${s.source_id}-${i}`}
                        source={s}
                        index={i + 1}
                        domId={`${t.id}-s${i + 1}`}
                        active={active?.turnId === t.id && active.n === i + 1}
                        onPreview={(src, title) => setLightbox({ src, title })}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>
          ))}
        </div>
      </div>

      {/* ---------- composer ---------- */}
      <div className="sticky bottom-0 z-30 -mx-5 bg-gradient-to-t from-paper via-paper/95 to-paper/0 px-5 pb-5 pt-8">
        <div className="rounded-2xl border border-pak-900/15 bg-white p-3 shadow-lift">
          {showFilters && (
            <div className="mb-3 grid gap-4 rounded-xl bg-pak-50 p-4 sm:grid-cols-3">
              <div>
                <label htmlFor="f-province" className="label">Province</label>
                <select
                  id="f-province"
                  className="field"
                  value={filters.province}
                  onChange={(e) => setFilters({ ...filters, province: e.target.value })}
                >
                  <option value="">All jurisdictions</option>
                  {PROVINCES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="f-law" className="label">Document title</label>
                <select
                  id="f-law"
                  className="field"
                  value={filters.law}
                  onChange={(e) => setFilters({ ...filters, law: e.target.value })}
                >
                  <option value="">All documents</option>
                  {laws.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                  {filters.law && !laws.includes(filters.law) && (
                    <option value={filters.law}>{filters.law}</option>
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="f-topk" className="label">
                  Sources to read: <span className="text-pak-600">{filters.topK}</span>
                </label>
                <input
                  id="f-topk"
                  type="range"
                  min={1}
                  max={15}
                  value={filters.topK}
                  onChange={(e) => setFilters({ ...filters, topK: Number(e.target.value) })}
                  className="mt-3 w-full accent-pak-700"
                />
              </div>
              <p className="hint sm:col-span-3 !mt-0">
                Jurisdiction and document title match what was indexed during upload.
              </p>
            </div>
          )}

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              aria-label="Filters"
              className={cn(
                "relative mb-0.5 shrink-0 rounded-lg border p-3 transition-colors",
                showFilters
                  ? "border-pak-700 bg-pak-700 text-white"
                  : "border-pak-900/15 text-pak-800 hover:bg-pak-50"
              )}
            >
              <SlidersHorizontal size={19} />
              {activeFilterCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brass-400 text-[11px] font-bold text-pak-950">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <label htmlFor="question" className="sr-only">Your legal question</label>
            <textarea
              id="question"
              ref={taRef}
              rows={1}
              maxLength={3000}
              value={question}
              placeholder="Ask about a clause, agreement, statutory provision, or legal notice…"
              onChange={(e) => {
                setQuestion(e.target.value);
                setFormError("");
                autosize(e.target);
              }}
              onKeyDown={onKeyDown}
              className="max-h-[168px] min-h-[48px] flex-1 resize-none bg-transparent px-2 py-3 text-[16px] leading-snug text-ink placeholder:text-muted/70 focus:outline-none focus-visible:outline-none"
            />

            <button
              type="button"
              onClick={() => submit(question, filters)}
              disabled={question.trim().length < 3}
              aria-label="Send question"
              className="btn-primary mb-0.5 !rounded-xl !px-4 !py-3"
            >
              {turns.some((t) => t.status === "loading") ? (
                <Loader2 size={19} className="animate-spin" />
              ) : (
                <ArrowUp size={19} />
              )}
            </button>
          </div>

          <div className="mt-1 flex justify-between px-1 text-[12px] text-muted">
            <span className={formError ? "font-semibold text-verdict" : ""}>
              {formError || "Enter to send, Shift+Enter for a new line"}
            </span>
            <span>{question.length}/3000</span>
          </div>
        </div>
      </div>

      {lightbox && (
        <Lightbox src={lightbox.src} title={lightbox.title} onClose={() => setLightbox(null)} />
      )}
    </div>
  );
}
