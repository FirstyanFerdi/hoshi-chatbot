import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { updateSkillSchema } from "@/lib/validators/skill";
import {
  deleteSkill,
  getSkillById,
  updateSkill,
} from "@/server/services/skills";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID skill tidak valid.", 400);
  }

  try {
    const data = await getSkillById(id);
    if (!data) {
      return apiError("NOT_FOUND", "Skill tidak ditemukan.", 404);
    }
    return NextResponse.json({ data });
  } catch {
    return apiError("DB_ERROR", "Gagal membaca detail skill.", 500);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID skill tidak valid.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = updateSkillSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Perubahan skill tidak valid.",
      400,
    );
  }

  try {
    const updated = await updateSkill(id, parsed.data);
    if (!updated) {
      return apiError("NOT_FOUND", "Skill tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: updated });
  } catch (error) {
    const pgCode =
      (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === "23505") {
      return apiError(
        "DUPLICATE_SKILL",
        "Nama skill sudah digunakan. Gunakan nama yang berbeda.",
        409,
      );
    }
    return apiError("DB_ERROR", "Gagal memperbarui skill.", 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID skill tidak valid.", 400);
  }

  try {
    const result = await deleteSkill(id);
    if (result.builtInBlocked) {
      return apiError(
        "BUILTIN_PROTECTED",
        "Skill bawaan tidak dapat dihapus. Anda dapat menonaktifkannya.",
        400,
      );
    }
    if (!result.deleted) {
      return apiError("NOT_FOUND", "Skill tidak ditemukan.", 404);
    }
    return NextResponse.json({ data: { id, deleted: true } });
  } catch {
    return apiError("DB_ERROR", "Gagal menghapus skill.", 500);
  }
}
