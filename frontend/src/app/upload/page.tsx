"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  FileText,
  Loader2,
  MessageSquareText,
  RefreshCw,
  X,
} from "lucide-react";
import { ApiError, ingestDocument } from "@/lib/api";
import { ALLOWED_EXTENSIONS, DOCUMENT_TYPES, PROVINCES } from "@/lib/constants";
import type { IngestMetadata, IngestResponse } from "@/lib/types";
import { cn } from "@/lib/utils";
import ProtectedRoute from "@/components/ProtectedRoute";

type Phase = "idle" | "uploading" | "processing" | "success" | "error";

const PRESETS = [
  "Master Services Agreement (MSA)",
  "Non-Disclosure Agreement (NDA)",
  "Employment Agreement",
  "Commercial Lease Agreement",
  "Statutory Act / Regulation",
  "Constitution & Bylaws",
];

const EMPTY: IngestMetadata = {
  country: "",
  province: "Federal / National",
  law_name: "",
  year: "",
  document_type: "contract",
  source_url: "",
  effective_date: "",
  version: "",
};

function fmtSize(b: number) {
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

function UploadContent() {
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<IngestMetadata>(EMPTY);
  const [phase, setPhase] = useState<Phase>("idle");
  const [pct, setPct] = useState(0);
  const [result, setResult] = useState<IngestResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [fileError, setFileError] = useState("");
  const [drag, setDrag] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<(() => void) | null>(null);

  const busy = phase === "uploading" || phase === "processing";
  const set = (k: keyof IngestMetadata, v: string) => setMeta((m) => ({ ...m, [k]: v }));

  const pick = (f: File | undefined | null) => {
    if (!f) return;
    const ext = "." + (f.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setFile(null);
      setFileError(`${ext} files are not supported. Use PDF, TXT, PNG, JPG or JPEG.`);
      return;
    }
    setFileError("");
    setFile(f);
    // Suggest a law name from the file name if still empty
    if (!meta.law_name) {
      const guess = f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
      set("law_name", guess);
    }
  };

  const reset = () => {
    setFile(null);
    setMeta(EMPTY);
    setPhase("idle");
    setPct(0);
    setResult(null);
    setError(null);
    setFileError("");
    if (inputRef.current) inputRef.current.value = "";
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!file) {
      setFileError("Choose a file to upload.");
      return;
    }
    if (!meta.law_name.trim()) return;

    setError(null);
    setResult(null);
    setPct(0);
    setPhase("uploading");

    const { promise, abort } = ingestDocument(
      file,
      { ...meta, law_name: meta.law_name.trim(), version: meta.version.trim() || "unknown" },
      { onProgress: setPct, onUploaded: () => setPhase("processing") }
    );
    abortRef.current = abort;

    try {
      const r = await promise;
      setResult(r);
      setPhase("success");
    } catch (err) {
      if (err instanceof ApiError && err.message === "Upload cancelled.") {
        setPhase("idle");
        return;
      }
      setError(
        err instanceof ApiError ? err : new ApiError("Upload failed unexpectedly. Please try again.")
      );
      setPhase("error");
    } finally {
      abortRef.current = null;
    }
  };

  // ------------------------------------------------------------------ success
  if (phase === "success" && result) {
    const empty = result.chunks_indexed === 0;
    return (
      <div className="mx-auto max-w-2xl px-5 py-14">
        <div className="pleading animate-rise px-8 py-9 pl-10">
          <div className="flex items-center gap-3">
            {empty ? (
              <AlertTriangle className="text-brass-600" size={30} />
            ) : (
              <CheckCircle2 className="text-pak-600" size={30} />
            )}
            <h1 className="font-display text-3xl text-pak-900">
              {empty ? "Uploaded, but nothing was readable" : "Added to the library"}
            </h1>
          </div>

          <p className="mt-3 text-[16px] leading-relaxed text-muted">
            {empty
              ? result.message || "No extractable text found in the uploaded file. Try a clearer scan or a text-based PDF."
              : `“${meta.law_name}” is now searchable. You can ask about it straight away.`}
          </p>

          <dl className="mt-7 grid grid-cols-3 gap-4">
            {[
              ["Pages read", result.pages],
              ["Chunks indexed", result.chunks_indexed],
              ["File type", result.file_type.toUpperCase()],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-lg bg-pak-50 px-4 py-3">
                <dt className="text-[13px] text-muted">{k}</dt>
                <dd className="font-display text-2xl text-pak-800">{v}</dd>
              </div>
            ))}
          </dl>

          {result.cleaning_stats && Object.keys(result.cleaning_stats).length > 0 && (
            <p className="mt-5 flex flex-wrap items-center gap-2 text-[13px] text-muted">
              Text cleaning:
              {Object.entries(result.cleaning_stats).map(([k, v]) => (
                <span key={k} className="rounded-full bg-lapis-50 px-2.5 py-1 font-medium text-lapis-700">
                  {k.replace(/_/g, " ")} × {v}
                </span>
              ))}
            </p>
          )}

          <p className="mt-5 break-all text-[12.5px] text-muted/80">Document ID: {result.document_id}</p>

          <div className="mt-8 flex flex-wrap gap-3">
            {!empty && (
              <Link href={`/ask?law=${encodeURIComponent(meta.law_name)}`} className="btn-primary">
                <MessageSquareText size={18} /> Ask about this law
              </Link>
            )}
            <button type="button" className="btn-ghost" onClick={reset}>Add another</button>
            <Link href="/documents" className="btn-ghost">View library</Link>
          </div>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------- form
  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <header>
        <p className="text-[13px] font-semibold uppercase tracking-wider text-brass-600">Knowledge Ingestion</p>
        <h1 className="font-display text-[clamp(2rem,4.5vw,2.8rem)] leading-tight text-pak-900">
          Upload a legal document
        </h1>
        <p className="mt-2 max-w-xl text-[16.5px] leading-relaxed text-muted">
          Upload contracts, agreements, statutes, constitutions, judgments, or scanned legal pages. The document is automatically cleaned, parsed into clauses, and indexed into the vector database.
        </p>
      </header>

      <form onSubmit={submit} className="mt-8 space-y-8" noValidate>
        {/* file */}
        <section aria-labelledby="file-h">
          <h2 id="file-h" className="label !text-base">1. The document</h2>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              if (!busy) pick(e.dataTransfer.files?.[0]);
            }}
            className={cn(
              "rounded-xl border-2 border-dashed p-8 text-center transition-colors",
              drag ? "border-pak-600 bg-pak-50" : "border-pak-800/25 bg-white",
              file && "border-solid border-pak-600/40"
            )}
          >
            <input
              ref={inputRef}
              id="file-input"
              type="file"
              className="sr-only"
              accept={ALLOWED_EXTENSIONS.join(",")}
              disabled={busy}
              onChange={(e) => pick(e.target.files?.[0])}
            />

            {file ? (
              <div className="flex items-center gap-4 text-left">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-pak-50 text-pak-700">
                  <FileText size={26} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-pak-900">{file.name}</p>
                  <p className="text-[13.5px] text-muted">{fmtSize(file.size)}</p>
                </div>
                {!busy && (
                  <button
                    type="button"
                    aria-label="Remove file"
                    onClick={() => {
                      setFile(null);
                      if (inputRef.current) inputRef.current.value = "";
                    }}
                    className="rounded-md p-2 text-muted hover:bg-pak-50 hover:text-verdict"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>
            ) : (
              <>
                <FileUp className="mx-auto text-pak-600" size={36} />
                <p className="mt-3 text-[16px] font-medium text-pak-900">Drop a file here</p>
                <p className="mt-1 text-[14px] text-muted">PDF, TXT, PNG, JPG or JPEG</p>
                <label htmlFor="file-input" className="btn-ghost mt-4 cursor-pointer">
                  Choose a file
                </label>
              </>
            )}
          </div>
          {fileError && (
            <p role="alert" className="mt-2 text-sm font-medium text-verdict">{fileError}</p>
          )}
        </section>

        {/* metadata */}
        <section aria-labelledby="meta-h" className="space-y-5">
          <h2 id="meta-h" className="label !text-base">2. About the document</h2>

          <div>
            <label htmlFor="law_name" className="label">Document title *</label>
            <input
              id="law_name"
              className="field"
              required
              value={meta.law_name}
              onChange={(e) => set("law_name", e.target.value)}
              placeholder="e.g. Master Services Agreement or Companies Act"
              disabled={busy}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={busy}
                  onClick={() => set("law_name", p)}
                  className="rounded-full border border-pak-800/20 bg-white px-3 py-1 text-[13px] text-pak-800 hover:bg-pak-50"
                >
                  {p}
                </button>
              ))}
            </div>
            <p className="hint">
              Use a consistent title for related files. The Ask page filters on it.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="document_type" className="label">Type</label>
              <select
                id="document_type"
                className="field"
                value={meta.document_type}
                onChange={(e) => set("document_type", e.target.value)}
                disabled={busy}
              >
                {DOCUMENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="province" className="label">Jurisdiction</label>
              <select
                id="province"
                className="field"
                value={meta.province}
                onChange={(e) => set("province", e.target.value)}
                disabled={busy}
              >
                {PROVINCES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="country" className="label">Country / Origin</label>
              <input
                id="country"
                className="field"
                placeholder="e.g. United States, UK, Global"
                value={meta.country}
                onChange={(e) => set("country", e.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label htmlFor="year" className="label">Year</label>
              <input
                id="year"
                className="field"
                inputMode="numeric"
                maxLength={4}
                value={meta.year}
                onChange={(e) => set("year", e.target.value.replace(/\D/g, ""))}
                placeholder="2024"
                disabled={busy}
              />
            </div>
            <div>
              <label htmlFor="effective_date" className="label">Effective date</label>
              <input
                id="effective_date"
                type="date"
                className="field"
                value={meta.effective_date}
                onChange={(e) => set("effective_date", e.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label htmlFor="version" className="label">Version</label>
              <input
                id="version"
                className="field"
                value={meta.version}
                onChange={(e) => set("version", e.target.value)}
                placeholder="e.g. Version 2.1 or 2024 Revision"
                disabled={busy}
              />
            </div>
          </div>

          <div>
            <label htmlFor="source_url" className="label">Official source / reference link</label>
            <input
              id="source_url"
              type="url"
              className="field"
              value={meta.source_url}
              onChange={(e) => set("source_url", e.target.value)}
              placeholder="https://example.com/legal-document"
              disabled={busy}
            />
            <p className="hint">Shown beside every citation so readers can verify the original source.</p>
          </div>
        </section>

        {/* progress */}
        {busy && (
          <div role="status" aria-live="polite" className="tab-card p-5">
            <div className="flex items-center gap-3">
              <Loader2 className="animate-spin text-pak-600" size={20} />
              <p className="font-semibold text-pak-900">
                {phase === "uploading" ? `Uploading… ${pct}%` : "Indexing the document…"}
              </p>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-pak-100">
              <div
                className={cn(
                  "h-full rounded-full bg-pak-600 transition-[width]",
                  phase === "processing" && "w-full animate-pulse"
                )}
                style={phase === "uploading" ? { width: `${pct}%` } : undefined}
              />
            </div>
            {phase === "processing" && (
              <p className="mt-3 text-[14px] leading-relaxed text-muted">
                The server is reading pages, running OCR where needed, cleaning the text, creating
                embeddings and saving them to Qdrant. Large PDFs can take a few minutes. Keep this tab open.
              </p>
            )}
          </div>
        )}

        {/* error */}
        {phase === "error" && error && (
          <div role="alert" className="flex gap-4 rounded-xl border border-verdict/30 bg-white p-5 shadow-file">
            <AlertTriangle className="mt-0.5 shrink-0 text-verdict" />
            <div>
              <p className="font-semibold text-verdict">
                {error.status === 429 ? "Embedding quota reached" : "The document was not added"}
              </p>
              <p className="mt-1 text-[15px] leading-relaxed text-muted">{error.message}</p>
              {error.retryable && (
                <p className="mt-2 text-[14px] text-muted">
                  Nothing was indexed. Wait a minute and try again.
                </p>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {busy ? (
            <button type="button" className="btn-ghost" onClick={() => abortRef.current?.()}>
              Stop waiting
            </button>
          ) : (
            <button type="submit" className="btn-primary" disabled={!file || !meta.law_name.trim()}>
              {phase === "error" ? <RefreshCw size={18} /> : <FileUp size={18} />}
              {phase === "error" ? "Try again" : "Add to library"}
            </button>
          )}
          {!busy && (file || meta.law_name) && (
            <button type="button" className="btn-ghost" onClick={reset}>Clear form</button>
          )}
        </div>
      </form>
    </div>
  );
}

export default function UploadPage() {
  return (
    <ProtectedRoute>
      <UploadContent />
    </ProtectedRoute>
  );
}
