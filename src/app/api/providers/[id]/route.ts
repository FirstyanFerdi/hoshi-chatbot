import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { updateProviderSchema, uuidParamSchema } from "@/lib/validators/provider";
import {
  deleteProvider,
  getProviderById,
  updateProvider,
} from "@/server/services/providers";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID provider tidak valid.", 400);
  }

  try {
    const provider = await getProviderById(id);
    if (!provider) {
      return apiError("NOT_FOUND", "Provider tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: provider });
  } catch {
    return apiError("DB_ERROR", "Gagal mengambil data provider.", 500);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID provider tidak valid.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = updateProviderSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Perubahan provider tidak valid.",
      400,
    );
  }

  try {
    const updated = await updateProvider(id, parsed.data);
    if (!updated) {
      return apiError("NOT_FOUND", "Provider tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: updated });
  } catch {
    return apiError("DB_ERROR", "Gagal memperbarui provider.", 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID provider tidak valid.", 400);
  }

  try {
    const deleted = await deleteProvider(id);
    if (!deleted) {
      return apiError("NOT_FOUND", "Provider tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: { deleted: true } });
  } catch {
    return apiError("DB_ERROR", "Gagal menghapus provider.", 500);
  }
}
