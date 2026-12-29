import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import {
  deleteAttachment,
  getAttachmentRecord,
  readAttachmentBuffer,
} from "@/server/services/attachments";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID lampiran tidak valid.", 400);
  }

  try {
    const record = await getAttachmentRecord(id);
    if (!record) {
      return apiError("NOT_FOUND", "Lampiran tidak ditemukan.", 404);
    }
    const bytes = await readAttachmentBuffer(record.path);
    const safeMime =
      record.mime === "image/jpeg" || record.mime === "image/png"
        ? record.mime
        : "application/octet-stream";

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": safeMime,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return apiError("READ_ERROR", "Gagal membaca file lampiran.", 404);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID lampiran tidak valid.", 400);
  }

  try {
    const ok = await deleteAttachment(id);
    if (!ok) {
      return apiError("NOT_FOUND", "Lampiran tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: { id, deleted: true } });
  } catch {
    return apiError("DB_ERROR", "Gagal menghapus lampiran.", 500);
  }
}
