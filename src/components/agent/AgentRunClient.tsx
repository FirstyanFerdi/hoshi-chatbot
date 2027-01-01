"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  Code2,
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  MessageSquareText,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Wrench,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";
import { AppShell } from "@/components/layout/AppShell";
import {
  formatDateTimeID,
  RUN_STATUS_META,
  type AgentEventDTO,
  type AgentRunDetailDTO,
  type WorkspaceFileDTO,
} from "@/lib/agent-types";
import type { ConversationSummary } from "@/server/services/conversations";
import type { UsageSummary } from "@/server/services/usage";
import { AgentApprovalCard } from "./AgentApprovalCard";
import { AgentArtifactsGallery } from "./AgentArtifactsGallery";
import { AgentDataHealthCard } from "./AgentDataHealthCard";
import { AgentDataQaPanel } from "./AgentDataQaPanel";
import { AgentIntelligenceCards } from "./AgentIntelligenceCards";
import { AgentModelComparison } from "./AgentModelComparison";
import { AgentPlanEditorCard } from "./AgentPlanEditorCard";
import { AgentPredictForm } from "./AgentPredictForm";
import { AgentStepper } from "./AgentStepper";
import { AgentTimeline } from "./AgentTimeline";

interface AgentRunClientProps {
  initialDetail: AgentRunDetailDTO;
  projectName: string;
  conversations: ConversationSummary[];
  usage: UsageSummary;
}

type ActiveTab = "log" | "timeline" | "steps" | "models" | "qa" | "artifacts";

