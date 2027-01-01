import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { rerunExperimentSchema } from "@/lib/validators/agent";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getDb } from "@/server/db/client";
import { harnessExperiments, harnessRuns } from "@/server/db/schema";
import {
  createAgentRun,
  startRunInBackground,
} from "@/server/harness/orchestrator";
import { getProviderRuntimeConfig } from "@/server/services/providers";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID eksperimen tidak valid.", 400);
  }

  const rawBody = await request.json().catch(() => undefined);
  const parsed = rerunExperimentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Parameter jalankan ulang tidak valid.",
      400,
    );
  }

  try {
    const db = getDb();
    const [exp] = await db
      .select()
      .from(harnessExperiments)
      .where(eq(harnessExperiments.id, id))
      .limit(1);
    if (!exp) {
      return apiError("NOT_FOUND", "Eksperimen tidak ditemukan.", 404);
    }

    const [originRun] = await db
      .select()
      .from(harnessRuns)
      .where(eq(harnessRuns.id, exp.runId))
      .limit(1);

    const input = parsed.data;
    const providerId = input?.providerId ?? originRun?.providerId ?? null;
    if (!providerId) {
      return apiError(
        "PROVIDER_MISSING",
        "Provider LLM asal tidak tersedia; pilih provider baru untuk menjalankan ulang.",
        400,
      );
    }

    const provider = await getProviderRuntimeConfig(providerId);
    if (!provider) {
      return apiError("NOT_FOUND", "Provider LLM tidak ditemukan.", 404);
    }
    if (provider.supportsTools === false) {
      return apiError(
        "TOOLS_NOT_SUPPORTED",
        "Provider terpilih tidak mendukung tool calling.",
        400,
      );
    }

    const model = input?.model ?? originRun?.model ?? provider.defaultModel ?? "";
    if (!model) {
      return apiError("MODEL_MISSING", "Nama model LLM wajib ditentukan.", 400);
    }

    const nextSeed = input?.randomSeed ?? exp.randomSeed ?? 42;
    const note = input?.paramsNote?.trim();
    const baseGoal =
      originRun?.goal ??
      `Re-eksperimen dataset ${exp.datasetFilename} (${exp.problemType}) fokus pada ${exp.algorithm}.`;
    const goal = note
      ? `${baseGoal}\n[Re-eksperimen dari ${exp.algorithm} seed=${exp.randomSeed} -> seed=${nextSeed}: ${note}]`
      : baseGoal;

    const newRun = await createAgentRun({
      projectId: exp.projectId,
      providerId,
      model,
      goal: goal.slice(0, 4000),
      maxSteps: input?.maxSteps ?? originRun?.maxSteps ?? 40,
      randomSeed: nextSeed,
      requirePlanApproval: Boolean(input?.requirePlanApproval),
      parentExperimentId: exp.id,
      extraConfig: {
        rerunFromRunId: exp.runId,
        rerunFromAlgorithm: exp.algorithm,
        datasetSha256: exp.datasetSha256,
      },
    });

    if (!input?.requirePlanApproval) {
      startRunInBackground(newRun.id);
    }

    return NextResponse.json(
      {
        data: {
          id: newRun.id,
          parentExperimentId: exp.id,
          projectId: newRun.projectId,
          randomSeed: newRun.randomSeed,
          planStatus: newRun.planStatus,
          status: input?.requirePlanApproval ? newRun.status : "running",
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return apiError(
      "RERUN_ERROR",
      error instanceof Error ? error.message : "Gagal menjalankan ulang eksperimen.",
      500,
    );
  }
}
