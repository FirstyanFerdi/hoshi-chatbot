import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getLLMAdapter } from "@/server/llm/registry";
import type { LLMEvent } from "@/server/llm/types";

const DUMMY_KEY = "dummy-fake-key-for-mock-test-12345";

async function collect(stream: AsyncIterable<LLMEvent>): Promise<LLMEvent[]> {
  const events: LLMEvent[] = [];
  for await (const event of stream) {
    events.push(event);
  }
  return events;
}

describe("LLM adapters dengan server tiruan lokal", () => {
  let server: http.Server;
  let redirectTarget: http.Server;
  let baseUrl: string;
  let redirectTargetUrl: string;
  let redirectTargetHits = 0;
  let lastAnthropicBody: Record<string, unknown> | null = null;

  beforeAll(async () => {
    redirectTarget = http.createServer((_req, res) => {
      redirectTargetHits += 1;
      res.writeHead(200);
      res.end("nope");
    });
    await new Promise<void>((resolve) =>
      redirectTarget.listen(0, "127.0.0.1", resolve),
    );
    redirectTargetUrl = `http://127.0.0.1:${(redirectTarget.address() as AddressInfo).port}`;

    server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");

      if (url.pathname.startsWith("/status/401")) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: { message: `Invalid key ${DUMMY_KEY}` },
          }),
        );
        return;
      }

      if (url.pathname.startsWith("/status/429")) {
        res.writeHead(429, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Rate limit exceeded" } }));
        return;
      }

      if (url.pathname.startsWith("/redirect")) {
        res.writeHead(302, { Location: `${redirectTargetUrl}/steal` });
        res.end();
        return;
      }

      if (url.pathname.startsWith("/slow")) {
        setTimeout(() => {
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.end('data: {"choices":[{"delta":{"content":"late"}}]}\n\n');
        }, 500);
        return;
      }

      // OpenAI-compatible mock
      if (url.pathname === "/openai/v1/models") {
        if (req.headers.authorization !== `Bearer ${DUMMY_KEY}`) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: { message: "Unauthorized" } }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ data: [{ id: "mock-b" }, { id: "mock-a" }] }));
        return;
      }

      if (url.pathname === "/openai/v1/chat/completions") {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write('data: {"choices":[{"delta":{"reasoning_content":"cek"}}]}\n\n');
        res.write('data: {"choices":[{"delta":{"content":"Halo "}}]}\n\n');
        res.write('data: {"choices":[{"delta":{"content":"HOSHI"}}]}\n\n');
        res.write(
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"calc","arguments":"{\\"x\\":"}}]}}]}\n\n',
        );
        res.write(
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"2}"}}]},"finish_reason":"tool_calls"}]}\n\n',
        );
        res.write('data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":7}}\n\n');
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }

      // Anthropic mock
      if (url.pathname === "/anthropic/v1/models") {
        if (
          req.headers["x-api-key"] !== DUMMY_KEY ||
          req.headers["anthropic-version"] !== "2023-06-01"
        ) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: { message: "Invalid key" } }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ data: [{ id: "mock-claude" }] }));
        return;
      }

      if (url.pathname === "/anthropic/v1/messages") {
        let reqBody = "";
        req.on("data", (chunk) => {
          reqBody += chunk;
        });
        req.on("end", () => {
          try {
            lastAnthropicBody = JSON.parse(reqBody) as Record<string, unknown>;
          } catch {
            lastAnthropicBody = null;
          }
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write(
            'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":15,"output_tokens":0}}}\n\n',
          );
          res.write(
            'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hai Anthropic"}}\n\n',
          );
          res.write(
            'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"tu_1","name":"current_time","input":{}}}\n\n',
          );
          res.write(
            'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"tz\\":\\"Asia/Jakarta\\"}"}}\n\n',
          );
          res.write(
            'event: content_block_stop\ndata: {"type":"content_block_stop","index":1}\n\n',
          );
          res.write(
            'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":9}}\n\n',
          );
          res.write('event: message_stop\ndata: {"type":"message_stop"}\n\n');
          res.end();
        });
        return;
      }

      // Gemini mock
      if (url.pathname === "/gemini/v1beta/models") {
        if (url.searchParams.has("key")) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: { message: "Do not pass key in query" } }));
          return;
        }
        if (req.headers["x-goog-api-key"] !== DUMMY_KEY) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: { message: "Invalid key" } }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            models: [
              {
                name: "models/mock-gemini-chat",
                supportedGenerationMethods: ["generateContent"],
              },
              {
                name: "models/mock-embedding-only",
                supportedGenerationMethods: ["embedContent"],
              },
            ],
          }),
        );
        return;
      }

      if (url.pathname === "/gemini/v1beta/models/mock-gemini-chat:streamGenerateContent") {
        if (url.searchParams.get("alt") !== "sse" || url.searchParams.has("key")) {
          res.writeHead(400);
          res.end("bad params");
          return;
        }
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write(
          'data: {"candidates":[{"content":{"parts":[{"text":"Halo Gemini"}]}}]}\n\n',
        );
        res.write(
          'data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"calculator","args":{"expr":"2+2"}}}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":6}}\n\n',
        );
        res.end();
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Not found" } }));
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => redirectTarget.close(() => resolve()));
  });

  it("openai_compatible: listModels, test, streaming delta/reasoning/tool_call/usage", async () => {
    const adapter = getLLMAdapter("openai_compatible");
    const cfg = { type: "openai_compatible" as const, baseUrl: `${baseUrl}/openai/v1`, apiKey: DUMMY_KEY };

    expect(await adapter.listModels(cfg)).toEqual(["mock-a", "mock-b"]);
    expect((await adapter.test(cfg)).ok).toBe(true);

    const events = await collect(
      adapter.stream(cfg, { model: "mock-a", messages: [{ role: "user", content: "Hi" }] }),
    );
    expect(events).toEqual([
      { type: "reasoning", text: "cek" },
      { type: "delta", text: "Halo " },
      { type: "delta", text: "HOSHI" },
      { type: "tool_call", id: "call_1", name: "calc", arguments: '{"x":2}' },
      { type: "usage", inputTokens: 12, outputTokens: 7 },
      { type: "done", finishReason: "tool_calls" },
    ]);
  });

  it("anthropic: header wajib, listModels, streaming text/tool_use/usage", async () => {
    const adapter = getLLMAdapter("anthropic");
    const cfg = { type: "anthropic" as const, baseUrl: `${baseUrl}/anthropic/v1`, apiKey: DUMMY_KEY };

    expect(await adapter.listModels(cfg)).toEqual(["mock-claude"]);
    const events = await collect(
      adapter.stream(cfg, { model: "mock-claude", messages: [{ role: "user", content: "Hi" }] }),
    );
    expect(events).toEqual([
      { type: "delta", text: "Hai Anthropic" },
      {
        type: "tool_call",
        id: "tu_1",
        name: "current_time",
        arguments: '{"tz":"Asia/Jakarta"}',
      },
      { type: "usage", inputTokens: 15, outputTokens: 9 },
      { type: "done", finishReason: "tool_use" },
    ]);

    // Pastikan hasil tool paralel digabung ke satu pesan role "user"
    await collect(
      adapter.stream(cfg, {
        model: "mock-claude",
        messages: [
          { role: "user", content: "Hitung dan cek jam" },
          {
            role: "assistant",
            content: "",
            toolCalls: [
              { id: "t1", name: "calculator", arguments: '{"expression":"2+2"}' },
              { id: "t2", name: "current_time", arguments: "{}" },
            ],
          },
          { role: "tool", toolCallId: "t1", name: "calculator", content: '{"result":4}' },
          { role: "tool", toolCallId: "t2", name: "current_time", content: '{"iso":"2026-01-01"}' },
        ],
      }),
    );
    const sentMessages = lastAnthropicBody?.messages as Array<{
      role: string;
      content: unknown;
    }>;
    expect(sentMessages).toHaveLength(3);
    expect(sentMessages[2]?.role).toBe("user");
    expect(Array.isArray(sentMessages[2]?.content)).toBe(true);
    expect(sentMessages[2]?.content).toEqual([
      { type: "tool_result", tool_use_id: "t1", content: '{"result":4}' },
      { type: "tool_result", tool_use_id: "t2", content: '{"iso":"2026-01-01"}' },
    ]);
  });

  it("gemini: kirim key via header, filter model generateContent, streaming & tool_call", async () => {
    const adapter = getLLMAdapter("gemini");
    const cfg = { type: "gemini" as const, baseUrl: `${baseUrl}/gemini/v1beta`, apiKey: DUMMY_KEY };

    expect(await adapter.listModels(cfg)).toEqual(["mock-gemini-chat"]);
    const events = await collect(
      adapter.stream(cfg, { model: "mock-gemini-chat", messages: [{ role: "user", content: "Hi" }] }),
    );
    expect(events).toEqual([
      { type: "delta", text: "Halo Gemini" },
      {
        type: "tool_call",
        id: "gemini_call_1",
        name: "calculator",
        arguments: '{"expr":"2+2"}',
      },
      { type: "usage", inputTokens: 10, outputTokens: 6 },
      { type: "done", finishReason: "STOP" },
    ]);
  });

  it("memetakan error 401 (tanpa membocorkan key), 429, timeout, abort, dan redirect lintas host", async () => {
    const adapter = getLLMAdapter("openai_compatible");

    const err401 = await collect(
      adapter.stream(
        { type: "openai_compatible", baseUrl: `${baseUrl}/status/401`, apiKey: DUMMY_KEY },
        { model: "x", messages: [{ role: "user", content: "Hi" }] },
      ),
    );
    expect(err401[0]?.type).toBe("error");
    if (err401[0]?.type === "error") {
      expect(err401[0].code).toBe("AUTH_ERROR");
      expect(err401[0].message).not.toContain(DUMMY_KEY);
    }

    const err429 = await collect(
      adapter.stream(
        { type: "openai_compatible", baseUrl: `${baseUrl}/status/429`, apiKey: DUMMY_KEY },
        { model: "x", messages: [{ role: "user", content: "Hi" }] },
      ),
    );
    expect(err429[0]).toMatchObject({ type: "error", code: "RATE_LIMIT" });

    const errTimeout = await collect(
      adapter.stream(
        {
          type: "openai_compatible",
          baseUrl: `${baseUrl}/slow`,
          apiKey: DUMMY_KEY,
          timeoutMs: 80,
        },
        { model: "x", messages: [{ role: "user", content: "Hi" }] },
      ),
    );
    expect(errTimeout[0]).toMatchObject({ type: "error", code: "TIMEOUT" });

    const controller = new AbortController();
    setTimeout(() => controller.abort(), 40);
    const errAbort = await collect(
      adapter.stream(
        { type: "openai_compatible", baseUrl: `${baseUrl}/slow`, apiKey: DUMMY_KEY },
        { model: "x", messages: [{ role: "user", content: "Hi" }] },
        controller.signal,
      ),
    );
    expect(errAbort[0]).toMatchObject({ type: "error", code: "ABORTED" });

    redirectTargetHits = 0;
    const errRedirect = await collect(
      adapter.stream(
        { type: "openai_compatible", baseUrl: `${baseUrl}/redirect`, apiKey: DUMMY_KEY },
        { model: "x", messages: [{ role: "user", content: "Hi" }] },
      ),
    );
    expect(errRedirect[0]).toMatchObject({ type: "error", code: "REDIRECT_BLOCKED" });
    expect(redirectTargetHits).toBe(0);
  });
});
