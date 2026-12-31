"use client";

import { useEffect, useState } from "react";
import { Award, Lock, Table2 } from "lucide-react";
import {
  formatMetricValue,
  type DeployedModelDTO,
  type WorkspaceFileDTO,
} from "@/lib/agent-types";

interface AgentModelComparisonProps {
  runId: string;
  files: WorkspaceFileDTO[];
  testEvaluatedOnce: boolean;
  deployedModels: DeployedModelDTO[];
}

interface CandidateRow {
  name: string;
  algorithm: string;
  isBaseline: boolean;
  valMetrics: Record<string, unknown>;
}

function parseCandidates(raw: unknown): CandidateRow[] {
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

  if (list.length > 0) {
    return list
      .filter((item): item is Record<string, unknown> =>
        Boolean(item && typeof item === "object"),
      )
      .map((item, idx) => {
        const name = String(item.name ?? item.model ?? item.algorithm ?? `Model ${idx + 1}`);
        const algorithm = String(item.algorithm ?? item.estimator ?? name);
        const valRaw =
          (item.validation_metrics as Record<string, unknown> | undefined) ??
          (item.validationMetrics as Record<string, unknown> | undefined) ??
          (item.val_metrics as Record<string, unknown> | undefined) ??
          (item.metrics as Record<string, unknown> | undefined) ??
          {};
        return {
          name,
          algorithm,
          isBaseline:
            Boolean(item.is_baseline ?? item.isBaseline) ||
            /dummy|baseline/i.test(`${name} ${algorithm}`),
          valMetrics: valRaw,
        };
      });
  }

  // Fallback jika JSON berbentuk map { modelName: { validation_metrics: ... } }
  return Object.entries(obj)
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
}: AgentModelComparisonProps) {
  const hasSummary = files.some((f) => f.path === "models/candidates/training_summary.json");
  const hasSelection = files.some((f) => f.path === "models/best/selection.json");
  const hasTest = files.some((f) => f.path === "models/best/test_metrics.json");

  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [selection, setSelection] = useState<Record<string, unknown> | null>(null);
  const [testMetrics, setTestMetrics] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const [sumData, selData, testData] = await Promise.all([
        hasSummary ? fetchJsonPreview(runId, "models/candidates/training_summary.json") : null,
        hasSelection ? fetchJsonPreview(runId, "models/best/selection.json") : null,
        hasTest ? fetchJsonPreview(runId, "models/best/test_metrics.json") : null,
      ]);
      if (!active) return;
      setCandidates(parseCandidates(sumData));
      setSelection(selData && typeof selData === "object" ? (selData as Record<string, unknown>) : null);
      setTestMetrics(testData && typeof testData === "object" ? (testData as Record<string, unknown>) : null);
    }
    void load();
    return () => {
      active = false;
    };
  }, [runId, hasSummary, hasSelection, hasTest]);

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
    selection?.primary_metric ?? deployedModels[0]?.primaryMetricName ?? "",
  );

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
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
          <Table2 className="h-4 w-4 text-accent" aria-hidden="true" />
          Perbandingan Model (Validation vs Test)
        </h2>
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
          Tabel perbandingan kandidat akan muncul setelah Operasi 2 Langkah 4
          menghasilkan <code>models/candidates/training_summary.json</code>.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-[10px] border border-border">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="bg-surface">
                <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                  Model / Algoritma
                </th>
                <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                  Peran
                </th>
                {metricKeys.map((k) => (
                  <th
                    key={k}
                    className="border-b border-border px-3 py-2 font-semibold text-ink"
                  >
                    Val {k}
                    {k === primaryMetric ? " ★" : ""}
                  </th>
                ))}
                <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                  Test ({primaryMetric || "utama"})
                </th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((row) => {
                const isWinner =
                  Boolean(selectedName) &&
                  (row.name.toLowerCase() === selectedName.toLowerCase() ||
                    row.algorithm.toLowerCase() === selectedName.toLowerCase());
                return (
                  <tr
                    key={`${row.name}-${row.algorithm}`}
                    className={isWinner ? "bg-accent/10" : "bg-card"}
                  >
                    <td className="border-b border-border-subtle px-3 py-2 font-medium text-ink">
                      <span className="inline-flex items-center gap-1.5">
                        {isWinner ? (
                          <Award className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        ) : null}
                        {row.name}
                      </span>
                    </td>
                    <td className="border-b border-border-subtle px-3 py-2 text-muted">
                      {row.isBaseline
                        ? "Baseline"
                        : isWinner
                          ? "Terpilih"
                          : "Kandidat"}
                    </td>
                    {metricKeys.map((k) => (
                      <td
                        key={k}
                        className="border-b border-border-subtle px-3 py-2 tabular-nums text-ink"
                      >
                        {formatMetricValue(row.valMetrics[k])}
                      </td>
                    ))}
                    <td className="border-b border-border-subtle px-3 py-2 tabular-nums text-ink">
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
