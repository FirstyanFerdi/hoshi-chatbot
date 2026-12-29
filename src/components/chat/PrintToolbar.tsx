"use client";

import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";

interface PrintToolbarProps {
  conversationId: string;
}

export function PrintToolbar({ conversationId }: PrintToolbarProps) {
  return (
    <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-surface p-3">
      <Link
        href={`/chat/${conversationId}`}
        className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-border-subtle"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Kembali ke Chat</span>
      </Link>

      <div className="flex items-center gap-2">
        <a
          href={`/api/conversations/${conversationId}/export?format=md`}
          className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-border-subtle"
        >
          Unduh .md
        </a>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-[8px] bg-accent px-3.5 py-1.5 text-[14px] font-semibold text-card hover:opacity-90"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>Cetak / Simpan PDF</span>
        </button>
      </div>
    </div>
  );
}
