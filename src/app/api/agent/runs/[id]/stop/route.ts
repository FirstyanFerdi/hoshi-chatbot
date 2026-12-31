import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { stopAgentRun } from "@/server/harness/orchestrator";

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
    const ok = await stopAgentRun(id);
    if (!ok) {
      return apiError("NOT_FOUND", "Run Data Agent tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: { id, status: "stopped" } });
  } catch {
    return apiError("STOP_ERROR", "Gagal menghentikan run Data Agent.", 500);
  }
}
