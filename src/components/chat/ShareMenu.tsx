"use client";

import { Check, Copy, Download, Printer, Share, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface ShareMenuProps {
  conversationId: string;
  onCopyMarkdown: () => Promise<boolean>;
}

export function ShareMenu({ conversationId, onCopyMarkdown }: ShareMenuProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        open &&
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  async function handleCopy() {
    const ok = await onCopyMarkdown();
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-border bg-card px-3 text-[13px] font-medium text-ink transition-colors hover:bg-border-subtle"
      >
        <Share className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Share</span>
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Bagikan atau ekspor percakapan"
          className="absolute right-0 z-30 mt-2 w-[260px] rounded-[12px] border border-border bg-card p-3 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between border-b border-border-subtle pb-2">
            <span className="text-[12px] font-semibold text-ink">
              Share &amp; Ekspor Lokal
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup menu Share"
              className="rounded p-0.5 text-muted hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleCopy()}
              className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-[12px] font-medium text-ink hover:bg-surface"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              )}
              <span>{copied ? "Markdown tersalin!" : "Salin sebagai Markdown"}</span>
            </button>

            <a
              role="menuitem"
              href={`/api/conversations/${conversationId}/export?format=md`}
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-[12px] font-medium text-ink hover:bg-surface"
            >
              <Download className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              <span>Unduh Markdown (.md)</span>
            </a>

            <a
              role="menuitem"
              href={`/chat/${conversationId}/print`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-[12px] font-medium text-ink hover:bg-surface"
            >
              <Printer className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              <span>Cetak / Simpan PDF</span>
            </a>
          </div>

          <p className="mt-2 border-t border-border-subtle pt-2 text-[11px] leading-snug text-muted">
            Berbagi hanya bersifat lokal (tidak membuat tautan publik).
          </p>
        </div>
      ) : null}
    </div>
  );
}
