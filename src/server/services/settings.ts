import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { settings } from "@/server/db/schema";

export interface ProfileSettings {
  displayName: string;
  systemPrompt: string;
  temperature: number;
  maxTokens: number;
}

export interface UsageLimitsSettings {
  monthlyTokenLimit: number;
  dailyTokenLimit: number;
}

export const DEFAULT_PROFILE_SETTINGS: ProfileSettings = {
  displayName: "Mahasiswa",
  systemPrompt:
    "Kamu adalah HOSHI, asisten AI lokal yang membantu tugas akademik dan teknis secara jujur, terstruktur, dan ringkas dalam Bahasa Indonesia.",
  temperature: 0.7,
  maxTokens: 2048,
};

export const DEFAULT_USAGE_LIMITS: UsageLimitsSettings = {
  monthlyTokenLimit: 1_000_000,
  dailyTokenLimit: 100_000,
};

export async function getSettingValue<T extends Record<string, unknown>>(
  key: string,
): Promise<Partial<T> | null> {
  const db = getDb();
  const rows = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key))
    .limit(1);
  return (rows[0]?.value as Partial<T> | undefined) ?? null;
}

export async function setSettingValue(
  key: string,
  value: Record<string, unknown>,
): Promise<void> {
  const db = getDb();
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({
      target: settings.key,
      set: {
        value,
        updatedAt: new Date(),
      },
    });
}

export async function getProfileSettings(): Promise<ProfileSettings> {
  const raw = await getSettingValue<ProfileSettings & Record<string, unknown>>("profile");
  return {
    displayName:
      typeof raw?.displayName === "string" && raw.displayName.trim()
        ? raw.displayName.trim()
        : DEFAULT_PROFILE_SETTINGS.displayName,
    systemPrompt:
      typeof raw?.systemPrompt === "string" && raw.systemPrompt.trim()
        ? raw.systemPrompt
        : DEFAULT_PROFILE_SETTINGS.systemPrompt,
    temperature:
      typeof raw?.temperature === "number" && Number.isFinite(raw.temperature)
        ? Math.max(0, Math.min(2, raw.temperature))
        : DEFAULT_PROFILE_SETTINGS.temperature,
    maxTokens:
      typeof raw?.maxTokens === "number" && Number.isFinite(raw.maxTokens)
        ? Math.max(128, Math.min(16_384, Math.floor(raw.maxTokens)))
        : DEFAULT_PROFILE_SETTINGS.maxTokens,
  };
}

export async function getUsageLimitsSettings(): Promise<UsageLimitsSettings> {
  const raw = await getSettingValue<UsageLimitsSettings & Record<string, unknown>>("usage_limits");
  return {
    monthlyTokenLimit:
      typeof raw?.monthlyTokenLimit === "number" && raw.monthlyTokenLimit > 0
        ? Math.floor(raw.monthlyTokenLimit)
        : DEFAULT_USAGE_LIMITS.monthlyTokenLimit,
    dailyTokenLimit:
      typeof raw?.dailyTokenLimit === "number" && raw.dailyTokenLimit > 0
        ? Math.floor(raw.dailyTokenLimit)
        : DEFAULT_USAGE_LIMITS.dailyTokenLimit,
  };
}
