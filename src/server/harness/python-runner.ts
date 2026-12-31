import { randomUUID } from "node:crypto";

export interface PythonExecRequest {
  executionId?: string;
  projectId: string;
  scriptPath: string;
  timeoutSec?: number;
  cpus?: number;
  memoryMb?: number;
  signal?: AbortSignal;
}

export interface PythonExecResult {
  executionId: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  killed: boolean;
  durationMs: number;
  truncated: boolean;
}

export interface SandboxPredictRequest {
  projectId: string;
  artifactRelPath: string;
  features: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface SandboxPredictResult {
  prediction: unknown;
  probabilities?: Record<string, number>;
  durationMs: number;
}

function getSandboxBaseUrl(): string {
  const url = process.env.SANDBOX_EXECUTOR_URL?.trim();
  return (url || "http://sandbox-executor:4100").replace(/\/+$/, "");
}

function buildSandboxHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = process.env.SANDBOX_EXECUTOR_TOKEN?.trim();
  if (token) {
    headers["x-sandbox-token"] = token;
  }
  return headers;
}

export async function checkSandboxHealth(): Promise<{
  ok: boolean;
  image?: string;
  error?: string;
}> {
  try {
    const res = await fetch(`${getSandboxBaseUrl()}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      image?: string;
      error?: string;
    };
    return { ok: Boolean(res.ok && json.ok), image: json.image, error: json.error };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Tidak dapat menghubungi sandbox-executor.",
    };
  }
}

export async function cancelSandboxExecution(executionId: string): Promise<boolean> {
  try {
    const res = await fetch(`${getSandboxBaseUrl()}/cancel`, {
      method: "POST",
      headers: buildSandboxHeaders(),
      body: JSON.stringify({ executionId }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { cancelled?: boolean };
    return Boolean(json.cancelled);
  } catch {
    return false;
  }
}

export async function executePythonInSandbox(
  req: PythonExecRequest,
): Promise<PythonExecResult> {
  const executionId = req.executionId ?? `exec-${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const timeoutSec = Math.max(1, Math.min(300, Math.round(req.timeoutSec ?? 120)));

  const onAbort = () => {
    void cancelSandboxExecution(executionId);
  };
  req.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const res = await fetch(`${getSandboxBaseUrl()}/execute`, {
      method: "POST",
      headers: buildSandboxHeaders(),
      body: JSON.stringify({
        executionId,
        projectId: req.projectId,
        scriptPath: req.scriptPath,
        timeoutSec,
        cpus: req.cpus ?? 1,
        memoryMb: req.memoryMb ?? 1024,
      }),
      signal: AbortSignal.timeout((timeoutSec + 15) * 1000),
    });

    const json = (await res.json()) as PythonExecResult & { error?: string };
    if (!res.ok) {
      throw new Error(json.error ?? `Sandbox mengembalikan HTTP ${res.status}.`);
    }
    return json;
  } finally {
    req.signal?.removeEventListener("abort", onAbort);
  }
}

export async function predictWithSandbox(
  req: SandboxPredictRequest,
): Promise<SandboxPredictResult> {
  const res = await fetch(`${getSandboxBaseUrl()}/predict`, {
    method: "POST",
    headers: buildSandboxHeaders(),
    body: JSON.stringify({
      projectId: req.projectId,
      artifactRelPath: req.artifactRelPath,
      features: req.features,
    }),
    signal: req.signal ?? AbortSignal.timeout(40_000),
  });

  const json = (await res.json()) as SandboxPredictResult & { error?: string };
  if (!res.ok) {
    throw new Error(json.error ?? `Prediksi gagal (HTTP ${res.status}).`);
  }
  return json;
}
