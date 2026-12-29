import { maskSecretValue } from "@/lib/crypto";
import { UnsafeUrlError } from "@/lib/url-guard";
import type { LLMErrorCode } from "./types";

export class LLMProviderError extends Error {
  readonly code: LLMErrorCode;
  readonly status?: number;

  constructor(code: LLMErrorCode, message: string, status?: number) {
    super(message);
    this.name = "LLMProviderError";
    this.code = code;
    this.status = status;
  }
}

export async function readSafeErrorDetail(
  response: Response,
  apiKey?: string | null,
): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return "";

    let detail = text;
    try {
      const json = JSON.parse(text) as {
        error?: { message?: string } | string;
        message?: string;
      };
      if (typeof json.error === "string") {
        detail = json.error;
      } else if (json.error?.message) {
        detail = json.error.message;
      } else if (json.message) {
        detail = json.message;
      }
    } catch {
      // Gunakan teks biasa jika respons bukan JSON.
    }

    const sanitized = maskSecretValue(detail.replace(/\s+/g, " ").trim(), apiKey);
    return sanitized.slice(0, 220);
  } catch {
    return "";
  }
}

export async function mapHttpError(
  response: Response,
  apiKey?: string | null,
): Promise<LLMProviderError> {
  const detail = await readSafeErrorDetail(response, apiKey);
  const suffix = detail ? ` Detail: ${detail}` : "";

  if (response.status === 401 || response.status === 403) {
    return new LLMProviderError(
      "AUTH_ERROR",
      "API key tidak valid atau akses ditolak oleh provider.",
      response.status,
    );
  }

  if (response.status === 429) {
    return new LLMProviderError(
      "RATE_LIMIT",
      "Kuota atau batas permintaan (rate limit) provider tercapai. Coba lagi nanti.",
      response.status,
    );
  }

  if (response.status === 404) {
    return new LLMProviderError(
      "MODEL_NOT_FOUND",
      `Model atau endpoint tidak ditemukan di provider.${suffix}`,
      response.status,
    );
  }

  if (response.status === 400 || response.status === 422) {
    return new LLMProviderError(
      "BAD_REQUEST",
      `Permintaan ditolak oleh provider.${suffix}`,
      response.status,
    );
  }

  return new LLMProviderError(
    "PROVIDER_ERROR",
    `Server provider mengembalikan error HTTP ${response.status}.${suffix}`,
    response.status,
  );
}

export function mapUnknownError(
  error: unknown,
  apiKey?: string | null,
  externalAborted = false,
): LLMProviderError {
  if (error instanceof LLMProviderError) {
    return error;
  }

  if (error instanceof UnsafeUrlError) {
    return new LLMProviderError(error.code, error.message);
  }

  if (externalAborted) {
    return new LLMProviderError("ABORTED", "Permintaan dibatalkan oleh pengguna.");
  }

  if (error instanceof Error) {
    if (error.name === "TimeoutError") {
      return new LLMProviderError(
        "TIMEOUT",
        error.message || "Koneksi ke provider melebihi batas waktu (timeout).",
      );
    }

    if (error.name === "AbortError") {
      return new LLMProviderError("ABORTED", "Permintaan dibatalkan.");
    }

    const sanitized = maskSecretValue(error.message, apiKey);
    return new LLMProviderError(
      "NETWORK_ERROR",
      `Gagal terhubung ke provider. Pastikan Base URL dapat dijangkau. (${sanitized.slice(0, 160)})`,
    );
  }

  return new LLMProviderError(
    "NETWORK_ERROR",
    "Terjadi kesalahan jaringan saat menghubungi provider.",
  );
}

export function extractPlainText(
  content: string | Array<{ type: "text"; text: string } | { type: "image"; mimeType: string; base64Data: string }>,
): string {
  if (typeof content === "string") return content;
  return content
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("\n");
}
