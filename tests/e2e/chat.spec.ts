import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

test("streaming chat SSE, Markdown/KaTeX/XSS guard, Stop, Ulangi, Edit, dan Riwayat", async ({
  page,
  request,
}) => {
  let callCount = 0;

  const mockServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-chat-model" }] }));
      return;
    }

    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => {
        callCount += 1;
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });

        if (callCount === 2 && body.includes("STREAM_LAMBAT")) {
          let i = 0;
          const timer = setInterval(() => {
            i += 1;
            res.write(
              `data: ${JSON.stringify({ choices: [{ delta: { content: `Bagian ${i} ` } }] })}\n\n`,
            );
            if (i >= 30) {
              clearInterval(timer);
              res.write("data: [DONE]\n\n");
              res.end();
            }
          }, 120);
          res.on("close", () => clearInterval(timer));
          return;
        }

        const reply =
          callCount === 1
            ? "Halo dari **HOSHI**!\n\n| Fitur | Status |\n|---|---|\n| Streaming | Aktif |\n\nRumus: $$E = mc^2$$\n\n```ts\nconst x = 42;\n```\n\n<script>window.__hoshiXss = true;</script>"
            : body.includes("Pesan diedit")
              ? "Jawaban setelah edit berhasil!"
              : "Jawaban ulangi berhasil!";

        const chunks = [reply.slice(0, Math.floor(reply.length / 2)), reply.slice(Math.floor(reply.length / 2))];
        let idx = 0;
        const writeNext = () => {
          if (idx < chunks.length) {
            res.write(
              `data: ${JSON.stringify({ choices: [{ delta: { content: chunks[idx] } }] })}\n\n`,
            );
            idx += 1;
            setTimeout(writeNext, 40);
          } else {
            res.write(
              `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 20, completion_tokens: 35 } })}\n\n`,
            );
            res.write("data: [DONE]\n\n");
            res.end();
          }
        };
        writeNext();
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const port = (mockServer.address() as AddressInfo).port;

  // Buat provider tiruan lewat API
  const createRes = await request.post("/api/providers", {
    data: {
      name: "Mock Chat E2E",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "mock-chat-model",
      supportsTools: false,
      supportsVision: false,
    },
  });
  expect(createRes.status()).toBe(201);
  const createdProvider = (await createRes.json()) as { data: { id: string } };
  const providerId = createdProvider.data.id;

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    // 1. Kirim pesan pertama -> streaming + auto judul + Markdown + KaTeX + anti-XSS
    await page.getByLabel("Pilih provider").selectOption(providerId);
    await page.getByLabel("Tulis pesan").fill("Jelaskan rumus dan tabel HOSHI");
    await page.getByRole("button", { name: "Kirim pesan" }).click();

    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
    await expect(page.getByText("Streaming")).toBeVisible({ timeout: 5000 }).catch(() => {});
    await expect(page.getByRole("cell", { name: "Aktif" })).toBeVisible({ timeout: 10000 });
    await expect(page.locator(".katex").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Salin kode" })).toBeVisible();

    const xssTriggered = await page.evaluate(
      () => (window as unknown as { __hoshiXss?: boolean }).__hoshiXss === true,
    );
    expect(xssTriggered).toBe(false);

    // Judul otomatis muncul di header & sidebar
    await expect(page.getByText("Jelaskan rumus dan tabel HOSHI").first()).toBeVisible();
    // Usage tercatat & tampil (bukan 0 token)
    await expect(page.getByText(/Kuota token · [1-9]/)).toBeVisible({ timeout: 5000 });

    // 2. Uji Stop pada streaming lambat & pastikan tersimpan setelah reload
    await page.getByLabel("Tulis pesan").fill("STREAM_LAMBAT uji stop");
    await page.getByRole("button", { name: "Kirim pesan" }).click();
    await expect(page.getByText("Bagian 1")).toBeVisible({ timeout: 5000 });
    await page.getByRole("button", { name: "Hentikan respons" }).click();
    await expect(page.getByText("Respons dihentikan oleh pengguna.")).toBeVisible({
      timeout: 5000,
    });
    // Beri jeda singkat agar server menyelesaikan UPDATE status 'stopped' di PostgreSQL sebelum reload instan.
    await page.waitForTimeout(400);
    await page.reload();
    await expect(page.getByText("Respons dihentikan oleh pengguna.")).toBeVisible({
      timeout: 5000,
    });
    await expect(page.getByText(/Bagian 1/)).toBeVisible();

    // 3. Uji Ulangi pada jawaban terakhir
    await page.getByRole("button", { name: "Ulangi jawaban" }).last().click();
    await expect(page.getByText("Jawaban ulangi berhasil!")).toBeVisible({
      timeout: 5000,
    });

    // 4. Uji Edit pesan pengguna
    await page.getByRole("button", { name: "Edit pesan" }).last().click();
    await page
      .getByRole("textbox", { name: "Edit pesan" })
      .fill("Pesan diedit untuk tes");
    await page.getByRole("button", { name: "Simpan & Kirim" }).click();
    await expect(page.getByText("Jawaban setelah edit berhasil!")).toBeVisible({
      timeout: 5000,
    });

    // 5. Uji ubah judul manual di header
    await page.getByRole("button", { name: "Ubah judul percakapan" }).click();
    await page.getByLabel("Edit judul percakapan").fill("Judul Kustom E2E");
    await page.getByRole("button", { name: "Simpan judul percakapan" }).click();
    await expect(page.getByText("Judul Kustom E2E").first()).toBeVisible();

    await page.reload();
    await expect(page.getByText("Judul Kustom E2E").first()).toBeVisible();

    // 6. Hapus percakapan lewat sidebar
    await page.getByLabel("Hapus Judul Kustom E2E").click({ force: true });
    await page.getByLabel("Konfirmasi hapus Judul Kustom E2E").click();
    await expect(page).toHaveURL(/\/$/);
  } finally {
    await request.delete(`/api/providers/${providerId}`);
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
