import { AppShell } from "@/components/layout/AppShell";
import { HealthBadge } from "@/components/layout/HealthBadge";
import { HoshiLogo } from "@/components/layout/HoshiLogo";

export default function HomePage() {
  const detailsPanel = (
    <div className="space-y-5 text-[14px]">
      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="text-[12px] font-medium text-muted">Status Fase</h3>
        <p className="inline-flex items-center gap-2 font-medium text-ink">
          <span
            className="inline-block h-2 w-2 rounded-full bg-success"
            aria-hidden="true"
          />
          Fase 0 · Fondasi
        </p>
        <p className="text-[12px] leading-relaxed text-muted">
          Kerangka aplikasi, token desain, tipografi, validasi environment,
          skema PostgreSQL + pgvector, dan endpoint kesehatan aktif.
        </p>
      </section>

      <section className="space-y-2 border-b border-border-subtle pb-4">
        <h3 className="text-[12px] font-medium text-muted">Tahap Berikutnya</h3>
        <ul className="space-y-1.5 text-[12px] text-ink">
          <li>· Fase 1: Provider &amp; enkripsi API key</li>
          <li>· Fase 2: Chat streaming SSE &amp; riwayat</li>
          <li>· Fase 3: Projects, pencarian, ekspor</li>
          <li>· Fase 4: RAG lokal &amp; sitasi halaman</li>
          <li>· Fase 5: Agent loop &amp; jejak proses</li>
        </ul>
      </section>

      <section className="space-y-1.5">
        <h3 className="text-[12px] font-medium text-muted">Skills</h3>
        <p className="text-[12px] leading-relaxed text-muted">
          Pengelolaan skill dan dokumen per proyek akan tersedia pada fase
          berikutnya.
        </p>
      </section>
    </div>
  );

  const composerFrame = (
    <div className="space-y-2">
      <label htmlFor="composer-placeholder" className="sr-only">
        Kotak pesan (aktif di Fase 2)
      </label>
      <textarea
        id="composer-placeholder"
        rows={2}
        disabled
        placeholder="Composer chat aktif pada Fase 2."
        className="w-full resize-none rounded-[10px] border border-border bg-card px-3 py-2 text-[14px] text-muted placeholder:text-muted/80 disabled:cursor-not-allowed"
      />
    </div>
  );

  return (
    <AppShell
      title="Percakapan Baru"
      details={detailsPanel}
      composer={composerFrame}
      usagePercent={0}
      usageLabel="0 token"
    >
      <div className="mx-auto flex max-w-[720px] flex-col gap-4 py-4 md:py-8">
        <div className="flex justify-end">
          <div className="max-w-[85%] rounded-[14px] rounded-br-[4px] bg-accent px-4 py-3 text-[14px] font-semibold text-card">
            Selamat datang di HOSHI. Fondasi proyek siap dijalankan.
          </div>
        </div>

        <article className="rounded-[14px] border border-border-subtle bg-card p-5 md:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <HoshiLogo variant="light" />
            <HealthBadge />
          </div>

          <h1 className="text-[20px] font-semibold text-ink">
            Fondasi Chatbot Multi-LLM Lokal
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">
            HOSHI (ホシ) dirancang untuk mendukung banyak provider LLM, membaca
            dokumen secara lokal (RAG), menjalankan agent tools, dan menampilkan
            jejak proses nyata di antarmuka.
          </p>

          <dl className="mt-5 grid gap-3 border-t border-border-subtle pt-4 text-[12px] sm:grid-cols-2">
            <div>
              <dt className="text-muted">Stack</dt>
              <dd className="mt-0.5 font-medium text-ink">
                Next.js · TypeScript · Tailwind · Drizzle
              </dd>
            </div>
            <div>
              <dt className="text-muted">Basis Data</dt>
              <dd className="mt-0.5 font-medium text-ink">
                PostgreSQL 17 + pgvector (vector 384)
              </dd>
            </div>
            <div>
              <dt className="text-muted">Akses</dt>
              <dd className="mt-0.5 font-medium text-ink">
                Lokal saja (localhost, tanpa login)
              </dd>
            </div>
            <div>
              <dt className="text-muted">Keamanan</dt>
              <dd className="mt-0.5 font-medium text-ink">
                AES-256-GCM · validasi Zod · tanpa HTML mentah
              </dd>
            </div>
          </dl>
        </article>
      </div>
    </AppShell>
  );
}
