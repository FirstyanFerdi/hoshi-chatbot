import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { createAgentRunSchema } from "@/lib/validators/agent";
import { uuidParamSchema } from "@/lib/validators/provider";
import {
  createAgentRun,
  listAgentRuns,
  startRunInBackground,
} from "@/server/harness/orchestrator";
import { getProjectDetail } from "@/server/services/projects";
import { getProviderRuntimeConfig } from "@/server/services/providers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const projectId = request.nextUrl.searchParams.get("projectId") ?? undefined;
  if (projectId && !uuidParamSchema.safeParse(projectId).success) {
    return apiError("INVALID_ID", "Parameter projectId tidak valid.", 400);
  }

  try {
    const data = await listAgentRuns(projectId);
    return NextResponse.json({
      data: data.map((run) => ({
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
      })),
    });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat riwayat Data Agent.", 500);
  }
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = createAgentRunSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data run Data Agent tidak valid.",
      400,
    );
  }

  const input = parsed.data;
  const [project, provider] = await Promise.all([
    getProjectDetail(input.projectId),
    getProviderRuntimeConfig(input.providerId),
  ]);
  if (!project) {
    return apiError("NOT_FOUND", "Project tidak ditemukan.", 404);
  }
  if (!provider) {
    return apiError("NOT_FOUND", "Provider LLM tidak ditemukan.", 404);
  }
  if (provider.supportsTools === false) {
    return apiError(
      "TOOLS_NOT_SUPPORTED",
      "Mode Data Agent membutuhkan provider/model yang mendukung tool calling.",
      400,
    );
  }

  try {
    const run = await createAgentRun({
      projectId: input.projectId,
      providerId: input.providerId,
      model: input.model,
      goal: input.goal,
      maxSteps: input.maxSteps,
      randomSeed: input.randomSeed,
      requirePlanApproval: input.requirePlanApproval,
    });

    const shouldStartNow = input.autoStart && !input.requirePlanApproval;
    if (shouldStartNow) {
      startRunInBackground(run.id);
    }

    return NextResponse.json(
      {
        data: {
          id: run.id,
          projectId: run.projectId,
          providerId: run.providerId,
          model: run.model,
          goal: run.goal,
          status: shouldStartNow ? "running" : run.status,
          currentOperation: run.currentOperation,
          currentStep: run.currentStep,
          maxSteps: run.maxSteps,
          stepsUsed: run.stepsUsed,
          randomSeed: run.randomSeed ?? input.randomSeed,
          planStatus: run.planStatus ?? (input.requirePlanApproval ? "pending_approval" : "approved"),
          planJson: run.planJson ?? null,
          leakageAuditJson: run.leakageAuditJson ?? null,
          explainabilityJson: run.explainabilityJson ?? null,
          dataHealthJson: run.dataHealthJson ?? null,
          createdAt: run.createdAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return apiError(
      "RUN_CREATE_ERROR",
      error instanceof Error ? error.message : "Gagal membuat run Data Agent.",
      500,
    );
  }
}
