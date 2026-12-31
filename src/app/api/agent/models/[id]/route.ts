import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import {
  getDeployedModelById,
  toPublicModelDTO,
} from "@/server/harness/deploy";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID model tidak valid.", 400);
  }

  try {
    const model = await getDeployedModelById(id);
    if (!model) {
      return apiError("NOT_FOUND", "Model tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: toPublicModelDTO(model) });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat metadata model.", 500);
  }
}
