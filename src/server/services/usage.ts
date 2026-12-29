import { gte, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { usageLogs } from "@/server/db/schema";
import { getUsageLimitsSettings } from "./settings";

export interface LogUsageInput {
  messageId: string | null;
  providerId: string | null;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export interface UsageSummary {
  monthTokens: number;
  monthlyTokenLimit: number;
  percent: number;
  todayTokens: number;
  dailyTokenLimit: number;
}

export async function logUsage(input: LogUsageInput): Promise<void> {
  const db = getDb();
  await db.insert(usageLogs).values({
    messageId: input.messageId,
    providerId: input.providerId,
    model: input.model,
    inputTokens: Math.max(0, Math.floor(input.inputTokens)),
    outputTokens: Math.max(0, Math.floor(input.outputTokens)),
    latencyMs: Math.max(0, Math.floor(input.latencyMs)),
  });
}

export async function getUsageSummary(): Promise<UsageSummary> {
  const db = getDb();
  const limits = await getUsageLimitsSettings();

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const [monthRow] = await db
    .select({
      total: sql<string>`COALESCE(SUM(${usageLogs.inputTokens} + ${usageLogs.outputTokens}), 0)`,
    })
    .from(usageLogs)
    .where(gte(usageLogs.createdAt, startOfMonth));

  const [dayRow] = await db
    .select({
      total: sql<string>`COALESCE(SUM(${usageLogs.inputTokens} + ${usageLogs.outputTokens}), 0)`,
    })
    .from(usageLogs)
    .where(gte(usageLogs.createdAt, startOfDay));

  const monthTokens = Number(monthRow?.total ?? 0);
  const todayTokens = Number(dayRow?.total ?? 0);
  const percent =
    limits.monthlyTokenLimit > 0
      ? Math.min(100, Math.round((monthTokens / limits.monthlyTokenLimit) * 100))
      : 0;

  return {
    monthTokens,
    monthlyTokenLimit: limits.monthlyTokenLimit,
    percent,
    todayTokens,
    dailyTokenLimit: limits.dailyTokenLimit,
  };
}
