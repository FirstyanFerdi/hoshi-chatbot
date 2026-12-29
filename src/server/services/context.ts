import type { LLMMessage } from "@/server/llm/types";

export const DEFAULT_CONTEXT_TOKEN_BUDGET = 8192;
export const DEFAULT_OUTPUT_RESERVE_TOKENS = 2048;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  // Aproksimasi konservatif ~3.5 karakter per token (aman untuk Bahasa Indonesia, Inggris, dan kode).
  return Math.ceil(text.length / 3.5);
}

export function generateConversationTitle(firstMessage: string): string {
  const cleaned = firstMessage
    .replace(/```[\s\S]*?```/g, " [kode] ")
    .replace(/^[#>\s]+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return "Percakapan Baru";
  }

  const maxLen = 54;
  if (cleaned.length <= maxLen) {
    return cleaned;
  }

  const slice = cleaned.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace >= 20 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}

export interface ContextBuildInput {
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant" | "system" | "tool"; content: string }>;
  tokenBudget?: number;
  reserveForOutput?: number;
}

export interface ContextBuildResult {
  systemPrompt: string;
  messages: LLMMessage[];
  summarizedCount: number;
  estimatedInputTokens: number;
}

function summarizeOlderMessages(
  older: Array<{ role: string; content: string }>,
  maxChars: number,
): string {
  if (older.length === 0 || maxChars < 40) return "";

  const lines: string[] = [];
  let used = 0;

  for (const msg of older) {
    const label = msg.role === "user" ? "Pengguna" : msg.role === "assistant" ? "HOSHI" : msg.role;
    const singleLine = msg.content.replace(/\s+/g, " ").trim();
    const excerpt =
      singleLine.length > 140 ? `${singleLine.slice(0, 140).trimEnd()}…` : singleLine;
    const line = `- ${label}: ${excerpt}`;
    if (used + line.length + 1 > maxChars) {
      break;
    }
    lines.push(line);
    used += line.length + 1;
  }

  if (lines.length === 0) return "";
  const omitted = older.length - lines.length;
  const tail =
    omitted > 0 ? `\n(${omitted} pesan lama tambahan dipadatkan.)` : "";
  return `Ringkasan percakapan sebelumnya:\n${lines.join("\n")}${tail}`;
}

export function buildContextMessages({
  systemPrompt,
  messages,
  tokenBudget = DEFAULT_CONTEXT_TOKEN_BUDGET,
  reserveForOutput = DEFAULT_OUTPUT_RESERVE_TOKENS,
}: ContextBuildInput): ContextBuildResult {
  const usableBudget = Math.max(512, tokenBudget - reserveForOutput);
  const systemTokens = estimateTokens(systemPrompt);
  const historyBudget = Math.max(256, usableBudget - systemTokens);

  const relevant = messages.filter(
    (msg) => (msg.role === "user" || msg.role === "assistant") && msg.content.trim().length > 0,
  );

  if (relevant.length === 0) {
    return {
      systemPrompt,
      messages: [],
      summarizedCount: 0,
      estimatedInputTokens: systemTokens,
    };
  }

  // Selalu pertahankan pesan terakhir, lalu tarik pesan sebelumnya selama muat di anggaran token.
  const kept: LLMMessage[] = [];
  let usedTokens = 0;
  let splitIndex = relevant.length;

  for (let i = relevant.length - 1; i >= 0; i--) {
    const msg = relevant[i];
    if (!msg) continue;
    const msgTokens = estimateTokens(msg.content) + 4;
    if (kept.length > 0 && usedTokens + msgTokens > historyBudget) {
      break;
    }
    kept.unshift({ role: msg.role, content: msg.content });
    usedTokens += msgTokens;
    splitIndex = i;
  }

  const older = relevant.slice(0, splitIndex);
  let finalSystemPrompt = systemPrompt;
  let summaryTokens = 0;

  if (older.length > 0) {
    const remainingBudget = Math.max(80, Math.min(historyBudget - usedTokens, Math.floor(usableBudget * 0.2)));
    const summaryText = summarizeOlderMessages(older, Math.floor(remainingBudget * 3.2));
    if (summaryText) {
      finalSystemPrompt = finalSystemPrompt
        ? `${finalSystemPrompt}\n\n${summaryText}`
        : summaryText;
      summaryTokens = estimateTokens(summaryText);
    }
  }

  return {
    systemPrompt: finalSystemPrompt,
    messages: kept,
    summarizedCount: older.length,
    estimatedInputTokens: systemTokens + summaryTokens + usedTokens,
  };
}
