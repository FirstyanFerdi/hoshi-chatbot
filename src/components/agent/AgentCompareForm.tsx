"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  GitCompare,
  Loader2,
  Play,
} from "lucide-react";
import {
  formatDateTimeID,
  type HarnessComparisonDTO,
  type RawDatasetSourceDTO,
} from "@/lib/agent-types";
import type { ProjectSummary } from "@/server/services/projects";
import type { ProviderPublic } from "@/server/services/providers";

interface AgentCompareFormProps {
  projects: ProjectSummary[];
  providers: ProviderPublic[];
  initialComparisons: HarnessComparisonDTO[];
}

export function AgentCompareForm({
  projects,
  providers,
  initialComparisons,
}: AgentCompareFormProps) {
  const router = useRouter();
  const toolProviders = providers.filter((p) => p.supportsTools);
  const firstProv = toolProviders[0] ?? providers[0];
  const secondProv = toolProviders[1] ?? firstProv;

  const [sourceProjectId, setSourceProjectId] = useState(projects[0]?.id ?? "");
  const [datasets, setDatasets] = useState<RawDatasetSourceDTO[]>([]);
  const [datasetFilename, setDatasetFilename] = useState("");
  const [label, setLabel] = useState("");
  const [goal, setGoal] = useState("");
  const [randomSeed, setRandomSeed] = useState(42);
  const [maxSteps, setMaxSteps] = useState(40);
  const [providerAId, setProviderAId] = useState(firstProv?.id ?? "");
  const [modelA, setModelA] = useState(firstProv?.defaultModel ?? "");
  const [providerBId, setProviderBId] = useState(secondProv?.id ?? "");
  const [modelB, setModelB] = useState(secondProv?.defaultModel ?? "");
  const [skipStat, setSkipStat] = useState(false);
  const [skipCompareReport, setSkipCompareReport] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sourceProjectId) return;
    const ctrl = new AbortController();
    fetch(`/api/agent/datasets/upload?projectId=${encodeURIComponent(sourceProjectId)}`, {
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok) return [];
        const json = (await res.json()) as { data?: RawDatasetSourceDTO[] };
        return Array.isArray(json.data) ? json.data : [];
      })
      .then((list) => {
        if (!ctrl.signal.aborted) {
          setDatasets(list);
          setDatasetFilename(list[0]?.filename ?? "");
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setDatasets([]);
          setDatasetFilename("");
        }
      });
    return () => ctrl.abort();
  }, [sourceProjectId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!sourceProjectId || !datasetFilename) {
      setError("Pilih project sumber dan file dataset terlebih dahulu.");
      return;
    }
    if (label.trim().length < 3) {
      setError("Label perbandingan minimal 3 karakter.");
      return;
    }
    if (goal.trim().length < 10) {
      setError("Tujuan analisis minimal 10 karakter.");
      return;
    }
    if (!providerAId || !modelA.trim() || !providerBId || !modelB.trim()) {
      setError("Lengkapi provider dan model untuk Sisi A maupun Sisi B.");
      return;
    }

    setSubmitting(true);
    try {
      const skipOptionalSteps: Array<"1.6" | "2.5"> = [];
      if (skipStat) skipOptionalSteps.push("1.6");
      if (skipCompareReport) skipOptionalSteps.push("2.5");

      const res = await fetch("/api/agent/comparisons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceProjectId,
          datasetFilename,
          label: label.trim(),
          goal: goal.trim(),
          randomSeed: Math.min(999_999, Math.max(0, Math.round(Number(randomSeed) || 42))),
          maxSteps: Math.min(100, Math.max(5, Math.round(Number(maxSteps) || 40))),
          providerAId,
          modelA: modelA.trim(),
          providerBId,
          modelB: modelB.trim(),
          skipOptionalSteps,
        }),
      });
      const json = (await res.json()) as {
        data?: { id?: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.data?.id) {
        setError(json.error?.message ?? "Gagal memulai perbandingan 2 LLM.");
        return;
      }
      router.push(`/agent/compare/${json.data.id}`);
    } catch {
      setError("Gagal menghubungi server untuk membuat perbandingan.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
          <GitCompare className="h-4 w-4 text-accent" aria-hidden="true" />
          Bandingkan 2 Model LLM Secara Adil
        </h2>
        <p className="mt-1 text-[12px] text-muted">
          Dataset disalin identik (verifikasi SHA-256) ke{" "}
          <strong>dua workspace/project baru yang terpisah penuh</strong>. Keduanya
          menjalankan rencana checklist dan <code>random_seed</code> yang sama persis.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-[12px] font-semibold text-ink">
              <span>Label Perbandingan</span>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="mis. Breast Cancer: Model A vs Model B"
                className="h-9 w-full rounded-[8px] border border-border bg-surface px-3 text-[13px] font-normal text-ink"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[12px] font-semibold text-ink">
                <span>Random Seed</span>
                <input
                  type="number"
                  min={0}
                  max={999_999}
                  value={randomSeed}
                  onChange={(e) => setRandomSeed(Number(e.target.value))}
                  className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-[13px] font-normal tabular-nums text-ink"
                />
              </label>
              <label className="space-y-1 text-[12px] font-semibold text-ink">
                <span>Batas Langkah</span>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={maxSteps}
                  onChange={(e) => setMaxSteps(Number(e.target.value))}
                  className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-[13px] font-normal tabular-nums text-ink"
                />
              </label>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-[12px] font-semibold text-ink">
              <span>Project Sumber Dataset</span>
              <select
                value={sourceProjectId}
                onChange={(e) => setSourceProjectId(e.target.value)}
                className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-[13px] font-normal text-ink"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-[12px] font-semibold text-ink">
              <span>File Dataset di data/raw/</span>
              <select
                value={datasetFilename}
                onChange={(e) => setDatasetFilename(e.target.value)}
                disabled={datasets.length === 0}
                className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-[13px] font-normal text-ink disabled:opacity-50"
              >
                {datasets.length === 0 ? (
                  <option value="">Belum ada dataset di project ini</option>
                ) : (
                  datasets.map((d) => (
                    <option key={d.filename} value={d.filename}>
                      {d.filename}
                    </option>
                  ))
                )}
              </select>
            </label>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2 rounded-[10px] border border-border bg-surface/60 p-3">
              <p className="text-[12px] font-semibold text-ink">Model A (Workspace A)</p>
              <select
                aria-label="Provider Model A"
                value={providerAId}
                onChange={(e) => {
                  setProviderAId(e.target.value);
                  const found = providers.find((p) => p.id === e.target.value);
                  if (found?.defaultModel) setModelA(found.defaultModel);
                }}
                className="h-9 w-full rounded-[8px] border border-border bg-card px-2.5 text-[12px] text-ink"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.type})
                  </option>
                ))}
              </select>
              <input
                aria-label="Nama Model A"
                type="text"
                value={modelA}
                onChange={(e) => setModelA(e.target.value)}
                placeholder="mis. gemini-2.5-flash"
                className="h-9 w-full rounded-[8px] border border-border bg-card px-2.5 text-[12px] text-ink"
              />
            </div>

            <div className="space-y-2 rounded-[10px] border border-border bg-surface/60 p-3">
              <p className="text-[12px] font-semibold text-ink">Model B (Workspace B)</p>
              <select
                aria-label="Provider Model B"
                value={providerBId}
                onChange={(e) => {
                  setProviderBId(e.target.value);
                  const found = providers.find((p) => p.id === e.target.value);
                  if (found?.defaultModel) setModelB(found.defaultModel);
                }}
                className="h-9 w-full rounded-[8px] border border-border bg-card px-2.5 text-[12px] text-ink"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.type})
                  </option>
                ))}
              </select>
              <input
                aria-label="Nama Model B"
                type="text"
                value={modelB}
                onChange={(e) => setModelB(e.target.value)}
                placeholder="mis. grok-3"
                className="h-9 w-full rounded-[8px] border border-border bg-card px-2.5 text-[12px] text-ink"
              />
            </div>
          </div>

          <label className="block space-y-1 text-[12px] font-semibold text-ink">
            <span>Tujuan Analisis (Sama untuk Keduanya)</span>
            <textarea
              rows={2}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Analisis dataset dan bangun model klasifikasi terbaik dengan evaluasi test set 1×."
              className="w-full rounded-[8px] border border-border bg-surface p-2.5 text-[13px] font-normal text-ink"
            />
          </label>

          <div className="flex flex-wrap items-center gap-4 text-[12px] text-ink">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={skipStat}
                onChange={(e) => setSkipStat(e.target.checked)}
                className="h-3.5 w-3.5 accent-accent"
              />
              <span>Lewati langkah opsional 1.6 (Uji Statistik)</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={skipCompareReport}
                onChange={(e) => setSkipCompareReport(e.target.checked)}
                className="h-3.5 w-3.5 accent-accent"
              />
              <span>Lewati langkah opsional 2.5</span>
            </label>
          </div>

          {error ? (
            <p
              role="alert"
              className="flex items-center gap-1.5 rounded-[8px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          ) : null}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || datasets.length === 0}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-accent px-5 text-[14px] font-semibold text-ink hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              Mulai Perbandingan 2 LLM
            </button>
          </div>
        </form>
      </section>

      {initialComparisons.length > 0 ? (
        <section className="rounded-[14px] border border-border-subtle bg-card p-5">
          <h3 className="text-[15px] font-semibold text-ink">
            Riwayat Perbandingan ({initialComparisons.length})
          </h3>
          <ul className="mt-3 space-y-2">
            {initialComparisons.map((cmp) => (
              <li
                key={cmp.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border-subtle bg-surface/50 p-3 text-[12px]"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{cmp.label}</p>
                  <p className="text-[11px] text-muted">
                    {cmp.modelA} vs {cmp.modelB} · seed {cmp.randomSeed} ·{" "}
                    {cmp.datasetFilename} ({cmp.datasetSha256.slice(0, 8)}) ·{" "}
                    {formatDateTimeID(cmp.createdAt)}
                  </p>
                </div>
                <Link
                  href={`/agent/compare/${cmp.id}`}
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-border bg-card px-3 text-[12px] font-medium text-ink hover:bg-surface"
                >
                  <span>Buka</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
