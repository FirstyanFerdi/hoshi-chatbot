import type { MessageSource } from "@/server/db/schema";
import type {
  LLMAdapter,
  LLMMessage,
  LLMProviderConfig,
  LLMToolCall,
} from "@/server/llm/types";
import { estimateTokens } from "@/server/services/context";
import { toLLMToolDefinitions } from "./registry";
import type { AgentTool } from "./types";

export const MAX_AGENT_STEPS = 5;
export const TOOL_TIMEOUT_MS = 20_000;
const MAX_TOOL_RESULT_TOKENS = 1200;

export interface AgentTraceEntry {
  step: number;
  kind: "tool_call" | "tool_result" | "retrieval" | "reasoning" | "status" | "error";
  name: string;
  input: Record<string, unknown> | null;
  output: Record<string, unknown> | null;
  durationMs: number | null;
}

export type AgentLoopEvent =
  | { type: "delta"; text: string }
  | { type: "reasoning"; text: string }
  | {
      type: "tool_start";
      step: number;
      toolCallId: string;
      name: string;
      input: Record<string, unknown>;
    }
  | {
      type: "tool_result";
      step: number;
      toolCallId: string;
      name: string;
      ok: boolean;
      summary: string;
      durationMs: number;
      output: Record<string, unknown>;
    }
  | { type: "sources"; sources: MessageSource[] }
  | { type: "status"; step: number; name: string; message: string }
  | { type: "error"; code: string; message: string };

export interface AgentLoopParams {
  adapter: LLMAdapter;
  providerCfg: LLMProviderConfig;
  model: string;
  systemPrompt: string;
  messages: LLMMessage[];
  temperature?: number;
  maxTokens?: number;
  tools: AgentTool[];
  projectId?: string | null;
  conversationId?: string | null;
  timezone?: string;
  signal: AbortSignal;
  emit: (event: AgentLoopEvent) => void;
}

export interface AgentLoopResult {
  content: string;
  inputTokens: number;
  outputTokens: number;
  finishReason?: string;
  finalStatus: "completed" | "stopped" | "error";
  sources: MessageSource[];
  traces: AgentTraceEntry[];
}

function truncateToolPayload(raw: string, maxTokens = MAX_TOOL_RESULT_TOKENS): string {
  if (estimateTokens(raw) <= maxTokens) return raw;
  const maxChars = Math.floor(maxTokens * 3.5);
  return `${raw.slice(0, maxChars)}\n... [hasil dipotong sesuai anggaran token]`;
}

