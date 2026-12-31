import type { ProviderType } from "@/lib/validators/provider";

export interface ProviderPreset {
  id: string;
  label: string;
  name: string;
  type: ProviderType;
  baseUrl: string;
  requiresKey: boolean;
  supportsTools: boolean;
  supportsVision: boolean;
  hint?: string;
}

export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  {
    id: "openai",
    label: "OpenAI",
    name: "OpenAI",
    type: "openai_compatible",
    baseUrl: "https://api.openai.com/v1",
    requiresKey: true,
    supportsTools: true,
    supportsVision: true,
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    name: "OpenRouter",
    type: "openai_compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    requiresKey: true,
    supportsTools: true,
    supportsVision: true,
  },
  {
    id: "groq",
    label: "Groq",
    name: "Groq",
    type: "openai_compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    requiresKey: true,
    supportsTools: true,
    supportsVision: false,
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    name: "DeepSeek",
    type: "openai_compatible",
    baseUrl: "https://api.deepseek.com/v1",
    requiresKey: true,
    supportsTools: true,
    supportsVision: false,
  },
  {
    id: "ollama",
    label: "Ollama",
    name: "Ollama Lokal",
    type: "openai_compatible",
    baseUrl: "http://localhost:11434/v1",
    requiresKey: false,
    supportsTools: true,
    supportsVision: false,
    hint: "Saat aplikasi berjalan di Docker, ubah Base URL menjadi http://host.docker.internal:11434/v1 (di Linux pastikan Ollama listen di luar 127.0.0.1).",
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    name: "LM Studio Lokal",
    type: "openai_compatible",
    baseUrl: "http://localhost:1234/v1",
    requiresKey: false,
    supportsTools: true,
    supportsVision: false,
    hint: "Saat aplikasi berjalan di Docker, ubah Base URL menjadi http://host.docker.internal:1234/v1.",
  },
  {
    id: "anthropic",
    label: "Anthropic",
    name: "Anthropic",
    type: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    requiresKey: true,
    supportsTools: true,
    supportsVision: true,
  },
  {
    id: "gemini",
    label: "Gemini",
    name: "Google Gemini",
    type: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    requiresKey: true,
    supportsTools: true,
    supportsVision: true,
  },
  {
    id: "nvidia",
    label: "NVIDIA NIM",
    name: "NVIDIA NIM",
    type: "openai_compatible",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    requiresKey: true,
    supportsTools: true,
    supportsVision: false,
    hint: "API key dari build.nvidia.com. Pilih model instruksi/agentic (mis. seri Nemotron/Llama Instruct) untuk mendukung tool calling.",
  },
  {
    id: "xai",
    label: "Grok (xAI)",
    name: "xAI Grok",
    type: "openai_compatible",
    baseUrl: "https://api.x.ai/v1",
    requiresKey: true,
    supportsTools: true,
    supportsVision: true,
    hint: "API key dari console xAI. Daftar model diambil dari /v1/models atau dapat diketik manual.",
  },
] as const;

export const PROVIDER_TYPE_LABELS: Record<ProviderType, string> = {
  openai_compatible: "OpenAI-compatible",
  anthropic: "Anthropic Messages",
  gemini: "Google Gemini",
};
