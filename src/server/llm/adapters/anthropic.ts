import { parseSseStream } from "@/lib/sse";
import { buildEndpointUrl, normalizeBaseUrl, safeFetch } from "@/lib/url-guard";
import { extractPlainText, mapHttpError, mapUnknownError } from "../errors";
import type {
  LLMAdapter,
  LLMContentPart,
  LLMEvent,
  LLMProviderConfig,
  LLMRequest,
  LLMTestResult,
} from "../types";

const ANTHROPIC_VERSION = "2023-06-01";
const DEFAULT_TIMEOUT_MS = 30_000;

interface AnthropicModelsResponse {
  data?: Array<{ id?: string }>;
}

interface AnthropicEventPayload {
  type?: string;
  index?: number;
  message?: {
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  content_block?: {
    type?: string;
    id?: string;
    name?: string;
    text?: string;
    input?: Record<string, unknown>;
  };
  delta?: {
    type?: string;
    text?: string;
    thinking?: string;
    partial_json?: string;
    stop_reason?: string;
  };
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
  error?: {
    type?: string;
    message?: string;
  };
}

function resolveAnthropicBase(baseUrl: string): string {
  const normalized = normalizeBaseUrl(baseUrl);
  return normalized.endsWith("/v1") ? normalized : `${normalized}/v1`;
}

function buildHeaders(apiKey?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "anthropic-version": ANTHROPIC_VERSION,
  };
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  }
  return headers;
}

function mapContentParts(content: string | LLMContentPart[]) {
  if (typeof content === "string") {
    return content;
  }
  return content.map((part) => {
    if (part.type === "text") {
      return { type: "text", text: part.text };
    }
    return {
      type: "image",
      source: {
        type: "base64",
        media_type: part.mimeType,
        data: part.base64Data,
      },
    };
  });
}

function mapAnthropicMessages(req: LLMRequest): {
  system?: string;
  messages: Array<Record<string, unknown>>;
} {
  const systemParts: string[] = [];
  if (req.systemPrompt) {
    systemParts.push(req.systemPrompt);
  }

  const messages: Array<Record<string, unknown>> = [];

  for (const msg of req.messages) {
    if (msg.role === "system") {
      systemParts.push(extractPlainText(msg.content));
      continue;
    }

    if (msg.role === "tool") {
      const toolResultBlock = {
        type: "tool_result",
        tool_use_id: msg.toolCallId ?? "",
        content: extractPlainText(msg.content),
      };
      const prev = messages[messages.length - 1];
      if (prev && prev.role === "user" && Array.isArray(prev.content)) {
        (prev.content as Array<Record<string, unknown>>).push(toolResultBlock);
      } else {
        messages.push({
          role: "user",
          content: [toolResultBlock],
        });
      }
      continue;
    }

    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      const blocks: Array<Record<string, unknown>> = [];
      const text = extractPlainText(msg.content);
      if (text) {
        blocks.push({ type: "text", text });
      }
      for (const call of msg.toolCalls) {
        let parsedInput: Record<string, unknown> = {};
        try {
          parsedInput = JSON.parse(call.arguments) as Record<string, unknown>;
        } catch {
          parsedInput = {};
        }
        blocks.push({
          type: "tool_use",
          id: call.id,
          name: call.name,
          input: parsedInput,
        });
      }
      messages.push({ role: "assistant", content: blocks });
      continue;
    }

    messages.push({
      role: msg.role === "assistant" ? "assistant" : "user",
      content: mapContentParts(msg.content),
    });
  }

  return {
    system: systemParts.length > 0 ? systemParts.join("\n\n") : undefined,
    messages,
  };
}

