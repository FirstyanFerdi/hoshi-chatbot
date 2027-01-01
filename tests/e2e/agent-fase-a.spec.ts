import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

function sendToolCall(
  res: http.ServerResponse,
  id: string,
  name: string,
  args: Record<string, unknown>,
) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.write(
    `data: ${JSON.stringify({
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id,
                function: {
                  name,
                  arguments: JSON.stringify(args),
                },
              },
            ],
          },
        },
      ],
    })}\n\n`,
  );
  res.write(
    `data: ${JSON.stringify({
      choices: [{ delta: {}, finish_reason: "tool_calls" }],
      usage: { prompt_tokens: 35, completion_tokens: 18 },
    })}\n\n`,
  );
  res.write("data: [DONE]\n\n");
  res.end();
}

function sendTextReply(res: http.ServerResponse, text: string) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.write(
    `data: ${JSON.stringify({
      choices: [{ delta: { content: text } }],
    })}\n\n`,
  );
  res.write(
    `data: ${JSON.stringify({
      choices: [{ delta: {}, finish_reason: "stop" }],
      usage: { prompt_tokens: 25, completion_tokens: 10 },
    })}\n\n`,
  );
  res.write("data: [DONE]\n\n");
  res.end();
}

test("Fase A UI: Rencana Dulu (edit, persist, kunci wajib, toggle opsional, approve) & Self-Correction nyata", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);

  let callCount = 0;
  let capturedSystemPrompt = "";
  const mockServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-fase-a" }] }));
      return;
    }

    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        callCount += 1;
        try {
          const parsed = JSON.parse(body) as {
            messages?: Array<{ role?: string; content?: string }>;
          };
          const sys = parsed.messages?.find((m) => m.role === "system")?.content ?? "";
          if (!capturedSystemPrompt && sys) capturedSystemPrompt = sys;
        } catch {
          // ignore
        }

        // 1: sengaja jalankan skrip Python gagal (KeyError) untuk memicu self-correction nyata
        if (callCount === 1) {
          sendToolCall(res, "fa_1", "run_python", {
            phase: "analysis",
            scriptPath: "scripts/00_bad.py",
            code: "d = {'a': 1}\nprint(d['kolom_hilang'])\n",
          });
          return;
        }

        // 2: setelah self-correction 1/3, perbaiki skrip dan berhasil
        if (callCount === 2) {
          sendToolCall(res, "fa_2", "run_python", {
            phase: "analysis",
            scriptPath: "scripts/00_fixed.py",
            code: "d = {'a': 1}\nprint('perbaikan berhasil:', d['a'])\n",
          });
          return;
        }

        sendTextReply(res, "Self-correction selesai dan diverifikasi di sandbox.");
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const port = (mockServer.address() as AddressInfo).port;

  const projRes = await request.post("/api/projects", {
    data: {
      name: "E2E Fase A Workspace",
      description: "Project sementara pengujian E2E Fase A.",
    },
  });
  expect(projRes.status()).toBe(201);
  const projectId = ((await projRes.json()) as { data: { id: string } }).data.id;

  const provRes = await request.post("/api/providers", {
    data: {
      name: "Mock Fase A E2E",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "mock-fase-a",
      supportsTools: true,
      supportsVision: false,
    },
  });
  expect(provRes.status()).toBe(201);
  const providerId = ((await provRes.json()) as { data: { id: string } }).data.id;

  let runId: string | null = null;

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/agent");

    // Default checkbox "Tinjau rencana sebelum eksekusi" aktif
    const reviewCheckbox = page.getByLabel("Tinjau rencana sebelum eksekusi");
    await expect(reviewCheckbox).toBeChecked();

    await page.getByLabel("Project Workspace").selectOption(projectId);
    await page.getByLabel("Provider LLM").selectOption(providerId);
    await page.getByLabel("Model LLM").fill("mock-fase-a");
    await page.getByLabel("Batas Langkah (5–100)").fill("6");
    await page.getByLabel("Random Seed").fill("77");
    await page
      .getByLabel("Tujuan Analisis & Pemodelan")
      .fill("Uji Fase A rencana dulu, seed kustom, dan self-correction.");

    await page.getByRole("button", { name: "Buat Draft Rencana" }).click();
    await expect(page).toHaveURL(/\/agent\/[0-9a-f-]{36}$/, { timeout: 15_000 });
    runId = page.url().split("/agent/")[1] ?? null;
    expect(runId).toBeTruthy();

    // Sebelum disetujui, agent tidak boleh memanggil LLM!
    expect(callCount).toBe(0);

    const planRegion = page.getByRole("region", { name: "Rencana eksekusi Data Agent" });
    await expect(planRegion).toBeVisible();
    await expect(planRegion.getByText(/Gate Check Keras/)).toBeVisible();

    // Edit seed, catatan langkah 1.1, dan matikan langkah opsional 1.6
    await planRegion.getByLabel("Random Seed").fill("123");
    await planRegion.locator("#plan-note-1-1").fill("Perhatikan ketidakseimbangan kelas");
    await planRegion.getByLabel(/Aktifkan langkah opsional 1\.6/).uncheck();
    await planRegion.getByRole("button", { name: "Simpan Draft" }).click();
    await expect(planRegion.getByText("Draft rencana berhasil disimpan.")).toBeVisible();

    // Reload dan pastikan edit tetap tersimpan dari PostgreSQL
    await page.reload();
    await expect(planRegion.getByLabel("Random Seed")).toHaveValue("123");
    await expect(planRegion.locator("#plan-note-1-1")).toHaveValue(
      "Perhatikan ketidakseimbangan kelas",
    );
    await expect(planRegion.getByLabel(/Aktifkan langkah opsional 1\.6/)).not.toBeChecked();

    // Setujui rencana -> agent langsung mulai & memicu self-correction 1/3
    await planRegion.getByRole("button", { name: "Setujui Rencana & Mulai" }).click();
    await expect(planRegion).toBeHidden({ timeout: 15_000 });

    await expect(page.getByText(/Self-Correction 1\/3/).first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText(/Nama kolom tidak ditemukan/).first()).toBeVisible();
    await expect(page.getByText(/perbaikan berhasil: 1/).first()).toBeVisible({
      timeout: 30_000,
    });

    // Pastikan catatan & seed benar-benar diinjeksikan ke prompt orkestrator
    expect(capturedSystemPrompt).toContain("RANDOM SEED REPRODUSIBILITAS: 123");
    expect(capturedSystemPrompt).toContain("Perhatikan ketidakseimbangan kelas");

    // Cek kartu kecerdasan di tab Model & Prediksi
    await page.getByRole("tab", { name: /Model & Prediksi/ }).click();
    const mainArea = page.getByRole("main");
    await expect(
      mainArea.getByRole("heading", { name: /Audit Data Leakage & Overfitting/ }),
    ).toBeVisible();
    await expect(
      mainArea.getByRole("heading", { name: /Penjelasan Model/ }),
    ).toBeVisible();

    // Responsif 390px tanpa horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  } finally {
    if (runId) {
      await request.delete(`/api/agent/runs/${runId}`).catch(() => undefined);
    }
    await request.delete(`/api/providers/${providerId}`).catch(() => undefined);
    await request.delete(`/api/projects/${projectId}`).catch(() => undefined);
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
