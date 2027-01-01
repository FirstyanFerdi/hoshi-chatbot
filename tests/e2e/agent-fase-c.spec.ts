import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

function sendToolCalls(
  res: http.ServerResponse,
  calls: Array<{ id: string; name: string; args: Record<string, unknown> }>,
  tokens = { in: 40, out: 25 },
) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  calls.forEach((c, idx) => {
    res.write(
      `data: ${JSON.stringify({
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: idx,
                  id: c.id,
                  function: { name: c.name, arguments: JSON.stringify(c.args) },
                },
              ],
            },
          },
        ],
      })}\n\n`,
    );
  });
  res.write(
    `data: ${JSON.stringify({
      choices: [{ delta: {}, finish_reason: "tool_calls" }],
      usage: { prompt_tokens: tokens.in, completion_tokens: tokens.out },
    })}\n\n`,
  );
  res.write("data: [DONE]\n\n");
  res.end();
}

function sendText(res: http.ServerResponse, text: string, tokens = { in: 25, out: 15 }) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);
  res.write(
    `data: ${JSON.stringify({
      choices: [{ delta: {}, finish_reason: "stop" }],
      usage: { prompt_tokens: tokens.in, completion_tokens: tokens.out },
    })}\n\n`,
  );
  res.write("data: [DONE]\n\n");
  res.end();
}

function parseStep(messages: Array<{ role?: string; content?: string }>) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role === "user" && typeof m.content === "string") {
      const match = /Operasi\s+(\d+),\s*Langkah\s+(\d+)/i.exec(m.content);
      if (match) return { op: Number(match[1]), step: Number(match[2]) };
    }
  }
  return { op: 1, step: 1 };
}

