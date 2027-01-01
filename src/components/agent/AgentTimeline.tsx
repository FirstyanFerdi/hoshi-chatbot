"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  Terminal,
  Wrench,
} from "lucide-react";
import {
  STEP_STATUS_LABEL,
  type AgentEventDTO,
  type AgentStepDTO,
} from "@/lib/agent-types";

interface AgentTimelineProps {
  steps: AgentStepDTO[];
  events: AgentEventDTO[];
  gateState: { passed: boolean; summary?: string } | null;
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} dtk`;
  const m = Math.floor(ms / 60_000);
  const s = Math.round((ms % 60_000) / 1000);
  return `${m}m ${s}dtk`;
}

export function AgentTimeline({
  steps,
  events,
  gateState,
}: AgentTimelineProps) {
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasActive = steps.some(
    (s) => s.status === "running" || s.status === "waiting_approval",
  );

  useEffect(() => {
    if (!hasActive) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [hasActive]);

  const op1 = steps.filter((s) => s.operation === 1);
  const op2 = steps.filter((s) => s.operation === 2);

  function renderStepNode(step: AgentStepDTO) {
    const stepEvents = events.filter((e) => e.stepId === step.id);
    const toolCount = stepEvents.filter((e) => e.kind === "tool_call").length;
    const pyRuns = stepEvents.filter((e) => e.kind === "python_run");
    const corrections = stepEvents.filter(
      (e) => e.kind === "status" && e.payload?.subtype === "self_correction",
    );
    const isExpanded = expandedStepId === step.id;

    let durationMs = 0;
    if (step.startedAt) {
      const start = new Date(step.startedAt).getTime();
      const end = step.finishedAt ? new Date(step.finishedAt).getTime() : nowMs;
      if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
        durationMs = end - start;
      }
    }

    const icon =
      step.status === "passed" ? (
        <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
      ) : step.status === "running" ? (
        <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
      ) : step.status === "failed" ? (
        <AlertCircle className="h-4 w-4 text-danger" aria-hidden="true" />
      ) : step.status === "skipped" ? (
        <SkipForward className="h-4 w-4 text-muted" aria-hidden="true" />
      ) : (
        <Clock className="h-4 w-4 text-muted" aria-hidden="true" />
      );

    const statusBadge =
      step.retryCount > 0 && step.status === "running"
        ? `Self-Correcting r${step.retryCount}`
        : STEP_STATUS_LABEL[step.status];

    return (
      <li key={step.id} className="relative pl-7">
        <span
          className="absolute left-0 top-3 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card"
          aria-hidden="true"
        >
          {icon}
        </span>

        <div className="rounded-[12px] border border-border-subtle bg-card">
          <button
            type="button"
            onClick={() => setExpandedStepId(isExpanded ? null : step.id)}
            className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink">
                  {step.operation}.{step.stepNumber}
                </span>
                <span className="text-[13px] font-semibold text-ink">
                  {step.title}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                    step.status === "passed"
                      ? "border-success/40 bg-success/10 text-ink"
                      : step.status === "running"
                        ? "border-accent/50 bg-accent/15 text-ink"
                        : step.status === "failed"
                          ? "border-danger/30 bg-danger/10 text-danger"
                          : "border-border bg-surface text-muted"
                  }`}
                >
                  {statusBadge}
                </span>
                {step.retryCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/15 px-2 py-0.5 text-[10px] font-medium text-ink">
                    <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
                    r{step.retryCount}
                  </span>
                ) : null}
              </div>
              {step.summary ? (
                <p className="line-clamp-1 text-[11px] text-muted">{step.summary}</p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-3 text-[11px] text-muted">
              {toolCount > 0 ? (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Wrench className="h-3 w-3" aria-hidden="true" />
                  {toolCount}
                </span>
              ) : null}
              <span className="min-w-[54px] text-right font-mono tabular-nums text-ink">
                {formatDuration(durationMs)}
              </span>
              {isExpanded ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
          </button>

          {isExpanded ? (
            <div className="space-y-2 border-t border-border-subtle bg-surface/40 p-3 text-[12px]">
              <p className="text-[11px] text-muted">
                Output terverifikasi:{" "}
                <strong className="text-ink">
                  {step.verifiedOutputs.length > 0
                    ? step.verifiedOutputs.join(", ")
                    : "belum ada"}
                </strong>
              </p>

              {corrections.map((c) => {
                const corr = (c.payload?.correction ?? {}) as Record<string, unknown>;
                return (
                  <div
                    key={c.id}
                    className="rounded-[8px] border border-warning/40 bg-warning/10 p-2 text-[11px] text-ink"
                  >
                    <strong>
                      Self-Correction {String(corr.attempt ?? "?")}/
                      {String(corr.maxAttempts ?? 3)}:
                    </strong>{" "}
                    {String(corr.diagnosis ?? c.payload?.message ?? "")}
                  </div>
                );
              })}

              {pyRuns.map((pr) => (
                <div
                  key={pr.id}
                  className="space-y-1 rounded-[8px] border border-border bg-card p-2 text-[11px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-medium text-ink">
                      <Terminal className="h-3 w-3 text-accent" aria-hidden="true" />
                      <code>{String(pr.payload?.scriptPath ?? "script.py")}</code>
                    </span>
                    <span className="tabular-nums text-muted">
                      exit {String(pr.payload?.exitCode ?? 0)} ·{" "}
                      {String(pr.payload?.durationMs ?? 0)} ms
                    </span>
                  </div>
                  {pr.payload?.stdout ? (
                    <pre className="max-h-36 overflow-auto rounded bg-sidebar p-2 text-[10px] text-sidebar-fg">
                      {String(pr.payload.stdout)}
                    </pre>
                  ) : null}
                  {pr.payload?.stderr ? (
                    <pre className="max-h-32 overflow-auto rounded bg-danger/10 p-2 text-[10px] text-danger">
                      {String(pr.payload.stderr)}
                    </pre>
                  ) : null}
                </div>
              ))}

              {stepEvents.length === 0 ? (
                <p className="text-[11px] text-muted">
                  Belum ada aktivitas tercatat untuk langkah ini.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </li>
    );
  }

  return (
    <section className="space-y-4 rounded-[14px] border border-border-subtle bg-card p-5">
      <div className="space-y-0.5">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
          <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
          Timeline Eksekusi Agent
        </h2>
        <p className="text-[12px] text-muted">
          Status, durasi riil, percobaan self-correction, dan rincian eksekusi tiap
          langkah. Klik langkah untuk membuka detail.
        </p>
      </div>

      <div className="space-y-2">
        <h3 className="text-[12px] font-semibold uppercase tracking-[0.04em] text-muted">
          Operasi 1 · Analisis Data
        </h3>
        <ol className="relative space-y-2.5 before:absolute before:bottom-3 before:left-[9px] before:top-3 before:w-[2px] before:bg-border">
          {op1.map(renderStepNode)}
        </ol>
      </div>

      <div
        className={`flex items-center gap-2 rounded-[10px] border px-3 py-2 text-[12px] ${
          gateState?.passed
            ? "border-success/40 bg-success/10 text-ink"
            : "border-border bg-surface text-muted"
        }`}
      >
        <ShieldCheck
          className={`h-4 w-4 shrink-0 ${gateState?.passed ? "text-success" : "text-muted"}`}
          aria-hidden="true"
        />
        <span>
          <strong>Gate Check Operasi 1 → 2:</strong>{" "}
          {gateState?.passed
            ? "Lulus — seluruh output wajib valid"
            : "Menunggu Operasi 1 selesai"}
        </span>
      </div>

      <div className="space-y-2">
        <h3 className="text-[12px] font-semibold uppercase tracking-[0.04em] text-muted">
          Operasi 2 · Pemodelan &amp; Deployment
        </h3>
        <ol className="relative space-y-2.5 before:absolute before:bottom-3 before:left-[9px] before:top-3 before:w-[2px] before:bg-border">
          {op2.map(renderStepNode)}
        </ol>
      </div>
    </section>
  );
}
