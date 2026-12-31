export type HarnessRunStatus =
  | "running"
  | "waiting_approval"
  | "paused"
  | "completed"
  | "failed"
  | "stopped";

export type HarnessStepStatus =
  | "pending"
  | "running"
  | "waiting_approval"
  | "passed"
  | "failed"
  | "skipped";

export type HarnessEventKind =
  | "status"
  | "thought"
  | "tool_call"
  | "tool_result"
  | "python_run"
  | "approval_request"
  | "approval_decision"
  | "gate_check"
  | "error"
  | "usage";

export type HarnessApprovalStatus = "pending" | "approved" | "rejected";

export interface AgentRunSummaryDTO {
  id: string;
  projectId: string;
  providerId: string | null;
  model: string;
  goal: string;
  status: HarnessRunStatus;
  currentOperation: number;
  currentStep: number;
  maxSteps: number;
  stepsUsed: number;
  testEvaluatedOnce: boolean;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentStepDTO {
  id: string;
  operation: number;
  stepNumber: number;
  stepKey: string;
  title: string;
  status: HarnessStepStatus;
  retryCount: number;
  expectedOutputs: string[];
  verifiedOutputs: string[];
  summary: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface AgentApprovalDTO {
  id: string;
  stepId: string | null;
  toolName: string;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  status: HarnessApprovalStatus;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface AgentEventDTO {
  id: string;
  stepId: string | null;
  seq: number;
  kind: HarnessEventKind;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface FeatureSchemaField {
  name: string;
  type: "number" | "integer" | "string" | "boolean" | "category";
  required?: boolean;
  description?: string;
  categories?: Array<string | number>;
  example?: string | number | boolean;
}

export interface DeployedModelDTO {
  id: string;
  runId: string;
  projectId: string;
  name: string;
  problemType: "classification" | "regression";
  targetColumn: string;
  algorithm: string;
  primaryMetricName: string;
  validationMetrics: Record<string, number | string>;
  testMetrics: Record<string, number | string>;
  featureSchema: Array<Record<string, unknown>>;
  datasetSource: string | null;
  datasetLicense: string | null;
  active: boolean;
  predictEndpoint: string;
  downloadEndpoint: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentRunDetailDTO {
  run: AgentRunSummaryDTO;
  steps: AgentStepDTO[];
  approvals: AgentApprovalDTO[];
  events: AgentEventDTO[];
  deployedModels: DeployedModelDTO[];
}

export interface WorkspaceFileDTO {
  path: string;
  kind: "file" | "dir";
  size: number;
  modifiedAt: string;
  readOnly: boolean;
}

export interface RawDatasetSourceDTO {
  filename: string;
  path?: string;
  size?: number;
  sha256?: string;
  source?: string;
  license?: string;
  retrieved_at?: string;
  retrievedAt?: string;
}

export const RUN_STATUS_META: Record<
  HarnessRunStatus,
  { label: string; dot: string; badge: string }
> = {
  running: {
    label: "Berjalan",
    dot: "bg-accent animate-pulse",
    badge: "border-accent/40 bg-accent/15 text-ink",
  },
  waiting_approval: {
    label: "Menunggu Persetujuan",
    dot: "bg-warning animate-pulse",
    badge: "border-warning/40 bg-warning/15 text-ink",
  },
  paused: {
    label: "Dijeda",
    dot: "bg-muted",
    badge: "border-border bg-surface text-ink",
  },
  completed: {
    label: "Selesai",
    dot: "bg-success",
    badge: "border-success/40 bg-success/15 text-ink",
  },
  failed: {
    label: "Gagal",
    dot: "bg-danger",
    badge: "border-danger/40 bg-danger/10 text-danger",
  },
  stopped: {
    label: "Dihentikan",
    dot: "bg-muted",
    badge: "border-border bg-surface text-muted",
  },
};

export const STEP_STATUS_LABEL: Record<HarnessStepStatus, string> = {
  pending: "Menunggu",
  running: "Berjalan",
  waiting_approval: "Butuh Izin",
  passed: "Lulus",
  failed: "Gagal",
  skipped: "Dilewati",
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTimeID(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export function formatMetricValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number" && Number.isFinite(value)) {
    return Number.isInteger(value) ? String(value) : value.toFixed(4);
  }
  return String(value);
}
