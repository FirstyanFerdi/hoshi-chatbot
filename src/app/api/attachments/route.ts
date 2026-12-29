import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { DocumentValidationError } from "@/server/rag/storage";
import { createImageAttachment, MAX_IMAGE_BYTES } from "@/server/services/attachments";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError("INVALID_FORM", "Body unggahan harus berupa multipart/form-data.", 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return apiError("MISSING_FILE", "Pilih file gambar JPG atau PNG terlebih dahulu.", 400);
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return apiError("FILE_TOO_LARGE", "Ukuran gambar melebihi batas maksimal 5 MB.", 413);
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const created = await createImageAttachment({
      filename: file.name || "gambar.png",
      buffer,
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (error) {
    if (error instanceof DocumentValidationError) {
      return apiError(error.code, error.message, error.status);
    }
    return apiError("UPLOAD_ERROR", "Gagal mengunggah lampiran gambar.", 500);
  }
}