function EventCard({ event, runId }: { event: AgentEventDTO; runId: string }) {
  const p = event.payload ?? {};

  if (event.kind === "thought") {
    return (
      <article className="rounded-[12px] border border-border-subtle bg-card p-3.5 text-[13px]">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted">
          <span className="font-semibold text-ink">Pemikiran Agent</span>
          <span>#{event.seq}</span>
        </div>
        <MarkdownRenderer content={String(p.text ?? "")} />
      </article>
    );
  }

  if (event.kind === "python_run") {
    const exitCode = Number(p.exitCode ?? 0);
    const timedOut = Boolean(p.timedOut);
    const ok = exitCode === 0 && !timedOut;
    const newCharts = Array.isArray(p.newCharts)
      ? p.newCharts.filter((c): c is string => typeof c === "string")
      : [];

    return (
      <article
        className={`rounded-[12px] border p-3.5 text-[12px] ${
          ok
            ? "border-border bg-card"
            : "border-danger/30 bg-danger/5"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
            <Terminal className={`h-4 w-4 ${ok ? "text-accent" : "text-danger"}`} aria-hidden="true" />
            run_python · <code>{String(p.scriptPath ?? "script.py")}</code>
          </span>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded bg-surface px-2 py-0.5 text-ink">
              {String(p.phase ?? "analysis")}
            </span>
            <span
              className={`rounded px-2 py-0.5 font-medium ${
                ok
                  ? "bg-success/15 text-ink"
                  : "bg-danger/15 text-danger"
              }`}
            >
              {timedOut ? "timeout" : `exit ${exitCode}`}
            </span>
            <span className="text-muted">{String(p.durationMs ?? 0)} ms</span>
          </div>
        </div>

        {typeof p.stdout === "string" && p.stdout.trim().length > 0 ? (
          <div className="mt-2.5">
            <p className="mb-1 text-[10px] uppercase tracking-[0.06em] text-muted">
              stdout
            </p>
            <pre className="max-h-60 overflow-auto rounded-[8px] border border-sidebar-border bg-sidebar p-2.5 text-[11px] leading-relaxed text-sidebar-fg">
              {p.stdout}
            </pre>
          </div>
        ) : null}

        {typeof p.stderr === "string" && p.stderr.trim().length > 0 ? (
          <div className="mt-2.5">
            <p className="mb-1 text-[10px] uppercase tracking-[0.06em] text-danger">
              stderr
            </p>
            <pre className="max-h-48 overflow-auto rounded-[8px] border border-danger/30 bg-danger/10 p-2.5 text-[11px] leading-relaxed text-ink">
              {p.stderr}
            </pre>
          </div>
        ) : null}

        {newCharts.length > 0 ? (
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            {newCharts.map((chartPath) => (
              <figure
                key={chartPath}
                className="overflow-hidden rounded-[8px] border border-border bg-card"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/agent/runs/${encodeURIComponent(runId)}/files?path=${encodeURIComponent(chartPath)}`}
                  alt={chartPath}
                  className="max-h-52 w-full object-contain p-1.5"
                />
                <figcaption className="border-t border-border-subtle px-2 py-1 text-[10px] text-muted">
                  {chartPath}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : null}
      </article>
    );
  }

  if (event.kind === "tool_call") {
    return (
      <article className="rounded-[10px] border border-border-subtle bg-card/80 px-3.5 py-2.5 text-[12px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <Wrench className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            Memanggil <code>{String(p.name ?? "tool")}</code>
            {p.approved ? (
              <span className="rounded bg-success/15 px-1.5 py-0.5 text-[10px] text-ink">
                disetujui
              </span>
            ) : null}
          </span>
          <span className="text-[10px] text-muted">#{event.seq}</span>
        </div>
        {p.args ? (
          <pre className="mt-1.5 max-h-28 overflow-auto rounded bg-surface p-2 text-[11px] text-muted">
            {JSON.stringify(p.args, null, 2)}
          </pre>
        ) : null}
      </article>
    );
  }

  if (event.kind === "tool_result") {
    const ok = p.ok !== false;
    return (
      <article
        className={`rounded-[10px] border px-3.5 py-2 text-[12px] ${
          ok
            ? "border-border-subtle bg-surface/60 text-ink"
            : "border-danger/30 bg-danger/10 text-danger"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <span className="inline-flex items-start gap-1.5">
            {ok ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" aria-hidden="true" />
            )}
            <span>
              <code>{String(p.name ?? "tool")}</code>: {String(p.summary ?? "")}
            </span>
          </span>
          <span className="shrink-0 text-[10px] text-muted">#{event.seq}</span>
        </div>
      </article>
    );
  }

  if (event.kind === "gate_check") {
    const passed = Boolean(p.passed);
    const missing = Array.isArray(p.missing) ? (p.missing as string[]) : [];
    const invalid = Array.isArray(p.invalid) ? (p.invalid as string[]) : [];
    return (
      <article
        className={`rounded-[12px] border p-3.5 text-[12px] ${
          passed
            ? "border-success/40 bg-success/10 text-ink"
            : "border-danger/30 bg-danger/10 text-ink"
        }`}
      >
        <div className="flex items-start gap-2">
          {passed ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          )}
          <div className="space-y-1">
            <p className="font-semibold">
              Gate Check Operasi 1 → Operasi 2: {passed ? "LULUS" : "DITAHAN"}
            </p>
            <p>{String(p.summary ?? "")}</p>
            {missing.length > 0 ? (
              <p className="text-[11px] text-danger">
                Belum ada: {missing.join(", ")}
              </p>
            ) : null}
            {invalid.length > 0 ? (
              <p className="text-[11px] text-danger">
                Tidak valid: {invalid.join(", ")}
              </p>
            ) : null}
          </div>
        </div>
      </article>
    );
  }

  if (event.kind === "approval_request" || event.kind === "approval_decision") {
    return (
      <article className="rounded-[10px] border border-warning/40 bg-warning/10 px-3.5 py-2 text-[12px] text-ink">
        <div className="flex items-center justify-between gap-2">
          <span>
            <strong>
              {event.kind === "approval_request"
                ? "Permintaan Izin"
                : p.decision === "approved"
                  ? "Izin Disetujui"
                  : "Izin Ditolak"}
            </strong>{" "}
            · <code>{String(p.toolName ?? "")}</code>{" "}
            {p.title ? `— ${String(p.title)}` : ""}
            {p.note ? ` (catatan: ${String(p.note)})` : ""}
          </span>
          <span className="shrink-0 text-[10px] text-muted">#{event.seq}</span>
        </div>
      </article>
    );
  }

  if (event.kind === "error") {
    return (
      <article className="rounded-[10px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-[12px] text-danger">
        <div className="flex items-start justify-between gap-2">
          <span className="inline-flex items-start gap-1.5">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {p.toolName ? <code>{String(p.toolName)}: </code> : null}
              {String(p.message ?? "Terjadi kesalahan.")}
            </span>
          </span>
          <span className="shrink-0 text-[10px] opacity-75">#{event.seq}</span>
        </div>
      </article>
    );
  }

  if (event.kind === "usage") {
    return (
      <div className="flex items-center justify-between px-1 text-[10px] text-muted">
        <span>
          Token: in {String(p.inputTokens ?? 0)} · out {String(p.outputTokens ?? 0)} ·
          kuota langkah {String(p.stepsUsed ?? 0)}/{String(p.maxSteps ?? 30)}
        </span>
        <span>#{event.seq}</span>
      </div>
    );
  }

  if (event.kind === "status" && p.subtype === "self_correction") {
    const corr = (p.correction ?? {}) as Record<string, unknown>;
    return (
      <article className="rounded-[12px] border border-warning/50 bg-warning/10 p-3 text-[12px] text-ink">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <RefreshCw className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
            Self-Correction {String(corr.attempt ?? "?")}/{String(corr.maxAttempts ?? 3)} ·{" "}
            <code className="text-[11px]">{String(corr.trigger ?? "python_error")}</code>
          </span>
          <span className="text-[10px] text-muted">#{event.seq}</span>
        </div>
        {corr.symptom ? (
          <p className="mt-1 text-[11px] text-muted">
            <strong className="text-ink">Gejala:</strong> {String(corr.symptom)}
          </p>
        ) : null}
        {corr.diagnosis ? (
          <p className="mt-0.5 text-[11px] text-ink">
            <strong>Diagnosis:</strong> {String(corr.diagnosis)}
          </p>
        ) : null}
        {corr.fixSummary ? (
          <p className="mt-0.5 text-[11px] text-muted">{String(corr.fixSummary)}</p>
        ) : null}
      </article>
    );
  }

  if (
    event.kind === "status" &&
    (p.subtype === "leakage_audit" ||
      p.subtype === "explainability" ||
      p.subtype === "data_health")
  ) {
    return (
      <article className="flex items-center justify-between gap-2 rounded-[10px] border border-success/40 bg-success/10 px-3 py-2 text-[12px] text-ink">
        <span className="inline-flex items-center gap-1.5 font-medium">
          {p.subtype === "leakage_audit" ? (
            <ShieldCheck className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          ) : (
            <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          )}
          <span>{String(p.message ?? event.kind)}</span>
        </span>
        <span className="shrink-0 text-[10px] text-muted">#{event.seq}</span>
      </article>
    );
  }

  return (
    <article className="flex items-center justify-between gap-2 rounded-[8px] border border-border-subtle bg-surface/60 px-3 py-1.5 text-[11px] text-ink">
      <span className="inline-flex items-center gap-1.5">
        <ChevronRight className="h-3 w-3 shrink-0 text-accent" aria-hidden="true" />
        <span>{String(p.message ?? event.kind)}</span>
      </span>
      <span className="shrink-0 text-[10px] text-muted">#{event.seq}</span>
    </article>
  );
}

export function AgentRunClient({
  initialDetail,
  projectName,
  conversations,
  usage,
}: AgentRunClientProps) {
  const [detail, setDetail] = useState<AgentRunDetailDTO>(initialDetail);
  const [events, setEvents] = useState<AgentEventDTO[]>(initialDetail.events);
  const [files, setFiles] = useState<WorkspaceFileDTO[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("log");
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [sseState, setSseState] = useState<"connecting" | "live" | "offline">(
    "connecting",
  );
  const [actionBusy, setActionBusy] = useState<"stop" | "resume" | "refresh" | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [extendMaxSteps, setExtendMaxSteps] = useState<number>(
    Math.min(100, Math.max(initialDetail.run.maxSteps, initialDetail.run.stepsUsed + 15)),
  );
  const [userGuidance, setUserGuidance] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);

  const lastSeqRef = useRef(
    initialDetail.events.reduce((max, ev) => Math.max(max, ev.seq), 0),
  );
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const run = detail.run;
  const statusMeta = RUN_STATUS_META[run.status];

  const fetchFiles = useCallback(async () => {
    try {
      const res = await fetch(`/api/agent/runs/${encodeURIComponent(run.id)}/files`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { data?: WorkspaceFileDTO[] };
      if (Array.isArray(json.data)) setFiles(json.data);
    } catch {
      // Abaikan kegagalan sementara.
    }
  }, [run.id]);

  const fetchDetail = useCallback(async () => {
    try {
      const res = await fetch(`/api/agent/runs/${encodeURIComponent(run.id)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { data?: AgentRunDetailDTO };
      if (json.data) {
        setDetail(json.data);
        setExtendMaxSteps((prev) =>
          Math.max(prev, Math.min(100, json.data!.run.maxSteps)),
        );
      }
    } catch {
      // Abaikan kegagalan sementara.
    }
  }, [run.id]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      void fetchDetail();
      void fetchFiles();
    }, 300);
  }, [fetchDetail, fetchFiles]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/agent/runs/${encodeURIComponent(run.id)}/files`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as { data?: WorkspaceFileDTO[] };
        if (!controller.signal.aborted && Array.isArray(json.data)) {
          setFiles(json.data);
        }
      })
      .catch(() => {
        // Abaikan kegagalan sementara.
      });
    return () => {
      controller.abort();
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, [run.id]);

  // SSE stream non-blocking dengan reconnect & dedupe by seq
  useEffect(() => {
    const url = `/api/agent/runs/${encodeURIComponent(run.id)}/stream?afterSeq=${lastSeqRef.current}`;
    const es = new EventSource(url);

    es.onopen = () => {
      setSseState("live");
    };

    es.onerror = () => {
      setSseState("offline");
    };

    es.addEventListener("harness_event", (msg) => {
      try {
        const incoming = JSON.parse((msg as MessageEvent).data) as AgentEventDTO;
        if (incoming.seq <= lastSeqRef.current) return;
        lastSeqRef.current = incoming.seq;
        setEvents((prev) =>
          prev.some((item) => item.seq === incoming.seq) ? prev : [...prev, incoming],
        );
        if (
          incoming.kind === "status" ||
          incoming.kind === "approval_request" ||
          incoming.kind === "approval_decision" ||
          incoming.kind === "gate_check" ||
          incoming.kind === "python_run" ||
          incoming.kind === "error" ||
          incoming.kind === "tool_result"
        ) {
          scheduleRefresh();
        }
      } catch {
        // Abaikan event malformed.
      }
    });

    return () => {
      es.close();
    };
  }, [run.id, scheduleRefresh]);

  useEffect(() => {
    if (autoScroll && activeTab === "log") {
      logEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [events.length, autoScroll, activeTab]);

  const gateState = useMemo(() => {
    const gateEvents = events.filter((e) => e.kind === "gate_check");
    const latest = gateEvents[gateEvents.length - 1];
    if (!latest) return null;
    const p = latest.payload ?? {};
    return {
      passed: Boolean(p.passed),
      summary: typeof p.summary === "string" ? p.summary : undefined,
      missing: Array.isArray(p.missing) ? (p.missing as string[]) : [],
      invalid: Array.isArray(p.invalid) ? (p.invalid as string[]) : [],
    };
  }, [events]);

  const visibleEvents = selectedStepId
    ? events.filter((e) => e.stepId === selectedStepId)
    : events;

  const chartCount = files.filter(
    (f) => f.kind === "file" && /\.(png|jpg|jpeg)$/i.test(f.path),
  ).length;
  const activeModel =
    detail.deployedModels.find((m) => m.active) ?? detail.deployedModels[0] ?? null;

  async function handleStop() {
    setActionBusy("stop");
    setActionError(null);
    try {
      const res = await fetch(`/api/agent/runs/${encodeURIComponent(run.id)}/stop`, {
        method: "POST",
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setActionError(json.error?.message ?? "Gagal menghentikan run.");
        return;
      }
      await fetchDetail();
    } catch {
      setActionError("Gagal menghubungi server untuk menghentikan run.");
    } finally {
      setActionBusy(null);
    }
  }

  async function handleResume() {
    setActionBusy("resume");
    setActionError(null);
    try {
      const payload: Record<string, unknown> = {};
      if (run.stepsUsed >= run.maxSteps) {
        payload.maxSteps = Math.min(100, Math.max(run.stepsUsed + 1, extendMaxSteps));
      }
      if (userGuidance.trim()) {
        payload.userGuidance = userGuidance.trim();
      }
      const res = await fetch(`/api/agent/runs/${encodeURIComponent(run.id)}/resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setActionError(json.error?.message ?? "Gagal melanjutkan run.");
        return;
      }
      setUserGuidance("");
      await fetchDetail();
    } catch {
      setActionError("Gagal menghubungi server untuk melanjutkan run.");
    } finally {
      setActionBusy(null);
    }
  }

  async function handleManualRefresh() {
    setActionBusy("refresh");
    await Promise.all([fetchDetail(), fetchFiles()]);
    setActionBusy(null);
  }

  const canStop = run.status === "running" || run.status === "waiting_approval";
  const canResume =
    run.status === "paused" || run.status === "stopped" || run.status === "failed";

  const detailsPanel = (
    <div className="space-y-4 text-[12px]">
      <section className="space-y-2 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Status Run</h3>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusMeta.badge}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
          {statusMeta.label}
        </span>
        <dl className="space-y-1 pt-1 text-ink">
          <div>
            <dt className="inline text-muted">Project: </dt>
            <dd className="inline font-medium">
              <Link
                href={`/projects/${run.projectId}`}
                className="underline decoration-accent underline-offset-2"
              >
                {projectName}
              </Link>
            </dd>
          </div>
          <div>
            <dt className="inline text-muted">Model: </dt>
            <dd className="inline break-all font-medium">{run.model}</dd>
          </div>
          <div>
            <dt className="inline text-muted">Kuota: </dt>
            <dd className="inline tabular-nums font-medium">
              {run.stepsUsed}/{run.maxSteps} langkah
            </dd>
          </div>
          <div>
            <dt className="inline text-muted">Seed: </dt>
            <dd className="inline tabular-nums font-medium">{run.randomSeed}</dd>
          </div>
          {run.dataHealthJson ? (
            <div>
              <dt className="inline text-muted">Data Health: </dt>
              <dd className="inline tabular-nums font-medium">
                {run.dataHealthJson.before?.score ?? "—"} →{" "}
                {run.dataHealthJson.after?.score ?? "—"}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className="inline text-muted">Test Set: </dt>
            <dd className="inline font-medium">
              {run.testEvaluatedOnce ? "Terkunci (1×)" : "Belum diuji"}
            </dd>
          </div>
          <div>
            <dt className="inline text-muted">Stream: </dt>
            <dd className="inline">
              {sseState === "live"
                ? "Live SSE"
                : sseState === "connecting"
                  ? "Menghubungkan…"
                  : "Terputus (auto-retry)"}
            </dd>
          </div>
          <div>
            <dt className="inline text-muted">Diperbarui: </dt>
            <dd className="inline">{formatDateTimeID(run.updatedAt)}</dd>
          </div>
        </dl>
      </section>

      <section className="space-y-2 border-b border-border-subtle pb-4">
        <AgentStepper
          steps={detail.steps}
          currentOperation={run.currentOperation}
          currentStep={run.currentStep}
          gateState={gateState}
          compact
          selectedStepId={selectedStepId}
          onSelectStep={(id) => {
            setSelectedStepId(id);
            setActiveTab("log");
          }}
        />
      </section>

      <section className="space-y-2 border-b border-border-subtle pb-4">
        <Link
          href="/agent/experiments"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium text-ink hover:bg-surface"
        >
          Buka Riwayat Eksperimen
        </Link>
        {run.comparisonId ? (
          <Link
            href={`/agent/compare/${run.comparisonId}`}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-[11px] font-medium text-ink hover:bg-accent/20"
          >
            Lihat Perbandingan LLM
          </Link>
        ) : null}
      </section>

      {activeModel ? (
        <section className="space-y-2">
          <h3 className="font-medium text-muted">Model Aktif</h3>
          <p className="font-semibold text-ink">{activeModel.name}</p>
          <p className="text-muted">{activeModel.algorithm}</p>
          <a
            href={activeModel.downloadEndpoint}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium text-ink hover:bg-surface"
          >
            <Download className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            Unduh model.joblib
          </a>
        </section>
      ) : null}
    </div>
  );

  const headerSlot = (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      <Link
        href="/agent"
        aria-label="Kembali ke daftar Data Agent"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-border bg-card text-ink hover:bg-surface"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold text-ink">{run.goal}</p>
        <p className="truncate text-[11px] text-muted">
          Op {run.currentOperation} · Langkah {Math.min(run.currentStep, 8)}/8 · {run.model}
        </p>
      </div>
    </div>
  );

  return (
    <AppShell
      title="Data Agent Run"
      headerTitleSlot={headerSlot}
      details={detailsPanel}
      conversations={conversations}
      usagePercent={usage.percent}
      usageLabel={`${usage.monthTokens.toLocaleString("id-ID")} token`}
    >
      <div className="mx-auto max-w-[920px] space-y-4">
        {/* Control bar */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border-subtle bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium ${statusMeta.badge}`}
            >
              <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
              {statusMeta.label}
            </span>
            <span className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] tabular-nums text-ink">
              Langkah {run.stepsUsed}/{run.maxSteps}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canResume && run.stepsUsed >= run.maxSteps ? (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                <span>Batas baru:</span>
                <input
                  type="number"
                  min={run.stepsUsed + 1}
                  max={100}
                  value={extendMaxSteps}
                  onChange={(e) => setExtendMaxSteps(Number(e.target.value))}
                  className="h-8 w-16 rounded-[6px] border border-border bg-surface px-2 text-[12px] text-ink"
                />
              </label>
            ) : null}

            {canStop ? (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => void handleStop()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-danger/40 bg-card px-3.5 text-[13px] font-semibold text-danger hover:bg-danger/10 disabled:opacity-50"
              >
                {actionBusy === "stop" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                )}
                Stop
              </button>
            ) : null}

            {canResume && run.status === "failed" ? (
              <input
                type="text"
                value={userGuidance}
                maxLength={1000}
                onChange={(e) => setUserGuidance(e.target.value)}
                placeholder="Arahan perbaikan (opsional)…"
                aria-label="Arahan perbaikan untuk agent"
                className="h-9 w-52 rounded-[8px] border border-border bg-surface px-2.5 text-[12px] text-ink placeholder:text-muted"
              />
            ) : null}

            {canResume && run.planStatus !== "pending_approval" ? (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => void handleResume()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-accent px-4 text-[14px] font-semibold text-ink hover:opacity-90 disabled:opacity-50"
              >
                {actionBusy === "resume" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                Lanjutkan
              </button>
            ) : null}

            <button
              type="button"
              disabled={actionBusy === "refresh"}
              onClick={() => void handleManualRefresh()}
              aria-label="Muat ulang status run"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-border bg-surface text-ink hover:bg-card disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${actionBusy === "refresh" ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </section>

        {actionError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        ) : null}

        {run.error ? (
          <div
            role="alert"
            className="rounded-[12px] border border-danger/30 bg-danger/10 px-4 py-3 text-[12px] text-danger"
          >
            <strong>Catatan Error Terakhir:</strong> {run.error}
          </div>
        ) : null}

        {/* Approval Gate selalu terlihat di atas tab */}
        <AgentApprovalCard
          runId={run.id}
          approvals={detail.approvals}
          onDecided={() => {
            void fetchDetail();
            void fetchFiles();
          }}
        />

        {run.planStatus === "pending_approval" && run.planJson ? (
          <AgentPlanEditorCard
            runId={run.id}
            plan={run.planJson}
            randomSeed={run.randomSeed}
            planStatus={run.planStatus}
            onUpdated={() => {
              void fetchDetail();
              void fetchFiles();
            }}
          />
        ) : null}

        {/* Tab Navigasi */}
        <div
          role="tablist"
          aria-label="Bagian monitor Data Agent"
          className="flex flex-wrap gap-1.5 rounded-[12px] border border-border-subtle bg-card p-1.5"
        >
          {(
            [
              { id: "log", label: `Log Live (${events.length})`, icon: Code2 },
              { id: "timeline", label: "Timeline", icon: Clock },
              { id: "steps", label: "Langkah (16)", icon: Layers },
              {
                id: "models",
                label: activeModel ? "Model & Prediksi ●" : "Model & Prediksi",
                icon: Sparkles,
              },
              {
                id: "qa",
                label: "Tanya Data",
                icon: MessageSquareText,
              },
              {
                id: "artifacts",
                label: `Grafik & Laporan (${chartCount})`,
                icon: ImageIcon,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  selected
                    ? "bg-ink text-card"
                    : "text-muted hover:bg-surface hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Konten Tab */}
        {activeTab === "log" ? (
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted">
              <div className="flex items-center gap-2">
                {selectedStepId ? (
                  <button
                    type="button"
                    onClick={() => setSelectedStepId(null)}
                    className="rounded border border-accent/40 bg-accent/10 px-2 py-0.5 text-ink"
                  >
                    Filter langkah aktif · Hapus filter
                  </button>
                ) : (
                  <span>Menampilkan seluruh event run secara kronologis</span>
                )}
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={autoScroll}
                  onChange={(e) => setAutoScroll(e.target.checked)}
                  className="h-3.5 w-3.5 accent-accent"
                />
                <span>Auto-scroll</span>
              </label>
            </div>

            {visibleEvents.length === 0 ? (
              <p className="rounded-[12px] border border-dashed border-border bg-card px-4 py-8 text-center text-[13px] text-muted">
                {selectedStepId
                  ? "Belum ada log untuk langkah ini."
                  : "Menunggu event pertama dari orkestrator…"}
              </p>
            ) : (
              <div className="space-y-2">
                {visibleEvents.map((ev) => (
                  <EventCard key={`${ev.seq}-${ev.id}`} event={ev} runId={run.id} />
                ))}
                <div ref={logEndRef} />
              </div>
            )}
          </section>
        ) : null}

        {activeTab === "timeline" ? (
          <AgentTimeline
            steps={detail.steps}
            events={events}
            gateState={gateState}
          />
        ) : null}

        {activeTab === "steps" ? (
          <section className="rounded-[14px] border border-border-subtle bg-card p-5">
            <AgentStepper
              steps={detail.steps}
              currentOperation={run.currentOperation}
              currentStep={run.currentStep}
              gateState={gateState}
              selectedStepId={selectedStepId}
              onSelectStep={(id) => {
                setSelectedStepId(id);
                if (id) setActiveTab("log");
              }}
            />
          </section>
        ) : null}

        {activeTab === "models" ? (
          <div className="space-y-4">
            <AgentDataHealthCard dataHealth={run.dataHealthJson} />
            <AgentModelComparison
              runId={run.id}
              files={files}
              testEvaluatedOnce={run.testEvaluatedOnce}
              deployedModels={detail.deployedModels}
              leakageAudit={run.leakageAuditJson}
            />
            <AgentIntelligenceCards
              runId={run.id}
              leakageAudit={run.leakageAuditJson}
              explainability={run.explainabilityJson}
            />
            <AgentPredictForm deployedModels={detail.deployedModels} />
          </div>
        ) : null}

        {activeTab === "qa" ? <AgentDataQaPanel runId={run.id} /> : null}

        {activeTab === "artifacts" ? (
          <AgentArtifactsGallery
            runId={run.id}
            files={files}
            deployedModels={detail.deployedModels}
          />
        ) : null}
      </div>
    </AppShell>
  );
}
