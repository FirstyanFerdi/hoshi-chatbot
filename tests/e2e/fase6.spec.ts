import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

// PNG 1x1 transparan valid
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);

test("Fase 6: mode & skills, gambar vision guard, bandingkan model, Mermaid + fallback, dashboard/analytics/profile", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);

  const receivedRequests: Array<{
    model?: string;
    systemPrompt: string;
    hasImagePart: boolean;
  }> = [];

  const mockServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          data: [{ id: "model-alpha" }, { id: "model-beta" }],
        }),
      );
      return;
    }

    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const parsed = JSON.parse(body) as {
          model?: string;
          messages?: Array<{
            role: string;
            content: string | Array<{ type: string }>;
          }>;
        };
        const sysMsg = parsed.messages?.find((m) => m.role === "system");
        const systemPrompt =
          typeof sysMsg?.content === "string" ? sysMsg.content : "";
        const hasImagePart = Boolean(
          parsed.messages?.some(
            (m) =>
              Array.isArray(m.content) &&
              m.content.some((part) => part.type === "image_url"),
          ),
        );
        receivedRequests.push({
          model: parsed.model,
          systemPrompt,
          hasImagePart,
        });

        res.writeHead(200, { "Content-Type": "text/event-stream" });

        const reply =
          parsed.model === "model-beta"
            ? "Balasan dari Model B (beta)."
            : [
                hasImagePart
                  ? "Gambar berhasil diterima oleh model vision."
                  : "Balasan dari Model A (alpha).",
                "",
                "```mermaid",
                "flowchart LR",
                "  A[Mulai] --> B[Selesai]",
                "```",
                "",
                "```mermaid",
                "sintaks_rusak %%% -->",
                "```",
              ].join("\n");

        res.write(
          `data: ${JSON.stringify({
            choices: [{ delta: { content: reply } }],
          })}\n\n`,
        );
        res.write(
          `data: ${JSON.stringify({
            choices: [{ delta: {}, finish_reason: "stop" }],
            usage: { prompt_tokens: 40, completion_tokens: 30 },
          })}\n\n`,
        );
        res.write("data: [DONE]\n\n");
        res.end();
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const port = (mockServer.address() as AddressInfo).port;

  // Simpan settings asli untuk dipulihkan di finally
  const initialSettingsRes = await request.get("/api/settings");
  const initialSettings = (
    (await initialSettingsRes.json()) as {
      data: {
        profile: {
          displayName: string;
          systemPrompt: string;
          temperature: number;
          maxTokens: number;
        };
        usageLimits: { dailyTokenLimit: number; monthlyTokenLimit: number };
      };
    }
  ).data;

  const noVisionProvRes = await request.post("/api/providers", {
    data: {
      name: "Mock NoVision F6",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "model-alpha",
      supportsTools: false,
      supportsVision: false,
    },
  });
  const noVisionProviderId = (
    (await noVisionProvRes.json()) as { data: { id: string } }
  ).data.id;

  const visionProvRes = await request.post("/api/providers", {
    data: {
      name: "Mock Vision F6",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "model-alpha",
      supportsTools: false,
      supportsVision: true,
    },
  });
  const visionProviderId = (
    (await visionProvRes.json()) as { data: { id: string } }
  ).data.id;

  const projRes = await request.post("/api/projects", {
    data: {
      name: "Project F6 E2E",
      description: "Uji mode dan skill kustom.",
      status: "in_progress",
    },
  });
  const projectId = ((await projRes.json()) as { data: { id: string } }).data.id;

  let customSkillId: string | undefined;
  let uploadedAttachmentId: string | undefined;
  const createdConvIds: string[] = [];

  try {
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Profile & Batas Usage
    await page.goto("/profile");
    await page.getByLabel("Nama Tampilan").fill("Peserta Uji F6");
    await page.getByLabel("Batas Token Harian").fill("50000");
    await page.getByLabel("Batas Token Bulanan").fill("250000");
    const saveSettingsPromise = page.waitForResponse(
      (res) => res.url().includes("/api/settings") && res.request().method() === "PATCH",
    );
    await page.getByRole("button", { name: "Simpan Pengaturan" }).click();
    expect((await saveSettingsPromise).status()).toBe(200);
    await expect(
      page.getByText(/berhasil disimpan/i),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Nama Tampilan")).toHaveValue("Peserta Uji F6");

    // 2. CRUD Skill kustom di /settings#skills
    await page.goto("/settings#skills");
    await page.getByRole("button", { name: "Tambah Skill" }).click();
    await page.getByLabel("Nama Skill").fill("Gaya Ringkas F6");
    await page.getByLabel("Deskripsi Singkat").fill("Uji E2E skill kustom");
    await page
      .getByLabel("Instruksi Prompt")
      .fill("Akhiri jawaban dengan ringkasan satu kalimat.");
    const createSkillPromise = page.waitForResponse(
      (res) => res.url().includes("/api/skills") && res.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Simpan Skill" }).click();
    const skillRes = await createSkillPromise;
    expect(skillRes.status()).toBe(201);
    customSkillId = ((await skillRes.json()) as { data: { id: string } }).data.id;

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Gaya Ringkas F6" }),
    ).toBeVisible();

    // Tautkan skill kustom ke project E2E
    await request.patch(`/api/projects/${projectId}`, {
      data: { skillIds: [customSkillId] },
    });

    // 3. Validasi tolak gambar palsu via API
    const badImgRes = await request.post("/api/attachments", {
      multipart: {
        file: {
          name: "palsu.png",
          mimeType: "image/png",
          buffer: Buffer.from("bukan png asli"),
        },
      },
    });
    expect(badImgRes.status()).toBe(400);

    // 4. Uji voice button selaras dukungan browser, lampiran gambar, vision guard, mode, skills, Mermaid + fallback
    await page.goto(`/?projectId=${projectId}`);

    const speechAvailable = await page.evaluate(() => {
      const w = window as unknown as {
        SpeechRecognition?: unknown;
        webkitSpeechRecognition?: unknown;
      };
      return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
    });
    const micBtn = page.getByRole("button", { name: /input suara/i });
    if (speechAvailable) {
      await expect(micBtn).toBeVisible();
    } else {
      await expect(micBtn).toHaveCount(0);
    }

    // Pilih provider tanpa vision -> unggah PNG -> pastikan pesan jelas & tombol kirim disabled
    await page.getByLabel("Pilih provider").selectOption(noVisionProviderId);
    const uploadPromise = page.waitForResponse(
      (res) => res.url().includes("/api/attachments") && res.request().method() === "POST",
    );
    await page.getByLabel("Pilih file gambar JPG atau PNG").setInputFiles({
      name: "diagram-uji.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    const uploadRes = await uploadPromise;
    expect(uploadRes.status()).toBe(201);
    uploadedAttachmentId = (
      (await uploadRes.json()) as { data: { id: string } }
    ).data.id;

    await expect(page.getByText("diagram-uji.png")).toBeVisible();
    await expect(
      page.getByText(/tidak mendukung pembacaan gambar/i),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Kirim pesan" })).toBeDisabled();

    // Server guard 400 untuk provider non-vision
    const blockedRes = await request.post("/api/chat", {
      data: {
        content: "Cek gambar",
        providerId: noVisionProviderId,
        model: "model-alpha",
        mode: "umum",
        attachmentIds: [uploadedAttachmentId],
      },
    });
    expect(blockedRes.status()).toBe(400);

    // Pindah ke provider vision + pilih Research Mode + kirim
    await page.getByLabel("Pilih provider").selectOption(visionProviderId);
    await page.getByLabel("Model LLM").fill("model-alpha");
    await page.getByLabel("Pilih mode percakapan").selectOption("research");
    await page.getByLabel("Tulis pesan").fill("Jelaskan gambar dan buat diagram");
    await page.getByRole("button", { name: "Kirim pesan" }).click();

    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
    const convId1 = page.url().split("/chat/")[1];
    if (convId1) createdConvIds.push(convId1);

    await expect(
      page.getByText("Gambar berhasil diterima oleh model vision."),
    ).toBeVisible({ timeout: 25_000 });

    // Pastikan system prompt memuat mode Research, nama profil, dan skill kustom project
    expect(receivedRequests[0]?.hasImagePart).toBe(true);
    expect(receivedRequests[0]?.systemPrompt).toContain("Mode aktif: Research.");
    expect(receivedRequests[0]?.systemPrompt).toContain("Peserta Uji F6");
    expect(receivedRequests[0]?.systemPrompt).toContain("Gaya Ringkas F6");

    // Pastikan Mermaid valid dirender sebagai <svg> dan Mermaid rusak menampilkan fallback + kode mentah
    const mermaidBlocks = page.getByTestId("mermaid-block");
    await expect(mermaidBlocks).toHaveCount(2);
    await expect(mermaidBlocks.nth(0).locator('svg[id^="hoshi-mermaid-"]')).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      mermaidBlocks.nth(1).getByText(/sintaks tidak valid/i),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      mermaidBlocks.nth(1).locator("code").getByText("sintaks_rusak %%% -->"),
    ).toBeVisible();

    // 5. Mode Bandingkan Model (slot A & B berdampingan)
    await page.getByRole("button", { name: "Bandingkan" }).click();
    await page.getByLabel("Pilih provider Model B").selectOption(visionProviderId);
    await page.getByLabel("Model LLM B").fill("model-beta");
    await page.getByLabel("Tulis pesan").fill("Bandingkan kedua model");
    await page.getByRole("button", { name: "Kirim pesan" }).click();

    const compareGrid = page.getByTestId("compare-grid");
    await expect(compareGrid).toBeVisible({ timeout: 25_000 });
    await expect(compareGrid.getByText("Model A")).toBeVisible();
    await expect(compareGrid.getByText("Model B")).toBeVisible();
    await expect(compareGrid.getByText("Balasan dari Model B (beta).")).toBeVisible({
      timeout: 25_000,
    });

    // Reload dan pastikan thumbnail gambar + grid perbandingan tetap bertahan
    await page.reload();
    await expect(page.locator('img[alt="diagram-uji.png"]')).toBeVisible();
    await expect(page.getByTestId("compare-grid")).toBeVisible();
    await expect(
      page.getByTestId("compare-grid").getByText("Balasan dari Model B (beta)."),
    ).toBeVisible();

    // 6. Verifikasi /dashboard dan /analytics
    await page.goto("/dashboard");
    await expect(
      page.getByRole("heading", { name: "Halo, Peserta Uji F6" }),
    ).toBeVisible();
    await expect(page.getByText("model-alpha").first()).toBeVisible();

    await page.goto("/analytics");
    await expect(
      page.getByRole("heading", { name: "Analitik Pemakaian" }),
    ).toBeVisible();
    await expect(page.getByRole("cell", { name: "model-beta" })).toBeVisible();

    // 7. Hapus skill kustom lewat UI
    await page.goto("/settings#skills");
    await page.getByRole("button", { name: "Hapus skill Gaya Ringkas F6" }).click();
    await expect(
      page.getByRole("heading", { name: "Gaya Ringkas F6" }),
    ).toHaveCount(0);
    customSkillId = undefined;
  } finally {
    await request.patch("/api/settings", {
      data: {
        profile: initialSettings.profile,
        usageLimits: initialSettings.usageLimits,
      },
    });
    if (customSkillId) {
      await request.delete(`/api/skills/${customSkillId}`);
    }
    if (uploadedAttachmentId) {
      await request.delete(`/api/attachments/${uploadedAttachmentId}`);
    }
    for (const id of createdConvIds) {
      await request.delete(`/api/conversations/${id}`);
    }
    await request.delete(`/api/projects/${projectId}`);
    await request.delete(`/api/providers/${noVisionProviderId}`);
    await request.delete(`/api/providers/${visionProviderId}`);
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
