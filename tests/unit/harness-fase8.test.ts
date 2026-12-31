import http from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkOperation1Gate } from "@/server/harness/gate";
import {
  loadHarnessDocuments,
  parseOperationMarkdown,
} from "@/server/harness/loader";
import { PROVIDER_PRESETS } from "@/server/llm/presets";
import { getLLMAdapter } from "@/server/llm/registry";
import type { LLMEvent } from "@/server/llm/types";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "hoshi-gate-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe("Fase 8: preset NVIDIA & xAI dan fallback stream_options", () => {
  it("memuat preset NVIDIA NIM dan xAI Grok sesuai base URL resmi", () => {
    const nvidia = PROVIDER_PRESETS.find((p) => p.id === "nvidia");
    const xai = PROVIDER_PRESETS.find((p) => p.id === "xai");

    expect(nvidia).toMatchObject({
      type: "openai_compatible",
      baseUrl: "https://integrate.api.nvidia.com/v1",
      requiresKey: true,
      supportsTools: true,
    });
    expect(xai).toMatchObject({
      type: "openai_compatible",
      baseUrl: "https://api.x.ai/v1",
      requiresKey: true,
      supportsTools: true,
    });
  });

  it("openai_compatible melakukan retry sekali tanpa stream_options bila HTTP 400 menolaknya", async () => {
    const seenBodies: Array<Record<string, unknown>> = [];
    const server = http.createServer((req, res) => {
      if (req.url === "/v1/chat/completions" && req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
          const parsed = JSON.parse(body) as Record<string, unknown>;
          seenBodies.push(parsed);
          if ("stream_options" in parsed) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                error: { message: "Unsupported parameter: stream_options" },
              }),
            );
            return;
          }
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write('data: {"choices":[{"delta":{"content":"Fallback sukses"}}]}\n\n');
          res.write("data: [DONE]\n\n");
          res.end();
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;

    try {
      const adapter = getLLMAdapter("openai_compatible");
      const events: LLMEvent[] = [];
      for await (const ev of adapter.stream(
        {
          type: "openai_compatible",
          baseUrl: `http://127.0.0.1:${port}/v1`,
          apiKey: "dummy-nvidia-key-12345",
        },
        {
          model: "mock-nim",
          messages: [{ role: "user", content: "Halo" }],
        },
      )) {
        events.push(ev);
      }

      expect(seenBodies).toHaveLength(2);
      expect(seenBodies[0]).toHaveProperty("stream_options");
      expect(seenBodies[1]).not.toHaveProperty("stream_options");
      expect(events).toEqual([
        { type: "delta", text: "Fallback sukses" },
        { type: "done", finishReason: undefined },
      ]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("Fase 8: harness loader & deterministic gate checker", () => {
  it("memuat MASTER_PROMPT, OPERASI_1 (8 langkah), dan OPERASI_2 (8 langkah) lengkap", async () => {
    const docs = await loadHarnessDocuments();
    expect(docs.masterPrompt).toContain("Gate Check");
    expect(docs.operation1Steps).toHaveLength(8);
    expect(docs.operation2Steps).toHaveLength(8);

    for (const step of [...docs.operation1Steps, ...docs.operation2Steps]) {
      expect(step.tujuan.length).toBeGreaterThan(5);
      expect(step.input.length).toBeGreaterThan(3);
      expect(step.tools.length).toBeGreaterThan(0);
      expect(step.expectedOutputs.length).toBeGreaterThan(0);
      expect(step.kriteriaSelesai.length).toBeGreaterThan(5);
      expect(step.prompt.length).toBeGreaterThan(10);
    }

    expect(docs.operation1Steps.map((s) => s.stepKey)).toEqual([
      "pahami_tujuan_target",
      "cari_unduh_data",
      "periksa_data",
      "bersihkan_data",
      "eda",
      "uji_statistik",
      "visualisasi",
      "laporan_temuan",
    ]);
    expect(docs.operation2Steps.map((s) => s.stepKey)).toEqual([
      "tentukan_jenis_masalah",
      "split_data",
      "preprocessing_train_only",
      "latih_kandidat",
      "evaluasi_validation",
      "pilih_model_terbaik",
      "uji_test_sekali",
      "deploy_model",
    ]);
  });

  it("menolak markdown harness yang tidak lengkap", () => {
    expect(() =>
      parseOperationMarkdown("## Langkah 1: tes — Kurang field\n- **Tujuan**: saja\n", 1),
    ).toThrow(/tidak lengkap/i);
    expect(() => parseOperationMarkdown("# Tanpa langkah", 1)).toThrow(
      /tidak memiliki bagian/i,
    );
  });

  it("gate checker memblokir Operasi 2 saat output hilang/invalid dan lulus bila semua valid", async () => {
    const docs = await loadHarnessDocuments();
    const ws = await makeTempDir();

    // Kosong -> harus gagal
    const failedEmpty = await checkOperation1Gate(ws, docs.operation1Steps);
    expect(failedEmpty.passed).toBe(false);
    expect(failedEmpty.missing.length).toBeGreaterThan(0);

    // Tulis seluruh file output wajib, tapi rusak SOURCES.json & chart 0 byte
    for (const step of docs.operation1Steps) {
      for (const rel of step.expectedOutputs) {
        const abs = path.join(ws, rel);
        await mkdir(path.dirname(abs), { recursive: true });
        if (rel === "data/raw/SOURCES.json") {
          await writeFile(abs, "{rusak", "utf-8");
        } else if (rel.endsWith(".json")) {
          await writeFile(abs, JSON.stringify({ ok: true }), "utf-8");
        } else if (rel.endsWith(".png")) {
          await writeFile(abs, Buffer.alloc(0));
        } else {
          await writeFile(abs, "isi valid\n", "utf-8");
        }
      }
    }

    const failedInvalid = await checkOperation1Gate(ws, docs.operation1Steps);
    expect(failedInvalid.passed).toBe(false);
    expect(failedInvalid.invalid.some((x) => x.includes("SOURCES.json"))).toBe(true);
    expect(failedInvalid.missing.some((x) => x.includes("data/raw/*.{csv"))).toBe(true);

    // Perbaiki JSON, tambah dataset nyata di data/raw/, isi PNG > 0 byte -> lulus!
    await writeFile(
      path.join(ws, "data/raw/SOURCES.json"),
      JSON.stringify([{ filename: "data.csv", source: "local", license: "MIT" }]),
      "utf-8",
    );
    await writeFile(path.join(ws, "data/raw/data.csv"), "a,b\n1,2\n", "utf-8");
    await writeFile(
      path.join(ws, "artifacts/charts/eda_summary.png"),
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );

    const passed = await checkOperation1Gate(ws, docs.operation1Steps);
    expect(passed.passed).toBe(true);
    expect(passed.missing).toEqual([]);
    expect(passed.invalid).toEqual([]);
    expect(passed.rawDataFiles).toEqual(["data.csv"]);
    expect(passed.chartFiles).toEqual(["eda_summary.png"]);
  });
});
