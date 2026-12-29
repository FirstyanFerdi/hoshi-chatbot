"use client";

import Link from "next/link";
import { AlertCircle, RotateCcw } from "lucide-react";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas p-4">
      <main
        role="alert"
        className="w-full max-w-[460px] rounded-[16px] border-4 border-ink bg-surface p-6 text-center"
      >
        <div className="mx-auto mb-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-danger/10 text-danger">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-[20px] font-semibold text-ink">
          Terjadi Gangguan
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          Halaman gagal dimuat karena kesalahan tak terduga. Pastikan layanan
          PostgreSQL aktif, lalu coba muat ulang.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-accent px-4 py-2 text-[14px] font-semibold text-card hover:opacity-90"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Coba Lagi</span>
          </button>
          <Link
            href="/"
            className="rounded-[10px] border border-border bg-card px-4 py-2 text-[14px] font-medium text-ink hover:bg-border-subtle"
          >
            Ke Beranda
          </Link>
        </div>
      </main>
    </div>
  );
}
