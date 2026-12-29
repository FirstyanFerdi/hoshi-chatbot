import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { testDraftProviderSchema } from "@/lib/validators/provider";
import { testDraftProvider } from "@/server/services/providers";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = testDraftProviderSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data pengujian provider tidak valid.",
      400,
    );
  }

  try {
    const result = await testDraftProvider(parsed.data, request.signal);
    return NextResponse.json({ data: result });
  } catch (error) {
    return apiError(
      "TEST_FAILED",
      error instanceof Error ? error.message : "Gagal menguji koneksi provider.",
      500,
    );
  }
}
