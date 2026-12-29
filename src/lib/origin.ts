import type { NextRequest } from "next/server";

const ALLOWED_LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function validateSameOrigin(request: NextRequest | Request): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    return false;
  }

  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    // Izinkan request non-browser/same-origin yang tidak mengirim header Origin.
    return true;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    return false;
  }

  if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
    return false;
  }

  const hostHeader = request.headers.get("host");
  if (hostHeader && originUrl.host === hostHeader) {
    return true;
  }

  const reqUrl = new URL(request.url);
  if (originUrl.origin === reqUrl.origin) {
    return true;
  }

  // Izinkan loopback localhost <-> 127.0.0.1 pada port yang sama (akses lokal).
  const reqPort = reqUrl.port || (reqUrl.protocol === "https:" ? "443" : "80");
  const originPort = originUrl.port || (originUrl.protocol === "https:" ? "443" : "80");
  if (
    originPort === reqPort &&
    ALLOWED_LOCAL_HOSTNAMES.has(originUrl.hostname) &&
    ALLOWED_LOCAL_HOSTNAMES.has(reqUrl.hostname)
  ) {
    return true;
  }

  return false;
}
