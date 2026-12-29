import type { ProviderType } from "@/lib/validators/provider";
import { anthropicAdapter } from "./adapters/anthropic";
import { geminiAdapter } from "./adapters/gemini";
import { openaiCompatibleAdapter } from "./adapters/openai-compatible";
import type { LLMAdapter } from "./types";

const ADAPTERS: Record<ProviderType, LLMAdapter> = {
  openai_compatible: openaiCompatibleAdapter,
  anthropic: anthropicAdapter,
  gemini: geminiAdapter,
};

export function getLLMAdapter(type: ProviderType): LLMAdapter {
  return ADAPTERS[type];
}