async function runToolWithTimeout<T>(
  work: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  externalSignal: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException("Tool timeout.", "TimeoutError"));
  }, timeoutMs);

  const onAbort = () => controller.abort(externalSignal.reason);
  if (externalSignal.aborted) {
    clearTimeout(timer);
    throw new DOMException("Dibatalkan.", "AbortError");
  }
  externalSignal.addEventListener("abort", onAbort, { once: true });

  try {
    return await work(controller.signal);
  } catch (error) {
    if (timedOut) {
      throw new Error(`Eksekusi tool melebihi batas waktu ${Math.round(timeoutMs / 1000)} detik.`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    externalSignal.removeEventListener("abort", onAbort);
  }
}

function mergeSources(
  existing: MessageSource[],
  incoming: MessageSource[],
): MessageSource[] {
  const byChunk = new Map<string, MessageSource>();
  for (const s of existing) byChunk.set(s.chunkId, s);
  for (const s of incoming) {
    const prev = byChunk.get(s.chunkId);
    if (!prev || s.score > prev.score) {
      byChunk.set(s.chunkId, s);
    }
  }
  return Array.from(byChunk.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((item, idx) => ({ ...item, index: idx + 1 }));
}

export async function runAgentLoop(params: AgentLoopParams): Promise<AgentLoopResult> {
  const loopMessages: LLMMessage[] = [...params.messages];
  const toolMap = new Map(params.tools.map((t) => [t.name, t]));
  const toolDefs =
    params.tools.length > 0 ? toLLMToolDefinitions(params.tools) : undefined;

  let accumulatedContent = "";
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let finishReason: string | undefined;
  let finalStatus: "completed" | "stopped" | "error" = "completed";
  let collectedSources: MessageSource[] = [];
  const traces: AgentTraceEntry[] = [];

  for (let step = 1; step <= MAX_AGENT_STEPS; step++) {
    if (params.signal.aborted) {
      finalStatus = "stopped";
      break;
    }

    const stepToolCalls: LLMToolCall[] = [];
    let stepText = "";
    let stepInputTokens = 0;
    let stepOutputTokens = 0;
    let stepError = false;

    const allowToolsThisStep = step < MAX_AGENT_STEPS ? toolDefs : undefined;

    for await (const event of params.adapter.stream(
      { ...params.providerCfg, timeoutMs: 60_000 },
      {
        model: params.model,
        systemPrompt: params.systemPrompt,
        messages: loopMessages,
        temperature: params.temperature,
        maxTokens: params.maxTokens,
        tools: allowToolsThisStep,
      },
      params.signal,
    )) {
      if (params.signal.aborted) {
        finalStatus = "stopped";
        break;
      }

      if (event.type === "delta") {
        stepText += event.text;
        accumulatedContent += event.text;
        params.emit({ type: "delta", text: event.text });
      } else if (event.type === "reasoning") {
        params.emit({ type: "reasoning", text: event.text });
      } else if (event.type === "tool_call") {
        stepToolCalls.push({
          id: event.id,
          name: event.name,
          arguments: event.arguments,
        });
      } else if (event.type === "usage") {
        stepInputTokens = event.inputTokens;
        stepOutputTokens = event.outputTokens;
      } else if (event.type === "error") {
        if (event.code === "ABORTED") {
          finalStatus = "stopped";
        } else {
          finalStatus = "error";
          stepError = true;
          traces.push({
            step,
            kind: "error",
            name: event.code,
            input: null,
            output: { message: event.message },
            durationMs: null,
          });
          params.emit({ type: "error", code: event.code, message: event.message });
        }
        break;
      } else if (event.type === "done") {
        finishReason = event.finishReason;
      }
    }

    totalInputTokens += stepInputTokens;
    totalOutputTokens += stepOutputTokens;

    if (finalStatus === "stopped" || stepError) {
      break;
    }

    if (stepToolCalls.length === 0) {
      break;
    }

    loopMessages.push({
      role: "assistant",
      content: stepText,
      toolCalls: stepToolCalls,
    });

    for (const call of stepToolCalls) {
      if (params.signal.aborted) {
        finalStatus = "stopped";
        break;
      }

      const tool = toolMap.get(call.name);
      let parsedArgs: Record<string, unknown> = {};
      let parseError: string | null = null;

      try {
        const value = JSON.parse(call.arguments || "{}") as unknown;
        if (value && typeof value === "object" && !Array.isArray(value)) {
          parsedArgs = value as Record<string, unknown>;
        } else {
          parseError = "Argumen tool harus berupa objek JSON.";
        }
      } catch {
        parseError = "Format JSON argumen tool tidak valid.";
      }

      params.emit({
        type: "tool_start",
        step,
        toolCallId: call.id,
        name: call.name,
        input: parsedArgs,
      });

      traces.push({
        step,
        kind: "tool_call",
        name: call.name,
        input: parsedArgs,
        output: null,
        durationMs: null,
      });

      const started = Date.now();
      let ok = true;
      let summary = "";
      let outputData: Record<string, unknown> = {};
      let modelResultString = "";

      if (!tool) {
        ok = false;
        summary = `Tool "${call.name}" tidak tersedia atau sedang dinonaktifkan.`;
        outputData = { error: summary };
        modelResultString = JSON.stringify(outputData);
      } else if (parseError) {
        ok = false;
        summary = parseError;
        outputData = { error: parseError };
        modelResultString = JSON.stringify(outputData);
      } else {
        const validation = tool.schema.safeParse(parsedArgs);
        if (!validation.success) {
          ok = false;
          summary =
            validation.error.issues[0]?.message ?? "Argumen tool tidak valid.";
          outputData = { error: summary };
          modelResultString = JSON.stringify(outputData);
        } else {
          try {
            const execResult = await runToolWithTimeout(
              (toolSignal) =>
                tool.execute(validation.data, {
                  projectId: params.projectId,
                  conversationId: params.conversationId,
                  timezone: params.timezone,
                  signal: toolSignal,
                  onSourcesRetrieved: (newSources) => {
                    collectedSources = mergeSources(collectedSources, newSources);
                    params.emit({ type: "sources", sources: collectedSources });
                  },
                }),
              TOOL_TIMEOUT_MS,
              params.signal,
            );
            summary = execResult.summary;
            outputData = execResult.data;
            modelResultString = truncateToolPayload(JSON.stringify(execResult.data));
          } catch (error) {
            if (params.signal.aborted) {
              finalStatus = "stopped";
              break;
            }
            ok = false;
            summary =
              error instanceof Error
                ? error.message
                : "Eksekusi tool gagal.";
            outputData = { error: summary };
            modelResultString = JSON.stringify(outputData);
          }
        }
      }

      const durationMs = Date.now() - started;

      traces.push({
        step,
        kind: call.name === "search_documents" && ok ? "retrieval" : ok ? "tool_result" : "error",
        name: call.name,
        input: parsedArgs,
        output: { ok, summary },
        durationMs,
      });

      params.emit({
        type: "tool_result",
        step,
        toolCallId: call.id,
        name: call.name,
        ok,
        summary,
        durationMs,
        output: { ok, summary },
      });

      loopMessages.push({
        role: "tool",
        toolCallId: call.id,
        name: call.name,
        content: modelResultString,
      });
    }

    if (step === MAX_AGENT_STEPS - 1) {
      const msg = "Mencapai langkah akhir agent (5/5) untuk menyusun jawaban.";
      traces.push({
        step,
        kind: "status",
        name: "max_steps",
        input: null,
        output: { message: msg },
        durationMs: null,
      });
      params.emit({ type: "status", step, name: "max_steps", message: msg });
    }
  }

  return {
    content: accumulatedContent,
    inputTokens: totalInputTokens,
    outputTokens: totalOutputTokens,
    finishReason,
    finalStatus,
    sources: collectedSources,
    traces,
  };
}
