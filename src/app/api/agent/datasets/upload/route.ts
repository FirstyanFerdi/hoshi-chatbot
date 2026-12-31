import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { DEFAULT_MAX_DATASET_BYTES } from "@/lib/dataset-url-guard";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getProjectDetail } from "@/server/services/projects";
import {
  listRawDatasetSources,
  saveRawDataset,
  WorkspaceError,
} from "@/server/harness/workspace";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const projectId = request.nextUrl.searchParams.get("projectId") ?? "";
  if (!uuidParamSchema.safeParse(projectId).success) {
    return apiError("INVALID_ID", "Parameter projectId tidak valid.", 400);
  }

  try {
    const data = await listRawDatasetSources(projectId);
    return NextResponse.json({ data });
  } catch (error) {
    if (error instanceof WorkspaceError) {
      return apiError(error.code, error.message, error.status);
    }
    return apiError("WORKSPACE_ERROR", "Gagal memuat daftar dataset workspace.", 500);
  }
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError("INVALID_FORM", "Body unggahan harus berupa multipart/form-data.", 400);
  }

  const projectId = String(formData.get("projectId") ?? "").trim();
  if (!uuidParamSchema.safeParse(projectId).success) {
    return apiError("INVALID_PROJECT_ID", "Pilih project yang valid terlebih dahulu.", 400);
  }

  const project = await getProjectDetail(projectId);
  if (!project) {
    return apiError("NOT_FOUND", "Project tidak ditemukan.", 404);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return apiError("MISSING_FILE", "Pilih file CSV, XLSX, atau JSON terlebih dahulu.", 400);
  }

  if (file.size > DEFAULT_MAX_DATASET_BYTES) {
    return apiError(
      "FILE_TOO_LARGE",
      "Ukuran dataset melebihi batas maksimal 50 MB.",
      413,
    );
  }

  const source = String(formData.get("source") ?? "unggah lokal pengguna").trim();
  const license = String(formData.get("license") ?? "tidak ditentukan").trim();

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const entry = await saveRawDataset({
      projectId,
      filename: file.name || "dataset.csv",
      buffer,
      source,
      license,
    });
    return NextResponse.json({ data: entry }, { status: 201 });
  } catch (error) {
    if (error instanceof WorkspaceError) {
      return apiError(error.code, error.message, error.status);
    }
    return apiError("UPLOAD_ERROR", "Gagal menyimpan dataset ke workspace.", 500);
  }
}
