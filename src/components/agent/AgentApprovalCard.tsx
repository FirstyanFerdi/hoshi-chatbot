"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  X,
} from "lucide-react";
import {
  formatBytes,
  formatDateTimeID,
  formatMetricValue,
  type AgentApprovalDTO,
} from "@/lib/agent-types";

interface AgentApprovalCardProps {
  runId: string;
  approvals: AgentApprovalDTO[];
  onDecided: () => void;
}

function PayloadDetails({ approval }: { approval: AgentApprovalDTO }) {
  const p = approval.payload ?? {};

  if (approval.toolName === "download_dataset") {
    return (
      <dl className="grid gap-2 rounded-[10px] border border-border bg-card p-3 text-[12px] sm:grid-cols-2">
        <div>
          <dt className="text-[11px] text-muted">URL Dataset</dt>
          <dd className="break-all font-medium text-ink">{String(p.url ?? "—")}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Simpan Sebagai</dt>
          <dd className="font-medium text-ink">
            data/raw/{String(p.filename ?? "—")}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Sumber</dt>
          <dd className="text-ink">{String(p.source ?? "—")}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Lisensi · Batas</dt>
          <dd className="text-ink">
            {String(p.license ?? "—")} · maks{" "}
            {typeof p.maxBytes === "number" ? formatBytes(p.maxBytes) : "50 MB"}
          </dd>
        </div>
      </dl>
    );
  }

  if (approval.toolName === "write_file" || approval.toolName === "edit_file") {
    return (
      <div className="space-y-2 rounded-[10px] border border-border bg-card p-3 text-[12px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <code className="font-semibold text-ink">{String(p.path ?? "—")}</code>
          {typeof p.currentSize === "number" && typeof p.newSize === "number" ? (
            <span className="text-[11px] text-muted">
              {formatBytes(p.currentSize)} → {formatBytes(p.newSize)}
            </span>
          ) : null}
        </div>
        {typeof p.diffPreview === "string" && p.diffPreview.length > 0 ? (
          <pre className="max-h-56 overflow-auto rounded-[8px] border border-sidebar-border bg-sidebar p-3 text-[11px] leading-relaxed text-sidebar-fg">
            {p.diffPreview}
          </pre>
        ) : null}
        {typeof p.targetPreview === "string" ? (
          <div className="grid gap-2 md:grid-cols-2">
            <div>
              <p className="mb-1 text-[11px] text-muted">Teks Lama</p>
              <pre className="max-h-40 overflow-auto rounded-[8px] bg-danger/10 p-2 text-[11px] text-ink">
                {p.targetPreview}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-[11px] text-muted">Pengganti</p>
              <pre className="max-h-40 overflow-auto rounded-[8px] bg-success/10 p-2 text-[11px] text-ink">
                {String(p.replacementPreview ?? "")}
              </pre>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  if (approval.toolName === "run_python") {
    return (
      <div className="space-y-2 rounded-[10px] border border-border bg-card p-3 text-[12px]">
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="rounded bg-surface px-2 py-0.5 font-medium text-ink">
            Fase: {String(p.phase ?? "training")}
          </span>
          <span className="rounded bg-surface px-2 py-0.5 text-ink">
            Timeout: {String(p.timeoutSec ?? 300)} dtk
          </span>
          {p.scriptPath ? <code>{String(p.scriptPath)}</code> : null}
        </div>
        {typeof p.codePreview === "string" && p.codePreview.length > 0 ? (
          <pre className="max-h-48 overflow-auto rounded-[8px] border border-sidebar-border bg-sidebar p-3 text-[11px] text-sidebar-fg">
            {p.codePreview}
          </pre>
        ) : null}
      </div>
    );
  }

  if (approval.toolName === "deploy_model") {
    const valMetrics = (p.validationMetrics ?? {}) as Record<string, unknown>;
    const testMetrics = (p.testMetrics ?? {}) as Record<string, unknown>;
    return (
      <dl className="grid gap-2 rounded-[10px] border border-border bg-card p-3 text-[12px] sm:grid-cols-2">
        <div>
          <dt className="text-[11px] text-muted">Nama &amp; Algoritma</dt>
          <dd className="font-semibold text-ink">
            {String(p.name ?? "—")} ({String(p.algorithm ?? "—")})
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Jenis · Target</dt>
          <dd className="text-ink">
            {String(p.problemType ?? "—")} · <code>{String(p.targetColumn ?? "—")}</code>
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">
            Validation ({String(p.primaryMetricName ?? "utama")})
          </dt>
          <dd className="font-medium text-ink">
            {formatMetricValue(valMetrics[String(p.primaryMetricName ?? "")])}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">
            Test ({String(p.primaryMetricName ?? "utama")})
          </dt>
          <dd className="font-medium text-ink">
            {formatMetricValue(testMetrics[String(p.primaryMetricName ?? "")])}
          </dd>
        </div>
      </dl>
    );
  }

  return (
    <pre className="max-h-40 overflow-auto rounded-[8px] border border-border bg-card p-2 text-[11px] text-ink">
      {JSON.stringify(p, null, 2)}
    </pre>
  );
}

export function AgentApprovalCard({
  runId,
  approvals,
  onDecided,
}: AgentApprovalCardProps) {
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState<"approved" | "rejected" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const pending = approvals.find((a) => a.status === "pending") ?? null;
  const history = approvals.filter((a) => a.status !== "pending");

  async function decide(approvalId: string, decision: "approved" | "rejected") {
    setSubmitting(decision);
    setError(null);
    try {
      const res = await fetch(`/api/agent/runs/${encodeURIComponent(runId)}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approvalId,
          decision,
          note: note.trim() || undefined,
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? "Gagal menyimpan keputusan persetujuan.");
        return;
      }
      setNote("");
      onDecided();
    } catch {
      setError("Gagal menghubungi server untuk memproses persetujuan.");
    } finally {
      setSubmitting(null);
    }
  }

  if (!pending && history.length === 0) return null;

  return (
    <div className="space-y-3">
      {pending ? (
        <section
          role="region"
          aria-label="Permintaan persetujuan tertunda"
          className="rounded-[14px] border-2 border-warning bg-warning/10 p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-warning"
                aria-hidden="true"
              />
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-warning">
                  Menunggu Persetujuan · {pending.toolName}
                </p>
                <h2 className="text-[16px] font-semibold text-ink">{pending.title}</h2>
                <p className="mt-0.5 text-[13px] text-ink">{pending.summary}</p>
              </div>
            </div>
            <span className="text-[11px] text-muted">
              {formatDateTimeID(pending.createdAt)}
            </span>
          </div>

          <div className="mt-3">
            <PayloadDetails approval={pending} />
          </div>

          <div className="mt-3 space-y-2.5">
            <div>
              <label
                htmlFor="approval-note"
                className="mb-1 block text-[11px] font-medium text-ink"
              >
                Catatan untuk Agent (opsional)
              </label>
              <input
                id="approval-note"
                type="text"
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Mis. gunakan dataset alternatif atau lanjutkan…"
                className="h-9 w-full rounded-[8px] border border-border bg-card px-3 text-[12px] text-ink placeholder:text-muted"
              />
            </div>

            {error ? (
              <p role="alert" className="text-[12px] font-medium text-danger">
                {error}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => void decide(pending.id, "rejected")}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-danger/40 bg-card px-4 text-[13px] font-semibold text-danger hover:bg-danger/10 disabled:opacity-50"
              >
                {submitting === "rejected" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <X className="h-4 w-4" aria-hidden="true" />
                )}
                Tolak
              </button>
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => void decide(pending.id, "approved")}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-accent px-4 text-[14px] font-semibold text-ink hover:opacity-90 disabled:opacity-50"
              >
                {submitting === "approved" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="h-4 w-4" aria-hidden="true" />
                )}
                Setujui
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {history.length > 0 ? (
        <div className="rounded-[12px] border border-border-subtle bg-card px-4 py-2.5">
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            className="flex w-full items-center justify-between text-[12px] font-medium text-muted hover:text-ink"
          >
            <span>Riwayat Persetujuan ({history.length})</span>
            {showHistory ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          {showHistory ? (
            <ul className="mt-2.5 space-y-1.5 border-t border-border-subtle pt-2.5 text-[12px]">
              {history.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] bg-surface/60 px-3 py-1.5"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-ink">{item.title}</span>{" "}
                    <span className="text-muted">({item.toolName})</span>
                    {item.decisionNote ? (
                      <p className="text-[11px] text-muted">
                        Catatan: {item.decisionNote}
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      item.status === "approved"
                        ? "border-success/40 bg-success/10 text-ink"
                        : "border-danger/30 bg-danger/10 text-danger"
                    }`}
                  >
                    {item.status === "approved" ? "Disetujui" : "Ditolak"}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
