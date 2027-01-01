"use client";

import { Activity, ArrowRight, Calculator } from "lucide-react";
import type { DataHealthDTO, DataHealthSnapshotDTO } from "@/lib/agent-types";

interface AgentDataHealthCardProps {
  dataHealth: DataHealthDTO | null;
}

function scoreTone(score: number): string {
  if (score >= 85) return "border-success/40 bg-success/15 text-ink";
  if (score >= 65) return "border-warning/40 bg-warning/15 text-ink";
  return "border-danger/40 bg-danger/10 text-danger";
}

function SnapshotSummary({
  label,
  snap,
}: {
  label: string;
  snap: DataHealthSnapshotDTO | null;
}) {
  if (!snap) {
    return (
      <div className="rounded-[10px] border border-dashed border-border bg-surface/40 p-3 text-[12px] text-muted">
        <p className="font-medium text-ink">{label}</p>
        <p className="mt-1">Belum tersedia.</p>
      </div>
    );
  }
  return (
    <div className="rounded-[10px] border border-border bg-surface/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
            {label}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            <code>{snap.file}</code> · {snap.rows}×{snap.columns}
          </p>
        </div>
        <span
          className={`inline-flex items-baseline gap-1 rounded-full border px-3 py-1 text-[20px] font-semibold tabular-nums ${scoreTone(snap.score)}`}
        >
          {snap.score.toFixed(2)}
          <span className="text-[11px] font-normal">/100</span>
        </span>
      </div>
    </div>
  );
}

export function AgentDataHealthCard({ dataHealth }: AgentDataHealthCardProps) {
  return (
    <section className="space-y-3 rounded-[14px] border border-border-subtle bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
          <Activity className="h-4 w-4 text-accent" aria-hidden="true" />
          Data Health Score (0–100)
        </h2>
        {dataHealth && dataHealth.delta_score !== null ? (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
              dataHealth.delta_score >= 0
                ? "border-success/40 bg-success/15 text-ink"
                : "border-warning/40 bg-warning/15 text-ink"
            }`}
          >
            Δ {dataHealth.delta_score >= 0 ? `+${dataHealth.delta_score.toFixed(2)}` : dataHealth.delta_score.toFixed(2)} poin
          </span>
        ) : null}
      </div>

      {!dataHealth ? (
        <p className="rounded-[10px] border border-dashed border-border bg-surface/50 px-4 py-5 text-center text-[13px] text-muted">
          Skor kesehatan data sebelum &amp; sesudah cleaning dihitung otomatis di
          sandbox setelah Operasi 1 Langkah 4 (<code>clean_dataset.csv</code>).
        </p>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr] md:items-center">
            <SnapshotSummary label="Sebelum Cleaning" snap={dataHealth.before} />
            <div className="hidden justify-center md:flex">
              <ArrowRight className="h-4 w-4 text-accent" aria-hidden="true" />
            </div>
            <SnapshotSummary label="Sesudah Cleaning" snap={dataHealth.after} />
          </div>

          <div className="rounded-[10px] border border-border-subtle bg-surface/40 p-3 text-[11px] text-muted">
            <p className="flex items-center gap-1.5 font-semibold text-ink">
              <Calculator className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Rumus Skor Eksplisit (Total 100 Poin)
            </p>
            <p className="mt-1 font-mono text-[11px] text-ink">{dataHealth.formula}</p>
          </div>

          {(dataHealth.before?.breakdown ?? dataHealth.after?.breakdown ?? []).length >
          0 ? (
            <div className="overflow-x-auto rounded-[10px] border border-border">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="bg-surface">
                    <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                      Komponen
                    </th>
                    <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                      Bobot
                    </th>
                    <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                      Sebelum
                    </th>
                    <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                      Sesudah
                    </th>
                    <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                      Catatan Sesudah
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(dataHealth.before?.breakdown ?? dataHealth.after?.breakdown ?? []).map(
                    (bItem) => {
                      const beforeItem = dataHealth.before?.breakdown.find(
                        (x) => x.key === bItem.key,
                      );
                      const afterItem = dataHealth.after?.breakdown.find(
                        (x) => x.key === bItem.key,
                      );
                      return (
                        <tr key={bItem.key} className="bg-card">
                          <td className="border-b border-border-subtle px-3 py-2 font-medium text-ink">
                            {bItem.label}
                          </td>
                          <td className="border-b border-border-subtle px-3 py-2 tabular-nums text-muted">
                            {bItem.weight}
                          </td>
                          <td className="border-b border-border-subtle px-3 py-2 tabular-nums text-ink">
                            {beforeItem ? (
                              <span>
                                <strong>{beforeItem.score.toFixed(2)}</strong>{" "}
                                <span className="text-[10px] text-muted">
                                  ({(beforeItem.ratio * 100).toFixed(1)}%)
                                </span>
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="border-b border-border-subtle px-3 py-2 tabular-nums text-ink">
                            {afterItem ? (
                              <span>
                                <strong>{afterItem.score.toFixed(2)}</strong>{" "}
                                <span className="text-[10px] text-muted">
                                  ({(afterItem.ratio * 100).toFixed(1)}%)
                                </span>
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="border-b border-border-subtle px-3 py-2 text-[11px] text-muted">
                            {afterItem?.detail ?? beforeItem?.detail ?? "—"}
                          </td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
