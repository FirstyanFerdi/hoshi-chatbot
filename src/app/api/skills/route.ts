import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { createSkillSchema } from "@/lib/validators/skill";
import { createSkill, listAllSkills } from "@/server/services/skills";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await listAllSkills();
    return NextResponse.json({ data });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat daftar skill.", 500);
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

  const parsed = createSkillSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data skill tidak valid.",
      400,
    );
  }

  try {
    const data = await createSkill(parsed.data);
    return NextResponse.json({ data }, { status: 201 });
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
    return apiError("DB_ERROR", "Gagal menyimpan skill baru.", 500);
  }
}
