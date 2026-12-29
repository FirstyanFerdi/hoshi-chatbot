import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { updateProjectSchema } from "@/lib/validators/project";
import { uuidParamSchema } from "@/lib/validators/provider";
import {
  deleteProject,
  getProjectDetail,
  updateProject,
} from "@/server/services/projects";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID project tidak valid.", 400);
  }

  try {
    const project = await getProjectDetail(id);
    if (!project) {
      return apiError("NOT_FOUND", "Project tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: project });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat detail project.", 500);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID project tidak valid.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = updateProjectSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Perubahan project tidak valid.",
      400,
    );
  }

  try {
    const updated = await updateProject(id, parsed.data);
    if (!updated) {
      return apiError("NOT_FOUND", "Project tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: updated });
  } catch {
    return apiError("DB_ERROR", "Gagal memperbarui project.", 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID project tidak valid.", 400);
  }

  try {
    const deleted = await deleteProject(id);
    if (!deleted) {
      return apiError("NOT_FOUND", "Project tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: { deleted: true } });
  } catch {
    return apiError("DB_ERROR", "Gagal menghapus project.", 500);
  }
}
