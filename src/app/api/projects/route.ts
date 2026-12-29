import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { createProjectSchema } from "@/lib/validators/project";
import { createProject, listProjects } from "@/server/services/projects";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await listProjects();
    return NextResponse.json({ data });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat daftar project.", 500);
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

  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data project tidak valid.",
      400,
    );
  }

  try {
    const project = await createProject(parsed.data);
    return NextResponse.json({ data: project }, { status: 201 });
  } catch {
    return apiError("DB_ERROR", "Gagal membuat project baru.", 500);
  }
}
