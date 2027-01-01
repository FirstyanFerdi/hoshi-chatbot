"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, Award, BarChart3, Clock, Lock, Trophy } from "lucide-react";
import {
  formatMetricValue,
  type DeployedModelDTO,
  type LeakageAuditDTO,
  type WorkspaceFileDTO,
} from "@/lib/agent-types";

interface AgentModelComparisonProps {
  runId: string;
  files: WorkspaceFileDTO[];
  testEvaluatedOnce: boolean;
  deployedModels: DeployedModelDTO[];
  leakageAudit?: LeakageAuditDTO | null;
}

interface CandidateRow {
  name: string;
  algorithm: string;
  isBaseline: boolean;
  valMetrics: Record<string, unknown>;
  trainDurationMs: number | null;
  overfittingGap: number | null;
}

type SortKey = "validation" | "duration" | "gap";

function parseCandidates(
  raw: unknown,
  leakageAudit?: LeakageAuditDTO | null,
): CandidateRow[] {
  if (!raw || typeof raw !== "object") return [];
  const obj = raw as Record<string, unknown>;
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(obj.candidates)
      ? obj.candidates
      : Array.isArray(obj.models)
        ? obj.models
        : Array.isArray(obj.results)
          ? obj.results
          : [];

  const rows: CandidateRow[] =
    list.length > 0
      ? list
          .filter((item): item is Record<string, unknown> =>
            Boolean(item && typeof item === "object"),
          )
          .map((item, idx) => {
            const name = String(
              item.name ?? item.model ?? item.algorithm ?? `Model ${idx + 1}`,
            );
            const algorithm = String(item.algorithm ?? item.estimator ?? name);
            const valRaw =
              (item.validation_metrics as Record<string, unknown> | undefined) ??
              (item.validationMetrics as Record<string, unknown> | undefined) ??
              (item.val_metrics as Record<string, unknown> | undefined) ??
              (item.metrics as Record<string, unknown> | undefined) ??
              {};
            const rawDur = item.train_duration_ms ?? item.trainDurationMs;
            const rawGap = item.overfitting_gap ?? item.overfittingGap;
            return {
              name,
              algorithm,
              isBaseline:
                Boolean(item.is_baseline ?? item.isBaseline) ||
                /dummy|baseline/i.test(`${name} ${algorithm}`),
              valMetrics: valRaw,
              trainDurationMs:
                typeof rawDur === "number" && Number.isFinite(rawDur)
                  ? Math.round(rawDur)
                  : null,
              overfittingGap:
                typeof rawGap === "number" && Number.isFinite(rawGap) ? rawGap : null,
            };
          })
      : Object.entries(obj)
          .filter(([, v]) => Boolean(v && typeof v === "object" && !Array.isArray(v)))
          .map(([key, v]) => {
            const rec = v as Record<string, unknown>;
            const valRaw =
              (rec.validation_metrics as Record<string, unknown> | undefined) ??
              (rec.val_metrics as Record<string, unknown> | undefined) ??
              (rec.metrics as Record<string, unknown> | undefined) ??
              rec;
            return {
              name: key,
              algorithm: String(rec.algorithm ?? key),
              isBaseline: Boolean(rec.is_baseline) || /dummy|baseline/i.test(key),
              valMetrics: valRaw,
              trainDurationMs: null,
              overfittingGap: null,
            };
          });

  if (!leakageAudit) return rows;
  return rows.map((row) => {
    if (row.overfittingGap !== null) return row;
    const match = leakageAudit.candidates.find(
      (c) =>
        c.name.toLowerCase() === row.name.toLowerCase() ||
        c.algorithm.toLowerCase() === row.algorithm.toLowerCase(),
    );
    return {
      ...row,
      overfittingGap: match?.gap ?? null,
    };
  });
}

