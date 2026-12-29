import Link from "next/link";
import { AlertTriangle, BarChart3, Wrench } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { getAnalyticsSummary } from "@/server/services/analytics";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const [shell, analytics] = await Promise.all([
    loadShellData(),
    getAnalyticsSummary(),
  ]);

  const maxDailyTokens = Math.max(
    1,
    ...analytics.dailyTrend.map((d) => d.tokens),
  );

  const detailsPanel = (
    <div className="space-y-4 text-[12px]">
      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Total Sepanjang Waktu</h3>
        <p className="text-[18px] font-semibold text-ink">
          {analytics.totals.totalTokensAllTime.toLocaleString("id-ID")} token
        </p>
        <p className="text-muted">
          Dari {analytics.totals.totalCallsAllTime.toLocaleString("id-ID")}{" "}
          panggilan LLM.
        </p>
      </section>
      <section className="space-y-1.5">
        <h3 className="font-medium text-muted">Pengaturan Kuota</h3>
        <p className="leading-relaxed text-muted">
          Ubah batas harian dan bulanan token melalui halaman{" "}
          <Link href="/profile" className="font-medium text-accent hover:underline">
            Profile
          </Link>
          .
        </p>
      </section>
    </div>
  );

  return (
    <AppShell
      title="Analytics"
      details={detailsPanel}
      conversations={shell.conversations}
      usagePercent={shell.usage.percent}
      usageLabel={`${shell.usage.monthTokens.toLocaleString("id-ID")} token`}
    >
      <div className="mx-auto max-w-[880px] space-y-5">
        <section className="rounded-[14px] border border-border-subtle bg-card p-5">
          <h1 className="flex items-center gap-2 text-[20px] font-semibold text-ink">
            <BarChart3 className="h-5 w-5 text-accent" aria-hidden="true" />
            <span>Analitik Pemakaian</span>
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            Ringkasan token harian 14 hari terakhir, statistik per model, dan
            aktivitas tool agent dari PostgreSQL lokal.
          </p>

          {analytics.usage.limitExceeded ? (
            <div
              role="alert"
              className="mt-4 flex items-center gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Batas kuota token harian atau bulanan telah terlampaui.</span>
            </div>
          ) : null}
        </section>

        <section className="rounded-[14px] border border-border-subtle bg-card p-5">
          <h2 className="text-[15px] font-semibold text-ink">
            Tren Token (14 Hari Terakhir)
          </h2>
          <div
            role="img"
            aria-label="Grafik batang pemakaian token 14 hari terakhir"
            className="mt-4 grid h-[180px] grid-cols-14 items-end gap-1.5 border-b border-border-subtle pb-2"
          >
            {analytics.dailyTrend.map((point) => {
              const heightPercent =
                point.tokens > 0
                  ? Math.max(6, Math.round((point.tokens / maxDailyTokens) * 100))
                  : 2;
              return (
                <div
                  key={point.date}
                  title={`${point.date}: ${point.tokens.toLocaleString("id-ID")} token (${point.calls} panggilan)`}
                  className="flex h-full flex-col items-center justify-end gap-1"
                >
                  <div
                    className={`w-full rounded-t-[4px] ${
                      point.tokens > 0 ? "bg-accent" : "bg-surface"
                    }`}
                    style={{ height: `${heightPercent}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 grid grid-cols-7 gap-1 text-[10px] text-muted sm:grid-cols-14">
            {analytics.dailyTrend.map((point, idx) => (
              <span
                key={point.date}
                className={`truncate text-center ${
                  idx % 2 === 1 ? "hidden sm:block" : ""
                }`}
              >
                {point.label}
              </span>
            ))}
          </div>
        </section>

        <section className="rounded-[14px] border border-border-subtle bg-card p-5">
          <h2 className="text-[15px] font-semibold text-ink">
            Pemakaian Token per Model
          </h2>
          {analytics.tokensByModel.length === 0 ? (
            <p className="mt-3 text-[12px] text-muted">
              Belum ada data pemakaian model.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-border-subtle text-muted">
                    <th className="py-2 pr-3 font-medium">Model</th>
                    <th className="py-2 pr-3 font-medium">Provider</th>
                    <th className="py-2 pr-3 text-right font-medium">Panggilan</th>
                    <th className="py-2 pr-3 text-right font-medium">Input</th>
                    <th className="py-2 pr-3 text-right font-medium">Output</th>
                    <th className="py-2 pr-3 text-right font-medium">Total</th>
                    <th className="py-2 text-right font-medium">Latensi Rata-rata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {analytics.tokensByModel.map((row) => (
                    <tr key={`${row.providerName}-${row.model}`} className="text-ink">
                      <td className="py-2 pr-3 font-medium">{row.model}</td>
                      <td className="py-2 pr-3 text-muted">{row.providerName}</td>
                      <td className="py-2 pr-3 text-right">
                        {row.calls.toLocaleString("id-ID")}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {row.inputTokens.toLocaleString("id-ID")}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {row.outputTokens.toLocaleString("id-ID")}
                      </td>
                      <td className="py-2 pr-3 text-right font-semibold">
                        {row.totalTokens.toLocaleString("id-ID")}
                      </td>
                      <td className="py-2 text-right text-muted">
                        {(row.avgLatencyMs / 1000).toFixed(2)} dtk
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-[14px] border border-border-subtle bg-card p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <Wrench className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>Aktivitas Tool Agent</span>
          </h2>
          {analytics.toolUsage.length === 0 ? (
            <p className="mt-3 text-[12px] text-muted">
              Belum ada eksekusi tool yang tercatat pada jejak proses.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-border-subtle text-muted">
                    <th className="py-2 pr-3 font-medium">Tool</th>
                    <th className="py-2 pr-3 text-right font-medium">Eksekusi</th>
                    <th className="py-2 pr-3 text-right font-medium">Error</th>
                    <th className="py-2 text-right font-medium">Durasi Rata-rata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {analytics.toolUsage.map((row) => (
                    <tr key={row.name} className="text-ink">
                      <td className="py-2 pr-3 font-mono font-medium">
                        {row.name}
                      </td>
                      <td className="py-2 pr-3 text-right">{row.calls}</td>
                      <td className="py-2 pr-3 text-right text-danger">
                        {row.errors}
                      </td>
                      <td className="py-2 text-right text-muted">
                        {row.avgDurationMs} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