export const anthropicAdapter: LLMAdapter = {
  async listModels(cfg: LLMProviderConfig, signal?: AbortSignal): Promise<string[]> {
    try {
      const url = buildEndpointUrl(resolveAnthropicBase(cfg.baseUrl), "/models");
      const response = await safeFetch(url, {
        method: "GET",
        headers: buildHeaders(cfg.apiKey),
        timeoutMs: cfg.timeoutMs ?? 15_000,
        signal,
      });

      if (!response.ok) {
        throw await mapHttpError(response, cfg.apiKey);
      }

      const data = (await response.json()) as AnthropicModelsResponse;
      if (!Array.isArray(data.data)) {
        return [];
      }

      return data.data
        .map((item) => item.id?.trim() ?? "")
        .filter((id) => id.length > 0)
        .sort((a, b) => a.localeCompare(b));
    } catch (error) {
      throw mapUnknownError(error, cfg.apiKey, signal?.aborted ?? false);
    }
  },

  async test(cfg: LLMProviderConfig, signal?: AbortSignal): Promise<LLMTestResult> {
    try {
      const models = await this.listModels(cfg, signal);
      return {
        ok: true,
        modelsCount: models.length,
        message:
          models.length > 0
            ? `Koneksi Anthropic berhasil. Ditemukan ${models.length} model.`
            : "Terhubung ke Anthropic, tetapi daftar model kosong. Ketik nama model secara manual.",
      };
    } catch (error) {
      const mapped = mapUnknownError(error, cfg.apiKey, signal?.aborted ?? false);
      return {
        ok: false,
        code: mapped.code,
        message: mapped.message,
      };
    }
  },

  async *stream(
    cfg: LLMProviderConfig,
    req: LLMRequest,
    signal?: AbortSignal,
  ): AsyncIterable<LLMEvent> {
    let response: Response;
    try {
      const url = buildEndpointUrl(resolveAnthropicBase(cfg.baseUrl), "/messages");
      const { system, messages } = mapAnthropicMessages(req);

      const body: Record<string, unknown> = {
        model: req.model,
        max_tokens: req.maxTokens ?? 1024,
        messages,
        stream: true,
      };
      if (system) {
        body.system = system;
      }
      if (typeof req.temperature === "number") {
        body.temperature = req.temperature;
      }
      if (req.tools && req.tools.length > 0) {
        body.tools = req.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.parameters,
        }));
      }

      response = await safeFetch(url, {
        method: "POST",
        headers: buildHeaders(cfg.apiKey),
        body: JSON.stringify(body),
        timeoutMs: cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        signal,
      });

      if (!response.ok) {
        const err = await mapHttpError(response, cfg.apiKey);
        yield { type: "error", code: err.code, message: err.message };
        return;
      }
    } catch (error) {
      const mapped = mapUnknownError(error, cfg.apiKey, signal?.aborted ?? false);
      yield { type: "error", code: mapped.code, message: mapped.message };
      return;
    }

    if (!response.body) {
      yield {
        type: "error",
        code: "INVALID_RESPONSE",
        message: "Anthropic tidak mengembalikan stream respons.",
      };
      return;
    }

    const activeToolBlocks = new Map<
      number,
      { id: string; name: string; json: string }
    >();
    let inputTokens = 0;
    let outputTokens = 0;
    let stopReason: string | undefined;
    let emittedDone = false;

    try {
      for await (const sse of parseSseStream(response.body)) {
        let payload: AnthropicEventPayload;
        try {
          payload = JSON.parse(sse.data) as AnthropicEventPayload;
        } catch {
          continue;
        }

        const eventType = payload.type ?? sse.event;

        if (eventType === "error") {
          yield {
            type: "error",
            code: "PROVIDER_ERROR",
            message:
              payload.error?.message ?? "Anthropic mengirim error pada stream.",
          };
          return;
        }

        if (eventType === "message_start" && payload.message?.usage) {
          inputTokens = payload.message.usage.input_tokens ?? inputTokens;
          outputTokens = payload.message.usage.output_tokens ?? outputTokens;
          continue;
        }

        if (
          eventType === "content_block_start" &&
          typeof payload.index === "number" &&
          payload.content_block?.type === "tool_use"
        ) {
          activeToolBlocks.set(payload.index, {
            id: payload.content_block.id ?? `tool_${payload.index}`,
            name: payload.content_block.name ?? "",
            json:
              payload.content_block.input &&
              Object.keys(payload.content_block.input).length > 0
                ? JSON.stringify(payload.content_block.input)
                : "",
          });
          continue;
        }

        if (eventType === "content_block_delta" && payload.delta) {
          if (payload.delta.type === "text_delta" && payload.delta.text) {
            yield { type: "delta", text: payload.delta.text };
          } else if (
            payload.delta.type === "thinking_delta" &&
            payload.delta.thinking
          ) {
            yield { type: "reasoning", text: payload.delta.thinking };
          } else if (
            payload.delta.type === "input_json_delta" &&
            typeof payload.index === "number" &&
            payload.delta.partial_json
          ) {
            const tool = activeToolBlocks.get(payload.index);
            if (tool) {
              tool.json += payload.delta.partial_json;
            }
          }
          continue;
        }

        if (
          eventType === "content_block_stop" &&
          typeof payload.index === "number"
        ) {
          const tool = activeToolBlocks.get(payload.index);
          if (tool) {
            yield {
              type: "tool_call",
              id: tool.id,
              name: tool.name,
              arguments: tool.json || "{}",
            };
            activeToolBlocks.delete(payload.index);
          }
          continue;
        }

        if (eventType === "message_delta") {
          if (payload.delta?.stop_reason) {
            stopReason = payload.delta.stop_reason;
          }
          if (payload.usage?.output_tokens !== undefined) {
            outputTokens = payload.usage.output_tokens;
          }
          continue;
        }

        if (eventType === "message_stop") {
          if (inputTokens > 0 || outputTokens > 0) {
            yield { type: "usage", inputTokens, outputTokens };
          }
          yield { type: "done", finishReason: stopReason };
          emittedDone = true;
          return;
        }
      }

      if (!emittedDone) {
        if (inputTokens > 0 || outputTokens > 0) {
          yield { type: "usage", inputTokens, outputTokens };
        }
        yield { type: "done", finishReason: stopReason };
      }
    } catch (error) {
      const mapped = mapUnknownError(error, cfg.apiKey, signal?.aborted ?? false);
      yield { type: "error", code: mapped.code, message: mapped.message };
    }
  },
};
