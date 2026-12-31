import { parseSseStream } from "@/lib/sse";
import { buildEndpointUrl, safeFetch } from "@/lib/url-guard";
import { mapHttpError, mapUnknownError } from "../errors";
import type {
  LLMAdapter,
  LLMContentPart,
  LLMEvent,
  LLMMessage,
  LLMProviderConfig,
  LLMRequest,
  LLMTestResult,
} from "../types";

const DEFAULT_TIMEOUT_MS = 30_000;

interface OpenAIModelsResponse {
  data?: Array<{ id?: string }>;
}

interface OpenAIStreamChunk {
  error?: { message?: string } | string;
  choices?: Array<{
    delta?: {
      content?: string | null;
      reasoning_content?: string | null;
      tool_calls?: Array<{
        index?: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
    finish_reason?: string | null;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  } | null;
}

function buildHeaders(apiKey?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

function mapContent(content: string | LLMContentPart[]) {
  if (typeof content === "string") {
    return content;
  }
  return content.map((part) => {
    if (part.type === "text") {
      return { type: "text", text: part.text };
    }
    return {
      type: "image_url",
      image_url: { url: `data:${part.mimeType};base64,${part.base64Data}` },
    };
  });
}

function mapMessages(req: LLMRequest): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [];
  if (req.systemPrompt) {
    result.push({ role: "system", content: req.systemPrompt });
  }

  for (const msg of req.messages as LLMMessage[]) {
    if (msg.role === "tool") {
      result.push({
        role: "tool",
        tool_call_id: msg.toolCallId ?? "",
        content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content),
      });
      continue;
    }

    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      result.push({
        role: "assistant",
        content: typeof msg.content === "string" ? msg.content || null : mapContent(msg.content),
        tool_calls: msg.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: {
            name: call.name,
            arguments: call.arguments,
          },
        })),
      });
      continue;
    }

    result.push({
      role: msg.role,
      content: mapContent(msg.content),
    });
  }

  return result;
}

