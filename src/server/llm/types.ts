import type { ProviderType } from "@/lib/validators/provider";

export type LLMErrorCode =
  | "AUTH_ERROR"
  | "RATE_LIMIT"
  | "MODEL_NOT_FOUND"
  | "BAD_REQUEST"
  | "PROVIDER_ERROR"
  | "TIMEOUT"
  | "ABORTED"
  | "NETWORK_ERROR"
  | "REDIRECT_BLOCKED"
  | "INVALID_URL"
  | "INVALID_RESPONSE";

export interface LLMProviderConfig {
  id?: string;
  type: ProviderType;
  baseUrl: string;
  apiKey?: string | null;
  defaultModel?: string | null;
  supportsTools?: boolean;
  supportsVision?: boolean;
  timeoutMs?: number;
}

export interface LLMImagePart {
  type: "image";
  mimeType: string;
  base64Data: string;
}

export interface LLMTextPart {
  type: "text";
  text: string;
}

export type LLMContentPart = LLMTextPart | LLMImagePart;

export interface LLMToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface LLMMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | LLMContentPart[];
  toolCallId?: string;
  name?: string;
  toolCalls?: LLMToolCall[];
}

export interface LLMToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LLMRequest {
  model: string;
  messages: LLMMessage[];
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  tools?: LLMToolDefinition[];
}

export type LLMEvent =
  | { type: "delta"; text: string }
  | { type: "reasoning"; text: string }
  | { type: "tool_call"; id: string; name: string; arguments: string }
  | { type: "usage"; inputTokens: number; outputTokens: number }
  | { type: "done"; finishReason?: string }
  | { type: "error"; code: LLMErrorCode; message: string };

export interface LLMTestResult {
  ok: boolean;
  message: string;
  modelsCount?: number;
  code?: LLMErrorCode;
}

export interface LLMAdapter {
  listModels(cfg: LLMProviderConfig, signal?: AbortSignal): Promise<string[]>;
  test(cfg: LLMProviderConfig, signal?: AbortSignal): Promise<LLMTestResult>;
  stream(
    cfg: LLMProviderConfig,
    req: LLMRequest,
    signal?: AbortSignal,
  ): AsyncIterable<LLMEvent>;
}
