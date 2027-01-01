import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { createComparisonSchema } from "@/lib/validators/agent";
import { createLlmComparison, listComparisons } from "@/server/harness/fase-c";
import { getProjectDetail } from "@/server/services/projects";
import { getProviderRuntimeConfig } from "@/server/services/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await listComparisons();
    return NextResponse.json({ data });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat daftar perbandingan LLM.", 500);
  }
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = createComparisonSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data perbandingan LLM tidak valid.",
      400,
    );
  }

  const input = parsed.data;
  const [srcProject, provA, provB] = await Promise.all([
    getProjectDetail(input.sourceProjectId),
    getProviderRuntimeConfig(input.providerAId),
    getProviderRuntimeConfig(input.providerBId),
  ]);

  if (!srcProject) {
    return apiError("NOT_FOUND", "Project sumber dataset tidak ditemukan.", 404);
  }
  if (!provA || !provB) {
    return apiError("NOT_FOUND", "Salah satu provider LLM tidak ditemukan.", 404);
  }
  if (provA.supportsTools === false || provB.supportsTools === false) {
    return apiError(
      "TOOLS_NOT_SUPPORTED",
      "Kedua model perbandingan harus mendukung tool calling.",
      400,
    );
  }

  try {
    const created = await createLlmComparison(input);
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (error) {
    return apiError(
      "COMPARE_CREATE_ERROR",
      error instanceof Error ? error.message : "Gagal membuat perbandingan LLM.",
      500,
    );
  }
}
