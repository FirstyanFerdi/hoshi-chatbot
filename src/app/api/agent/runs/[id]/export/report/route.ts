import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { exportReportSchema } from "@/lib/validators/agent";
import { uuidParamSchema } from "@/lib/validators/provider";
import { exportRunReport } from "@/server/harness/fase-c";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID run tidak valid.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = exportReportSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("VALIDATION_ERROR", "Format laporan harus 'pdf' atau 'docx'.", 400);
  }

  try {
    const out = await exportRunReport({
      runId: id,
      format: parsed.data.format,
    });
    return new NextResponse(new Uint8Array(out.buffer), {
      status: 200,
      headers: {
        "Content-Type": out.contentType,
        "Content-Disposition": `attachment; filename="${out.filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Gagal mengekspor laporan otomatis.";
    return apiError("EXPORT_REPORT_ERROR", msg, /tidak ditemukan/i.test(msg) ? 404 : 500);
  }
}
