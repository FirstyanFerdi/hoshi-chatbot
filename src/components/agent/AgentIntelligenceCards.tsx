"use client";

import {
  AlertTriangle,
  BarChart3,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  formatMetricValue,
  type ExplainabilityDTO,
  type LeakageAuditDTO,
} from "@/lib/agent-types";

interface AgentIntelligenceCardsProps {
  runId: string;
  leakageAudit: LeakageAuditDTO | null;
  explainability: ExplainabilityDTO | null;
}

const UNKNOWN_RISK_STYLE = {
  label: "Belum Dinilai",
  badge: "border-border bg-surface text-muted",
};

const RISK_STYLE: Record<string, { label: string; badge: string }> = {
  low: {
    label: "Rendah",
    badge: "border-success/40 bg-success/15 text-ink",
  },
  moderate: {
    label: "Sedang",
    badge: "border-warning/40 bg-warning/15 text-ink",
  },
  high: {
    label: "Tinggi",
    badge: "border-danger/40 bg-danger/10 text-danger",
  },
  unknown: UNKNOWN_RISK_STYLE,
};

function getRiskStyle(risk: string) {
  return RISK_STYLE[risk] ?? UNKNOWN_RISK_STYLE;
}

export function AgentIntelligenceCards({
  runId,
  leakageAudit,
  explainability,
}: AgentIntelligenceCardsProps) {
  const maxImp =
    explainability && explainability.top_features.length > 0
      ? Math.max(
          ...explainability.top_features.map((f) => Math.abs(f.importance)),
          1e-9,
        )
      : 1;

  return (
    <div className="space-y-4">
      {/* Audit Data Leakage & Overfitting (Fitur #3) */}
      <section className="space-y-3 rounded-[14px] border border-border-subtle bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            {leakageAudit?.overall_risk === "high" ? (
              <ShieldAlert className="h-4 w-4 text-danger" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
            )}
            Audit Data Leakage &amp; Overfitting
          </h2>
          {leakageAudit ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                getRiskStyle(leakageAudit.overall_risk).badge
              }`}
            >
              Risiko: {getRiskStyle(leakageAudit.overall_risk).label}
            </span>
          ) : null}
        </div>

        {!leakageAudit ? (
          <p className="rounded-[10px] border border-dashed border-border bg-surface/50 px-4 py-5 text-center text-[13px] text-muted">
            Audit leakage &amp; overfitting dijalankan otomatis di sandbox setelah Operasi
            2 Langkah 4 (<code>latih_kandidat</code>), sebelum memilih model terbaik —
            tanpa menyentuh <code>test.csv</code>.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[10px] border border-border bg-surface/60 p-3">
                <p className="text-[11px] text-muted">Overlap Train ∩ Val</p>
                <p className="mt-0.5 text-[18px] font-semibold tabular-nums text-ink">
                  {leakageAudit.exact_train_val_overlap}
                </p>
              </div>
              <div className="rounded-[10px] border border-border bg-surface/60 p-3">
                <p className="text-[11px] text-muted">Korelasi Ekstrem (|ρ| ≥ 0.98)</p>
                <p className="mt-0.5 text-[18px] font-semibold tabular-nums text-ink">
                  {leakageAudit.extreme_correlations.length}
                </p>
              </div>
              <div className="rounded-[10px] border border-border bg-surface/60 p-3">
                <p className="text-[11px] text-muted">Peringatan Statis</p>
                <p className="mt-0.5 text-[18px] font-semibold tabular-nums text-ink">
                  {leakageAudit.static_warnings.length}
                </p>
              </div>
              <div className="rounded-[10px] border border-border bg-surface/60 p-3">
                <p className="text-[11px] text-muted">Test Set Disentuh</p>
                <p className="mt-0.5 inline-flex items-center gap-1 text-[15px] font-semibold text-ink">
                  <Lock className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  {leakageAudit.checked_test_set ? "YA" : "TIDAK"}
                </p>
              </div>
            </div>

            {leakageAudit.extreme_correlations.length > 0 ? (
              <div className="rounded-[10px] border border-warning/40 bg-warning/10 p-3 text-[12px] text-ink">
                <p className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
                  Fitur dengan korelasi sangat tinggi terhadap target:
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {leakageAudit.extreme_correlations.map((c) => (
                    <span
                      key={c.feature}
                      className="rounded border border-warning/40 bg-card px-2 py-0.5 text-[11px] tabular-nums"
                    >
                      <code>{c.feature}</code>: |ρ| = {c.abs_corr.toFixed(4)}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {leakageAudit.static_warnings.length > 0 ? (
              <ul className="space-y-1 rounded-[10px] border border-danger/30 bg-danger/10 p-3 text-[12px] text-danger">
                {leakageAudit.static_warnings.map((w, idx) => (
                  <li key={`${idx}-${w}`}>· {w}</li>
                ))}
              </ul>
            ) : null}

            {leakageAudit.candidates.length > 0 ? (
              <div className="overflow-x-auto rounded-[10px] border border-border">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="bg-surface">
                      <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                        Algoritma
                      </th>
                      <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                        Peran
                      </th>
                      <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                        Train ({leakageAudit.primary_metric})
                      </th>
                      <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                        Val ({leakageAudit.primary_metric})
                      </th>
                      <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                        Gap
                      </th>
                      <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                        Risiko
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {leakageAudit.candidates.map((cand) => {
                      const rs = getRiskStyle(cand.overfit_risk);
                      return (
                        <tr key={`${cand.name}-${cand.algorithm}`} className="bg-card">
                          <td className="border-b border-border-subtle px-3 py-2 font-medium text-ink">
                            {cand.algorithm}
                          </td>
                          <td className="border-b border-border-subtle px-3 py-2 text-muted">
                            {cand.is_baseline ? "Baseline" : "Kandidat"}
                          </td>
                          <td className="border-b border-border-subtle px-3 py-2 tabular-nums text-ink">
                            {formatMetricValue(cand.train_metric)}
                          </td>
                          <td className="border-b border-border-subtle px-3 py-2 tabular-nums text-ink">
                            {formatMetricValue(cand.val_metric)}
                          </td>
                          <td className="border-b border-border-subtle px-3 py-2 tabular-nums text-ink">
                            {cand.gap !== null
                              ? `${cand.gap >= 0 ? "+" : ""}${cand.gap.toFixed(4)}`
                              : "—"}
                          </td>
                          <td className="border-b border-border-subtle px-3 py-2">
                            <span
                              className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${rs.badge}`}
                            >
                              {rs.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}

            <div className="rounded-[10px] border border-border-subtle bg-surface/60 p-3 text-[12px]">
              <p className="font-semibold text-ink">Saran Perbaikan</p>
              <ul className="mt-1 space-y-1 text-muted">
                {leakageAudit.recommendations.map((rec, i) => (
                  <li key={`${i}-${rec}`}>· {rec}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* Penjelasan Model: Feature Importance & SHAP (Fitur #4) */}
      <section className="space-y-3 rounded-[14px] border border-border-subtle bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
            Penjelasan Model (Feature Importance &amp; SHAP)
          </h2>
          {explainability ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 font-medium text-ink">
                {explainability.method_used}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-medium ${
                  explainability.shap_supported
                    ? "border-success/40 bg-success/15 text-ink"
                    : "border-warning/40 bg-warning/15 text-ink"
                }`}
              >
                {explainability.shap_supported ? "SHAP Aktif" : "Fallback Permutation"}
              </span>
            </div>
          ) : null}
        </div>

        {!explainability ? (
          <p className="rounded-[10px] border border-dashed border-border bg-surface/50 px-4 py-5 text-center text-[13px] text-muted">
            Ringkasan fitur paling berpengaruh dan grafik SHAP akan dibuat otomatis
            setelah model terbaik dipilih (Operasi 2 Langkah 6) menggunakan data{" "}
            <code>train/val</code> saja.
          </p>
        ) : (
          <div className="space-y-3">
            {explainability.fallback_reason ? (
              <div className="rounded-[10px] border border-warning/40 bg-warning/10 p-3 text-[12px] text-ink">
                <strong>Catatan Metode:</strong> {explainability.fallback_reason}
              </div>
            ) : null}

            <div className="rounded-[10px] border border-border bg-surface/60 p-3.5 text-[13px] leading-relaxed text-ink">
              <p>{explainability.plain_summary_id}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-muted">
                <span>
                  Model: <strong className="text-ink">{explainability.algorithm}</strong>
                </span>
                <span>
                  Sampel val: <strong className="text-ink">{explainability.sample_size}</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3 w-3 text-success" aria-hidden="true" />
                  Test set: {explainability.checked_test_set ? "Disentuh" : "Tidak disentuh"}
                </span>
              </p>
            </div>

            {explainability.top_features.length > 0 ? (
              <div className="space-y-2 rounded-[10px] border border-border bg-surface/40 p-3.5">
                <p className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                  <BarChart3 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  Top {explainability.top_features.length} Fitur Paling Berpengaruh
                </p>
                <ul className="space-y-1.5">
                  {explainability.top_features.map((feat) => {
                    const pct = Math.max(
                      4,
                      Math.round((Math.abs(feat.importance) / maxImp) * 100),
                    );
                    return (
                      <li key={feat.feature} className="space-y-0.5 text-[12px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-ink">
                            <code>{feat.feature}</code>
                          </span>
                          <span className="flex shrink-0 items-center gap-2 tabular-nums text-muted">
                            {feat.direction ? (
                              <span className="rounded bg-card px-1.5 py-0.5 text-[10px]">
                                {feat.direction}
                              </span>
                            ) : null}
                            <strong className="text-ink">
                              {feat.importance.toFixed(4)}
                            </strong>
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-card">
                          <div
                            className="h-full rounded-full bg-accent"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {explainability.charts.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2">
                {explainability.charts.map((chartPath) => (
                  <figure
                    key={chartPath}
                    className="overflow-hidden rounded-[10px] border border-border bg-card"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/agent/runs/${encodeURIComponent(runId)}/files?path=${encodeURIComponent(chartPath)}`}
                      alt={chartPath}
                      className="max-h-72 w-full object-contain p-2"
                    />
                    <figcaption className="border-t border-border-subtle px-3 py-1.5 text-[11px] text-muted">
                      {chartPath}
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
