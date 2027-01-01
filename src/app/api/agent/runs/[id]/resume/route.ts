import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { resumeAgentRunSchema } from "@/lib/validators/agent";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getDb } from "@/server/db/client";
import { harnessRuns, harnessSteps } from "@/server/db/schema";
import {
  getAgentRunDetail,
  startRunInBackground,
} from "@/server/harness/orchestrator";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID run tidak valid.", 400);
  }

  const rawBody = await request.json().catch(() => undefined);
  const parsed = resumeAgentRunSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError("VALIDATION_ERROR", "Parameter resume tidak valid.", 400);
  }

  const detail = await getAgentRunDetail(id);
  if (!detail) {
    return apiError("NOT_FOUND", "Run Data Agent tidak ditemukan.", 404);
  }

  if (detail.run.status === "completed") {
    return apiError("ALREADY_COMPLETED", "Run ini sudah selesai sepenuhnya.", 400);
  }
  if (detail.run.status === "waiting_approval") {
    return apiError(
      "WAITING_APPROVAL",
      "Putuskan permintaan persetujuan yang tertunda sebelum melanjutkan.",
      409,
    );
  }

  const db = getDb();
  const nextMaxSteps = parsed.data?.maxSteps
    ? Math.max(detail.run.stepsUsed + 1, parsed.data.maxSteps)
    : detail.run.stepsUsed >= detail.run.maxSteps
      ? detail.run.maxSteps + 15
      : detail.run.maxSteps;

  const cfg = (detail.run.config ?? {}) as Record<string, unknown>;
  const prevResume = (cfg.resumeState ?? {}) as Record<string, unknown>;
  const prevMessages = Array.isArray(prevResume.messages)
    ? (prevResume.messages as Array<Record<string, unknown>>)
    : [];
  const guidance = parsed.data?.userGuidance?.trim();
  const nextMessages = guidance
    ? [
        ...prevMessages,
        {
          role: "user",
          content: `[ARAHAN PENGGUNA] ${guidance}`,
        },
      ]
    : prevMessages;

  await db
    .update(harnessRuns)
    .set({
      status: "paused",
      maxSteps: nextMaxSteps,
      error: null,
      config: {
        ...cfg,
        resumeState: {
          ...prevResume,
          messages: nextMessages,
          stepRetryCount: 0,
        },
      },
      updatedAt: new Date(),
    })
    .where(eq(harnessRuns.id, id));

  await db
    .update(harnessSteps)
    .set({ status: "pending", retryCount: 0, updatedAt: new Date() })
    .where(
      and(
        eq(harnessSteps.runId, id),
        eq(harnessSteps.operation, detail.run.currentOperation),
        eq(harnessSteps.stepNumber, detail.run.currentStep),
      ),
    );

  startRunInBackground(id);
  return NextResponse.json({
    data: { id, status: "running", maxSteps: nextMaxSteps },
  });
}
