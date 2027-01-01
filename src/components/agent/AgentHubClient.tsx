"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  FlaskConical,
  GitCompare,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import {
  formatBytes,
  formatDateTimeID,
  RUN_STATUS_META,
  type AgentRunSummaryDTO,
  type HarnessComparisonDTO,
  type RawDatasetSourceDTO,
} from "@/lib/agent-types";
import type { ProjectSummary } from "@/server/services/projects";
import type { ProviderPublic } from "@/server/services/providers";
import { AgentCompareForm } from "./AgentCompareForm";

interface AgentHubClientProps {
  initialRuns: AgentRunSummaryDTO[];
  initialComparisons?: HarnessComparisonDTO[];
  projects: ProjectSummary[];
  providers: ProviderPublic[];
}

export function AgentHubClient({
  initialRuns,
  initialComparisons = [],
  projects,
  providers,
}: AgentHubClientProps) {
  const router = useRouter();
  const [hubTab, setHubTab] = useState<"run" | "compare">("run");
  const [runs, setRuns] = useState<AgentRunSummaryDTO[]>(initialRuns);
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [providerId, setProviderId] = useState(() => {
    const firstCapable = providers.find((p) => p.supportsTools);
    return firstCapable?.id ?? providers[0]?.id ?? "";
  });
  const selectedProvider = providers.find((p) => p.id === providerId) ?? null;

  const [model, setModel] = useState(
    () =>
      (providers.find((p) => p.supportsTools) ?? providers[0])?.defaultModel ?? "",
  );
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);

  const [goal, setGoal] = useState("");
  const [maxSteps, setMaxSteps] = useState(30);
  const [randomSeed, setRandomSeed] = useState(42);
  const [requirePlanApproval, setRequirePlanApproval] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Dataset upload opsional
  const [datasets, setDatasets] = useState<RawDatasetSourceDTO[]>([]);
  const [loadedDatasetsFor, setLoadedDatasetsFor] = useState<string>("");
  const loadingDatasets = Boolean(projectId) && loadedDatasetsFor !== projectId;
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadSource, setUploadSource] = useState("unggah lokal pengguna");
  const [uploadLicense, setUploadLicense] = useState("tidak ditentukan");
  const [uploading, setUploading] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);

  // Delete state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [refreshingRuns, setRefreshingRuns] = useState(false);

  const projectNameById = new Map(projects.map((p) => [p.id, p.name]));

  useEffect(() => {
    if (!projectId) {
      return;
    }
    const controller = new AbortController();
    fetch(`/api/agent/datasets/upload?projectId=${encodeURIComponent(projectId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return [];
        const json = (await res.json()) as { data?: RawDatasetSourceDTO[] };
        return Array.isArray(json.data) ? json.data : [];
      })
      .then((list) => {
        if (!controller.signal.aborted) {
          setDatasets(list);
          setLoadedDatasetsFor(projectId);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDatasets([]);
          setLoadedDatasetsFor(projectId);
        }
      });
    return () => controller.abort();
  }, [projectId]);

  const displayedDatasets = projectId ? datasets : [];

  function handleProviderChange(nextId: string) {
    setProviderId(nextId);
    setAvailableModels([]);
    const found = providers.find((p) => p.id === nextId);
    setModel(found?.defaultModel ?? "");
    setFormError(null);
  }

  async function handleFetchModels() {
    if (!providerId) return;
    setLoadingModels(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/providers/${encodeURIComponent(providerId)}/models`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        data?: Array<{ id?: string } | string>;
        error?: { message?: string };
      };
      if (!res.ok) {
        setFormError(json.error?.message ?? "Gagal mengambil daftar model provider.");
        return;
      }
      const list = (json.data ?? [])
        .map((item) => (typeof item === "string" ? item : (item.id ?? "")))
        .filter((s) => s.length > 0);
      setAvailableModels(list);
      if (!model && list[0]) {
        setModel(list[0]);
      }
    } catch {
      setFormError("Gagal menghubungi server untuk mengambil daftar model.");
    } finally {
      setLoadingModels(false);
    }
  }

  async function handleDatasetUpload() {
    if (!projectId) {
      setUploadFeedback({ kind: "error", message: "Pilih project terlebih dahulu." });
      return;
    }
    if (!uploadFile) {
      setUploadFeedback({
        kind: "error",
        message: "Pilih file CSV, XLSX, atau JSON terlebih dahulu.",
      });
      return;
    }
    setUploading(true);
    setUploadFeedback(null);
    try {
      const fd = new FormData();
      fd.append("projectId", projectId);
      fd.append("file", uploadFile);
      fd.append("source", uploadSource.trim() || "unggah lokal pengguna");
      fd.append("license", uploadLicense.trim() || "tidak ditentukan");

      const res = await fetch("/api/agent/datasets/upload", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        data?: RawDatasetSourceDTO;
        error?: { message?: string };
      };
      if (!res.ok) {
        setUploadFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal mengunggah dataset.",
        });
        return;
      }
      if (json.data) {
        setDatasets((prev) => [
          ...prev.filter((d) => d.filename !== json.data!.filename),
          json.data!,
        ]);
      }
      setUploadFile(null);
      setUploadFeedback({
        kind: "ok",
        message: `Dataset "${json.data?.filename ?? "file"}" tersimpan ke data/raw/ (read-only).`,
      });
    } catch {
      setUploadFeedback({
        kind: "error",
        message: "Gagal terhubung ke server saat mengunggah dataset.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleCreateRun(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!projectId) {
      setFormError("Pilih project terlebih dahulu.");
      return;
    }
    if (!providerId) {
      setFormError("Pilih provider LLM terlebih dahulu.");
      return;
    }
    if (selectedProvider && !selectedProvider.supportsTools) {
      setFormError(
        "Provider ini tidak mendukung tool calling. Pilih provider lain atau aktifkan dukungan tools di Settings.",
      );
      return;
    }
    if (!model.trim()) {
      setFormError("Nama model wajib diisi.");
      return;
    }
    if (goal.trim().length < 10) {
      setFormError("Tujuan analisis minimal 10 karakter.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/agent/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          providerId,
          model: model.trim(),
          goal: goal.trim(),
          maxSteps: Math.min(100, Math.max(5, Math.round(maxSteps || 30))),
          randomSeed: Math.min(999_999, Math.max(0, Math.round(Number(randomSeed) || 42))),
          requirePlanApproval,
          autoStart: true,
        }),
      });
      const json = (await res.json()) as {
        data?: { id?: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.data?.id) {
        setFormError(json.error?.message ?? "Gagal memulai run Data Agent.");
        return;
      }
      router.push(`/agent/${json.data.id}`);
    } catch {
      setFormError("Gagal menghubungi server untuk membuat run Data Agent.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRefreshRuns() {
    setRefreshingRuns(true);
    try {
      const res = await fetch("/api/agent/runs", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { data?: AgentRunSummaryDTO[] };
      if (Array.isArray(json.data)) setRuns(json.data);
    } finally {
      setRefreshingRuns(false);
    }
  }

  async function handleDeleteRun(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/agent/runs/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) return;
      setRuns((prev) => prev.filter((r) => r.id !== id));
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  }

  const canSubmit =
    !submitting &&
    Boolean(projectId) &&
    Boolean(providerId) &&
    Boolean(model.trim()) &&
    (!selectedProvider || selectedProvider.supportsTools);

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="flex items-center gap-2 text-[20px] font-semibold text-ink">
              <FlaskConical className="h-5 w-5 text-accent" aria-hidden="true" />
              Data Agent Harness
            </h1>
            <p className="max-w-[68ch] text-[13px] text-muted">
              Solo agent otonom untuk siklus analisis data hingga pemodelan ML &amp;
              endpoint prediksi lokal: <strong>Operasi 1</strong> (inspeksi, EDA,
              statistik, visualisasi) → <strong>Gate Check</strong> →{" "}
              <strong>Operasi 2</strong> (split, preprocessing train-only, ≥ 3
              algoritma + baseline, evaluasi test 1×, deploy).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/agent/experiments"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-[11px] font-medium text-ink hover:bg-card"
            >
              Riwayat Eksperimen
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success/40 bg-success/10 px-2.5 py-1 text-[11px] font-medium text-ink">
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
              Sandbox Docker Terisolasi
            </span>
          </div>
        </div>
      </section>

      <div
        role="tablist"
        aria-label="Mode halaman Data Agent"
        className="flex flex-wrap gap-1.5 rounded-[12px] border border-border-subtle bg-card p-1.5"
      >
        <button
          role="tab"
          type="button"
          aria-selected={hubTab === "run"}
          onClick={() => setHubTab("run")}
          className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12px] font-medium transition-colors ${
            hubTab === "run" ? "bg-ink text-card" : "text-muted hover:bg-surface hover:text-ink"
          }`}
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          Run Baru
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={hubTab === "compare"}
          onClick={() => setHubTab("compare")}
          className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12px] font-medium transition-colors ${
            hubTab === "compare"
              ? "bg-ink text-card"
              : "text-muted hover:bg-surface hover:text-ink"
          }`}
        >
          <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
          Bandingkan LLM
        </button>
      </div>

      {hubTab === "compare" ? (
        <AgentCompareForm
          projects={projects}
          providers={providers}
          initialComparisons={initialComparisons}
        />
      ) : (
      <section
        aria-labelledby="form-run-title"
        className="rounded-[14px] border border-border-subtle bg-card p-5"
      >
        <h2 id="form-run-title" className="text-[16px] font-semibold text-ink">
          Mulai Run Baru
        </h2>

        {projects.length === 0 ? (
          <div className="mt-3 rounded-[10px] border border-warning/40 bg-warning/10 p-3 text-[13px] text-ink">
            Belum ada project.{" "}
            <Link
              href="/projects"
              className="font-semibold underline decoration-accent underline-offset-2"
            >
              Buat project di halaman Projects
            </Link>{" "}
            terlebih dahulu karena setiap run memiliki workspace terpisah per project.
          </div>
        ) : null}

        {providers.length === 0 ? (
          <div className="mt-3 rounded-[10px] border border-warning/40 bg-warning/10 p-3 text-[13px] text-ink">
            Belum ada provider LLM tersimpan.{" "}
            <Link
              href="/settings"
              className="font-semibold underline decoration-accent underline-offset-2"
            >
              Tambahkan provider di Settings
            </Link>{" "}
            (mendukung Gemini, NVIDIA NIM, Grok xAI, OpenAI, Anthropic, dll.).
          </div>
        ) : null}

        <form onSubmit={handleCreateRun} className="mt-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="agent-project" className="block text-[12px] font-semibold text-ink">
                Project Workspace
              </label>
              <select
                id="agent-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                disabled={projects.length === 0}
                className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-ink disabled:opacity-50"
              >
                {projects.length === 0 ? (
                  <option value="">Tidak ada project</option>
                ) : (
                  projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="agent-max-steps" className="block text-[12px] font-semibold text-ink">
                Batas Langkah (5–100)
              </label>
              <input
                id="agent-max-steps"
                type="number"
                min={5}
                max={100}
                step={1}
                value={maxSteps}
                onChange={(e) => setMaxSteps(Number(e.target.value))}
                className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-ink"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="agent-seed" className="block text-[12px] font-semibold text-ink">
                Random Seed
              </label>
              <input
                id="agent-seed"
                type="number"
                min={0}
                max={999_999}
                step={1}
                value={randomSeed}
                onChange={(e) => setRandomSeed(Number(e.target.value))}
                className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] tabular-nums text-ink"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 md:items-start">
            <div className="space-y-1.5">
              <label htmlFor="agent-provider" className="block text-[12px] font-semibold text-ink">
                Provider LLM
              </label>
              <select
                id="agent-provider"
                value={providerId}
                onChange={(e) => handleProviderChange(e.target.value)}
                disabled={providers.length === 0}
                className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-ink disabled:opacity-50"
              >
                {providers.length === 0 ? (
                  <option value="">Tidak ada provider</option>
                ) : (
                  providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.type})
                      {!p.supportsTools ? " — tanpa tool calling" : ""}
                    </option>
                  ))
                )}
              </select>
              {selectedProvider && !selectedProvider.supportsTools ? (
                <p className="text-[11px] text-danger">
                  Model/provider ini ditandai tidak mendukung tool calling.
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="agent-model" className="truncate text-[12px] font-semibold text-ink">
                  Model LLM
                </label>
                <button
                  type="button"
                  onClick={() => void handleFetchModels()}
                  disabled={!providerId || loadingModels}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-card disabled:opacity-50"
                >
                  {loadingModels ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  )}
                  Ambil Model
                </button>
              </div>
              <input
                id="agent-model"
                type="text"
                list="agent-model-options"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="mis. gemini-2.5-flash, grok-3, meta/llama-3.3-70b-instruct"
                className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-ink placeholder:text-muted"
              />
              {availableModels.length > 0 ? (
                <datalist id="agent-model-options">
                  {availableModels.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="agent-goal" className="block text-[12px] font-semibold text-ink">
              Tujuan Analisis &amp; Pemodelan
            </label>
            <textarea
              id="agent-goal"
              rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Contoh: Analisis dataset Breast Cancer Wisconsin untuk memprediksi diagnosis ganas/jinak (klasifikasi), lakukan EDA dan uji statistik, lalu latih minimal 3 model dan deploy model terbaik."
              className="w-full rounded-[10px] border border-border bg-surface p-3 text-[13px] text-ink placeholder:text-muted"
            />
          </div>

          {/* Dataset awal (opsional) */}
          <div className="rounded-[12px] border border-border bg-surface/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <Database className="h-4 w-4 text-accent" aria-hidden="true" />
                Dataset Awal di <code className="text-[12px]">data/raw/</code> (Opsional)
              </h3>
              <span className="text-[11px] text-muted">
                CSV / XLSX / JSON · Maks 50 MB · Imutabel
              </span>
            </div>

            {loadingDatasets ? (
              <p className="mt-2 flex items-center gap-1.5 text-[12px] text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Memuat daftar dataset workspace…
              </p>
            ) : displayedDatasets.length > 0 ? (
              <ul className="mt-2 space-y-1.5">
                {displayedDatasets.map((ds) => (
                  <li
                    key={ds.filename}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-border-subtle bg-card px-3 py-1.5 text-[12px]"
                  >
                    <span className="font-medium text-ink">{ds.filename}</span>
                    <span className="text-muted">
                      {ds.size ? formatBytes(ds.size) : "—"} · {ds.license ?? "—"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[12px] text-muted">
                Belum ada dataset di project ini. Unggah manual di bawah, atau biarkan
                Data Agent mencari &amp; mengunduh dataset publik (dengan persetujuanmu).
              </p>
            )}

            <div className="mt-3 grid gap-2 md:grid-cols-3 md:items-end">
              <div className="space-y-1">
                <label htmlFor="ds-file" className="block text-[11px] font-medium text-muted">
                  Pilih File
                </label>
                <input
                  id="ds-file"
                  type="file"
                  accept=".csv,.xlsx,.json"
                  onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-[12px] text-ink file:mr-2 file:rounded-md file:border file:border-border file:bg-card file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-ink"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ds-source" className="block text-[11px] font-medium text-muted">
                  Sumber
                </label>
                <input
                  id="ds-source"
                  type="text"
                  value={uploadSource}
                  onChange={(e) => setUploadSource(e.target.value)}
                  className="h-8 w-full rounded-[8px] border border-border bg-card px-2.5 text-[12px] text-ink"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ds-license" className="block text-[11px] font-medium text-muted">
                  Lisensi
                </label>
                <input
                  id="ds-license"
                  type="text"
                  value={uploadLicense}
                  onChange={(e) => setUploadLicense(e.target.value)}
                  className="h-8 w-full rounded-[8px] border border-border bg-card px-2.5 text-[12px] text-ink"
                />
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleDatasetUpload()}
                disabled={uploading || !projectId || !uploadFile}
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-surface disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Unggah Dataset
              </button>
              {uploadFeedback ? (
                <span
                  role={uploadFeedback.kind === "error" ? "alert" : "status"}
                  className={`inline-flex items-center gap-1 text-[12px] ${
                    uploadFeedback.kind === "error" ? "text-danger" : "text-ink"
                  }`}
                >
                  {uploadFeedback.kind === "error" ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                  )}
                  {uploadFeedback.message}
                </span>
              ) : null}
            </div>
          </div>

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-ink">
              <input
                type="checkbox"
                checked={requirePlanApproval}
                onChange={(e) => setRequirePlanApproval(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              <span>Tinjau rencana sebelum eksekusi</span>
            </label>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-accent px-5 text-[14px] font-semibold text-ink transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {requirePlanApproval ? "Buat Draft Rencana" : "Mulai Data Agent"}
              </span>
            </button>
          </div>
        </form>
      </section>
      )}

      <section
        aria-labelledby="riwayat-run-title"
        className="rounded-[14px] border border-border-subtle bg-card p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="riwayat-run-title" className="text-[16px] font-semibold text-ink">
            Riwayat Run ({runs.length})
          </h2>
          <button
            type="button"
            onClick={() => void handleRefreshRuns()}
            disabled={refreshingRuns}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-surface px-2.5 py-1 text-[12px] font-medium text-ink hover:bg-card disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshingRuns ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Muat Ulang
          </button>
        </div>

        {runs.length === 0 ? (
          <p className="mt-4 rounded-[10px] border border-dashed border-border bg-surface/50 px-4 py-6 text-center text-[13px] text-muted">
            Belum ada run Data Agent. Isi form di atas untuk memulai analisis pertama.
          </p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {runs.map((run) => {
              const meta = RUN_STATUS_META[run.status];
              const isConfirming = confirmDeleteId === run.id;
              return (
                <li
                  key={run.id}
                  className="rounded-[12px] border border-border-subtle bg-surface/50 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badge}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${meta.dot}`}
                            aria-hidden="true"
                          />
                          {meta.label}
                        </span>
                        <span className="rounded bg-card px-2 py-0.5 text-[11px] text-muted">
                          {projectNameById.get(run.projectId) ?? "Project"}
                        </span>
                        <span className="rounded bg-card px-2 py-0.5 text-[11px] text-ink">
                          {run.model}
                        </span>
                      </div>

                      <p className="line-clamp-2 text-[13px] font-medium text-ink">
                        {run.goal}
                      </p>

                      <p className="text-[11px] text-muted">
                        Operasi {run.currentOperation} · Langkah {Math.min(run.currentStep, 8)}/8 ·
                        Kuota {run.stepsUsed}/{run.maxSteps} ·{" "}
                        {formatDateTimeID(run.updatedAt)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Link
                        href={`/agent/${run.id}`}
                        className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-border bg-card px-3 text-[12px] font-medium text-ink hover:bg-surface"
                      >
                        <span>Buka</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                      {isConfirming ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteRun(run.id)}
                            disabled={deletingId === run.id}
                            className="inline-flex h-8 items-center rounded-[8px] bg-danger px-2.5 text-[12px] font-semibold text-card disabled:opacity-50"
                          >
                            {deletingId === run.id ? "Hapus…" : "Ya"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="inline-flex h-8 items-center rounded-[8px] border border-border bg-card px-2 text-[12px] text-muted"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(run.id)}
                          aria-label={`Hapus run ${run.goal.slice(0, 40)}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-border bg-card text-muted hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
