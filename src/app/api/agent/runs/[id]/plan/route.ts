import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import type { HarnessPlanDTO } from "@/lib/agent-types";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { updateAgentPlanSchema } from "@/lib/validators/agent";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getDb } from "@/server/db/client";
import { harnessRuns } from "@/server/db/schema";
import { applyPlanEdits, buildDefaultPlan } from "@/server/harness/intelligence";
import { loadHarnessDocuments } from "@/server/harness/loader";
import { getAgentRunDetail, syncStateFile } from "@/server/harness/orchestrator";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID run tidak valid.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = updateAgentPlanSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Perubahan rencana tidak valid.",
      400,
    );
  }

  try {
    const detail = await getAgentRunDetail(id);
    if (!detail) {
      return apiError("NOT_FOUND", "Run Data Agent tidak ditemukan.", 404);
    }

    const editable =
      detail.run.planStatus === "pending_approval" ||
      detail.run.status === "paused" ||
      detail.run.status === "stopped";
    if (!editable) {
      return apiError(
        "PLAN_LOCKED",
        "Rencana tidak dapat diubah saat run sedang berjalan atau sudah selesai.",
        409,
      );
    }

    const basePlan =
      (detail.run.planJson as HarnessPlanDTO | null) ??
      buildDefaultPlan(
        await loadHarnessDocuments(),
        detail.run.goal,
        detail.run.randomSeed ?? 42,
      );

    const nextPlan = applyPlanEdits(basePlan, parsed.data);
    const nextSeed = nextPlan.randomSeed;

    const db = getDb();
    await db
      .update(harnessRuns)
      .set({
        randomSeed: nextSeed,
        planJson: nextPlan as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(harnessRuns.id, id));

    await syncStateFile(id);

    return NextResponse.json({
      data: {
        id,
        randomSeed: nextSeed,
        planStatus: detail.run.planStatus,
        planJson: nextPlan,
      },
    });
  } catch (error) {
    return apiError(
      "PLAN_UPDATE_ERROR",
      error instanceof Error ? error.message : "Gagal menyimpan perubahan rencana.",
      500,
    );
  }
}
