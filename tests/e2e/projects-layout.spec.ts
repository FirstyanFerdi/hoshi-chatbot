import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

test("Projects, Details skills, pencarian isi chat, Share, ekspor MD dan cetak PDF", async ({
  page,
  request,
}) => {
  const mockServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-proj-model" }] }));
      return;
    }
    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: "Pembahasan kata unik **KROMATOGRAFI_HOSHI** selesai." } }] })}\n\n`,
      );
      res.write(
        `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 15, completion_tokens: 20 } })}\n\n`,
      );
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const port = (mockServer.address() as AddressInfo).port;

  const provRes = await request.post("/api/providers", {
    data: {
      name: "Mock Project E2E",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "mock-proj-model",
      supportsTools: false,
      supportsVision: false,
    },
  });
  expect(provRes.status()).toBe(201);
  const providerId = ((await provRes.json()) as { data: { id: string } }).data.id;

  let projectId: string | undefined;
  let convId: string | undefined;

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/projects");

    // 1. Buat project baru dengan skill
    await page.getByLabel("Nama Project").fill("Riset Sistem Cerdas E2E");
    await page
      .getByRole("textbox", { name: "Deskripsi" })
      .fill("Mengelompokkan riset RAG dan agent loop.");
    await page.getByRole("button", { name: "Riset & Analisis" }).click();
    await page.getByRole("button", { name: "Buat Project" }).click();
    await expect(
      page.getByText("Project baru berhasil dibuat."),
    ).toBeVisible();

    // 2. Buka halaman detail project
    await page.getByRole("link", { name: "Riset Sistem Cerdas E2E" }).click();
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
    projectId = page.url().split("/projects/")[1];
    await expect(page.getByText("Mengelompokkan riset RAG dan agent loop.").first()).toBeVisible();

    // 3. Mulai chat di dalam project
    await page.getByRole("link", { name: "Chat di Project ini" }).click();
    await expect(page).toHaveURL(/\/\?projectId=/);
    await expect(page.getByText("Chat Baru · Riset Sistem Cerdas E2E")).toBeVisible();

    await page.getByLabel("Pilih provider").selectOption(providerId);
    await page.getByLabel("Tulis pesan").fill("Ringkas topik riset ini");
    await page.getByRole("button", { name: "Kirim pesan" }).click();
    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
    convId = page.url().split("/chat/")[1];
    await expect(page.getByText("KROMATOGRAFI_HOSHI")).toBeVisible({ timeout: 10000 });

    // 4. Tambah skill langsung dari panel Details
    await page.getByRole("button", { name: "Add Skills" }).click();
    const patchPromise = page.waitForResponse(
      (res) => res.url().includes(`/api/projects/${projectId}`) && res.request().method() === "PATCH",
    );
    await page.getByLabel("Tutor Bertahap").check();
    await patchPromise;
    await page.reload();
    await expect(page.getByText("Tutor Bertahap")).toBeVisible();

    // 5. Pencarian isi chat (bukan hanya judul!)
    await page.getByLabel("Cari percakapan").fill("KROMATOGRAFI_HOSHI");
    await expect(page.getByText("Hasil Cari")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Ringkas topik riset ini" }),
    ).toBeVisible({ timeout: 5000 });

    await page.getByLabel("Cari percakapan").fill("TIDAK_ADA_HASIL_XYZ");
    await expect(page.getByText("Tidak ada hasil yang cocok.")).toBeVisible({
      timeout: 5000,
    });
    await page.getByRole("button", { name: "Hapus pencarian" }).click();

    // 6. Menu Share lokal & endpoint ekspor Markdown
    await page.getByRole("button", { name: "Share" }).click();
    await expect(page.getByText(/tidak membuat tautan publik/i)).toBeVisible();

    const exportRes = await request.get(`/api/conversations/${convId}/export?format=md`);
    expect(exportRes.status()).toBe(200);
    expect(exportRes.headers()["content-type"]).toContain("text/markdown");
    expect(exportRes.headers()["content-disposition"]).toContain("attachment;");
    const mdBody = await exportRes.text();
    expect(mdBody).toContain("Riset Sistem Cerdas E2E");
    expect(mdBody).toContain("KROMATOGRAFI_HOSHI");

    // 7. Halaman cetak PDF
    await page.goto(`/chat/${convId}/print`);
    await expect(page.getByRole("button", { name: "Cetak / Simpan PDF" })).toBeVisible();
    await expect(page.getByText("Riset Sistem Cerdas E2E")).toBeVisible();
    await expect(page.getByText("KROMATOGRAFI_HOSHI")).toBeVisible();
  } finally {
    if (convId) await request.delete(`/api/conversations/${convId}`);
    if (projectId) await request.delete(`/api/projects/${projectId}`);
    await request.delete(`/api/providers/${providerId}`);
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
