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

const DEFAULT_TIMEOUT_MS = 30_000;

interface GeminiModelsResponse {
  models?: Array<{
    name?: string;
    supportedGenerationMethods?: string[];
  }>;
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
  functionCall?: {
    name?: string;
    args?: Record<string, unknown>;
  };
}

interface GeminiStreamChunk {
  error?: { message?: string };
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

function resolveGeminiBase(baseUrl: string): string {
  const normalized = normalizeBaseUrl(baseUrl);
  if (/\/v1(beta|alpha)?$/i.test(normalized)) {
    return normalized;
  }
  return `${normalized}/v1beta`;
}

function buildHeaders(apiKey?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    // Kirim lewat header, bukan query string, agar key tidak masuk log URL.
    headers["x-goog-api-key"] = apiKey;
  }
  return headers;
}

function mapParts(content: string | LLMContentPart[]) {
  if (typeof content === "string") {
    return [{ text: content }];
  }
  return content.map((part) => {
    if (part.type === "text") {
      return { text: part.text };
    }
    return {
      inlineData: {
        mimeType: part.mimeType,
        data: part.base64Data,
      },
    };
  });
}

function mapGeminiRequestBody(req: LLMRequest): Record<string, unknown> {
  const systemParts: string[] = [];
  if (req.systemPrompt) {
    systemParts.push(req.systemPrompt);
  }

  const contents: Array<Record<string, unknown>> = [];

  for (const msg of req.messages) {
    if (msg.role === "system") {
      systemParts.push(extractPlainText(msg.content));
      continue;
    }

    if (msg.role === "tool") {
      let parsed: Record<string, unknown>;
      const rawText = extractPlainText(msg.content);
      try {
        const value = JSON.parse(rawText) as unknown;
        parsed =
          value && typeof value === "object" && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : { result: value };
      } catch {
        parsed = { result: rawText };
      }

      contents.push({
        role: "user",
        parts: [
          {
            functionResponse: {
              name: msg.name ?? msg.toolCallId ?? "tool",
              response: parsed,
            },
          },
        ],
      });
      continue;
    }

    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      const parts: Array<Record<string, unknown>> = [];
      const text = extractPlainText(msg.content);
      if (text) parts.push({ text });
      for (const call of msg.toolCalls) {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(call.arguments) as Record<string, unknown>;
        } catch {
          args = {};
        }
        parts.push({
          functionCall: {
            name: call.name,
            args,
          },
        });
      }
      contents.push({ role: "model", parts });
      continue;
    }

    contents.push({
      role: msg.role === "assistant" ? "model" : "user",
      parts: mapParts(msg.content),
    });
  }

  const body: Record<string, unknown> = { contents };

  if (systemParts.length > 0) {
    body.systemInstruction = {
      parts: [{ text: systemParts.join("\n\n") }],
    };
  }

  const generationConfig: Record<string, unknown> = {};
  if (typeof req.temperature === "number") {
    generationConfig.temperature = req.temperature;
  }
  if (typeof req.maxTokens === "number") {
    generationConfig.maxOutputTokens = req.maxTokens;
  }
  if (Object.keys(generationConfig).length > 0) {
    body.generationConfig = generationConfig;
  }

  if (req.tools && req.tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: req.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        })),
      },
    ];
  }

  return body;
}

export const geminiAdapter: LLMAdapter = {
  async listModels(cfg: LLMProviderConfig, signal?: AbortSignal): Promise<string[]> {
    try {
      const url = buildEndpointUrl(resolveGeminiBase(cfg.baseUrl), "/models");
      const response = await safeFetch(url, {
        method: "GET",
        headers: buildHeaders(cfg.apiKey),
        timeoutMs: cfg.timeoutMs ?? 15_000,
        signal,
      });

      if (!response.ok) {
        throw await mapHttpError(response, cfg.apiKey);
      }

      const data = (await response.json()) as GeminiModelsResponse;
      if (!Array.isArray(data.models)) {
        return [];
      }

      const ids = new Set<string>();
      for (const model of data.models) {
        if (
          Array.isArray(model.supportedGenerationMethods) &&
          !model.supportedGenerationMethods.includes("generateContent")
        ) {
          continue;
        }
        const rawName = model.name?.trim() ?? "";
        const cleaned = rawName.replace(/^models\//, "");
        if (cleaned) {
          ids.add(cleaned);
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
      return {
        ok: true,
        modelsCount: models.length,
        message:
          models.length > 0
            ? `Koneksi Gemini berhasil. Ditemukan ${models.length} model.`
            : "Terhubung ke Gemini, tetapi daftar model kosong. Ketik nama model secara manual.",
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
      const safeModel = encodeURIComponent(req.model.replace(/^models\//, ""));
      const url = buildEndpointUrl(
        resolveGeminiBase(cfg.baseUrl),
        `/models/${safeModel}:streamGenerateContent`,
      );
      url.searchParams.set("alt", "sse");

      response = await safeFetch(url, {
        method: "POST",
        headers: buildHeaders(cfg.apiKey),
        body: JSON.stringify(mapGeminiRequestBody(req)),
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
        message: "Gemini tidak mengembalikan stream respons.",
      };
      return;
    }

    let lastFinishReason: string | undefined;
    let lastUsage: { inputTokens: number; outputTokens: number } | undefined;
    let toolCallCounter = 0;

    try {
      for await (const sse of parseSseStream(response.body)) {
        if (sse.data === "[DONE]") {
          break;
        }

        let chunk: GeminiStreamChunk;
        try {
          chunk = JSON.parse(sse.data) as GeminiStreamChunk;
        } catch {
          continue;
        }

        if (chunk.error) {
          yield {
            type: "error",
            code: "PROVIDER_ERROR",
            message: chunk.error.message ?? "Gemini mengirim error pada stream.",
          };
          return;
        }

        const candidate = chunk.candidates?.[0];
        if (candidate?.content?.parts) {
          for (const part of candidate.content.parts) {
            if (part.thought && part.text) {
              yield { type: "reasoning", text: part.text };
            } else if (part.text) {
              yield { type: "delta", text: part.text };
            }

            if (part.functionCall?.name) {
              toolCallCounter += 1;
              yield {
                type: "tool_call",
                id: `gemini_call_${toolCallCounter}`,
                name: part.functionCall.name,
                arguments: JSON.stringify(part.functionCall.args ?? {}),
              };
            }
          }
        }

        if (candidate?.finishReason) {
          lastFinishReason = candidate.finishReason;
        }

        if (chunk.usageMetadata) {
          lastUsage = {
            inputTokens: chunk.usageMetadata.promptTokenCount ?? 0,
            outputTokens: chunk.usageMetadata.candidatesTokenCount ?? 0,
          };
        }
      }

      if (lastUsage) {
        yield { type: "usage", ...lastUsage };
      }
      yield { type: "done", finishReason: lastFinishReason };
    } catch (error) {
      const mapped = mapUnknownError(error, cfg.apiKey, signal?.aborted ?? false);
      yield { type: "error", code: mapped.code, message: mapped.message };
    }
  },
};
