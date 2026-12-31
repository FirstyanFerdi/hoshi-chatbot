"use client";

import {
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { STEP_STATUS_LABEL, type AgentStepDTO } from "@/lib/agent-types";

interface GateState {
  passed: boolean;
  summary?: string;
  missing?: string[];
  invalid?: string[];
}

interface AgentStepperProps {
  steps: AgentStepDTO[];
  currentOperation: number;
  currentStep: number;
  gateState: GateState | null;
  compact?: boolean;
  selectedStepId?: string | null;
  onSelectStep?: (stepId: string | null) => void;
}

function StepIcon({ status }: { status: AgentStepDTO["status"] }) {
  switch (status) {
    case "passed":
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />;
    case "running":
      return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" aria-hidden="true" />;
    case "waiting_approval":
      return <Clock className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />;
    case "failed":
      return <XCircle className="h-4 w-4 shrink-0 text-danger" aria-hidden="true" />;
    default:
      return <Circle className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />;
  }
}

export function AgentStepper({
  steps,
  currentOperation,
  currentStep,
  gateState,
  compact = false,
  selectedStepId = null,
  onSelectStep,
}: AgentStepperProps) {
  const op1 = steps
    .filter((s) => s.operation === 1)
    .sort((a, b) => a.stepNumber - b.stepNumber);
  const op2 = steps
    .filter((s) => s.operation === 2)
    .sort((a, b) => a.stepNumber - b.stepNumber);

  const op1Passed = op1.filter((s) => s.status === "passed").length;
  const op2Passed = op2.filter((s) => s.status === "passed").length;

  function renderOperation(
    opNum: 1 | 2,
    title: string,
    list: AgentStepDTO[],
    passedCount: number,
  ) {
    return (
      <div className={compact ? "space-y-1.5" : "space-y-2.5"}>
        <div className="flex items-center justify-between gap-2">
          <h3
            className={`${compact ? "text-[11px]" : "text-[14px]"} font-semibold text-ink`}
          >
            {title}
          </h3>
          <span className="shrink-0 whitespace-nowrap text-[11px] text-muted">
            {passedCount}/{list.length || 8} lulus
          </span>
        </div>

        <ol className={compact ? "space-y-1" : "grid gap-2 md:grid-cols-2"}>
          {list.map((step) => {
            const isCurrent =
              step.operation === currentOperation && step.stepNumber === currentStep;
            const isSelected = selectedStepId === step.id;
            const baseCls = compact
              ? "flex items-center gap-2 rounded-[8px] px-2 py-1 text-[11px]"
              : "flex flex-col gap-1.5 rounded-[12px] border p-3 text-left text-[12px]";

            const toneCls = isSelected
              ? "border-accent bg-accent/10 text-ink"
              : step.status === "failed"
                ? "border-danger/30 bg-danger/10 text-ink"
                : step.status === "waiting_approval"
                  ? "border-warning/40 bg-warning/10 text-ink"
                  : isCurrent
                    ? "border-accent/40 bg-card text-ink"
                    : "border-border-subtle bg-card/70 text-ink";

            const inner = compact ? (
              <>
                <StepIcon status={step.status} />
                <span className="min-w-0 flex-1 truncate">
                  {step.stepNumber}. {step.title}
                </span>
                {step.retryCount > 0 ? (
                  <span className="shrink-0 rounded bg-warning/20 px-1 text-[10px] font-medium text-ink">
                    r{step.retryCount}
                  </span>
                ) : null}
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <StepIcon status={step.status} />
                    <span className="font-semibold text-ink">
                      {step.operation}.{step.stepNumber} {step.title}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] font-medium text-ink">
                    {STEP_STATUS_LABEL[step.status]}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                  <code>{step.stepKey}</code>
                  {step.retryCount > 0 ? (
                    <span className="rounded bg-warning/20 px-1.5 py-0.5 font-medium text-ink">
                      Retry {step.retryCount}/3
                    </span>
                  ) : null}
                </div>

                {step.expectedOutputs.length > 0 ? (
                  <div className="space-y-0.5 pt-0.5 text-[11px]">
                    <span className="text-muted">Output:</span>{" "}
                    <span className="text-ink">
                      {step.verifiedOutputs.length}/{step.expectedOutputs.length}{" "}
                      terverifikasi
                    </span>
                  </div>
                ) : null}

                {step.summary ? (
                  <p className="line-clamp-2 text-[11px] text-muted">{step.summary}</p>
                ) : null}
              </>
            );

            return (
              <li key={step.id}>
                {onSelectStep ? (
                  <button
                    type="button"
                    onClick={() => onSelectStep(isSelected ? null : step.id)}
                    className={`w-full transition-colors hover:border-accent/60 ${baseCls} ${toneCls}`}
                  >
                    {inner}
                  </button>
                ) : (
                  <div className={`${baseCls} ${toneCls}`}>{inner}</div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {renderOperation(1, "Operasi 1 · Analisis Data", op1, op1Passed)}

      {/* Gate barrier */}
      <div
        className={`flex items-start gap-2 rounded-[10px] border px-3 py-2 text-[12px] ${
          gateState?.passed
            ? "border-success/40 bg-success/10 text-ink"
            : gateState
              ? "border-danger/30 bg-danger/10 text-ink"
              : "border-border bg-surface text-muted"
        }`}
      >
        {gateState?.passed ? (
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        ) : (
          <ShieldAlert
            className={`mt-0.5 h-4 w-4 shrink-0 ${gateState ? "text-danger" : "text-muted"}`}
            aria-hidden="true"
          />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <p className={`${compact ? "text-[11px]" : "text-[12px]"} font-semibold`}>
            Gate Operasi 1 → Operasi 2:{" "}
            {gateState?.passed
              ? "Lulus"
              : gateState
                ? "Tertahan (Output Belum Lengkap)"
                : "Menunggu Operasi 1 Selesai"}
          </p>
          {!compact && gateState?.summary ? (
            <p className="text-[11px] text-ink">{gateState.summary}</p>
          ) : null}
          {!compact && gateState?.missing && gateState.missing.length > 0 ? (
            <p className="text-[11px] text-danger">
              Belum ada: {gateState.missing.join(", ")}
            </p>
          ) : null}
          {!compact && gateState?.invalid && gateState.invalid.length > 0 ? (
            <p className="text-[11px] text-danger">
              Tidak valid: {gateState.invalid.join(", ")}
            </p>
          ) : null}
        </div>
      </div>

      {renderOperation(2, "Operasi 2 · Pemodelan & Deploy", op2, op2Passed)}
    </div>
  );
}
