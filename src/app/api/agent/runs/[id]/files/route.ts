import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getAgentRunDetail } from "@/server/harness/orchestrator";
import {
  listWorkspaceFiles,
  readWorkspaceFile,
  resolveWorkspacePath,
  WorkspaceError,
} from "@/server/harness/workspace";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".py": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".joblib": "application/octet-stream",
};

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID run tidak valid.", 400);
  }

  const detail = await getAgentRunDetail(id);
  if (!detail) {
    return apiError("NOT_FOUND", "Run Data Agent tidak ditemukan.", 404);
  }

  const relPath = request.nextUrl.searchParams.get("path");
  const isDownload = request.nextUrl.searchParams.get("download") === "1";

  try {
    if (!relPath) {
      const files = await listWorkspaceFiles(detail.run.projectId);
      return NextResponse.json({ data: files });
    }

    const { absPath, relPath: cleanRel } = await resolveWorkspacePath(
      detail.run.projectId,
      relPath,
    );
    const ext = path.extname(cleanRel).toLowerCase();
    const safeName = path.basename(cleanRel).replace(/[^a-zA-Z0-9._-]/g, "_");

    if (isDownload || ext === ".png" || ext === ".jpg" || ext === ".jpeg") {
      const bytes = await readFile(absPath);
      const mime = MIME_BY_EXT[ext] ?? "application/octet-stream";
      const headers: Record<string, string> = {
        "Content-Type": mime,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=60",
      };
      if (isDownload) {
        headers["Content-Disposition"] = `attachment; filename="${safeName}"`;
      }
      return new NextResponse(new Uint8Array(bytes), { status: 200, headers });
    }

    const preview = await readWorkspaceFile(detail.run.projectId, cleanRel);
    return NextResponse.json({ data: preview });
  } catch (error) {
    if (error instanceof WorkspaceError) {
      return apiError(error.code, error.message, error.status);
    }
    return apiError("FILE_ERROR", "Gagal mengakses file workspace.", 404);
  }
}
