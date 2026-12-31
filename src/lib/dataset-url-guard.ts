import { lookup as dnsLookup } from "node:dns/promises";
import net from "node:net";

export const DEFAULT_MAX_DATASET_BYTES = 50 * 1024 * 1024; // 50 MB
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export class DatasetUrlError extends Error {
  readonly code:
    | "INVALID_URL"
    | "BLOCKED_PRIVATE_ADDRESS"
    | "DNS_ERROR"
    | "REDIRECT_BLOCKED"
    | "FILE_TOO_LARGE"
    | "DOWNLOAD_ERROR";
  readonly status: number;

  constructor(
    code: DatasetUrlError["code"],
    message: string,
    status = 400,
  ) {
    super(message);
    this.name = "DatasetUrlError";
    this.code = code;
    this.status = status;
  }
}

export type DnsLookupFn = (
  hostname: string,
) => Promise<Array<{ address: string; family: number }>>;

const defaultLookup: DnsLookupFn = async (hostname) => {
  const results = await dnsLookup(hostname, { all: true, verbatim: true });
  return results;
};

function parseIPv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
}

export function isBlockedIPv4(ip: string): boolean {
  const octets = parseIPv4Octets(ip);
  if (!octets) return true;
  const [a, b, c] = octets;

  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved (224.0.0.0/4, 240.0.0.0/4)

  return false;
}

