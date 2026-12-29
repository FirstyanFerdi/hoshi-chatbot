import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { updateConversationSchema } from "@/lib/validators/chat";
import { uuidParamSchema } from "@/lib/validators/provider";
import {
  deleteConversation,
  getConversationWithMessages,
  updateConversation,
} from "@/server/services/conversations";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID percakapan tidak valid.", 400);
  }

  try {
    const conv = await getConversationWithMessages(id);
    if (!conv) {
      return apiError("NOT_FOUND", "Percakapan tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: conv });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat isi percakapan.", 500);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID percakapan tidak valid.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = updateConversationSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Perubahan percakapan tidak valid.",
      400,
    );
  }

  try {
    const updated = await updateConversation(id, parsed.data);
    if (!updated) {
      return apiError("NOT_FOUND", "Percakapan tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: updated });
  } catch {
    return apiError("DB_ERROR", "Gagal memperbarui percakapan.", 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID percakapan tidak valid.", 400);
  }

  try {
    const deleted = await deleteConversation(id);
    if (!deleted) {
      return apiError("NOT_FOUND", "Percakapan tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: { deleted: true } });
  } catch {
    return apiError("DB_ERROR", "Gagal menghapus percakapan.", 500);
  }
}
