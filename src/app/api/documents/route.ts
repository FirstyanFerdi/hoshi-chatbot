import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import {
  DocumentValidationError,
  MAX_DOCUMENT_BYTES,
} from "@/server/rag/storage";
import { ingestDocument, listDocuments } from "@/server/services/documents";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const projectId = request.nextUrl.searchParams.get("projectId");
  const conversationId = request.nextUrl.searchParams.get("conversationId");

  if (projectId && !uuidParamSchema.safeParse(projectId).success) {
    return apiError("INVALID_ID", "ID project tidak valid.", 400);
  }
  if (conversationId && !uuidParamSchema.safeParse(conversationId).success) {
    return apiError("INVALID_ID", "ID percakapan tidak valid.", 400);
  }

  try {
    const data = await listDocuments({ projectId, conversationId });
    return NextResponse.json({ data });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat daftar dokumen.", 500);
  }
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError(
      "INVALID_FORM",
      "Permintaan unggah harus berformat multipart/form-data.",
      400,
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return apiError("MISSING_FILE", "Pilih file dokumen terlebih dahulu.", 400);
  }

  if (file.size > MAX_DOCUMENT_BYTES) {
    return apiError(
      "FILE_TOO_LARGE",
      "Ukuran file melebihi batas maksimal 20 MB.",
      413,
    );
  }

  const projectIdRaw = formData.get("projectId");
  const conversationIdRaw = formData.get("conversationId");

  const projectId =
    typeof projectIdRaw === "string" && projectIdRaw.trim()
      ? projectIdRaw.trim()
      : null;
  const conversationId =
    typeof conversationIdRaw === "string" && conversationIdRaw.trim()
      ? conversationIdRaw.trim()
      : null;

  if (projectId && !uuidParamSchema.safeParse(projectId).success) {
    return apiError("INVALID_ID", "ID project tidak valid.", 400);
  }
  if (conversationId && !uuidParamSchema.safeParse(conversationId).success) {
    return apiError("INVALID_ID", "ID percakapan tidak valid.", 400);
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const doc = await ingestDocument({
      filename: file.name,
      buffer,
      projectId,
      conversationId,
    });
    const status = doc.status === "failed" ? 422 : 201;
    return NextResponse.json({ data: doc }, { status });
  } catch (error) {
    if (error instanceof DocumentValidationError) {
      return apiError(error.code, error.message, error.status);
    }
    return apiError(
      "UPLOAD_ERROR",
      error instanceof Error
        ? error.message
        : "Gagal mengunggah atau memproses dokumen.",
      500,
    );
  }
}