export function isBlockedIPv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().replace(/%.*$/, "");
  if (ip === "::" || ip === "::1") return true;

  // Cek IPv4-mapped IPv6 seperti ::ffff:127.0.0.1 atau ::ffff:7f00:1
  if (ip.startsWith("::ffff:")) {
    const rest = ip.slice("::ffff:".length);
    if (net.isIPv4(rest)) {
      return isBlockedIPv4(rest);
    }
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(rest);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1]!, 16);
      const lo = parseInt(hexMatch[2]!, 16);
      const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isBlockedIPv4(v4);
    }
    return true;
  }

  // Ambil hextet pertama
  const firstGroup = ip.split(":")[0] ?? "";
  const firstVal = firstGroup ? parseInt(firstGroup, 16) : 0;
  if (Number.isNaN(firstVal)) return true;

  if ((firstVal & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
  if ((firstVal & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
  if ((firstVal & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)
  if (ip.startsWith("2001:db8:") || ip.startsWith("2001:0db8:")) return true; // documentation
  if (ip.startsWith("64:ff9b:")) return true; // NAT64

  return false;
}

export function isBlockedIpAddress(ip: string): boolean {
  const cleaned = ip.trim().replace(/^\[|\]$/g, "");
  const version = net.isIP(cleaned);
  if (version === 4) return isBlockedIPv4(cleaned);
  if (version === 6) return isBlockedIPv6(cleaned);
  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, "");
  if (!lower) return true;
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower === "metadata.google.internal" ||
    lower === "host.docker.internal" ||
    lower === "db" ||
    lower === "app"
  ) {
    return true;
  }
  return false;
}

export async function validatePublicDatasetUrl(
  rawUrl: string,
  lookupFn: DnsLookupFn = defaultLookup,
): Promise<URL> {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new DatasetUrlError("INVALID_URL", "URL dataset tidak valid.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new DatasetUrlError(
      "INVALID_URL",
      "URL dataset hanya boleh memakai protokol http:// atau https://.",
    );
  }

  if (parsed.username || parsed.password) {
    throw new DatasetUrlError(
      "INVALID_URL",
      "URL dataset tidak boleh memuat kredensial username/password.",
    );
  }

  parsed.hash = "";
  const bareHost = parsed.hostname.replace(/^\[|\]$/g, "");

  if (isBlockedHostname(bareHost)) {
    throw new DatasetUrlError(
      "BLOCKED_PRIVATE_ADDRESS",
      "Akses ke alamat lokal atau jaringan internal ditolak demi keamanan.",
    );
  }

  if (net.isIP(bareHost) !== 0) {
    if (isBlockedIpAddress(bareHost)) {
      throw new DatasetUrlError(
        "BLOCKED_PRIVATE_ADDRESS",
        "Akses ke IP lokal/privat/link-local ditolak demi keamanan.",
      );
    }
    return parsed;
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await lookupFn(bareHost);
  } catch {
    throw new DatasetUrlError(
      "DNS_ERROR",
      `Gagal menyelesaikan domain dataset: "${bareHost}".`,
    );
  }

  if (resolved.length === 0) {
    throw new DatasetUrlError(
      "DNS_ERROR",
      `Domain dataset "${bareHost}" tidak memiliki alamat IP.`,
    );
  }

  for (const record of resolved) {
    if (isBlockedIpAddress(record.address)) {
      throw new DatasetUrlError(
        "BLOCKED_PRIVATE_ADDRESS",
        `Domain dataset "${bareHost}" mengarah ke IP internal yang diblokir.`,
      );
    }
  }

  return parsed;
}

export interface SafeDatasetDownloadOptions {
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  signal?: AbortSignal;
  lookupFn?: DnsLookupFn;
  fetchFn?: typeof fetch;
}

export interface SafeDatasetDownloadResult {
  finalUrl: string;
  contentType: string;
  buffer: Buffer;
}

export async function safeDownloadDataset(
  rawUrl: string,
  options: SafeDatasetDownloadOptions = {},
): Promise<SafeDatasetDownloadResult> {
  const {
    maxBytes = DEFAULT_MAX_DATASET_BYTES,
    timeoutMs = 60_000,
    maxRedirects = 5,
    signal: externalSignal,
    lookupFn = defaultLookup,
    fetchFn = fetch,
  } = options;

  let currentUrl = await validatePublicDatasetUrl(rawUrl, lookupFn);

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException("Unduhan dataset timeout.", "TimeoutError"));
  }, timeoutMs);

  const onAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new DatasetUrlError("DOWNLOAD_ERROR", "Unduhan dibatalkan.");
    }
    externalSignal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const response = await fetchFn(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "HOSHI-Data-Agent/1.0 (local research)",
        },
      });

      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        if (!location) {
          throw new DatasetUrlError(
            "REDIRECT_BLOCKED",
            "Server mengirim redirect tanpa header Location yang valid.",
          );
        }
        if (hop === maxRedirects) {
          throw new DatasetUrlError(
            "REDIRECT_BLOCKED",
            "Terlalu banyak redirect saat mengunduh dataset.",
          );
        }
        const nextRaw = new URL(location, currentUrl).toString();
        currentUrl = await validatePublicDatasetUrl(nextRaw, lookupFn);
        continue;
      }

      if (!response.ok) {
        throw new DatasetUrlError(
          "DOWNLOAD_ERROR",
          `Gagal mengunduh dataset (HTTP ${response.status}).`,
          response.status >= 400 && response.status < 500 ? 400 : 502,
        );
      }

      const contentLengthHeader = response.headers.get("content-length");
      if (contentLengthHeader) {
        const declared = Number(contentLengthHeader);
        if (Number.isFinite(declared) && declared > maxBytes) {
          throw new DatasetUrlError(
            "FILE_TOO_LARGE",
            `Ukuran dataset (${Math.round(declared / (1024 * 1024))} MB) melebihi batas maksimal ${Math.round(maxBytes / (1024 * 1024))} MB.`,
            413,
          );
        }
      }

      if (!response.body) {
        throw new DatasetUrlError(
          "DOWNLOAD_ERROR",
          "Respons server tidak memiliki isi file dataset.",
        );
      }

      const reader = response.body.getReader();
      const chunks: Buffer[] = [];
      let totalBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new DatasetUrlError(
            "FILE_TOO_LARGE",
            `Ukuran dataset melebihi batas maksimal ${Math.round(maxBytes / (1024 * 1024))} MB.`,
            413,
          );
        }
        chunks.push(Buffer.from(value));
      }

      return {
        finalUrl: currentUrl.toString(),
        contentType: response.headers.get("content-type") ?? "",
        buffer: Buffer.concat(chunks),
      };
    }

    throw new DatasetUrlError("REDIRECT_BLOCKED", "Redirect dataset ditolak.");
  } catch (error) {
    if (error instanceof DatasetUrlError) {
      throw error;
    }
    if (timedOut) {
      throw new DatasetUrlError(
        "DOWNLOAD_ERROR",
        `Unduhan dataset melebihi batas waktu ${Math.round(timeoutMs / 1000)} detik.`,
        504,
      );
    }
    if (externalSignal?.aborted) {
      throw new DatasetUrlError("DOWNLOAD_ERROR", "Unduhan dataset dibatalkan.");
    }
    throw new DatasetUrlError(
      "DOWNLOAD_ERROR",
      error instanceof Error
        ? `Gagal mengunduh dataset: ${error.message}`
        : "Gagal mengunduh dataset.",
      502,
    );
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onAbort);
  }
}
