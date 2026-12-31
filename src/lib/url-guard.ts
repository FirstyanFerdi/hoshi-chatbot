export class UnsafeUrlError extends Error {
  readonly code: "INVALID_URL" | "REDIRECT_BLOCKED";

  constructor(code: "INVALID_URL" | "REDIRECT_BLOCKED", message: string) {
    super(message);
    this.name = "UnsafeUrlError";
    this.code = code;
  }
}

export function validateBaseUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UnsafeUrlError(
      "INVALID_URL",
      "Base URL tidak valid. Gunakan format http:// atau https://.",
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UnsafeUrlError(
      "INVALID_URL",
      "Base URL hanya boleh menggunakan protokol http:// atau https://.",
    );
  }

  if (parsed.username || parsed.password) {
    throw new UnsafeUrlError(
      "INVALID_URL",
      "Base URL tidak boleh menyertakan kredensial pengguna/password.",
    );
  }

  parsed.hash = "";
  return parsed;
}

export function normalizeBaseUrl(rawUrl: string): string {
  const parsed = validateBaseUrl(rawUrl);
  return parsed.toString().replace(/\/+$/, "");
}

export function buildEndpointUrl(baseUrl: string, path: string): URL {
  const normalized = normalizeBaseUrl(baseUrl);
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return new URL(`${normalized}${cleanPath}`);
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export interface SafeFetchOptions extends Omit<RequestInit, "redirect"> {
  timeoutMs?: number;
  maxSameOriginRedirects?: number;
}

export async function safeFetch(
  url: URL | string,
  options: SafeFetchOptions = {},
): Promise<Response> {
  const {
    timeoutMs = 20_000,
    maxSameOriginRedirects = 2,
    signal: externalSignal,
    ...fetchInit
  } = options;

  let currentUrl = validateBaseUrl(url instanceof URL ? url.toString() : url);
  const allowedOrigin = currentUrl.origin;

  const controller = new AbortController();
  let timedOut = false;

  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException("Permintaan timeout.", "TimeoutError"));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutHandle);
      throw externalSignal.reason ?? new DOMException("Dibatalkan.", "AbortError");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  let keepAbortListener = false;
  try {
    for (let attempt = 0; attempt <= maxSameOriginRedirects; attempt++) {
      const response = await fetch(currentUrl, {
        ...fetchInit,
        redirect: "manual",
        signal: controller.signal,
      });

      if (!REDIRECT_STATUSES.has(response.status)) {
        // Pertahankan listener abort agar pembatalan tetap memutus pembacaan body/SSE stream.
        keepAbortListener = Boolean(externalSignal && response.body);
        return response;
      }

      const location = response.headers.get("location");
      if (!location) {
        throw new UnsafeUrlError(
          "REDIRECT_BLOCKED",
          "Server provider mengirim redirect tanpa tujuan yang valid.",
        );
      }

      let target: URL;
      try {
        target = validateBaseUrl(new URL(location, currentUrl).toString());
      } catch {
        throw new UnsafeUrlError(
          "REDIRECT_BLOCKED",
          "Redirect ke alamat tidak aman ditolak demi keamanan API key.",
        );
      }

      if (target.origin !== allowedOrigin) {
        throw new UnsafeUrlError(
          "REDIRECT_BLOCKED",
          "Redirect ke host lain ditolak demi keamanan API key.",
        );
      }

      if (attempt === maxSameOriginRedirects) {
        throw new UnsafeUrlError(
          "REDIRECT_BLOCKED",
          "Terlalu banyak redirect dari server provider.",
        );
      }

      currentUrl = target;
    }

    throw new UnsafeUrlError("REDIRECT_BLOCKED", "Redirect ditolak.");
  } catch (error) {
    if (timedOut) {
      throw new DOMException(
        `Koneksi ke provider melebihi batas ${Math.round(timeoutMs / 1000)} detik.`,
        "TimeoutError",
      );
    }
    throw error;
  } finally {
    clearTimeout(timeoutHandle);
    if (!keepAbortListener) {
      externalSignal?.removeEventListener("abort", onExternalAbort);
    }
  }
}
