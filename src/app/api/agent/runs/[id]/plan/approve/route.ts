import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import type { HarnessPlanDTO } from "@/lib/agent-types";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getDb } from "@/server/db/client";
import { harnessRuns } from "@/server/db/schema";
import { buildDefaultPlan } from "@/server/harness/intelligence";
import { loadHarnessDocuments } from "@/server/harness/loader";
import {
  emitEvent,
  getAgentRunDetail,
  startRunInBackground,
  syncStateFile,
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

  try {
    const detail = await getAgentRunDetail(id);
    if (!detail) {
      return apiError("NOT_FOUND", "Run Data Agent tidak ditemukan.", 404);
    }

    if (detail.run.status === "completed") {
      return apiError("ALREADY_COMPLETED", "Run ini sudah selesai sepenuhnya.", 400);
    }

    if (detail.run.planStatus === "approved") {
      return apiError("ALREADY_APPROVED", "Rencana run ini sudah disetujui.", 409);
    }

    const basePlan =
      (detail.run.planJson as HarnessPlanDTO | null) ??
      buildDefaultPlan(
        await loadHarnessDocuments(),
        detail.run.goal,
        detail.run.randomSeed ?? 42,
      );

    const approvedAt = new Date().toISOString();
    const nextPlan: HarnessPlanDTO = {
      ...basePlan,
      randomSeed: detail.run.randomSeed ?? basePlan.randomSeed ?? 42,
      approvedAt,
    };

    const skippedCount = nextPlan.steps.filter((s) => !s.enabled && !s.required).length;
    const db = getDb();
    await db
      .update(harnessRuns)
      .set({
        status: "paused",
        planStatus: "approved",
        planJson: nextPlan as unknown as Record<string, unknown>,
        error: null,
        updatedAt: new Date(),
      })
      .where(eq(harnessRuns.id, id));

    await emitEvent(id, null, "status", {
      subtype: "plan_approved",
      message: `Rencana disetujui (${nextPlan.steps.length - skippedCount} aktif, ${skippedCount} opsional dilewati, seed=${nextPlan.randomSeed}). Memulai eksekusi Operasi 1.`,
    });
    await syncStateFile(id);

    startRunInBackground(id);

    return NextResponse.json({
      data: {
        id,
        status: "running",
        planStatus: "approved",
        randomSeed: nextPlan.randomSeed,
        approvedAt,
      },
    });
  } catch (error) {
    return apiError(
      "PLAN_APPROVE_ERROR",
      error instanceof Error ? error.message : "Gagal menyetujui rencana.",
      500,
    );
  }
}
