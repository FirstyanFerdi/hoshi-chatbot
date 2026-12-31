import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { approveAgentActionSchema } from "@/lib/validators/agent";
import { uuidParamSchema } from "@/lib/validators/provider";
import { decideApprovalAndResume } from "@/server/harness/orchestrator";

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = approveAgentActionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Keputusan persetujuan tidak valid.",
      400,
    );
  }

  try {
    const updated = await decideApprovalAndResume({
      runId: id,
      approvalId: parsed.data.approvalId,
      decision: parsed.data.decision,
      note: parsed.data.note,
      autoResume: true,
    });
    return NextResponse.json({
      data: {
        id: updated!.id,
        status: updated!.status,
        decisionNote: updated!.decisionNote,
        decidedAt: updated!.decidedAt?.toISOString() ?? null,
      },
    });
  } catch (error) {
    return apiError(
      "APPROVAL_ERROR",
      error instanceof Error ? error.message : "Gagal memproses persetujuan.",
      400,
    );
  }
}
