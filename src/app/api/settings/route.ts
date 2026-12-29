import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { patchSettingsSchema } from "@/lib/validators/settings";
import { getToolByName, getToolsConfig } from "@/server/agent/registry";
import {
  getProfileSettings,
  getUsageLimitsSettings,
  setSettingValue,
} from "@/server/services/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [profile, usageLimits, tools] = await Promise.all([
      getProfileSettings(),
      getUsageLimitsSettings(),
      getToolsConfig(),
    ]);
    return NextResponse.json({ data: { profile, usageLimits, tools } });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat pengaturan aplikasi.", 500);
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

  const parsed = patchSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Perubahan pengaturan tidak valid.",
      400,
    );
  }

  if (parsed.data.tools) {
    for (const name of Object.keys(parsed.data.tools)) {
      if (!getToolByName(name)) {
        return apiError("UNKNOWN_TOOL", `Tool "${name}" tidak dikenal.`, 400);
      }
    }
  }

  try {
    if (parsed.data.profile) {
      const current = await getProfileSettings();
      await setSettingValue("profile", {
        ...current,
        ...parsed.data.profile,
      });
    }

    if (parsed.data.usageLimits) {
      const current = await getUsageLimitsSettings();
      const merged = {
        ...current,
        ...parsed.data.usageLimits,
      };
      if (merged.monthlyTokenLimit < merged.dailyTokenLimit) {
        return apiError(
          "INVALID_LIMITS",
          "Batas token bulanan harus lebih besar atau sama dengan batas harian.",
          400,
        );
      }
      await setSettingValue("usage_limits", merged);
    }

    if (parsed.data.tools) {
      const current = await getToolsConfig();
      await setSettingValue("tools", {
        ...current,
        ...parsed.data.tools,
      });
    }

    const [profile, usageLimits, tools] = await Promise.all([
      getProfileSettings(),
      getUsageLimitsSettings(),
      getToolsConfig(),
    ]);
    return NextResponse.json({ data: { profile, usageLimits, tools } });
  } catch {
    return apiError("DB_ERROR", "Gagal menyimpan pengaturan aplikasi.", 500);
  }
}
