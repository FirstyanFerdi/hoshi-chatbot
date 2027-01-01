"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Lock,
  Save,
  ShieldCheck,
} from "lucide-react";
import type { HarnessPlanDTO } from "@/lib/agent-types";

interface AgentPlanEditorCardProps {
  runId: string;
  plan: HarnessPlanDTO;
  randomSeed: number;
  planStatus: string;
  onUpdated: () => void;
}

export function AgentPlanEditorCard({
  runId,
  plan,
  randomSeed,
  planStatus,
  onUpdated,
}: AgentPlanEditorCardProps) {
  const [seedInput, setSeedInput] = useState<number>(plan.randomSeed ?? randomSeed ?? 42);
  const [draftSteps, setDraftSteps] = useState(() =>
    plan.steps.map((s) => ({
      operation: s.operation,
      stepNumber: s.stepNumber,
      enabled: s.required ? true : s.enabled,
      notes: s.notes ?? "",
    })),
  );
  const [busy, setBusy] = useState<"save" | "approve" | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; message: string } | null>(
    null,
  );

  const isPending = planStatus === "pending_approval";

  function patchStep(
    operation: 1 | 2,
    stepNumber: number,
    patch: Partial<{ enabled: boolean; notes: string }>,
  ) {
    setDraftSteps((prev) =>
      prev.map((s) =>
        s.operation === operation && s.stepNumber === stepNumber ? { ...s, ...patch } : s,
      ),
    );
    setFeedback(null);
  }

  function getDraft(operation: 1 | 2, stepNumber: number) {
    return draftSteps.find(
      (s) => s.operation === operation && s.stepNumber === stepNumber,
    );
  }

  async function savePlanRequest(): Promise<boolean> {
    const cleanSeed = Math.min(999_999, Math.max(0, Math.round(Number(seedInput) || 42)));
    const res = await fetch(`/api/agent/runs/${encodeURIComponent(runId)}/plan`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        randomSeed: cleanSeed,
        steps: draftSteps.map((s) => ({
          operation: s.operation,
          stepNumber: s.stepNumber,
          enabled: s.enabled,
          notes: s.notes.trim(),
        })),
      }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setFeedback({
        kind: "error",
        message: json.error?.message ?? "Gagal menyimpan draft rencana.",
      });
      return false;
    }
    return true;
  }

  async function handleSaveDraft() {
    setBusy("save");
    setFeedback(null);
    try {
      const ok = await savePlanRequest();
      if (ok) {
        setFeedback({ kind: "ok", message: "Draft rencana berhasil disimpan." });
        onUpdated();
      }
    } catch {
      setFeedback({
        kind: "error",
        message: "Gagal terhubung ke server saat menyimpan draft rencana.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleApproveAndStart() {
    setBusy("approve");
    setFeedback(null);
    try {
      const saved = await savePlanRequest();
      if (!saved) return;

      const res = await fetch(`/api/agent/runs/${encodeURIComponent(runId)}/plan/approve`, {
        method: "POST",
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal menyetujui rencana.",
        });
        return;
      }
      onUpdated();
    } catch {
      setFeedback({
        kind: "error",
        message: "Gagal menghubungi server untuk menyetujui rencana.",
      });
    } finally {
      setBusy(null);
    }
  }

  const op1Steps = plan.steps.filter((s) => s.operation === 1);
  const op2Steps = plan.steps.filter((s) => s.operation === 2);

  function renderStepGroup(
    title: string,
    subtitle: string,
    steps: HarnessPlanDTO["steps"],
  ) {
    return (
      <div className="space-y-2">
        <div>
          <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
          <p className="text-[11px] text-muted">{subtitle}</p>
        </div>
        <ul className="space-y-2">
          {steps.map((step) => {
            const draft = getDraft(step.operation, step.stepNumber);
            const enabled = step.required ? true : (draft?.enabled ?? step.enabled);
            const notes = draft?.notes ?? step.notes ?? "";
            const notesId = `plan-note-${step.operation}-${step.stepNumber}`;
            return (
              <li
                key={`${step.operation}.${step.stepNumber}`}
                className={`rounded-[10px] border p-3 transition-colors ${
                  enabled
                    ? "border-border bg-card"
                    : "border-border-subtle bg-surface/50 opacity-75"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink">
                        {step.operation}.{step.stepNumber}
                      </span>
                      <span className="text-[13px] font-semibold text-ink">
                        {step.title}
                      </span>
                      {step.required ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          Wajib
                        </span>
                      ) : (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-ink">
                          <input
                            type="checkbox"
                            checked={enabled}
                            disabled={!isPending}
                            onChange={(e) =>
                              patchStep(step.operation, step.stepNumber, {
                                enabled: e.target.checked,
                              })
                            }
                            aria-label={`Aktifkan langkah opsional ${step.operation}.${step.stepNumber} ${step.title}`}
                            className="h-3 w-3 accent-accent"
                          />
                          Opsional
                        </label>
                      )}
                    </div>
                    <p className="text-[12px] text-muted">
                      {step.tujuan.replace(/\*\*/g, "").replace(/`/g, "")}
                    </p>
                    <p className="text-[10px] text-muted">
                      Output: <code>{step.expectedOutputs.join(", ")}</code>
                    </p>
                  </div>
                </div>

                {enabled ? (
                  <div className="mt-2">
                    <label
                      htmlFor={notesId}
                      className="mb-1 block text-[10px] font-medium uppercase tracking-[0.04em] text-muted"
                    >
                      Catatan / Instruksi Tambahan (Opsional)
                    </label>
                    <textarea
                      id={notesId}
                      rows={1}
                      maxLength={600}
                      disabled={!isPending}
                      value={notes}
                      onChange={(e) =>
                        patchStep(step.operation, step.stepNumber, {
                          notes: e.target.value,
                        })
                      }
                      placeholder="Contoh: fokus pada metrik ROC-AUC, atau pakai imputasi median…"
                      className="w-full rounded-[8px] border border-border bg-surface px-2.5 py-1.5 text-[12px] text-ink placeholder:text-muted disabled:opacity-60"
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return (
    <section
      aria-label="Rencana eksekusi Data Agent"
      className="space-y-4 rounded-[14px] border-2 border-accent/60 bg-card p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-accent">
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            {isPending ? "Menunggu Persetujuan Rencana" : "Rencana Disetujui"}
          </p>
          <h2 className="text-[17px] font-semibold text-ink">
            Tinjau &amp; Edit Checklist Eksekusi
          </h2>
          <p className="max-w-[66ch] text-[12px] text-muted">
            Urutan <strong>Operasi 1 → Gate Check → Operasi 2</strong> dan langkah inti
            wajib terkunci demi validitas metodologi. Kamu boleh menyesuaikan{" "}
            <strong>Random Seed</strong>, menambah catatan pada tiap langkah, serta
            mengaktifkan/menonaktifkan langkah opsional (<code>1.6</code>, <code>2.5</code>).
          </p>
        </div>

        <label className="space-y-1 text-[11px] font-semibold text-ink">
          <span className="block">Random Seed</span>
          <input
            type="number"
            min={0}
            max={999_999}
            step={1}
            disabled={!isPending}
            value={seedInput}
            onChange={(e) => {
              setSeedInput(Number(e.target.value));
              setFeedback(null);
            }}
            className="h-9 w-28 rounded-[8px] border border-border bg-surface px-2.5 text-[13px] tabular-nums text-ink disabled:opacity-60"
          />
        </label>
      </div>

      {renderStepGroup(
        "Operasi 1 — Analisis Data & EDA",
        "Pembersihan data, statistik, visualisasi, dan laporan temuan.",
        op1Steps,
      )}

      <div className="flex items-center gap-2 rounded-[10px] border border-success/40 bg-success/10 px-3 py-2 text-[12px] text-ink">
        <ShieldCheck className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        <span>
          <strong>Gate Check Keras (Terkunci):</strong> Operasi 2 hanya dimulai setelah
          seluruh output wajib Operasi 1 tersedia dan valid.
        </span>
      </div>

      {renderStepGroup(
        "Operasi 2 — Pemodelan, Audit & Deployment",
        "Split train/val/test, audit leakage otomatis setelah 2.4, penjelasan SHAP/importance setelah 2.6, evaluasi test 1×, dan deploy.",
        op2Steps,
      )}

      {feedback ? (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-[10px] border px-3 py-2 text-[12px] ${
            feedback.kind === "error"
              ? "border-danger/30 bg-danger/10 text-danger"
              : "border-success/40 bg-success/10 text-ink"
          }`}
        >
          {feedback.kind === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      ) : null}

      {isPending ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle pt-3">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleSaveDraft()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-border bg-surface px-4 text-[13px] font-medium text-ink hover:bg-card disabled:opacity-50"
          >
            {busy === "save" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            Simpan Draft
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleApproveAndStart()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-accent px-5 text-[14px] font-semibold text-ink hover:opacity-90 disabled:opacity-50"
          >
            {busy === "approve" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            )}
            Setujui Rencana &amp; Mulai
          </button>
        </div>
      ) : null}
    </section>
  );
}
