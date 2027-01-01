import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getDb } from "@/server/db/client";
import { harnessRuns } from "@/server/db/schema";
import { toPublicModelDTO } from "@/server/harness/deploy";
import { getAgentRunDetail, stopAgentRun } from "@/server/harness/orchestrator";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID run tidak valid.", 400);
  }

  try {
    const detail = await getAgentRunDetail(id);
    if (!detail) {
      return apiError("NOT_FOUND", "Run Data Agent tidak ditemukan.", 404);
    }

    const { run, steps, approvals, events, deployedModels } = detail;
    return NextResponse.json({
      data: {
        run: {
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
          planJson: run.planJson ?? null,
          leakageAuditJson: run.leakageAuditJson ?? null,
          explainabilityJson: run.explainabilityJson ?? null,
          dataHealthJson: run.dataHealthJson ?? null,
          comparisonId: run.comparisonId ?? null,
          testEvaluatedOnce: run.testEvaluatedOnce,
          error: run.error,
          startedAt: run.startedAt?.toISOString() ?? null,
          finishedAt: run.finishedAt?.toISOString() ?? null,
          createdAt: run.createdAt.toISOString(),
          updatedAt: run.updatedAt.toISOString(),
        },
        steps: steps.map((s) => ({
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
        approvals: approvals.map((a) => ({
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
        events: events.map((e) => ({
          id: e.id,
          stepId: e.stepId,
          seq: e.seq,
          kind: e.kind,
          payload: e.payload,
          createdAt: e.createdAt.toISOString(),
        })),
        deployedModels: deployedModels.map(toPublicModelDTO),
      },
    });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat detail run Data Agent.", 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID run tidak valid.", 400);
  }

  try {
    await stopAgentRun(id).catch(() => undefined);
    const db = getDb();
    const deleted = await db
      .delete(harnessRuns)
      .where(eq(harnessRuns.id, id))
      .returning({ id: harnessRuns.id });
    if (deleted.length === 0) {
      return apiError("NOT_FOUND", "Run Data Agent tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: { id, deleted: true } });
  } catch {
    return apiError("DB_ERROR", "Gagal menghapus run Data Agent.", 500);
  }
}
