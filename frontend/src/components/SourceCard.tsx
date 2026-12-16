"use client";

import { ExternalLink, FileText, ScanText } from "lucide-react";
import type { AskSource } from "@/lib/types";
import { ocrImageUrl } from "@/lib/api";
import { cn, relevance } from "@/lib/utils";
import { ImageThumb } from "./ImageViewer";

export default function SourceCard({
  source,
  index,
  active,
  domId,
  onPreview,
}: {
  source: AskSource;
  index: number;
  active: boolean;
  domId: string;
  onPreview: (src: string, title: string) => void;
}) {
  const rel = relevance(source.score);
  const hasSection = source.section && source.section !== "Not identified";
  const imgId = source.is_ocr_image ? source.ocr_image_id || source.source_id : null;
  const title = `${source.law_name}${hasSection ? ` — section ${source.section}` : ""}`;

  return (
    <article
      id={domId}
      className={cn(
        "tab-card scroll-mt-24 overflow-hidden transition-shadow",
        active && "animate-flash ring-2 ring-lapis-600"
      )}
    >
      <div className="flex items-stretch">
        {/* index tab */}
        <div className="flex w-11 shrink-0 items-start justify-center bg-lapis-600 pt-4 text-[13px] font-bold text-white">
          S{index}
        </div>

        <div className="min-w-0 flex-1 p-4">
          <h4 className="font-display text-[17px] leading-snug text-pak-900">{source.law_name}</h4>

          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-muted">
            <div className="flex gap-1.5">
              <dt>Section</dt>
              <dd className={cn("font-semibold", hasSection ? "text-ink" : "text-muted")}>
                {hasSection ? source.section : "not identified"}
              </dd>
            </div>
            <div className="flex gap-1.5">
              <dt>Page</dt>
              <dd className="font-semibold text-ink">{source.page || "—"}</dd>
            </div>
          </dl>

          <div className="mt-3 flex items-center gap-3">
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-pak-100"
              role="img"
              aria-label={`Similarity ${Math.round(source.score * 100)} percent`}
            >
              <div
                className={cn(
                  "h-full rounded-full",
                  rel.tone === "high" && "bg-pak-500",
                  rel.tone === "mid" && "bg-brass-400",
                  rel.tone === "low" && "bg-verdict/70"
                )}
                style={{ width: `${Math.max(4, Math.min(100, source.score * 100))}%` }}
              />
            </div>
            <span className="whitespace-nowrap text-[12.5px] font-semibold text-muted">
              {rel.label} · {Math.round(source.score * 100)}%
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
            {source.filename && (
              <span className="inline-flex min-w-0 items-center gap-1.5 text-muted">
                {source.is_ocr_image ? <ScanText size={15} /> : <FileText size={15} />}
                <span className="truncate">{source.filename}</span>
              </span>
            )}
            {source.chunk_id && (
              <span className="font-mono text-[10.5px] text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 select-all" title={`Chunk ID: ${source.chunk_id}`}>
                Chunk ID: {source.chunk_id}
              </span>
            )}
            {(source.document_id || source.source_id) && (
              <span className="font-mono text-[10.5px] text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 select-all" title={`Document ID: ${source.document_id || source.source_id}`}>
                Doc ID: {source.document_id || source.source_id}
              </span>
            )}
            {source.source_url && (
              <a
                href={source.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-lapis-600 underline-offset-2 hover:underline"
              >
                Original source <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>

        {imgId && (
          <div className="w-28 shrink-0 p-3 pl-0 sm:w-36">
            <ImageThumb
              src={ocrImageUrl(imgId)}
              alt={`Scanned page for ${title}`}
              className="h-full min-h-[104px] w-full"
              onOpen={() => onPreview(ocrImageUrl(imgId), title)}
            />
          </div>
        )}
      </div>
    </article>
  );
}
