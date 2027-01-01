"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  FlaskConical,
  GitCompare,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import {
  formatDateTimeID,
  formatMetricValue,
  type HarnessExperimentDTO,
} from "@/lib/agent-types";
import type { ProjectSummary } from "@/server/services/projects";
import type { ProviderPublic } from "@/server/services/providers";

interface AgentExperimentsClientProps {
  initialExperiments: HarnessExperimentDTO[];
  projects: ProjectSummary[];
  providers: ProviderPublic[];
}

export function AgentExperimentsClient({
  initialExperiments,
  projects,
  providers,
}: AgentExperimentsClientProps) {
  const router = useRouter();
  const [projectFilter, setProjectFilter] = useState("");
  const [shaFilter, setShaFilter] = useState("");
  const [algoFilter, setAlgoFilter] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [rerunTarget, setRerunTarget] = useState<HarnessExperimentDTO | null>(null);
  const [rerunSeed, setRerunSeed] = useState(42);
  const [rerunNote, setRerunNote] = useState("");
  const [rerunProviderId, setRerunProviderId] = useState(
    () => (providers.find((p) => p.supportsTools) ?? providers[0])?.id ?? "",
  );
  const [rerunModel, setRerunModel] = useState(
    () => (providers.find((p) => p.supportsTools) ?? providers[0])?.defaultModel ?? "",
  );
  const [rerunRequirePlan, setRerunRequirePlan] = useState(false);
  const [rerunBusy, setRerunBusy] = useState(false);
  const [rerunError, setRerunError] = useState<string | null>(null);

  const uniqueShas = useMemo(
    () =>
      Array.from(
        new Map(
          initialExperiments.map((e) => [
            e.datasetSha256,
            `${e.datasetFilename} (${e.datasetSha256.slice(0, 8)})`,
          ]),
        ).entries(),
      ),
    [initialExperiments],
  );

  const uniqueAlgos = useMemo(
    () => Array.from(new Set(initialExperiments.map((e) => e.algorithm))).sort(),
    [initialExperiments],
  );

  const filtered = useMemo(
    () =>
      initialExperiments.filter((exp) => {
        if (projectFilter && exp.projectId !== projectFilter) return false;
        if (shaFilter && exp.datasetSha256 !== shaFilter) return false;
        if (algoFilter && exp.algorithm !== algoFilter) return false;
        return true;
      }),
    [initialExperiments, projectFilter, shaFilter, algoFilter],
  );

  const compared = useMemo(
    () => initialExperiments.filter((e) => selectedIds.includes(e.id)),
    [initialExperiments, selectedIds],
  );

  function toggleCompare(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  }

  function openRerun(exp: HarnessExperimentDTO) {
    setRerunTarget(exp);
    setRerunSeed(exp.randomSeed + 1);
    setRerunNote("");
    setRerunError(null);
  }

  async function submitRerun() {
    if (!rerunTarget) return;
    setRerunBusy(true);
    setRerunError(null);
    try {
      const res = await fetch(
        `/api/agent/experiments/${encodeURIComponent(rerunTarget.id)}/rerun`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            randomSeed: Math.min(999_999, Math.max(0, Math.round(Number(rerunSeed) || 42))),
            providerId: rerunProviderId || undefined,
            model: rerunModel.trim() || undefined,
            paramsNote: rerunNote.trim() || undefined,
            requirePlanApproval: rerunRequirePlan,
          }),
        },
      );
      const json = (await res.json()) as {
        data?: { id?: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.data?.id) {
        setRerunError(json.error?.message ?? "Gagal menjalankan ulang eksperimen.");
        return;
      }
      router.push(`/agent/${json.data.id}`);
    } catch {
      setRerunError("Gagal menghubungi server untuk menjalankan ulang eksperimen.");
    } finally {
      setRerunBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[960px] space-y-4">
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <Link
              href="/agent"
              className="inline-flex items-center gap-1 text-[12px] font-medium text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Kembali ke Data Agent
            </Link>
            <h1 className="flex items-center gap-2 text-[20px] font-semibold text-ink">
              <FlaskConical className="h-5 w-5 text-accent" aria-hidden="true" />
              Riwayat Eksperimen ({filtered.length})
            </h1>
            <p className="text-[12px] text-muted">
              Jejak otomatis versi dataset (SHA-256), parameter, random seed, metrik
              validation/test, dan waktu latih. Pilih 2–4 eksperimen untuk dibandingkan.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-[11px] font-semibold text-ink">
            <span>Filter Project</span>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-[12px] text-ink"
            >
              <option value="">Semua Project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[11px] font-semibold text-ink">
            <span>Filter Dataset (SHA-256)</span>
            <select
              value={shaFilter}
              onChange={(e) => setShaFilter(e.target.value)}
              className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-[12px] text-ink"
            >
              <option value="">Semua Dataset</option>
              {uniqueShas.map(([sha, label]) => (
                <option key={sha} value={sha}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[11px] font-semibold text-ink">
            <span>Filter Algoritma</span>
            <select
              value={algoFilter}
              onChange={(e) => setAlgoFilter(e.target.value)}
              className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-[12px] text-ink"
            >
              <option value="">Semua Algoritma</option>
              {uniqueAlgos.map((algo) => (
                <option key={algo} value={algo}>
                  {algo}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {compared.length >= 2 ? (
        <section
          aria-label="Perbandingan eksperimen terpilih"
          className="space-y-3 rounded-[14px] border-2 border-accent/50 bg-card p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
              <GitCompare className="h-4 w-4 text-accent" aria-hidden="true" />
              Perbandingan ({compared.length} Eksperimen)
            </h2>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-[11px] font-medium text-muted hover:text-ink"
            >
              Hapus Pilihan
            </button>
          </div>
          <div className="overflow-x-auto rounded-[10px] border border-border">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="bg-surface">
                  <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                    Atribut
                  </th>
                  {compared.map((exp) => (
                    <th
                      key={exp.id}
                      className="border-b border-border px-3 py-2 font-semibold text-ink"
                    >
                      {exp.algorithm}
                      <span className="block text-[10px] font-normal text-muted">
                        seed {exp.randomSeed}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="bg-card">
                  <td className="border-b border-border-subtle px-3 py-2 text-muted">
                    Dataset (SHA)
                  </td>
                  {compared.map((exp) => (
                    <td
                      key={exp.id}
                      className="border-b border-border-subtle px-3 py-2 font-mono text-[11px] text-ink"
                    >
                      {exp.datasetFilename} ({exp.datasetSha256.slice(0, 8)})
                    </td>
                  ))}
                </tr>
                <tr className="bg-card">
                  <td className="border-b border-border-subtle px-3 py-2 text-muted">
                    Validation Utama
                  </td>
                  {compared.map((exp) => (
                    <td
                      key={exp.id}
                      className="border-b border-border-subtle px-3 py-2 font-semibold tabular-nums text-ink"
                    >
                      {exp.primaryMetricName}:{" "}
                      {formatMetricValue(exp.validationMetrics[exp.primaryMetricName])}
                    </td>
                  ))}
                </tr>
                <tr className="bg-card">
                  <td className="border-b border-border-subtle px-3 py-2 text-muted">
                    Test Utama (1×)
                  </td>
                  {compared.map((exp) => (
                    <td
                      key={exp.id}
                      className="border-b border-border-subtle px-3 py-2 tabular-nums text-ink"
                    >
                      {exp.testMetrics
                        ? formatMetricValue(exp.testMetrics[exp.primaryMetricName])
                        : "—"}
                    </td>
                  ))}
                </tr>
                <tr className="bg-card">
                  <td className="border-b border-border-subtle px-3 py-2 text-muted">
                    Gap Overfitting
                  </td>
                  {compared.map((exp) => (
                    <td
                      key={exp.id}
                      className="border-b border-border-subtle px-3 py-2 tabular-nums text-ink"
                    >
                      {exp.overfittingGap !== null
                        ? `${exp.overfittingGap >= 0 ? "+" : ""}${exp.overfittingGap.toFixed(4)}`
                        : "—"}
                    </td>
                  ))}
                </tr>
                <tr className="bg-card">
                  <td className="px-3 py-2 text-muted">Waktu Latih</td>
                  {compared.map((exp) => (
                    <td key={exp.id} className="px-3 py-2 tabular-nums text-ink">
                      {exp.trainDurationMs !== null ? `${exp.trainDurationMs} ms` : "—"}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        {filtered.length === 0 ? (
          <p className="rounded-[10px] border border-dashed border-border bg-surface/50 px-4 py-8 text-center text-[13px] text-muted">
            Belum ada eksperimen tersimpan. Eksperimen otomatis tercatat setiap kali Data
            Agent menyelesaikan pelatihan kandidat di Operasi 2 Langkah 4.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-[10px] border border-border">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="bg-surface">
                  <th className="border-b border-border px-2.5 py-2 font-semibold text-ink">
                    Banding
                  </th>
                  <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                    Algoritma &amp; Status
                  </th>
                  <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                    Dataset / SHA
                  </th>
                  <th className="border-b border-border px-2.5 py-2 font-semibold text-ink">
                    Seed
                  </th>
                  <th className="border-b border-border px-2.5 py-2 font-semibold text-ink">
                    Val Utama
                  </th>
                  <th className="border-b border-border px-2.5 py-2 font-semibold text-ink">
                    Test Utama
                  </th>
                  <th className="border-b border-border px-2.5 py-2 font-semibold text-ink">
                    Waktu
                  </th>
                  <th className="border-b border-border px-3 py-2 font-semibold text-ink">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((exp) => {
                  const checked = selectedIds.includes(exp.id);
                  return (
                    <tr
                      key={exp.id}
                      className={exp.isSelected ? "bg-accent/10" : "bg-card"}
                    >
                      <td className="border-b border-border-subtle px-2.5 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && selectedIds.length >= 4}
                          onChange={() => toggleCompare(exp.id)}
                          aria-label={`Pilih eksperimen ${exp.algorithm} seed ${exp.randomSeed} untuk perbandingan`}
                          className="h-3.5 w-3.5 accent-accent"
                        />
                      </td>
                      <td className="border-b border-border-subtle px-3 py-2">
                        <p className="inline-flex items-center gap-1.5 font-medium text-ink">
                          {exp.isSelected ? (
                            <Award className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                          ) : null}
                          {exp.algorithm}
                        </p>
                        <p className="text-[10px] text-muted">
                          {exp.projectName} · {formatDateTimeID(exp.createdAt)}
                        </p>
                      </td>
                      <td className="border-b border-border-subtle px-3 py-2 text-[11px] text-ink">
                        <span className="block">{exp.datasetFilename}</span>
                        <code className="text-[10px] text-muted">
                          {exp.datasetSha256.slice(0, 12)}
                        </code>
                      </td>
                      <td className="border-b border-border-subtle px-2.5 py-2 tabular-nums text-ink">
                        {exp.randomSeed}
                      </td>
                      <td className="border-b border-border-subtle px-2.5 py-2 tabular-nums text-ink">
                        {exp.primaryMetricName}:{" "}
                        <strong>
                          {formatMetricValue(exp.validationMetrics[exp.primaryMetricName])}
                        </strong>
                      </td>
                      <td className="border-b border-border-subtle px-2.5 py-2 tabular-nums text-ink">
                        {exp.testMetrics
                          ? formatMetricValue(exp.testMetrics[exp.primaryMetricName])
                          : "—"}
                      </td>
                      <td className="border-b border-border-subtle px-2.5 py-2 tabular-nums text-muted">
                        {exp.trainDurationMs !== null ? `${exp.trainDurationMs} ms` : "—"}
                      </td>
                      <td className="border-b border-border-subtle px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openRerun(exp)}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-[6px] border border-border bg-surface px-2 py-1 text-[11px] font-medium text-ink hover:bg-card"
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            Jalankan Ulang
                          </button>
                          <Link
                            href={`/agent/${exp.runId}`}
                            className="rounded-[6px] border border-border-subtle px-2 py-1 text-[11px] text-muted hover:text-ink"
                          >
                            Run
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {rerunTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Jalankan ulang eksperimen"
          className="fixed inset-0 z-50 flex items-center justify-center bg-sidebar/75 p-4"
          onClick={() => setRerunTarget(null)}
        >
          <div
            className="w-full max-w-md space-y-3 rounded-[14px] border border-border bg-card p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold text-ink">
                  Jalankan Ulang Eksperimen
                </h2>
                <p className="text-[12px] text-muted">
                  Induk: <strong>{rerunTarget.algorithm}</strong> (seed{" "}
                  {rerunTarget.randomSeed}, SHA {rerunTarget.datasetSha256.slice(0, 8)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRerunTarget(null)}
                aria-label="Tutup dialog"
                className="rounded-md p-1 text-muted hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2.5 text-[12px]">
              <label className="block space-y-1">
                <span className="font-semibold text-ink">Random Seed Baru</span>
                <input
                  type="number"
                  min={0}
                  max={999_999}
                  value={rerunSeed}
                  onChange={(e) => setRerunSeed(Number(e.target.value))}
                  className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-ink"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-ink">Provider LLM</span>
                <select
                  value={rerunProviderId}
                  onChange={(e) => {
                    setRerunProviderId(e.target.value);
                    const p = providers.find((x) => x.id === e.target.value);
                    if (p?.defaultModel) setRerunModel(p.defaultModel);
                  }}
                  className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-ink"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-ink">Model LLM</span>
                <input
                  type="text"
                  value={rerunModel}
                  onChange={(e) => setRerunModel(e.target.value)}
                  className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-ink"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-ink">
                  Catatan Perubahan Parameter (Opsional)
                </span>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={rerunNote}
                  onChange={(e) => setRerunNote(e.target.value)}
                  placeholder="Mis. coba regularisasi lebih kuat atau n_estimators=300"
                  className="w-full rounded-[8px] border border-border bg-surface p-2 text-ink"
                />
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-ink">
                <input
                  type="checkbox"
                  checked={rerunRequirePlan}
                  onChange={(e) => setRerunRequirePlan(e.target.checked)}
                  className="h-3.5 w-3.5 accent-accent"
                />
                <span>Tinjau rencana dulu sebelum mulai</span>
              </label>
            </div>

            {rerunError ? (
              <p
                role="alert"
                className="flex items-center gap-1.5 text-[12px] text-danger"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {rerunError}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRerunTarget(null)}
                className="h-9 rounded-[8px] border border-border bg-surface px-3 text-[12px] text-ink"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={rerunBusy}
                onClick={() => void submitRerun()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-accent px-4 text-[13px] font-semibold text-ink disabled:opacity-50"
              >
                {rerunBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Mulai Re-eksperimen
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
