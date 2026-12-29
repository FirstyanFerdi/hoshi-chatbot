import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { LLMProviderError } from "@/server/llm/errors";
import { listProviderModels } from "@/server/services/providers";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID provider tidak valid.", 400);
  }

  try {
    const models = await listProviderModels(id, request.signal);
    if (models === null) {
      return apiError("NOT_FOUND", "Provider tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: { models } });
  } catch (error) {
    if (error instanceof LLMProviderError) {
      const status = error.code === "AUTH_ERROR" ? 401 : error.code === "RATE_LIMIT" ? 429 : 502;
      return apiError(error.code, error.message, status);
    }
    return apiError(
      "MODELS_ERROR",
      error instanceof Error
        ? error.message
        : "Gagal mengambil daftar model dari provider.",
      502,
    );
  }
}
