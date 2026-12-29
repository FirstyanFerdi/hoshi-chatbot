import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { testSavedProvider } from "@/server/services/providers";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID provider tidak valid.", 400);
  }

  try {
    const result = await testSavedProvider(id, request.signal);
    if (!result) {
      return apiError("NOT_FOUND", "Provider tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: result });
  } catch (error) {
    return apiError(
      "TEST_FAILED",
      error instanceof Error ? error.message : "Gagal menguji koneksi provider.",
      500,
    );
  }
}
