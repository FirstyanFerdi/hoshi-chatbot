import { desc } from "drizzle-orm";
import { AgentExperimentsClient } from "@/components/agent/AgentExperimentsClient";
import { AppShell } from "@/components/layout/AppShell";
import type { HarnessExperimentDTO } from "@/lib/agent-types";
import { getDb } from "@/server/db/client";
import { harnessExperiments } from "@/server/db/schema";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

export default async function AgentExperimentsPage() {
  const db = getDb();
  const [shell, rows] = await Promise.all([
    loadShellData(),
    db
      .select()
      .from(harnessExperiments)
      .orderBy(desc(harnessExperiments.createdAt))
      .limit(200),
  ]);

  const projectNameMap = new Map(shell.projects.map((p) => [p.id, p.name]));

  const experiments: HarnessExperimentDTO[] = rows.map((row) => ({
    id: row.id,
    runId: row.runId,
    projectId: row.projectId,
    projectName: projectNameMap.get(row.projectId) ?? "Project",
    datasetFilename: row.datasetFilename,
    datasetSha256: row.datasetSha256,
    problemType: row.problemType,
    targetColumn: row.targetColumn,
    modelName: row.modelName,
    algorithm: row.algorithm,
    isBaseline: row.isBaseline,
    isSelected: row.isSelected,
    params: row.params ?? {},
    randomSeed: row.randomSeed,
    primaryMetricName: row.primaryMetricName,
    validationMetrics: row.validationMetrics ?? {},
    trainMetrics: row.trainMetrics ?? {},
    testMetrics: row.testMetrics ?? null,
    overfittingGap: row.overfittingGap ?? null,
    trainDurationMs: row.trainDurationMs ?? null,
    modelArtifactPath: row.modelArtifactPath ?? null,
    parentExperimentId: row.parentExperimentId ?? null,
    createdAt: row.createdAt.toISOString(),
  }));

  const detailsPanel = (
    <div className="space-y-4 text-[12px]">
      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Ringkasan Eksperimen</h3>
        <ul className="space-y-1 text-ink">
          <li>· Total entri: <strong>{experiments.length}</strong></li>
          <li>
            · Model terpilih:{" "}
            <strong>{experiments.filter((e) => e.isSelected).length}</strong>
          </li>
          <li>
            · Re-eksperimen:{" "}
            <strong>{experiments.filter((e) => Boolean(e.parentExperimentId)).length}</strong>
          </li>
        </ul>
      </section>
      <section className="space-y-1.5">
        <h3 className="font-medium text-muted">Reprodusibilitas</h3>
        <p className="leading-relaxed text-muted">
          Setiap kandidat menyimpan hash <code>SHA-256</code> dataset asli, random
          seed, waktu latih, serta metrik validation. Metrik test set hanya diisi pada
          model terpilih setelah evaluasi 1×.
        </p>
      </section>
    </div>
  );

  return (
    <AppShell
      title="Riwayat Eksperimen"
      details={detailsPanel}
      conversations={shell.conversations}
      usagePercent={shell.usage.percent}
      usageLabel={`${shell.usage.monthTokens.toLocaleString("id-ID")} token`}
    >
      <AgentExperimentsClient
        initialExperiments={experiments}
        projects={shell.projects}
        providers={shell.providers}
      />
    </AppShell>
  );
}