export const openaiCompatibleAdapter: LLMAdapter = {
  async listModels(cfg: LLMProviderConfig, signal?: AbortSignal): Promise<string[]> {
    try {
      const url = buildEndpointUrl(cfg.baseUrl, "/models");
      const response = await safeFetch(url, {
        method: "GET",
        headers: buildHeaders(cfg.apiKey),
        timeoutMs: cfg.timeoutMs ?? 15_000,
        signal,
      });

      if (!response.ok) {
        throw await mapHttpError(response, cfg.apiKey);
      }

      const data = (await response.json()) as OpenAIModelsResponse;
      if (!Array.isArray(data.data)) {
        return [];
      }

      const ids = new Set<string>();
      for (const item of data.data) {
        if (typeof item.id === "string" && item.id.trim().length > 0) {
          ids.add(item.id.trim());
        }
      }
      return Array.from(ids).sort((a, b) => a.localeCompare(b));
    } catch (error) {
      throw mapUnknownError(error, cfg.apiKey, signal?.aborted ?? false);
    }
  },

  async test(cfg: LLMProviderConfig, signal?: AbortSignal): Promise<LLMTestResult> {
    try {
      const models = await this.listModels(cfg, signal);
      if (models.length === 0) {
        return {
          ok: true,
          modelsCount: 0,
          message:
            "Terhubung ke provider, tetapi daftar model kosong. Anda dapat mengetik nama model secara manual.",
        };
      }
      return {
        ok: true,
        modelsCount: models.length,
        message: `Koneksi berhasil. Ditemukan ${models.length} model.`,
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
      const url = buildEndpointUrl(cfg.baseUrl, "/chat/completions");
      const body: Record<string, unknown> = {
        model: req.model,
        messages: mapMessages(req),
        stream: true,
        stream_options: { include_usage: true },
      };

      if (typeof req.temperature === "number") {
        body.temperature = req.temperature;
      }
      if (typeof req.maxTokens === "number") {
        body.max_tokens = req.maxTokens;
      }
      if (req.tools && req.tools.length > 0) {
        body.tools = req.tools.map((tool) => ({
          type: "function",
          function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
          },
        }));
      }

      response = await safeFetch(url, {
        method: "POST",
        headers: buildHeaders(cfg.apiKey),
        body: JSON.stringify(body),
        timeoutMs: cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        signal,
      });

      // Sebagian endpoint OpenAI-compatible (mis. varian NVIDIA/proxy tertentu) menolak stream_options.
      if (!response.ok && response.status === 400) {
        const peekText = await response.clone().text().catch(() => "");
        if (/stream_options|include_usage/i.test(peekText)) {
          delete body.stream_options;
          response = await safeFetch(url, {
            method: "POST",
            headers: buildHeaders(cfg.apiKey),
            body: JSON.stringify(body),
            timeoutMs: cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS,
            signal,
          });
        }
      }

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
        message: "Provider tidak mengembalikan stream respons.",
      };
      return;
    }

    const pendingTools = new Map<
      number,
      { id: string; name: string; arguments: string }
    >();
    let emittedDone = false;
    let lastFinishReason: string | undefined;

    try {
      for await (const sse of parseSseStream(response.body, signal)) {
        if (sse.data === "[DONE]") {
          for (const tool of pendingTools.values()) {
            yield {
              type: "tool_call",
              id: tool.id,
              name: tool.name,
              arguments: tool.arguments,
            };
          }
          pendingTools.clear();
          yield { type: "done", finishReason: lastFinishReason };
          emittedDone = true;
          return;
        }

        let chunk: OpenAIStreamChunk;
        try {
          chunk = JSON.parse(sse.data) as OpenAIStreamChunk;
        } catch {
          continue;
        }

        if (chunk.error) {
          const message =
            typeof chunk.error === "string"
              ? chunk.error
              : chunk.error.message ?? "Provider mengirim error pada stream.";
          yield { type: "error", code: "PROVIDER_ERROR", message };
          return;
        }

        if (chunk.usage) {
          yield {
            type: "usage",
            inputTokens: chunk.usage.prompt_tokens ?? 0,
            outputTokens: chunk.usage.completion_tokens ?? 0,
          };
        }

        const choice = chunk.choices?.[0];
        if (!choice) continue;

        if (choice.delta?.reasoning_content) {
          yield { type: "reasoning", text: choice.delta.reasoning_content };
        }
        if (choice.delta?.content) {
          yield { type: "delta", text: choice.delta.content };
        }

        if (choice.delta?.tool_calls) {
          for (const part of choice.delta.tool_calls) {
            const idx = part.index ?? 0;
            const current = pendingTools.get(idx) ?? {
              id: "",
              name: "",
              arguments: "",
            };
            if (part.id) current.id = part.id;
            if (part.function?.name) current.name += part.function.name;
            if (part.function?.arguments) {
              current.arguments += part.function.arguments;
            }
            pendingTools.set(idx, current);
          }
        }

        if (choice.finish_reason) {
          lastFinishReason = choice.finish_reason;
          if (choice.finish_reason === "tool_calls" && pendingTools.size > 0) {
            for (const tool of pendingTools.values()) {
              yield {
                type: "tool_call",
                id: tool.id || `call_${Math.random().toString(36).slice(2, 10)}`,
                name: tool.name,
                arguments: tool.arguments,
              };
            }
            pendingTools.clear();
          }
        }
      }

      for (const tool of pendingTools.values()) {
        yield {
          type: "tool_call",
          id: tool.id || `call_${Math.random().toString(36).slice(2, 10)}`,
          name: tool.name,
          arguments: tool.arguments,
        };
      }
      if (!emittedDone) {
        yield { type: "done", finishReason: lastFinishReason };
      }
    } catch (error) {
      const mapped = mapUnknownError(error, cfg.apiKey, signal?.aborted ?? false);
      yield { type: "error", code: mapped.code, message: mapped.message };
    }
  },
};
