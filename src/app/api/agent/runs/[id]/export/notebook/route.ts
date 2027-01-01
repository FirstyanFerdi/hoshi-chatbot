import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { exportRunNotebook } from "@/server/harness/fase-c";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID run tidak valid.", 400);
  }

  try {
    const out = await exportRunNotebook({ runId: id });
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
      error instanceof Error ? error.message : "Gagal mengekspor notebook .ipynb.";
    return apiError("EXPORT_NOTEBOOK_ERROR", msg, /tidak ditemukan/i.test(msg) ? 404 : 500);
  }
}
