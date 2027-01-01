import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { deleteComparison, getComparisonDetail } from "@/server/harness/fase-c";
import { stopAgentRun } from "@/server/harness/orchestrator";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID perbandingan tidak valid.", 400);
  }

  try {
    const detail = await getComparisonDetail(id);
    if (!detail) {
      return apiError("NOT_FOUND", "Perbandingan LLM tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: detail });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat detail perbandingan LLM.", 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID perbandingan tidak valid.", 400);
  }

  try {
    const existing = await getComparisonDetail(id);
    if (!existing) {
      return apiError("NOT_FOUND", "Perbandingan LLM tidak ditemukan.", 404);
    }
    if (existing.runAId) await stopAgentRun(existing.runAId).catch(() => undefined);
    if (existing.runBId) await stopAgentRun(existing.runBId).catch(() => undefined);
    await deleteComparison(id);
    return NextResponse.json({ data: { id, deleted: true } });
  } catch {
    return apiError("DB_ERROR", "Gagal menghapus perbandingan LLM.", 500);
  }
}
