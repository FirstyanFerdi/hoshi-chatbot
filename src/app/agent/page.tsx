import { AgentHubClient } from "@/components/agent/AgentHubClient";
import { AppShell } from "@/components/layout/AppShell";
import type { AgentRunSummaryDTO } from "@/lib/agent-types";
import { listComparisons } from "@/server/harness/fase-c";
import { listAgentRuns } from "@/server/harness/orchestrator";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

export default async function AgentPage() {
  const [shell, rawRuns, comparisons] = await Promise.all([
    loadShellData(),
    listAgentRuns(),
    listComparisons(),
  ]);

  const runs: AgentRunSummaryDTO[] = rawRuns.map((run) => ({
    id: run.id,
    projectId: run.projectId,
    providerId: run.providerId,
    model: run.model,
    goal: run.goal,
    status: run.status,
    currentOperation: run.currentOperation,
    currentStep: run.currentStep,
    maxSteps: run.maxSteps,
    stepsUsed: run.stepsUsed,
    randomSeed: run.randomSeed ?? 42,
    planStatus: run.planStatus ?? "approved",
    planJson: (run.planJson as AgentRunSummaryDTO["planJson"]) ?? null,
    leakageAuditJson: (run.leakageAuditJson as AgentRunSummaryDTO["leakageAuditJson"]) ?? null,
    explainabilityJson: (run.explainabilityJson as AgentRunSummaryDTO["explainabilityJson"]) ?? null,
    dataHealthJson: (run.dataHealthJson as AgentRunSummaryDTO["dataHealthJson"]) ?? null,
    comparisonId: run.comparisonId ?? null,
    testEvaluatedOnce: run.testEvaluatedOnce,
    error: run.error,
    startedAt: run.startedAt?.toISOString() ?? null,
    finishedAt: run.finishedAt?.toISOString() ?? null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
  }));

  const waitingCount = runs.filter((r) => r.status === "waiting_approval").length;
  const runningCount = runs.filter((r) => r.status === "running").length;
  const completedCount = runs.filter((r) => r.status === "completed").length;

  const detailsPanel = (
    <div className="space-y-4 text-[12px]">
      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Ringkasan Run</h3>
        <ul className="space-y-1 text-ink">
          <li>· Total run: <strong>{runs.length}</strong></li>
          <li>· Berjalan: <strong>{runningCount}</strong></li>
          <li>· Menunggu izin: <strong>{waitingCount}</strong></li>
          <li>· Selesai: <strong>{completedCount}</strong></li>
        </ul>
      </section>

      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Jaminan Keamanan</h3>
        <ul className="space-y-1 text-ink">
          <li>· Python di container terpisah (<code>--network none</code>)</li>
          <li>· Non-root UID 1000, 1 CPU / 1 GB RAM</li>
          <li>· Tanpa akses database &amp; API key</li>
          <li>· <code>data/raw/</code> read-only &amp; SHA-256 tercatat</li>
          <li>· Unduhan anti-SSRF, batas 50 MB</li>
          <li>· Isi web/dataset = DATA, bukan instruksi</li>
        </ul>
      </section>

      <section className="space-y-1.5">
        <h3 className="font-medium text-muted">Gerbang Persetujuan</h3>
        <p className="leading-relaxed text-muted">
          Agent berhenti pada status <code>waiting_approval</code> sebelum: mengunduh
          dataset, menimpa/mengedit file, menjalankan training model, dan melakukan
          deploy endpoint prediksi lokal.
        </p>
      </section>
    </div>
  );

  return (
    <AppShell
      title="Data Agent"
      details={detailsPanel}
      conversations={shell.conversations}
      usagePercent={shell.usage.percent}
      usageLabel={`${shell.usage.monthTokens.toLocaleString("id-ID")} token`}
    >
      <AgentHubClient
        initialRuns={runs}
        initialComparisons={comparisons}
        projects={shell.projects}
        providers={shell.providers}
      />
    </AppShell>
  );
}
