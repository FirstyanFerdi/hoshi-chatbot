import Link from "next/link";
import { HoshiLogo } from "@/components/layout/HoshiLogo";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas p-4">
      <main className="w-full max-w-[460px] rounded-[16px] border-4 border-ink bg-surface p-6 text-center">
        <div className="mb-4 flex justify-center">
          <HoshiLogo variant="light" />
        </div>
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
          404 · Tidak Ditemukan
        </p>
        <h1 className="mt-2 text-[20px] font-semibold text-ink">
          Halaman Tidak Tersedia
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          Alamat yang Anda buka tidak ditemukan atau percakapan/project terkait
          telah dihapus.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <Link
            href="/"
            className="rounded-[10px] bg-accent px-4 py-2 text-[14px] font-semibold text-card hover:opacity-90"
          >
            Kembali ke Chat
          </Link>
          <Link
            href="/dashboard"
            className="rounded-[10px] border border-border bg-card px-4 py-2 text-[14px] font-medium text-ink hover:bg-border-subtle"
          >
            Buka Dashboard
          </Link>
        </div>
      </main>
    </div>
  );
}
