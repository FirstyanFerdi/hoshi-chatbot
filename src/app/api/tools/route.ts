import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import {
  getToolByName,
  getToolsConfig,
  listToolStatuses,
} from "@/server/agent/registry";
import { setSettingValue } from "@/server/services/settings";

export const dynamic = "force-dynamic";

const patchToolsSchema = z.object({
  tools: z.record(z.string(), z.boolean()).refine((obj) => Object.keys(obj).length > 0, {
    error: "Daftar perubahan tool tidak boleh kosong.",
  }),
});

export async function GET() {
  try {
    const data = await listToolStatuses();
    return NextResponse.json({ data });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat daftar tool.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = patchToolsSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Perubahan tool tidak valid.",
      400,
    );
  }

  for (const name of Object.keys(parsed.data.tools)) {
    if (!getToolByName(name)) {
      return apiError("UNKNOWN_TOOL", `Tool "${name}" tidak dikenal.`, 400);
    }
  }

  try {
    const current = await getToolsConfig();
    const merged: Record<string, boolean> = { ...current, ...parsed.data.tools };
    await setSettingValue("tools", merged);
    const data = await listToolStatuses();
    return NextResponse.json({ data });
  } catch {
    return apiError("DB_ERROR", "Gagal menyimpan konfigurasi tool.", 500);
  }
}
