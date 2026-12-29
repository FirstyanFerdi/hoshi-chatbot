import { NextRequest } from "next/server";
import { apiError } from "@/lib/api-response";
import {
  formatConversationToMarkdown,
  sanitizeExportFilename,
} from "@/lib/export-markdown";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getConversationWithMessages } from "@/server/services/conversations";
import { getProjectDetail } from "@/server/services/projects";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID percakapan tidak valid.", 400);
  }

  const format = (request.nextUrl.searchParams.get("format") ?? "md").toLowerCase();
  if (format !== "md" && format !== "markdown") {
    return apiError(
      "UNSUPPORTED_FORMAT",
      "Format ekspor yang didukung saat ini adalah md (atau gunakan halaman cetak PDF).",
      400,
    );
  }

  try {
    const conversation = await getConversationWithMessages(id);
    if (!conversation) {
      return apiError("NOT_FOUND", "Percakapan tidak ditemukan.", 404);
    }

    let projectName: string | null = null;
    if (conversation.projectId) {
      const project = await getProjectDetail(conversation.projectId);
      projectName = project?.name ?? null;
    }

    const markdown = formatConversationToMarkdown(conversation, { projectName });
    const filename = sanitizeExportFilename(conversation.title, "md");

    return new Response(markdown, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return apiError("DB_ERROR", "Gagal mengekspor percakapan.", 500);
  }
}
