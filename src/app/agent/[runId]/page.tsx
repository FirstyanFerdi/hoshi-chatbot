import { notFound } from "next/navigation";
import { AgentRunClient } from "@/components/agent/AgentRunClient";
import type { AgentRunDetailDTO } from "@/lib/agent-types";
import { uuidParamSchema } from "@/lib/validators/provider";
import { toPublicModelDTO } from "@/server/harness/deploy";
import { getAgentRunDetail } from "@/server/harness/orchestrator";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

interface AgentRunPageProps {
  params: Promise<{ runId: string }>;
}

export default async function AgentRunPage({ params }: AgentRunPageProps) {
  const { runId } = await params;
  if (!uuidParamSchema.safeParse(runId).success) {
    notFound();
  }

  const [detail, shell] = await Promise.all([
    getAgentRunDetail(runId),
    loadShellData(),
  ]);

  if (!detail) {
    notFound();
  }

  const projectName =
    shell.projects.find((p) => p.id === detail.run.projectId)?.name ?? "Project";

  const initialDetail: AgentRunDetailDTO = {
    run: {
      id: detail.run.id,
      projectId: detail.run.projectId,
      providerId: detail.run.providerId,
      model: detail.run.model,
      goal: detail.run.goal,
      status: detail.run.status,
      currentOperation: detail.run.currentOperation,
      currentStep: detail.run.currentStep,
      maxSteps: detail.run.maxSteps,
      stepsUsed: detail.run.stepsUsed,
      randomSeed: detail.run.randomSeed ?? 42,
      planStatus: detail.run.planStatus ?? "approved",
      planJson: (detail.run.planJson as AgentRunDetailDTO["run"]["planJson"]) ?? null,
      leakageAuditJson: (detail.run.leakageAuditJson as AgentRunDetailDTO["run"]["leakageAuditJson"]) ?? null,
      explainabilityJson: (detail.run.explainabilityJson as AgentRunDetailDTO["run"]["explainabilityJson"]) ?? null,
      dataHealthJson: (detail.run.dataHealthJson as AgentRunDetailDTO["run"]["dataHealthJson"]) ?? null,
      comparisonId: detail.run.comparisonId ?? null,
      testEvaluatedOnce: detail.run.testEvaluatedOnce,
      error: detail.run.error,
      startedAt: detail.run.startedAt?.toISOString() ?? null,
      finishedAt: detail.run.finishedAt?.toISOString() ?? null,
      createdAt: detail.run.createdAt.toISOString(),
      updatedAt: detail.run.updatedAt.toISOString(),
    },
    steps: detail.steps.map((s) => ({
      id: s.id,
      operation: s.operation,
      stepNumber: s.stepNumber,
      stepKey: s.stepKey,
      title: s.title,
      status: s.status,
      retryCount: s.retryCount,
      expectedOutputs: s.expectedOutputs,
      verifiedOutputs: s.verifiedOutputs,
      summary: s.summary,
      startedAt: s.startedAt?.toISOString() ?? null,
      finishedAt: s.finishedAt?.toISOString() ?? null,
    })),
    approvals: detail.approvals.map((a) => ({
      id: a.id,
      stepId: a.stepId,
      toolName: a.toolName,
      title: a.title,
      summary: a.summary,
      payload: a.payload,
      status: a.status,
      decisionNote: a.decisionNote,
      decidedAt: a.decidedAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
    })),
    events: detail.events.map((e) => ({
      id: e.id,
      stepId: e.stepId,
      seq: e.seq,
      kind: e.kind,
      payload: e.payload,
      createdAt: e.createdAt.toISOString(),
    })),
    deployedModels: detail.deployedModels.map(toPublicModelDTO),
  };

  return (
    <AgentRunClient
      initialDetail={initialDetail}
      projectName={projectName}
      conversations={shell.conversations}
      usage={shell.usage}
    />
  );
}
