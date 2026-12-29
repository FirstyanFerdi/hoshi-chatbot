import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { createProviderSchema } from "@/lib/validators/provider";
import { createProvider, listProviders } from "@/server/services/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await listProviders();
    return NextResponse.json({ data });
  } catch {
    return apiError(
      "DB_ERROR",
      "Gagal memuat daftar provider dari database.",
      500,
    );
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

  const parsed = createProviderSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data provider tidak valid.",
      400,
    );
  }

  try {
    const provider = await createProvider(parsed.data);
    return NextResponse.json({ data: provider }, { status: 201 });
  } catch {
    return apiError(
      "DB_ERROR",
      "Gagal menyimpan provider baru ke database.",
      500,
    );
  }
}
