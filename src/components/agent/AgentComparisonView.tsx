"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GitCompare,
  Lock,
  RefreshCw,
} from "lucide-react";
import {
  formatMetricValue,
  type ComparisonSideSummaryDTO,
  type HarnessComparisonDTO,
} from "@/lib/agent-types";

interface AgentComparisonViewProps {
  initialData: HarnessComparisonDTO;
}

function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} dtk`;
}

function SideCard({
  title,
  side,
}: {
  title: string;
  side: ComparisonSideSummaryDTO;
}) {
  return (
    <article className="space-y-3 rounded-[14px] border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-muted">
            {title}
          </p>
          <h2 className="text-[16px] font-semibold text-ink">{side.model}</h2>
        </div>
        <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink">
          {side.status}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-2.5 text-[12px]">
        <div className="rounded-[8px] bg-surface/60 p-2.5">
          <dt className="text-[10px] text-muted">Durasi</dt>
          <dd className="font-semibold tabular-nums text-ink">{formatMs(side.durationMs)}</dd>
        </div>
        <div className="rounded-[8px] bg-surface/60 p-2.5">
          <dt className="text-[10px] text-muted">Langkah / Self-Fix</dt>
          <dd className="font-semibold tabular-nums text-ink">
            {side.stepsUsed}/{side.maxSteps} · r{side.selfCorrectionCount}
          </dd>
        </div>
        <div className="rounded-[8px] bg-surface/60 p-2.5">
          <dt className="text-[10px] text-muted">Token Input</dt>
          <dd className="font-semibold tabular-nums text-ink">
            {side.inputTokens.toLocaleString("id-ID")}
          </dd>
        </div>
        <div className="rounded-[8px] bg-surface/60 p-2.5">
          <dt className="text-[10px] text-muted">Token Output</dt>
          <dd className="font-semibold tabular-nums text-ink">
            {side.outputTokens.toLocaleString("id-ID")}
          </dd>
        </div>
        <div className="rounded-[8px] bg-surface/60 p-2.5">
          <dt className="text-[10px] text-muted">Model Terpilih</dt>
          <dd className="font-semibold text-ink">{side.selectedAlgorithm ?? "—"}</dd>
        </div>
        <div className="rounded-[8px] bg-surface/60 p-2.5">
          <dt className="text-[10px] text-muted">
            Validation ({side.primaryMetricName ?? "utama"})
          </dt>
          <dd className="font-semibold tabular-nums text-ink">
            {formatMetricValue(side.validationScore)}
          </dd>
        </div>
        <div className="col-span-2 rounded-[8px] border border-border-subtle bg-surface/40 p-2.5">
          <dt className="text-[10px] text-muted">
            Test Set 1× ({side.primaryMetricName ?? "utama"})
          </dt>
          <dd className="font-semibold tabular-nums text-ink">
            {formatMetricValue(side.testScore)}{" "}
            {side.testEvaluatedOnce ? (
              <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] text-success">
                <Lock className="h-3 w-3" aria-hidden="true" />
                terkunci
              </span>
            ) : null}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2 text-[11px] text-muted">
        <span className="truncate font-mono" title={side.projectId}>
          WS: {side.projectId.slice(0, 8)}…
        </span>
        {side.runId ? (
          <Link
            href={`/agent/${side.runId}`}
            className="inline-flex items-center gap-1 rounded-[8px] border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-card"
          >
            <span>Buka Run &amp; Artefak</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </article>
  );
}

export function AgentComparisonView({ initialData }: AgentComparisonViewProps) {
  const [data, setData] = useState<HarnessComparisonDTO>(initialData);

  useEffect(() => {
    if (data.status !== "running") return;
    const timer = setInterval(() => {
      fetch(`/api/agent/comparisons/${encodeURIComponent(data.id)}`, {
        cache: "no-store",
      })
        .then(async (res) => {
          if (!res.ok) return;
          const json = (await res.json()) as { data?: HarnessComparisonDTO };
          if (json.data) setData(json.data);
        })
        .catch(() => undefined);
    }, 2500);
    return () => clearInterval(timer);
  }, [data.id, data.status]);

  async function refresh() {
    const res = await fetch(`/api/agent/comparisons/${encodeURIComponent(data.id)}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const json = (await res.json()) as { data?: HarnessComparisonDTO };
    if (json.data) setData(json.data);
  }

  return (
    <div className="mx-auto max-w-[960px] space-y-4">
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <Link
              href="/agent"
              className="inline-flex items-center gap-1 text-[12px] font-medium text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Kembali ke Data Agent
            </Link>
            <h1 className="flex items-center gap-2 text-[20px] font-semibold text-ink">
              <GitCompare className="h-5 w-5 text-accent" aria-hidden="true" />
              {data.label}
            </h1>
            <p className="text-[12px] text-muted">{data.goal}</p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-border bg-surface px-3 text-[12px] font-medium text-ink hover:bg-card"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Muat Ulang
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/10 px-2.5 py-0.5 font-medium text-ink">
            <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            Workspace Terpisah:{" "}
            {data.projectAId !== data.projectBId ? "YA" : "TIDAK"}
          </span>
          <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 font-mono text-ink">
            {data.datasetFilename} · SHA {data.datasetSha256.slice(0, 12)}
          </span>
          <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 tabular-nums text-ink">
            Seed {data.randomSeed} · Maks {data.maxSteps} langkah
          </span>
        </div>
      </section>

      {data.summary ? (
        <div className="grid gap-4 md:grid-cols-2">
          <SideCard title="Sisi A" side={data.summary.a} />
          <SideCard title="Sisi B" side={data.summary.b} />
        </div>
      ) : null}
    </div>
  );
}
