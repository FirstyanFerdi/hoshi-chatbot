import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getDeployedModelById } from "@/server/harness/deploy";
import { resolveWorkspacePath } from "@/server/harness/workspace";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID model tidak valid.", 400);
  }

  try {
    const model = await getDeployedModelById(id);
    if (!model) {
      return apiError("NOT_FOUND", "Model tidak ditemukan.", 404);
    }

    const { absPath } = await resolveWorkspacePath(
      model.projectId,
      model.artifactPath,
    );
    const bytes = await readFile(absPath);
    const safeDownloadName = `${model.name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "model"}.joblib`;

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeDownloadName}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return apiError("DOWNLOAD_ERROR", "File artifact model tidak ditemukan.", 404);
  }
}
