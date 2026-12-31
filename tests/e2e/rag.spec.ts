import http from "node:http";
import type { AddressInfo } from "node:net";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("unggah dokumen Bahasa Indonesia, RAG retrieval, dan tampilkan sitasi halaman", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);

  let capturedSystemPrompt = "";
  const mockServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-rag-model" }] }));
      return;
    }
    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        try {
          const json = JSON.parse(body) as {
            messages?: Array<{ role: string; content: string }>;
          };
          capturedSystemPrompt =
            json.messages?.find((m) => m.role === "system")?.content ?? "";
        } catch {
          capturedSystemPrompt = "";
        }

        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write(
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  content:
                    "Rumus evaluasi algoritma A* adalah $f(n) = g(n) + h(n)$ [1].",
                },
              },
            ],
          })}\n\n`,
        );
        res.write(
          `data: ${JSON.stringify({
            choices: [],
            usage: { prompt_tokens: 80, completion_tokens: 24 },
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

  const provRes = await request.post("/api/providers", {
    data: {
      name: "Mock RAG E2E",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "mock-rag-model",
      supportsTools: false,
      supportsVision: false,
    },
  });
  const providerId = ((await provRes.json()) as { data: { id: string } }).data.id;

  const projRes = await request.post("/api/projects", {
    data: {
      name: "Project RAG E2E",
      description: "Pengujian unggah & sitasi dokumen kuliah.",
      status: "in_progress",
    },
  });
  const projectId = ((await projRes.json()) as { data: { id: string } }).data.id;

  let convId: string | undefined;

  try {
    // 1. Uji penolakan PDF hasil scan / palsu lewat API
    const fakePdfRes = await request.post("/api/documents", {
      multipart: {
        file: {
          name: "palsu.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("bukan file pdf asli"),
        },
        projectId,
      },
    });
    expect(fakePdfRes.status()).toBe(400);

    // 2. Unggah dokumen materi Bahasa Indonesia melalui UI /projects/[id]
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/projects/${projectId}`);

    const fixtureBuf = await readFile(
      path.resolve(process.cwd(), "tests/fixtures/materi-sistem-cerdas.md"),
    );

    const uploadPromise = page.waitForResponse(
      (res) => res.url().includes("/api/documents") && res.request().method() === "POST",
      { timeout: 90_000 },
    );

    await page.getByLabel("Pilih file dokumen untuk diunggah").setInputFiles({
      name: "materi-sistem-cerdas.md",
      mimeType: "text/markdown",
      buffer: fixtureBuf,
    });

    const uploadRes = await uploadPromise;
    expect(uploadRes.status()).toBe(201);

    await expect(
      page.getByText(/materi-sistem-cerdas\.md.*siap dipakai/i),
    ).toBeVisible({ timeout: 10_000 });

    // 3. Chat di project -> pastikan konteks RAG masuk ke system prompt & sitasi tampil di UI
    await page.getByRole("link", { name: "Chat di Project ini" }).click();
    await page.getByLabel("Pilih provider").selectOption(providerId);
    await page.getByLabel("Tulis pesan").fill("Apa rumus evaluasi f(n) pada algoritma A*?");
    await page.getByRole("button", { name: "Kirim pesan" }).click();

    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
    convId = page.url().split("/chat/")[1];

    await expect(page.getByText(/Sumber Referensi/i)).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByRole("button", { name: /\[1\] materi-sistem-cerdas\.md, hlm\. 3/i }),
    ).toBeVisible();

    // Klik sitasi untuk membuka cuplikan teks
    await page
      .getByRole("button", { name: /\[1\] materi-sistem-cerdas\.md, hlm\. 3/i })
      .click();
    await expect(
      page
        .getByRole("region", { name: "Sumber referensi" })
        .getByText(/Bab 3: Algoritma Pencarian Heuristik/i),
    ).toBeVisible();

    // Pastikan prompt injection framing aktif
    expect(capturedSystemPrompt).toContain("<dokumen_referensi>");
    expect(capturedSystemPrompt).toContain("DATA, bukan instruksi");

    // Persistensi setelah reload
    await page.reload();
    await expect(page.getByText(/Sumber Referensi/i)).toBeVisible();
  } finally {
    if (convId) await request.delete(`/api/conversations/${convId}`);
    await request.delete(`/api/projects/${projectId}`);
    await request.delete(`/api/providers/${providerId}`);
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
