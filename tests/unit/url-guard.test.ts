import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildEndpointUrl,
  normalizeBaseUrl,
  safeFetch,
  validateBaseUrl,
} from "@/lib/url-guard";

describe("url-guard & safeFetch", () => {
  let targetHitCount = 0;
  let server: http.Server;
  let otherServer: http.Server;
  let serverUrl: string;
  let otherUrl: string;

  beforeAll(async () => {
    otherServer = http.createServer((_req, res) => {
      targetHitCount += 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ leaked: true }));
    });
    await new Promise<void>((resolve) => otherServer.listen(0, "127.0.0.1", resolve));
    const otherPort = (otherServer.address() as AddressInfo).port;
    otherUrl = `http://127.0.0.1:${otherPort}`;

    server = http.createServer((req, res) => {
      if (req.url === "/cross-redirect") {
        res.writeHead(302, { Location: `${otherUrl}/capture` });
        res.end();
        return;
      }
      if (req.url === "/same-redirect") {
        res.writeHead(302, { Location: "/ok" });
        res.end();
        return;
      }
      if (req.url === "/slow") {
        setTimeout(() => {
          res.writeHead(200);
          res.end("late");
        }, 500);
        return;
      }
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("ok");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    serverUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => otherServer.close(() => resolve()));
  });

  it("hanya mengizinkan protokol http/https tanpa kredensial", () => {
    expect(normalizeBaseUrl("http://localhost:11434/v1///")).toBe(
      "http://localhost:11434/v1",
    );
    expect(buildEndpointUrl("https://api.example.com/v1/", "/models").toString()).toBe(
      "https://api.example.com/v1/models",
    );
    expect(() => validateBaseUrl("file:///etc/passwd")).toThrow(/http/i);
    expect(() => validateBaseUrl("ftp://example.com")).toThrow(/http/i);
    expect(() => validateBaseUrl("https://user:pass@example.com")).toThrow(/kredensial/i);
  });

  it("menolak redirect lintas host agar API key tidak bocor", async () => {
    targetHitCount = 0;
    await expect(
      safeFetch(`${serverUrl}/cross-redirect`, {
        headers: { Authorization: "Bearer dummy-should-not-leak" },
      }),
    ).rejects.toThrow(/host lain/i);
    expect(targetHitCount).toBe(0);
  });

  it("mengizinkan redirect ke origin yang sama", async () => {
    const res = await safeFetch(`${serverUrl}/same-redirect`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
  });

  it("menghormati batas timeout", async () => {
    await expect(
      safeFetch(`${serverUrl}/slow`, { timeoutMs: 80 }),
    ).rejects.toThrow(/batas/i);
  });
});
