import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  FileText,
  Folder,
  Gauge,
  MessageSquare,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { getAnalyticsSummary } from "@/server/services/analytics";
import { getProfileSettings } from "@/server/services/settings";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [shell, analytics, profile] = await Promise.all([
    loadShellData(),
    getAnalyticsSummary(),
    getProfileSettings(),
  ]);

  const maxModelTokens = Math.max(
    1,
    ...analytics.tokensByModel.map((m) => m.totalTokens),
  );

  const detailsPanel = (
    <div className="space-y-4 text-[12px]">
      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Profil Aktif</h3>
        <p className="text-[13px] font-semibold text-ink">
          {profile.displayName}
        </p>
        <p className="text-muted">
          Temperature {profile.temperature} · Maks output{" "}
          {profile.maxTokens.toLocaleString("id-ID")} token
        </p>
      </section>

      <section className="space-y-2 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Aksi Cepat</h3>
        <ul className="space-y-1.5">
          <li>
            <Link
              href="/"
              className="flex items-center justify-between rounded-[8px] border border-border bg-card px-2.5 py-1.5 font-medium text-ink hover:border-accent"
            >
              <span>Mulai Chat Baru</span>
              <ArrowRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link
              href="/projects"
              className="flex items-center justify-between rounded-[8px] border border-border bg-card px-2.5 py-1.5 font-medium text-ink hover:border-accent"
            >
              <span>Kelola Projects</span>
              <ArrowRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link
              href="/profile"
              className="flex items-center justify-between rounded-[8px] border border-border bg-card px-2.5 py-1.5 font-medium text-ink hover:border-accent"
            >
              <span>Atur Profile &amp; Kuota</span>
              <ArrowRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            </Link>
          </li>
        </ul>
      </section>

      <section className="space-y-1">
        <h3 className="font-medium text-muted">Status Kuota</h3>
        <p className="text-ink">
          Harian: {analytics.usage.dailyPercent}% (
          {analytics.usage.todayTokens.toLocaleString("id-ID")} /{" "}
          {analytics.usage.dailyTokenLimit.toLocaleString("id-ID")})
        </p>
        <p className="text-ink">
          Bulanan: {analytics.usage.monthlyPercent}% (
          {analytics.usage.monthTokens.toLocaleString("id-ID")} /{" "}
          {analytics.usage.monthlyTokenLimit.toLocaleString("id-ID")})
        </p>
      </section>
    </div>
  );

  return (
    <AppShell
      title="Dashboard"
      details={detailsPanel}
      conversations={shell.conversations}
      usagePercent={shell.usage.percent}
      usageLabel={`${shell.usage.monthTokens.toLocaleString("id-ID")} token`}
    >
      <div className="mx-auto max-w-[880px] space-y-5">
        <section className="rounded-[14px] border border-border-subtle bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-[20px] font-semibold text-ink">
                Halo, {profile.displayName}
              </h1>
              <p className="mt-1 text-[13px] text-muted">
                Ringkasan aktivitas HOSHI lokal, kuota token, dan percakapan terbaru.
              </p>
            </div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-accent px-4 py-2 text-[14px] font-semibold text-card hover:opacity-90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Chat Baru</span>
            </Link>
          </div>

          {analytics.usage.limitExceeded ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Batas kuota token harian atau bulanan telah tercapai. Sesuaikan
                batas di halaman{" "}
                <Link href="/profile" className="font-semibold underline">
                  Profile
                </Link>{" "}
                bila diperlukan.
              </span>
            </div>
          ) : analytics.usage.dailyWarning || analytics.usage.monthlyWarning ? (
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-[10px] border border-warning/40 bg-warning/10 px-3 py-2 text-[12px] text-ink"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <span>
                Pemakaian token sudah melewati 80% dari batas yang ditetapkan.
              </span>
            </div>
          ) : null}
        </section>

        <section
          aria-label="Statistik utama"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-[12px] border border-border-subtle bg-card p-4">
            <div className="flex items-center justify-between text-[12px] text-muted">
              <span>Total Chat</span>
              <MessageSquare className="h-4 w-4 text-accent" aria-hidden="true" />
            </div>
            <p className="mt-2 text-[22px] font-semibold text-ink">
              {analytics.totals.conversations.toLocaleString("id-ID")}
            </p>
            <p className="text-[11px] text-muted">
              {analytics.totals.messages.toLocaleString("id-ID")} pesan tersimpan
            </p>
          </div>

          <div className="rounded-[12px] border border-border-subtle bg-card p-4">
            <div className="flex items-center justify-between text-[12px] text-muted">
              <span>Projects</span>
              <Folder className="h-4 w-4 text-accent" aria-hidden="true" />
            </div>
            <p className="mt-2 text-[22px] font-semibold text-ink">
              {analytics.totals.projects.toLocaleString("id-ID")}
            </p>
            <p className="text-[11px] text-muted">kelompok percakapan</p>
          </div>

          <div className="rounded-[12px] border border-border-subtle bg-card p-4">
            <div className="flex items-center justify-between text-[12px] text-muted">
              <span>Dokumen RAG</span>
              <FileText className="h-4 w-4 text-accent" aria-hidden="true" />
            </div>
            <p className="mt-2 text-[22px] font-semibold text-ink">
              {analytics.totals.readyDocuments.toLocaleString("id-ID")}
            </p>
            <p className="text-[11px] text-muted">
              siap dari {analytics.totals.documents} unggahan
            </p>
          </div>

          <div className="rounded-[12px] border border-border-subtle bg-card p-4">
            <div className="flex items-center justify-between text-[12px] text-muted">
              <span>Token Bulan Ini</span>
              <Gauge className="h-4 w-4 text-accent" aria-hidden="true" />
            </div>
            <p className="mt-2 text-[22px] font-semibold text-ink">
              {analytics.usage.monthTokens.toLocaleString("id-ID")}
            </p>
            <p className="text-[11px] text-muted">
              {analytics.usage.monthlyPercent}% dari batas bulanan
            </p>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-[14px] border border-border-subtle bg-card p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink">
                Batas Kuota Token
              </h2>
              <Link
                href="/profile"
                className="text-[12px] font-medium text-accent hover:underline"
              >
                Ubah batas
              </Link>
            </div>

            <div className="mt-4 space-y-4 text-[12px]">
              <div>
                <div className="flex justify-between text-ink">
                  <span>Harian</span>
                  <span>
                    {analytics.usage.todayTokens.toLocaleString("id-ID")} /{" "}
                    {analytics.usage.dailyTokenLimit.toLocaleString("id-ID")} (
                    {analytics.usage.dailyPercent}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface">
                  <div
                    className={`h-full rounded-full ${
                      analytics.usage.dailyPercent >= 100
                        ? "bg-danger"
                        : analytics.usage.dailyPercent >= 80
                          ? "bg-warning"
                          : "bg-accent"
                    }`}
                    style={{ width: `${analytics.usage.dailyPercent}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-ink">
                  <span>Bulanan</span>
                  <span>
                    {analytics.usage.monthTokens.toLocaleString("id-ID")} /{" "}
                    {analytics.usage.monthlyTokenLimit.toLocaleString("id-ID")} (
                    {analytics.usage.monthlyPercent}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface">
                  <div
                    className={`h-full rounded-full ${
                      analytics.usage.monthlyPercent >= 100
                        ? "bg-danger"
                        : analytics.usage.monthlyPercent >= 80
                          ? "bg-warning"
                          : "bg-accent"
                    }`}
                    style={{ width: `${analytics.usage.monthlyPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-[14px] border border-border-subtle bg-card p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink">
                Token per Model
              </h2>
              <Link
                href="/analytics"
                className="text-[12px] font-medium text-accent hover:underline"
              >
                Detail
              </Link>
            </div>

            {analytics.tokensByModel.length === 0 ? (
              <p className="mt-4 text-[12px] text-muted">
                Belum ada pemakaian token yang tercatat.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5 text-[12px]">
                {analytics.tokensByModel.slice(0, 5).map((item) => (
                  <li key={`${item.providerName}-${item.model}`}>
                    <div className="flex justify-between gap-2 text-ink">
                      <span className="truncate font-medium">{item.model}</span>
                      <span className="shrink-0 text-muted">
                        {item.totalTokens.toLocaleString("id-ID")} token
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{
                          width: `${Math.max(4, Math.round((item.totalTokens / maxModelTokens) * 100))}%`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="rounded-[14px] border border-border-subtle bg-card p-4">
          <h2 className="text-[15px] font-semibold text-ink">
            Percakapan Terbaru
          </h2>
          {analytics.recentConversations.length === 0 ? (
            <p className="mt-3 text-[12px] text-muted">
              Belum ada percakapan tersimpan. Mulai chat pertama Anda!
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border-subtle text-[13px]">
              {analytics.recentConversations.map((conv) => (
                <li
                  key={conv.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <Link
                    href={`/chat/${conv.id}`}
                    className="min-w-0 flex-1 truncate font-medium text-ink hover:text-accent"
                  >
                    {conv.title}
                  </Link>
                  <div className="flex items-center gap-2 text-[11px] text-muted">
                    <span className="rounded bg-surface px-2 py-0.5 capitalize text-ink">
                      {conv.mode}
                    </span>
                    {conv.model ? (
                      <span className="max-w-[140px] truncate">{conv.model}</span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
