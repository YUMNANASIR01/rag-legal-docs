"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { DocumentItem } from "@/lib/types";

export default function LiveStats() {
  const [docs, setDocs] = useState<DocumentItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchDocs = () => {
      api
        .documents()
        .then((r) => {
          if (!cancelled) {
            setDocs(r.documents);
            setFailed(false);
          }
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    };

    fetchDocs();

    // Re-fetch when user refocuses tab
    window.addEventListener("focus", fetchDocs);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", fetchDocs);
    };
  }, []);

  const laws = docs ? new Set(docs.map((d) => (d.law_name || "").trim()).filter(Boolean)).size : 0;
  const scans = docs ? docs.filter((d) => d.is_ocr_image).length : 0;

  const items: [string, string | number][] = [
    ["Documents in the library", docs ? docs.length : "—"],
    ["Distinct laws", docs ? laws : "—"],
    ["Scanned pages", docs ? scans : "—"],
  ];

  return (
    <div className="relative z-10 mx-auto -mt-14 max-w-4xl px-5">
      <div className="rounded-2xl border border-pak-900/10 bg-white p-2 shadow-lift">
        <dl className="grid grid-cols-3 divide-x divide-pak-900/10">
          {items.map(([label, value]) => (
            <div key={label} className="px-4 py-4 text-center sm:px-6">
              <dd className="font-display text-3xl text-pak-800 sm:text-4xl">{value}</dd>
              <dt className="mt-1 text-[13px] leading-tight text-muted sm:text-sm">{label}</dt>
            </div>
          ))}
        </dl>
        {failed && (
          <p className="border-t border-pak-900/10 px-4 py-2.5 text-center text-[13px] text-verdict">
            The backend is not reachable, so live numbers are unavailable. Start FastAPI and Qdrant to see them.
          </p>
        )}
      </div>
    </div>
  );
}
