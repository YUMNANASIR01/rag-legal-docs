"use client";

import { useEffect, useState } from "react";
import { ImageOff, X, ZoomIn } from "lucide-react";
import { cn } from "@/lib/utils";

/** Image that degrades to a labelled placeholder if the backend route is missing. */
export function ImageThumb({
  src,
  alt,
  onOpen,
  className,
}: {
  src: string;
  alt: string;
  onOpen?: () => void;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-pak-800/25 bg-pak-50 p-3 text-center text-[12px] text-muted",
          className
        )}
      >
        <ImageOff size={20} />
        Preview unavailable
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "group relative block overflow-hidden rounded-lg border border-pak-900/15 bg-white",
        className
      )}
      aria-label={`Enlarge: ${alt}`}
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover object-top"
      />
      <span className="absolute inset-0 flex items-center justify-center bg-pak-950/0 text-white opacity-0 transition group-hover:bg-pak-950/45 group-hover:opacity-100">
        <ZoomIn size={22} />
      </span>
    </button>
  );
}

export function Lightbox({
  src,
  title,
  onClose,
}: {
  src: string;
  title: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-pak-950/85 p-4"
      onClick={onClose}
    >
      <div
        className="relative max-h-full max-w-3xl overflow-auto rounded-xl bg-white p-3 shadow-lift"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          className="absolute right-3 top-3 rounded-full bg-pak-900 p-2 text-white hover:bg-pak-700"
        >
          <X size={18} />
        </button>
        <p className="mb-2 pr-12 font-display text-lg text-pak-900">{title}</p>
        <img src={src} alt={title} className="mx-auto max-h-[78vh] w-auto rounded-lg" />
      </div>
    </div>
  );
}
