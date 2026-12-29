import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { deleteDocument, getDocumentById } from "@/server/services/documents";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID dokumen tidak valid.", 400);
  }

  try {
    const doc = await getDocumentById(id);
    if (!doc) {
      return apiError("NOT_FOUND", "Dokumen tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: doc });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat detail dokumen.", 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID dokumen tidak valid.", 400);
  }

  try {
    const deleted = await deleteDocument(id);
    if (!deleted) {
      return apiError("NOT_FOUND", "Dokumen tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: { deleted: true } });
  } catch {
    return apiError("DB_ERROR", "Gagal menghapus dokumen.", 500);
  }
}