test("Fase C E2E: Timeline Live, Ekspor PDF/DOCX/.ipynb valid, dan Perbandingan 2 LLM workspace terpisah", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);

  const sentByModel = new Map<string, Set<string>>();
  const mockServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-cmp-a" }, { id: "mock-cmp-b" }] }));
      return;
    }
    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const parsed = JSON.parse(body) as {
          model?: string;
          messages?: Array<{ role?: string; content?: string }>;
        };
        const modelKey = parsed.model ?? "unknown";
        let sent = sentByModel.get(modelKey);
        if (!sent) {
          sent = new Set();
          sentByModel.set(modelKey, sent);
        }
        const tok = modelKey === "mock-cmp-a" ? { in: 60, out: 30 } : { in: 90, out: 45 };
        const { op, step } = parseStep(parsed.messages ?? []);

        const once = (
          key: string,
          calls: Array<{ id: string; name: string; args: Record<string, unknown> }>,
        ) => {
          if (sent!.has(key)) {
            sendText(res, `Selesai ${op}.${step} (${modelKey})`, tok);
            return;
          }
          sent!.add(key);
          sendToolCalls(res, calls, tok);
        };

        if (op === 1 && step === 1) {
          return once("1.1", [
            { id: `${modelKey}-11`, name: "write_file", args: { path: "state/problem_spec.json", content: `{"goal":"Compare ${modelKey}","target_hint":"target"}` } },
          ]);
        }
        if (op === 1 && step === 2) {
          return once("1.2", [{ id: `${modelKey}-12`, name: "list_files", args: { path: "data/raw" } }]);
        }
        if (op === 1 && step === 3) {
          return once("1.3", [
            { id: `${modelKey}-13w`, name: "write_file", args: { path: "scripts/01_inspect.py", content: "import pandas as pd\ndf = pd.read_csv('data/raw/cmp_sample.csv')\nprint('shape', df.shape)\n" } },
            { id: `${modelKey}-13r`, name: "run_python", args: { scriptPath: "scripts/01_inspect.py", phase: "analysis" } },
            { id: `${modelKey}-13m`, name: "write_file", args: { path: "reports/01_inspeksi_data.md", content: "# Inspeksi\nBaris: 6, Kolom: 3." } },
          ]);
        }
        sendText(res, `Berhenti di langkah ${op}.${step} untuk pengujian Fase C.`, tok);
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const port = (mockServer.address() as AddressInfo).port;

  const srcProjRes = await request.post("/api/projects", {
    data: { name: "E2E Fase C Source", description: "Sumber dataset perbandingan." },
  });
  const srcProjectId = ((await srcProjRes.json()) as { data: { id: string } }).data.id;

  const provRes = await request.post("/api/providers", {
    data: {
      name: "Mock Fase C E2E",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "mock-cmp-a",
      supportsTools: true,
      supportsVision: false,
    },
  });
  const providerId = ((await provRes.json()) as { data: { id: string } }).data.id;

  const upRes = await request.post("/api/agent/datasets/upload", {
    multipart: {
      projectId: srcProjectId,
      source: "sintetis Fase C",
      license: "MIT",
      file: {
        name: "cmp_sample.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("x1,x2,target\n1,2,0\n2,3,1\n3,4,0\n4,5,1\n5,6,0\n6,7,1\n"),
      },
    },
  });
  expect(upRes.status()).toBe(201);

  let comparisonId: string | null = null;

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/agent");

    // Tab Bandingkan LLM
    await page.getByRole("tab", { name: "Bandingkan LLM" }).click();
    await page.getByLabel("Label Perbandingan").fill("E2E Model A vs Model B");
    await page.getByLabel("Random Seed").fill("314");
    await page.getByLabel("Batas Langkah").fill("8");
    await page.getByLabel("Project Sumber Dataset").selectOption(srcProjectId);
    await expect(page.getByLabel("File Dataset di data/raw/")).toHaveValue("cmp_sample.csv");
    await page.getByLabel("Provider Model A").selectOption(providerId);
    await page.getByLabel("Nama Model A").fill("mock-cmp-a");
    await page.getByLabel("Provider Model B").selectOption(providerId);
    await page.getByLabel("Nama Model B").fill("mock-cmp-b");
    await page
      .getByLabel("Tujuan Analisis (Sama untuk Keduanya)")
      .fill("Bandingkan dua model LLM pada dataset identik dengan seed sama.");

    await page.getByRole("button", { name: "Mulai Perbandingan 2 LLM" }).click();
    await expect(page).toHaveURL(/\/agent\/compare\/[0-9a-f-]{36}$/, { timeout: 15_000 });
    comparisonId = page.url().split("/agent/compare/")[1] ?? null;
    expect(comparisonId).toBeTruthy();

    // Tunggu sampai keduanya berhenti di batas langkah 8
    await expect
      .poll(
        async () => {
          const r = await request.get(`/api/agent/comparisons/${comparisonId}`);
          const d = ((await r.json()) as { data: { status: string } }).data;
          return d.status;
        },
        { timeout: 60_000 },
      )
      .toMatch(/^(finished|paused|completed)$/);

    const cmpData = (
      (await (await request.get(`/api/agent/comparisons/${comparisonId}`)).json()) as {
        data: {
          projectAId: string;
          projectBId: string;
          runAId: string;
          runBId: string;
          summary: {
            a: { inputTokens: number };
            b: { inputTokens: number };
            separateWorkspaces: boolean;
          };
        };
      }
    ).data;

    expect(cmpData.projectAId).not.toBe(cmpData.projectBId);
    expect(cmpData.runAId).not.toBe(cmpData.runBId);
    expect(cmpData.summary.separateWorkspaces).toBe(true);
    expect(cmpData.summary.a.inputTokens).toBeGreaterThan(0);
    expect(cmpData.summary.b.inputTokens).toBeGreaterThan(0);
    // Token model B (90/call) berbeda dari model A (60/call)
    expect(cmpData.summary.b.inputTokens).toBeGreaterThan(cmpData.summary.a.inputTokens);

    await page.reload();
    await expect(page.getByText(/Workspace Terpisah: YA/)).toBeVisible();
    await expect(page.getByText("mock-cmp-a")).toBeVisible();
    await expect(page.getByText("mock-cmp-b")).toBeVisible();

    // Responsif 390px tanpa horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);

    // Buka Run A -> cek tab Timeline & ekspor nyata PDF, DOCX, .ipynb!
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/agent/${cmpData.runAId}`);
    await page.getByRole("tab", { name: "Timeline" }).click();
    await expect(
      page.getByRole("heading", { name: /Timeline Eksekusi Agent/ }),
    ).toBeVisible();
    await expect(page.getByText(/1\. Pahami Tujuan dan Target|Pahami Tujuan dan Target/).first()).toBeVisible();

    // Uji ekspor PDF, DOCX, dan .ipynb langsung melalui API (header & magic bytes nyata!)
    const pdfRes = await request.post(`/api/agent/runs/${cmpData.runAId}/export/report`, {
      data: { format: "pdf" },
    });
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["x-content-type-options"]).toBe("nosniff");
    const pdfBuf = await pdfRes.body();
    expect(pdfBuf.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const docxRes = await request.post(`/api/agent/runs/${cmpData.runAId}/export/report`, {
      data: { format: "docx" },
    });
    expect(docxRes.status()).toBe(200);
    const docxBuf = await docxRes.body();
    expect(docxBuf[0]).toBe(0x50);
    expect(docxBuf[1]).toBe(0x4b);

    const nbRes = await request.get(`/api/agent/runs/${cmpData.runAId}/export/notebook`);
    expect(nbRes.status()).toBe(200);
    const nbJson = (await nbRes.json()) as {
      nbformat: number;
      cells: Array<{ cell_type: string; source: string[] | string }>;
    };
    expect(nbJson.nbformat).toBe(4);
    expect(nbJson.cells.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(nbJson)).toContain("01_inspect.py");
  } finally {
    if (comparisonId) {
      await request.delete(`/api/agent/comparisons/${comparisonId}`).catch(() => undefined);
    }
    await request.delete(`/api/providers/${providerId}`).catch(() => undefined);
    await request.delete(`/api/projects/${srcProjectId}`).catch(() => undefined);
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
