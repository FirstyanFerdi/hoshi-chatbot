import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

const MOCK_KEY = "sk-mock-e2e-secret-9876";

test("CRUD provider di /settings dengan server tiruan tanpa membocorkan API key", async ({
  page,
  request,
}) => {
  const mockServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      if (req.headers.authorization !== `Bearer ${MOCK_KEY}`) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Unauthorized" } }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          data: [{ id: "mock-model-alpha" }, { id: "mock-model-beta" }],
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const mockPort = (mockServer.address() as AddressInfo).port;
  const mockBaseUrl = `http://127.0.0.1:${mockPort}/v1`;

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "Tampilkan semua menu navigasi" }).click();
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);

    // Preset NVIDIA NIM & Grok (xAI) mengisi Base URL resmi
    await page.getByRole("button", { name: "NVIDIA NIM" }).click();
    await expect(page.getByLabel("Base URL")).toHaveValue(
      "https://integrate.api.nvidia.com/v1",
    );
    await page.getByRole("button", { name: "Grok (xAI)" }).click();
    await expect(page.getByLabel("Base URL")).toHaveValue("https://api.x.ai/v1");

    // Preset Ollama mengisi Base URL & menampilkan petunjuk Docker
    await page.getByRole("button", { name: "Ollama" }).click();
    await expect(page.getByLabel("Base URL")).toHaveValue("http://localhost:11434/v1");
    await expect(
      page.getByText(/host\.docker\.internal:11434\/v1/).first(),
    ).toBeVisible();

    // Arahkan ke server tiruan lokal dan uji koneksi sebelum menyimpan
    await page.getByLabel("Nama Provider").fill("Mock Lokal E2E");
    await page.getByLabel("Base URL").fill(mockBaseUrl);
    await page.getByLabel(/API Key/).fill(MOCK_KEY);
    await page.getByRole("button", { name: "Tes Koneksi" }).first().click();
    await expect(page.getByText(/Koneksi berhasil\. Ditemukan 2 model\./)).toBeVisible();

    // Simpan provider
    await page.getByRole("button", { name: "Simpan Provider" }).click();
    await expect(page.getByText("Provider baru berhasil ditambahkan.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mock Lokal E2E" })).toBeVisible();
    await expect(page.getByText("••••9876")).toBeVisible();

    // Verifikasi GET /api/providers tidak mengembalikan API key penuh atau ciphertext
    const apiRes = await request.get("/api/providers");
    expect(apiRes.status()).toBe(200);
    const rawJson = await apiRes.text();
    expect(rawJson).not.toContain(MOCK_KEY);
    expect(rawJson).not.toContain("apiKeyEncrypted");
    expect(rawJson).toContain('"keyLast4":"9876"');

    // Ambil model dan pilih model default (tercakup ke kartu provider mock)
    const mockCard = page.locator("li", {
      has: page.getByRole("heading", { name: "Mock Lokal E2E" }),
    });
    await mockCard.getByRole("button", { name: "Ambil Model" }).click();
    await expect(mockCard.getByRole("button", { name: "mock-model-alpha" })).toBeVisible();
    await mockCard.getByRole("button", { name: "mock-model-alpha" }).click();
    await expect(mockCard.getByText("Model: mock-model-alpha")).toBeVisible();

    // Edit nama tanpa mengisi ulang key -> key lama tetap tersimpan
    await page.getByRole("button", { name: "Edit Mock Lokal E2E" }).click();
    await page.getByLabel("Nama Provider").fill("Mock Lokal Diubah");
    await page.getByRole("button", { name: "Simpan Perubahan" }).click();
    await expect(page.getByRole("heading", { name: "Mock Lokal Diubah" })).toBeVisible();
    await expect(page.getByText("••••9876")).toBeVisible();

    // Muat ulang halaman -> data tetap tersimpan di PostgreSQL
    await page.reload();
    await expect(page.getByRole("heading", { name: "Mock Lokal Diubah" })).toBeVisible();
    await expect(page.getByText("••••9876")).toBeVisible();

    // Hapus provider dengan konfirmasi inline
    await page.getByRole("button", { name: "Hapus Mock Lokal Diubah" }).click();
    await page.getByRole("button", { name: "Ya", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Mock Lokal Diubah" })).toBeHidden();
  } finally {
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
