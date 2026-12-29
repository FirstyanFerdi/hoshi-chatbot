import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  MAX_AGENT_STEPS,
  runAgentLoop,
  TOOL_TIMEOUT_MS,
  type AgentLoopEvent,
} from "@/server/agent/loop";
import { toLLMToolDefinitions } from "@/server/agent/registry";
import {
  calculatorTool,
  currentTimeTool,
  webSearchTool,
} from "@/server/agent/tools";
import type { AgentTool } from "@/server/agent/types";
import type { LLMAdapter, LLMEvent, LLMProviderConfig, LLMRequest } from "@/server/llm/types";

const dummyProviderCfg: LLMProviderConfig = {
  type: "openai_compatible",
  baseUrl: "http://127.0.0.1:9999/v1",
  supportsTools: true,
};

function createMockAdapter(
  handler: (req: LLMRequest, callIndex: number, signal?: AbortSignal) => LLMEvent[],
): { adapter: LLMAdapter; requests: LLMRequest[] } {
  const requests: LLMRequest[] = [];
  let callIndex = 0;

  const adapter: LLMAdapter = {
    async listModels() {
      return ["mock-model"];
    },
    async test() {
      return { ok: true, modelsCount: 1, message: "ok" };
    },
    async *stream(_cfg, req, signal) {
      callIndex += 1;
      requests.push({
        ...req,
        messages: [...req.messages],
        tools: req.tools ? [...req.tools] : undefined,
      });
      const events = handler(req, callIndex, signal);
      for (const ev of events) {
        yield ev;
      }
    },
  };

  return { adapter, requests };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("agent registry & tools", () => {
  it("toLLMToolDefinitions menghapus $schema dan additionalProperties", () => {
    const defs = toLLMToolDefinitions([calculatorTool, currentTimeTool]);
    expect(defs).toHaveLength(2);
    for (const def of defs) {
      expect(def.parameters.type).toBe("object");
      expect(def.parameters).not.toHaveProperty("$schema");
      expect(def.parameters).not.toHaveProperty("additionalProperties");
    }
  });

  it("current_time mendukung timezone valid dan fallback ke UTC", async () => {
    const controller = new AbortController();
    const ok = await currentTimeTool.execute(
      { timezone: "Asia/Jakarta" },
      { signal: controller.signal },
    );
    expect(ok.data.timezone).toBe("Asia/Jakarta");
    expect(typeof ok.data.iso).toBe("string");

    const fallback = await currentTimeTool.execute(
      { timezone: "Mars/Olympus" },
      { signal: controller.signal },
    );
    expect(fallback.data.timezone).toBe("UTC");
  });

  it("web_search nonaktif jika TAVILY_API_KEY kosong", () => {
    vi.stubEnv("TAVILY_API_KEY", "");
    expect(webSearchTool.isAvailable().available).toBe(false);

    vi.stubEnv("TAVILY_API_KEY", "tvly-test-key");
    expect(webSearchTool.isAvailable().available).toBe(true);
  });
});

describe("runAgentLoop", () => {
  it("menjalankan tool_call -> tool_result -> jawaban akhir dan menjumlah token", async () => {
    const emitted: AgentLoopEvent[] = [];
    const { adapter, requests } = createMockAdapter((_req, idx) => {
      if (idx === 1) {
        return [
          {
            type: "tool_call",
            id: "call_calc_1",
            name: "calculator",
            arguments: JSON.stringify({ expression: "(12 + 8) * sqrt(16)" }),
          },
          { type: "usage", inputTokens: 100, outputTokens: 20 },
          { type: "done", finishReason: "tool_calls" },
        ];
      }
      return [
        { type: "delta", text: "Hasilnya " },
        { type: "delta", text: "80." },
        { type: "usage", inputTokens: 140, outputTokens: 15 },
        { type: "done", finishReason: "stop" },
      ];
    });

    const result = await runAgentLoop({
      adapter,
      providerCfg: dummyProviderCfg,
      model: "mock-model",
      systemPrompt: "Anda asisten cerdas.",
      messages: [{ role: "user", content: "Hitung (12+8)*sqrt(16)" }],
      tools: [calculatorTool],
      signal: new AbortController().signal,
      emit: (e) => emitted.push(e),
    });

    expect(result.finalStatus).toBe("completed");
    expect(result.content).toBe("Hasilnya 80.");
    expect(result.inputTokens).toBe(240);
    expect(result.outputTokens).toBe(35);

    const toolMsg = requests[1]?.messages.find((m) => m.role === "tool");
    expect(toolMsg).toBeDefined();
    expect(JSON.parse(String(toolMsg?.content))).toEqual({
      expression: "(12 + 8) * sqrt(16)",
      result: 80,
    });

    expect(emitted.some((e) => e.type === "tool_start" && e.name === "calculator")).toBe(true);
    expect(emitted.some((e) => e.type === "tool_result" && e.ok && e.summary.includes("= 80"))).toBe(true);
    expect(result.traces.some((t) => t.kind === "tool_result" && t.name === "calculator")).toBe(true);
  });

  it("mengembalikan error JSON/Zod/eksekusi/tool tidak dikenal ke model tanpa gagal", async () => {
    const { adapter, requests } = createMockAdapter((_req, idx) => {
      if (idx === 1) {
        return [
          { type: "tool_call", id: "c1", name: "calculator", arguments: "{bukan-json" },
          { type: "tool_call", id: "c2", name: "calculator", arguments: '{"expression":""}' },
          { type: "tool_call", id: "c3", name: "calculator", arguments: '{"expression":"10/0"}' },
          { type: "tool_call", id: "c4", name: "tool_tidak_ada", arguments: "{}" },
          { type: "done", finishReason: "tool_calls" },
        ];
      }
      return [
        { type: "delta", text: "Saya mendeteksi beberapa kesalahan tool." },
        { type: "done", finishReason: "stop" },
      ];
    });

    const result = await runAgentLoop({
      adapter,
      providerCfg: dummyProviderCfg,
      model: "mock-model",
      systemPrompt: "Sistem",
      messages: [{ role: "user", content: "Uji error" }],
      tools: [calculatorTool],
      signal: new AbortController().signal,
      emit: () => {},
    });

    expect(result.finalStatus).toBe("completed");
    expect(result.content).toBe("Saya mendeteksi beberapa kesalahan tool.");

    const toolMsgs = requests[1]?.messages.filter((m) => m.role === "tool") ?? [];
    expect(toolMsgs).toHaveLength(4);
    for (const msg of toolMsgs) {
      const parsed = JSON.parse(String(msg.content)) as { error?: string };
      expect(typeof parsed.error).toBe("string");
      expect(parsed.error!.length).toBeGreaterThan(0);
    }

    const errorTraces = result.traces.filter((t) => t.kind === "error");
    expect(errorTraces).toHaveLength(4);
  });

  it("membatasi loop hingga MAX_AGENT_STEPS dan melepas tools pada langkah terakhir", async () => {
    const emitted: AgentLoopEvent[] = [];
    const { adapter, requests } = createMockAdapter((req, idx) => {
      if (req.tools && req.tools.length > 0) {
        return [
          {
            type: "tool_call",
            id: `loop_${idx}`,
            name: "calculator",
            arguments: `{"expression":"${idx} + 1"}`,
          },
          { type: "done", finishReason: "tool_calls" },
        ];
      }
      return [
        { type: "delta", text: "Selesai di batas langkah." },
        { type: "done", finishReason: "stop" },
      ];
    });

    const result = await runAgentLoop({
      adapter,
      providerCfg: dummyProviderCfg,
      model: "mock-model",
      systemPrompt: "Sistem",
      messages: [{ role: "user", content: "Terus panggil tool" }],
      tools: [calculatorTool],
      signal: new AbortController().signal,
      emit: (e) => emitted.push(e),
    });

    expect(requests).toHaveLength(MAX_AGENT_STEPS);
    expect(requests[MAX_AGENT_STEPS - 2]?.tools).toBeDefined();
    expect(requests[MAX_AGENT_STEPS - 1]?.tools).toBeUndefined();
    expect(result.finalStatus).toBe("completed");
    expect(result.content).toBe("Selesai di batas langkah.");
    expect(emitted.some((e) => e.type === "status" && e.name === "max_steps")).toBe(true);
  });

  it("menangani timeout tool dan mengirim error timeout kembali ke model", async () => {
    vi.useFakeTimers();

    const slowTool: AgentTool = {
      name: "slow_tool",
      label: "Slow Tool",
      description: "Tool lambat untuk uji timeout",
      schema: z.object({}),
      isAvailable: () => ({ available: true }),
      execute: (_args, ctx) =>
        new Promise((_resolve, reject) => {
          ctx.signal.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    };

    const { adapter, requests } = createMockAdapter((_req, idx) => {
      if (idx === 1) {
        return [
          { type: "tool_call", id: "slow_1", name: "slow_tool", arguments: "{}" },
          { type: "done", finishReason: "tool_calls" },
        ];
      }
      return [
        { type: "delta", text: "Tool timeout ditangani." },
        { type: "done", finishReason: "stop" },
      ];
    });

    const loopPromise = runAgentLoop({
      adapter,
      providerCfg: dummyProviderCfg,
      model: "mock-model",
      systemPrompt: "Sistem",
      messages: [{ role: "user", content: "Jalankan tool lambat" }],
      tools: [slowTool],
      signal: new AbortController().signal,
      emit: () => {},
    });

    await vi.advanceTimersByTimeAsync(TOOL_TIMEOUT_MS + 50);
    const result = await loopPromise;

    expect(result.finalStatus).toBe("completed");
    const toolMsg = requests[1]?.messages.find((m) => m.role === "tool");
    expect(String(toolMsg?.content)).toMatch(/batas waktu 20 detik/i);
  });

  it("berhenti bersih dengan status stopped jika AbortSignal dibatalkan", async () => {
    const controller = new AbortController();
    const { adapter } = createMockAdapter(() => {
      controller.abort();
      return [{ type: "delta", text: "potongan" }];
    });

    const result = await runAgentLoop({
      adapter,
      providerCfg: dummyProviderCfg,
      model: "mock-model",
      systemPrompt: "Sistem",
      messages: [{ role: "user", content: "Tes stop" }],
      tools: [calculatorTool],
      signal: controller.signal,
      emit: () => {},
    });

    expect(result.finalStatus).toBe("stopped");
  });
});
