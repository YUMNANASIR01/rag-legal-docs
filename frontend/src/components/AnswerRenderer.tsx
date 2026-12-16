"use client";

import type { ReactNode } from "react";
import type { AskSource } from "@/lib/types";

/**
 * Renders the model's answer. The backend prompt asks Gemini to cite with
 * [S1], [S2]… where Sn is the n-th item of `sources`. Those markers become
 * clickable seals that jump to the matching source card.
 */

type ListBlock = { type: "ul" | "ol"; items: string[] };
type Block =
  | { type: "p"; text: string }
  | { type: "h"; level: number; text: string }
  | { type: "quote"; text: string }
  | ListBlock;

function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  let quote: string[] = [];
  let list = null as ListBlock | null;

  const flushPara = () => {
    if (para.length) blocks.push({ type: "p", text: para.join(" ") });
    para = [];
  };
  const flushQuote = () => {
    if (quote.length) blocks.push({ type: "quote", text: quote.join(" ") });
    quote = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };
  const flushAll = () => {
    flushPara();
    flushQuote();
    flushList();
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushAll();
      continue;
    }

    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      flushAll();
      blocks.push({ type: "h", level: h[1].length, text: h[2] });
      continue;
    }

    const ul = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (ul) {
      flushPara();
      flushQuote();
      if (!list || list.type !== "ul") {
        flushList();
        list = { type: "ul", items: [] };
      }
      list.items.push(ul[1]);
      continue;
    }

    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ol) {
      flushPara();
      flushQuote();
      if (!list || list.type !== "ol") {
        flushList();
        list = { type: "ol", items: [] };
      }
      list.items.push(ol[1]);
      continue;
    }

    const q = /^\s*>\s?(.*)$/.exec(line);
    if (q) {
      flushPara();
      flushList();
      quote.push(q[1]);
      continue;
    }

    // indented continuation of a list item
    if (list && /^\s{2,}\S/.test(raw)) {
      list.items[list.items.length - 1] += " " + line.trim();
      continue;
    }

    flushList();
    flushQuote();
    para.push(line.trim());
  }
  flushAll();
  return blocks;
}

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[S\d+(?:\s*[,;]\s*S?\d+)*\])/g;
const CITE_ONLY = /^\[S(\d+(?:\s*[,;]\s*S?\d+)*)\]$/;

interface Ctx {
  sources: AskSource[];
  onCite: (n: number) => void;
}

function CiteSeal({ n, ctx }: { n: number; ctx: Ctx }) {
  const src = ctx.sources[n - 1];
  if (!src) return <span className="text-muted">[S{n}]</span>;
  const label = `${src.law_name}${src.section && src.section !== "Not identified" ? `, section ${src.section}` : ""}, page ${src.page}`;
  return (
    <button
      type="button"
      onClick={() => ctx.onCite(n)}
      title={label}
      aria-label={`Source ${n}: ${label}`}
      className="mx-0.5 inline-flex h-[22px] min-w-[26px] -translate-y-px items-center justify-center rounded-full border border-lapis-600/40 bg-lapis-50 px-1.5 align-middle text-[11.5px] font-bold leading-none text-lapis-700 transition hover:bg-lapis-600 hover:text-white"
    >
      S{n}
    </button>
  );
}

function inline(text: string, ctx: Ctx, keyBase: string): ReactNode[] {
  return text
    .split(INLINE)
    .filter((p) => p !== undefined && p !== "")
    .map((part, i) => {
      const key = `${keyBase}-${i}`;

      const cite = CITE_ONLY.exec(part);
      if (cite) {
        const nums = (part.match(/\d+/g) || []).map(Number);
        return (
          <span key={key}>
            {nums.map((n) => (
              <CiteSeal key={n} n={n} ctx={ctx} />
            ))}
          </span>
        );
      }
      if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={key} className="font-semibold text-pak-950">
            {inline(part.slice(2, -2), ctx, key)}
          </strong>
        );
      }
      if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) {
        return <em key={key}>{inline(part.slice(1, -1), ctx, key)}</em>;
      }
      if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
        return (
          <code key={key} className="rounded bg-pak-50 px-1.5 py-0.5 text-[0.92em] text-pak-800">
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={key}>{part}</span>;
    });
}

export default function AnswerRenderer({
  text,
  sources,
  onCite,
}: {
  text: string;
  sources: AskSource[];
  onCite: (n: number) => void;
}) {
  const ctx: Ctx = { sources, onCite };
  const blocks = parseBlocks(text);

  return (
    <div className="space-y-4 text-[16.5px] leading-[1.75] text-ink">
      {blocks.map((b, i) => {
        const key = `b${i}`;
        switch (b.type) {
          case "h":
            return (
              <h3
                key={key}
                className="pt-2 font-display text-[19px] leading-snug text-pak-800"
              >
                {inline(b.text, ctx, key)}
              </h3>
            );
          case "quote":
            return (
              <blockquote
                key={key}
                className="rounded-r-lg border-l-4 border-brass-400 bg-brass-100/45 px-4 py-3 font-display text-[16px] leading-relaxed text-pak-950"
              >
                {inline(b.text, ctx, key)}
              </blockquote>
            );
          case "ul":
            return (
              <ul key={key} className="list-disc space-y-1.5 pl-6 marker:text-brass-500">
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, ctx, `${key}-${j}`)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={key} className="list-decimal space-y-1.5 pl-6 marker:font-semibold marker:text-brass-600">
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, ctx, `${key}-${j}`)}</li>
                ))}
              </ol>
            );
          default:
            return <p key={key}>{inline(b.text, ctx, key)}</p>;
        }
      })}
    </div>
  );
}
