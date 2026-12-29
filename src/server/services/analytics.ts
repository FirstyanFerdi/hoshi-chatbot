import { desc, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import {
  conversations,
  documents,
  messages,
  projects,
  providers,
  traces,
  usageLogs,
} from "@/server/db/schema";
import { getUsageLimitsSettings } from "./settings";

export interface ModelUsageRow {
  model: string;
  providerName: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  avgLatencyMs: number;
}

export interface DailyUsagePoint {
  date: string;
  label: string;
  tokens: number;
  calls: number;
}

export interface ToolUsageRow {
  name: string;
  calls: number;
  errors: number;
  avgDurationMs: number;
}

export interface AnalyticsSummary {
  totals: {
    conversations: number;
    messages: number;
    projects: number;
    documents: number;
    readyDocuments: number;
    totalTokensAllTime: number;
    totalCallsAllTime: number;
  };
  usage: {
    todayTokens: number;
    dailyTokenLimit: number;
    dailyPercent: number;
    monthTokens: number;
    monthlyTokenLimit: number;
    monthlyPercent: number;
    dailyWarning: boolean;
    monthlyWarning: boolean;
    limitExceeded: boolean;
  };
  tokensByModel: ModelUsageRow[];
  dailyTrend: DailyUsagePoint[];
  toolUsage: ToolUsageRow[];
  recentConversations: Array<{
    id: string;
    title: string;
    mode: string;
    model: string | null;
    updatedAt: string;
  }>;
}

export async function getAnalyticsSummary(): Promise<AnalyticsSummary> {
  const db = getDb();
  const limits = await getUsageLimitsSettings();

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOf14Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13);

  const [
    convCountRow,
    msgCountRow,
    projCountRow,
    docCountRow,
    readyDocCountRow,
    allTimeUsageRow,
    monthUsageRow,
    dayUsageRow,
    byModelRows,
    dailyRows,
    toolRows,
    recentConvs,
  ] = await Promise.all([
    db.select({ count: sql<string>`count(*)` }).from(conversations),
    db.select({ count: sql<string>`count(*)` }).from(messages),
    db.select({ count: sql<string>`count(*)` }).from(projects),
    db.select({ count: sql<string>`count(*)` }).from(documents),
    db
      .select({ count: sql<string>`count(*)` })
      .from(documents)
      .where(eq(documents.status, "ready")),
    db
      .select({
        tokens: sql<string>`COALESCE(SUM(${usageLogs.inputTokens} + ${usageLogs.outputTokens}), 0)`,
        calls: sql<string>`count(*)`,
      })
      .from(usageLogs),
    db
      .select({
        tokens: sql<string>`COALESCE(SUM(${usageLogs.inputTokens} + ${usageLogs.outputTokens}), 0)`,
      })
      .from(usageLogs)
      .where(gte(usageLogs.createdAt, startOfMonth)),
    db
      .select({
        tokens: sql<string>`COALESCE(SUM(${usageLogs.inputTokens} + ${usageLogs.outputTokens}), 0)`,
      })
      .from(usageLogs)
      .where(gte(usageLogs.createdAt, startOfDay)),
    db
      .select({
        model: usageLogs.model,
        providerName: sql<string>`COALESCE(${providers.name}, 'Provider dihapus')`,
        calls: sql<string>`count(*)`,
        inputTokens: sql<string>`COALESCE(SUM(${usageLogs.inputTokens}), 0)`,
        outputTokens: sql<string>`COALESCE(SUM(${usageLogs.outputTokens}), 0)`,
        avgLatencyMs: sql<string>`COALESCE(AVG(${usageLogs.latencyMs}), 0)`,
      })
      .from(usageLogs)
      .leftJoin(providers, eq(usageLogs.providerId, providers.id))
      .groupBy(usageLogs.model, providers.name)
      .orderBy(
        desc(sql`COALESCE(SUM(${usageLogs.inputTokens} + ${usageLogs.outputTokens}), 0)`),
      ),
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${usageLogs.createdAt}), 'YYYY-MM-DD')`,
        tokens: sql<string>`COALESCE(SUM(${usageLogs.inputTokens} + ${usageLogs.outputTokens}), 0)`,
        calls: sql<string>`count(*)`,
      })
      .from(usageLogs)
      .where(gte(usageLogs.createdAt, startOf14Days))
      .groupBy(sql`date_trunc('day', ${usageLogs.createdAt})`)
      .orderBy(sql`date_trunc('day', ${usageLogs.createdAt})`),
    db
      .select({
        name: traces.name,
        calls: sql<string>`count(*)`,
        errors: sql<string>`count(*) FILTER (WHERE ${traces.kind} = 'error')`,
        avgDurationMs: sql<string>`COALESCE(AVG(${traces.durationMs}), 0)`,
      })
      .from(traces)
      .where(inArray(traces.kind, ["tool_result", "retrieval", "error"]))
      .groupBy(traces.name)
      .orderBy(desc(sql`count(*)`)),
    db
      .select({
        id: conversations.id,
        title: conversations.title,
        mode: conversations.mode,
        model: conversations.model,
        updatedAt: conversations.updatedAt,
      })
      .from(conversations)
      .orderBy(desc(conversations.updatedAt))
      .limit(5),
  ]);

  const monthTokens = Number(monthUsageRow[0]?.tokens ?? 0);
  const todayTokens = Number(dayUsageRow[0]?.tokens ?? 0);
  const dailyPercent =
    limits.dailyTokenLimit > 0
      ? Math.min(100, Math.round((todayTokens / limits.dailyTokenLimit) * 100))
      : 0;
  const monthlyPercent =
    limits.monthlyTokenLimit > 0
      ? Math.min(100, Math.round((monthTokens / limits.monthlyTokenLimit) * 100))
      : 0;

  // Isi seluruh 14 hari termasuk hari bernilai 0 agar grafik tidak bolong.
  const dailyMap = new Map<string, { tokens: number; calls: number }>();
  for (const row of dailyRows) {
    dailyMap.set(row.day, {
      tokens: Number(row.tokens),
      calls: Number(row.calls),
    });
  }

  const dailyTrend: DailyUsagePoint[] = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(startOf14Days.getFullYear(), startOf14Days.getMonth(), startOf14Days.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const key = `${yyyy}-${mm}-${dd}`;
    const found = dailyMap.get(key);
    dailyTrend.push({
      date: key,
      label: `${dd}/${mm}`,
      tokens: found?.tokens ?? 0,
      calls: found?.calls ?? 0,
    });
  }

  return {
    totals: {
      conversations: Number(convCountRow[0]?.count ?? 0),
      messages: Number(msgCountRow[0]?.count ?? 0),
      projects: Number(projCountRow[0]?.count ?? 0),
      documents: Number(docCountRow[0]?.count ?? 0),
      readyDocuments: Number(readyDocCountRow[0]?.count ?? 0),
      totalTokensAllTime: Number(allTimeUsageRow[0]?.tokens ?? 0),
      totalCallsAllTime: Number(allTimeUsageRow[0]?.calls ?? 0),
    },
    usage: {
      todayTokens,
      dailyTokenLimit: limits.dailyTokenLimit,
      dailyPercent,
      monthTokens,
      monthlyTokenLimit: limits.monthlyTokenLimit,
      monthlyPercent,
      dailyWarning: todayTokens >= limits.dailyTokenLimit * 0.8,
      monthlyWarning: monthTokens >= limits.monthlyTokenLimit * 0.8,
      limitExceeded:
        todayTokens >= limits.dailyTokenLimit ||
        monthTokens >= limits.monthlyTokenLimit,
    },
    tokensByModel: byModelRows.map((row) => ({
      model: row.model,
      providerName: row.providerName,
      calls: Number(row.calls),
      inputTokens: Number(row.inputTokens),
      outputTokens: Number(row.outputTokens),
      totalTokens: Number(row.inputTokens) + Number(row.outputTokens),
      avgLatencyMs: Math.round(Number(row.avgLatencyMs)),
    })),
    dailyTrend,
    toolUsage: toolRows.map((row) => ({
      name: row.name,
      calls: Number(row.calls),
      errors: Number(row.errors),
      avgDurationMs: Math.round(Number(row.avgDurationMs)),
    })),
    recentConversations: recentConvs.map((c) => ({
      id: c.id,
      title: c.title,
      mode: c.mode,
      model: c.model,
      updatedAt: c.updatedAt.toISOString(),
    })),
  };
}
