"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  FilePlus2,
  FileText,
  Loader2,
  MessageSquareText,
  ScanText,
  Search,
  Trash2,
} from "lucide-react";
import { api, ApiError, ocrImageUrl } from "@/lib/api";
import type { DocumentItem } from "@/lib/types";
import { cn, titleCaseType } from "@/lib/utils";
import ConfirmDialog from "@/components/ConfirmDialog";
import ArchImage from "@/components/ArchImage";
import { ImageThumb, Lightbox } from "@/components/ImageViewer";
import ProtectedRoute from "@/components/ProtectedRoute";

type Kind = "all" | "pdf" | "image" | "txt";

const KINDS: { id: Kind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pdf", label: "PDF" },
  { id: "image", label: "Scanned images" },
  { id: "txt", label: "Text" },
];

function kindOf(d: DocumentItem): Kind {
  if (d.is_ocr_image) return "image";
  const t = (d.file_type || "").toLowerCase();
  if (t === "pdf") return "pdf";
  if (t === "txt") return "txt";
  return "all";
}

export default function DocumentsPage() {
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [toDelete, setToDelete] = useState<DocumentItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; title: string } | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setState("loading");
    try {
      const r = await api.documents();
      setDocs(r.documents);
      setState("ready");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load the library.");
      setState("error");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.filter((d) => {
      if (kind !== "all" && kindOf(d) !== kind) return false;
      if (!q) return true;
      return [d.law_name, d.filename, d.province, d.year, d.document_id]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [docs, query, kind]);

  const lawCount = useMemo(
    () => new Set(docs.map((d) => (d.law_name || "").trim()).filter(Boolean)).size,
    [docs]
  );
  const scanCount = docs.filter((d) => d.is_ocr_image).length;

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.deleteDocument(toDelete.document_id);
      setDocs((all) => all.filter((d) => d.document_id !== toDelete.document_id));
      setNotice(`Removed “${toDelete.law_name || toDelete.filename || "document"}” from the library.`);
      setToDelete(null);
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : "Delete failed.");
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ProtectedRoute>
      <div className="mx-auto max-w-6xl px-5 py-12">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wider text-brass-600">Knowledge Base</p>
          <h1 className="font-display text-[clamp(2rem,4.5vw,2.8rem)] leading-tight text-pak-900">
            Document Library
          </h1>
          <p className="mt-2 max-w-xl text-[16.5px] leading-relaxed text-muted">
            Every legal document the assistant can cite. Remove a document and its indexed vectors are removed from
            future answers.
          </p>
        </div>
        <Link href="/upload" className="btn-primary">
          <FilePlus2 size={18} /> Upload document
        </Link>
      </header>

      {/* summary */}
      {state === "ready" && docs.length > 0 && (
        <dl className="mt-8 grid grid-cols-3 divide-x divide-pak-900/10 overflow-hidden rounded-xl border border-pak-900/10 bg-white shadow-file">
          {[
            ["Documents", docs.length],
            ["Distinct titles", lawCount],
            ["Scanned pages", scanCount],
          ].map(([label, n]) => (
            <div key={label as string} className="px-5 py-4">
              <dt className="text-[13px] text-muted">{label}</dt>
              <dd className="font-display text-3xl text-pak-800">{n}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* controls */}
      {state === "ready" && docs.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <label htmlFor="doc-search" className="sr-only">Search the library</label>
            <input
              id="doc-search"
              className="field !pl-10"
              placeholder="Search by title, filename, jurisdiction or year"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="flex gap-1.5 rounded-lg bg-white p-1 shadow-file" role="tablist" aria-label="File type">
            {KINDS.map((k) => (
              <button
                key={k.id}
                role="tab"
                aria-selected={kind === k.id}
                type="button"
                onClick={() => setKind(k.id)}
                className={cn(
                  "rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors",
                  kind === k.id ? "bg-pak-700 text-white" : "text-pak-800 hover:bg-pak-50"
                )}
              >
                {k.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {notice && (
        <p role="status" className="mt-5 rounded-lg bg-pak-50 px-4 py-3 text-[14.5px] text-pak-800">
          {notice}
        </p>
      )}

      {/* states */}
      {state === "loading" && (
        <div className="mt-16 flex items-center justify-center gap-3 text-muted">
          <Loader2 className="animate-spin" size={20} /> Loading the library…
        </div>
      )}

      {state === "error" && (
        <div role="alert" className="mt-10 flex gap-4 rounded-xl border border-verdict/30 bg-white p-6 shadow-file">
          <AlertTriangle className="mt-0.5 shrink-0 text-verdict" />
          <div>
            <p className="font-semibold text-verdict">The library could not be loaded</p>
            <p className="mt-1 text-[15px] leading-relaxed text-muted">{error}</p>
            <button type="button" className="btn-ghost mt-4 !py-2" onClick={load}>Try again</button>
          </div>
        </div>
      )}

      {state === "ready" && docs.length === 0 && (
        <div className="mx-auto mt-14 grid max-w-3xl items-center gap-10 sm:grid-cols-[220px_1fr]">
          <ArchImage src="/images/legal-courthouse.svg" alt="Universal legal courthouse" className="mx-auto w-[220px]" />
          <div>
            <h2 className="font-display text-2xl text-pak-900">No documents indexed yet</h2>
            <p className="mt-2 text-[16px] leading-relaxed text-muted">
              Upload contracts, agreements, statutes, constitutions, or legal files and they will become searchable immediately.
            </p>
            <Link href="/upload" className="btn-primary mt-5">Upload your first document</Link>
          </div>
        </div>
      )}

      {state === "ready" && docs.length > 0 && filtered.length === 0 && (
        <p className="mt-12 text-center text-muted">Nothing matches that search.</p>
      )}

      {state === "ready" && filtered.length > 0 && (
        <ul className="mt-6 grid gap-4 md:grid-cols-2">
          {filtered.map((d) => {
            const imgId = d.is_ocr_image ? d.ocr_image_id || d.document_id : null;
            const title = d.law_name || d.filename || "Untitled document";
            return (
              <li key={d.document_id} className="tab-card flex overflow-hidden">
                <div
                  className={cn(
                    "w-1.5 shrink-0",
                    d.is_ocr_image ? "bg-lapis-600" : "bg-pak-600"
                  )}
                />
                <div className="flex min-w-0 flex-1 gap-4 p-4">
                  {imgId ? (
                    <ImageThumb
                      src={ocrImageUrl(imgId)}
                      alt={`Scan of ${title}`}
                      className="h-28 w-24 shrink-0"
                      onOpen={() => setLightbox({ src: ocrImageUrl(imgId), title })}
                    />
                  ) : (
                    <div className="flex h-28 w-24 shrink-0 items-center justify-center rounded-lg bg-pak-50 text-pak-600">
                      <FileText size={34} />
                    </div>
                  )}

                  <div className="flex min-w-0 flex-1 flex-col">
                    <h2 className="font-display text-[18px] leading-snug text-pak-900">{title}</h2>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-muted">
                      {d.province && <span>{d.province}</span>}
                      {d.year && <span>{d.year}</span>}
                      <span className="inline-flex items-center gap-1 font-semibold text-pak-700">
                        {d.is_ocr_image ? <ScanText size={14} /> : <FileText size={14} />}
                        {titleCaseType(d.file_type)}
                      </span>
                    </p>
                    {d.filename && (
                      <p className="mt-1 truncate text-[12.5px] text-muted/80" title={d.filename}>
                        {d.filename}
                      </p>
                    )}
                    <p className="mt-1 font-mono text-[11px] text-slate-500 select-all" title="Document ID">
                      Doc ID: {d.document_id}
                    </p>

                    <div className="mt-auto flex flex-wrap gap-2 pt-3">
                      {d.law_name && (
                        <Link
                          href={`/ask?law=${encodeURIComponent(d.law_name)}`}
                          className="inline-flex items-center gap-1.5 rounded-md bg-pak-700 px-3 py-1.5 text-[13.5px] font-semibold text-white hover:bg-pak-800"
                        >
                          <MessageSquareText size={15} /> Ask about this
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => setToDelete(d)}
                        className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13.5px] font-medium text-muted hover:bg-red-50 hover:text-verdict"
                      >
                        <Trash2 size={15} /> Delete
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {toDelete && (
        <ConfirmDialog
          title="Delete this document?"
          body={`“${toDelete.law_name || toDelete.filename}” and all of its indexed text will be removed from Qdrant. Answers will no longer be able to cite it. This cannot be undone.`}
          confirmLabel="Delete document"
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
      {lightbox && <Lightbox src={lightbox.src} title={lightbox.title} onClose={() => setLightbox(null)} />}
    </div>
    </ProtectedRoute>
  );
}