async function fetchJsonPreview(runId: string, relPath: string): Promise<unknown> {
  const res = await fetch(
    `/api/agent/runs/${encodeURIComponent(runId)}/files?path=${encodeURIComponent(relPath)}`,
    { cache: "no-store" },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as { data?: { content?: string } };
  if (!json.data?.content) return null;
  try {
    return JSON.parse(json.data.content) as unknown;
  } catch {
    return null;
  }
}

export function AgentModelComparison({
  runId,
  files,
  testEvaluatedOnce,
  deployedModels,
  leakageAudit,
}: AgentModelComparisonProps) {
  const hasSummary = files.some((f) => f.path === "models/candidates/training_summary.json");
  const hasSelection = files.some((f) => f.path === "models/best/selection.json");
  const hasTest = files.some((f) => f.path === "models/best/test_metrics.json");

  const [rawSummary, setRawSummary] = useState<unknown>(null);
  const [selection, setSelection] = useState<Record<string, unknown> | null>(null);
  const [testMetrics, setTestMetrics] = useState<Record<string, unknown> | null>(null);
  const [sortBy, setSortBy] = useState<SortKey>("validation");

  useEffect(() => {
    let active = true;
    async function load() {
      const [sumData, selData, testData] = await Promise.all([
        hasSummary ? fetchJsonPreview(runId, "models/candidates/training_summary.json") : null,
        hasSelection ? fetchJsonPreview(runId, "models/best/selection.json") : null,
        hasTest ? fetchJsonPreview(runId, "models/best/test_metrics.json") : null,
      ]);
      if (!active) return;
      setRawSummary(sumData);
      setSelection(
        selData && typeof selData === "object"
          ? (selData as Record<string, unknown>)
          : null,
      );
      setTestMetrics(
        testData && typeof testData === "object"
          ? (testData as Record<string, unknown>)
          : null,
      );
    }
    void load();
    return () => {
      active = false;
    };
  }, [runId, hasSummary, hasSelection, hasTest]);

  const candidates = useMemo(
    () => parseCandidates(rawSummary, leakageAudit),
    [rawSummary, leakageAudit],
  );

  const metricKeys = Array.from(
    new Set(
      candidates.flatMap((c) =>
        Object.entries(c.valMetrics)
          .filter(([, v]) => typeof v === "number" || typeof v === "string")
          .map(([k]) => k),
      ),
    ),
  ).slice(0, 5);

  const selectedName = String(
    selection?.selected_model ?? selection?.algorithm ?? deployedModels[0]?.name ?? "",
  );
  const primaryMetric = String(
    selection?.primary_metric ??
      (rawSummary && typeof rawSummary === "object"
        ? (rawSummary as { primary_metric?: string }).primary_metric
        : "") ??
      deployedModels[0]?.primaryMetricName ??
      metricKeys[0] ??
      "",
  );
  const lowerIsBetter = /rmse|mae|mse|log_loss|error/i.test(primaryMetric);

  const rankedCandidates = useMemo(() => {
    const valScore = (row: CandidateRow) => {
      const v = row.valMetrics[primaryMetric];
      return typeof v === "number" && Number.isFinite(v)
        ? v
        : lowerIsBetter
          ? Number.POSITIVE_INFINITY
          : Number.NEGATIVE_INFINITY;
    };
    const byValidation = [...candidates].sort((a, b) =>
      lowerIsBetter ? valScore(a) - valScore(b) : valScore(b) - valScore(a),
    );
    const rankMap = new Map(byValidation.map((c, idx) => [c.name, idx + 1]));

    const sorted = [...candidates];
    if (sortBy === "duration") {
      sorted.sort(
        (a, b) =>
          (a.trainDurationMs ?? Number.POSITIVE_INFINITY) -
          (b.trainDurationMs ?? Number.POSITIVE_INFINITY),
      );
    } else if (sortBy === "gap") {
      sorted.sort(
        (a, b) =>
          Math.abs(a.overfittingGap ?? Number.POSITIVE_INFINITY) -
          Math.abs(b.overfittingGap ?? Number.POSITIVE_INFINITY),
      );
    } else {
      sorted.sort(
        (a, b) => (rankMap.get(a.name) ?? 99) - (rankMap.get(b.name) ?? 99),
      );
    }
    return sorted.map((row) => ({ ...row, rank: rankMap.get(row.name) ?? 0 }));
  }, [candidates, primaryMetric, lowerIsBetter, sortBy]);

  const maxMetricVal = useMemo(() => {
    const vals = candidates
      .map((c) => c.valMetrics[primaryMetric])
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0);
    return Math.max(...vals, 1e-6);
  }, [candidates, primaryMetric]);

  const maxDurationMs = useMemo(() => {
    const vals = candidates
      .map((c) => c.trainDurationMs)
      .filter((v): v is number => typeof v === "number" && v > 0);
    return vals.length > 0 ? Math.max(...vals) : 0;
  }, [candidates]);

  const activeTestRecord =
    (testMetrics?.test_metrics as Record<string, unknown> | undefined) ??
    (testMetrics?.metrics as Record<string, unknown> | undefined) ??
    deployedModels[0]?.testMetrics ??
    testMetrics;

  const activeValRecord =
    (selection?.validation_metrics as Record<string, unknown> | undefined) ??
    deployedModels[0]?.validationMetrics ??
    null;

  return (
    <section className="space-y-4 rounded-[14px] border border-border-subtle bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            <Trophy className="h-4 w-4 text-accent" aria-hidden="true" />
            Leaderboard Model (Validation vs Test)
          </h2>
          <p className="text-[11px] text-muted">
            Peringkat murni berdasarkan <strong>validation set</strong> —{" "}
            <code>test.csv</code> tidak dipakai untuk merangking atau memilih model.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
            testEvaluatedOnce
              ? "border-success/40 bg-success/10 text-ink"
              : "border-border bg-surface text-muted"
          }`}
        >
          <Lock className="h-3 w-3" aria-hidden="true" />
          {testEvaluatedOnce
            ? "Test set terkunci (1× evaluasi)"
            : "Test set belum dievaluasi"}
        </span>
      </div>

      {candidates.length === 0 ? (
        <p className="rounded-[10px] border border-dashed border-border bg-surface/50 px-4 py-5 text-center text-[13px] text-muted">
          Leaderboard kandidat akan muncul setelah Operasi 2 Langkah 4 menghasilkan{" "}
          <code>models/candidates/training_summary.json</code>.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
              <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              Urutkan tampilan:
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sortir leaderboard model">
              {(
                [
                  { id: "validation", label: "Skor Validation" },
                  { id: "duration", label: "Waktu Latih" },
                  { id: "gap", label: "Gap Overfitting" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  className={`rounded-[8px] border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    sortBy === opt.id
                      ? "border-ink bg-ink text-card"
                      : "border-border bg-surface text-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-[10px] border border-border">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="bg-surface">
                  <th className="border-b border-border px-2.5 py-2 font-semibold text-ink">
                    #
                  </th>
                  <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                    Model / Algoritma
                  </th>
                  <th className="border-b border-border px-2.5 py-2 font-semibold text-ink">
                    Peran
                  </th>
                  {metricKeys.map((k) => (
                    <th
                      key={k}
                      className="border-b border-border px-2.5 py-2 font-semibold text-ink"
                    >
                      Val {k}
                      {k === primaryMetric ? " ★" : ""}
                    </th>
                  ))}
                  <th className="border-b border-border px-2.5 py-2 font-semibold text-ink">
                    Waktu
                  </th>
                  <th className="border-b border-border px-2.5 py-2 font-semibold text-ink">
                    Gap
                  </th>
                  <th className="border-b border-border px-2.5 py-2 font-semibold text-ink">
                    Test ({primaryMetric || "utama"})
                  </th>
                </tr>
              </thead>
              <tbody>
                {rankedCandidates.map((row) => {
                  const isWinner =
                    Boolean(selectedName) &&
                    (row.name.toLowerCase() === selectedName.toLowerCase() ||
                      row.algorithm.toLowerCase() === selectedName.toLowerCase());
                  return (
                    <tr
                      key={`${row.name}-${row.algorithm}`}
                      className={isWinner ? "bg-accent/10" : "bg-card"}
                    >
                      <td className="border-b border-border-subtle px-2.5 py-2 font-semibold tabular-nums text-muted">
                        #{row.rank}
                      </td>
                      <td className="border-b border-border-subtle px-3 py-2 font-medium text-ink">
                        <span className="inline-flex items-center gap-1.5">
                          {isWinner ? (
                            <Award className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                          ) : null}
                          <span>{row.algorithm}</span>
                        </span>
                      </td>
                      <td className="border-b border-border-subtle px-2.5 py-2">
                        {isWinner ? (
                          <span className="rounded-full border border-accent/50 bg-accent/20 px-2 py-0.5 text-[10px] font-semibold text-ink">
                            Terpilih
                          </span>
                        ) : row.isBaseline ? (
                          <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] text-muted">
                            Baseline
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted">Kandidat</span>
                        )}
                      </td>
                      {metricKeys.map((k) => (
                        <td
                          key={k}
                          className="border-b border-border-subtle px-2.5 py-2 tabular-nums text-ink"
                        >
                          {formatMetricValue(row.valMetrics[k])}
                        </td>
                      ))}
                      <td className="border-b border-border-subtle px-2.5 py-2 tabular-nums text-muted">
                        {row.trainDurationMs !== null ? `${row.trainDurationMs} ms` : "—"}
                      </td>
                      <td className="border-b border-border-subtle px-2.5 py-2 tabular-nums text-ink">
                        {row.overfittingGap !== null
                          ? `${row.overfittingGap >= 0 ? "+" : ""}${row.overfittingGap.toFixed(4)}`
                          : "—"}
                      </td>
                      <td className="border-b border-border-subtle px-2.5 py-2 font-medium tabular-nums text-ink">
                        {isWinner && activeTestRecord && primaryMetric
                          ? formatMetricValue(activeTestRecord[primaryMetric])
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2 rounded-[10px] border border-border bg-surface/40 p-3.5">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                <BarChart3 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                Perbandingan Validation ({primaryMetric || "utama"})
              </p>
              <ul className="space-y-2">
                {rankedCandidates.map((row) => {
                  const v = row.valMetrics[primaryMetric];
                  const num = typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0;
                  const pct = Math.max(4, Math.round((num / maxMetricVal) * 100));
                  const isWinner =
                    Boolean(selectedName) &&
                    (row.name.toLowerCase() === selectedName.toLowerCase() ||
                      row.algorithm.toLowerCase() === selectedName.toLowerCase());
                  return (
                    <li key={`m-${row.name}`} className="space-y-0.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-ink">
                          {row.algorithm}
                        </span>
                        <span className="shrink-0 tabular-nums text-ink">
                          {formatMetricValue(v)}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-card">
                        <div
                          className={`h-full rounded-full ${
                            isWinner
                              ? "bg-accent"
                              : row.isBaseline
                                ? "bg-muted/60"
                                : "bg-ink/80"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="space-y-2 rounded-[10px] border border-border bg-surface/40 p-3.5">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                Waktu Latih per Model (ms)
              </p>
              {maxDurationMs <= 0 ? (
                <p className="py-4 text-center text-[11px] text-muted">
                  Skrip training belum menyertakan field <code>train_duration_ms</code>.
                </p>
              ) : (
                <ul className="space-y-2">
                  {rankedCandidates.map((row) => {
                    const dur = row.trainDurationMs ?? 0;
                    const pct = Math.max(4, Math.round((dur / maxDurationMs) * 100));
                    return (
                      <li key={`t-${row.name}`} className="space-y-0.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-ink">
                            {row.algorithm}
                          </span>
                          <span className="shrink-0 tabular-nums text-muted">
                            {row.trainDurationMs !== null ? `${row.trainDurationMs} ms` : "—"}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-card">
                          <div
                            className="h-full rounded-full bg-ink/75"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </>
      )}

      {activeValRecord && activeTestRecord && primaryMetric ? (
        <div className="grid gap-3 rounded-[10px] border border-border bg-surface/60 p-3 text-[12px] sm:grid-cols-2">
          <div>
            <p className="text-[11px] font-medium text-muted">
              Validation Model Terpilih ({selectedName || "Terbaik"})
            </p>
            <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {Object.entries(activeValRecord).map(([k, v]) => (
                <div key={k}>
                  <dt className="inline text-muted">{k}: </dt>
                  <dd className="inline font-semibold tabular-nums text-ink">
                    {formatMetricValue(v)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted">
              Test Set Akhir (Evaluasi 1×)
            </p>
            <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {Object.entries(activeTestRecord)
                .filter(([, v]) => typeof v === "number" || typeof v === "string")
                .slice(0, 6)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt className="inline text-muted">{k}: </dt>
                    <dd className="inline font-semibold tabular-nums text-ink">
                      {formatMetricValue(v)}
                    </dd>
                  </div>
                ))}
            </dl>
          </div>
        </div>
      ) : null}

      {typeof selection?.selection_reason === "string" ? (
        <p className="text-[12px] text-muted">
          <strong className="text-ink">Alasan pemilihan:</strong>{" "}
          {selection.selection_reason}
        </p>
      ) : null}
    </section>
  );
}
