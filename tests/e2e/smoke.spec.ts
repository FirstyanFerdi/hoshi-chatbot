import { expect, test } from "@playwright/test";

test("menampilkan kerangka HOSHI dan panel Details responsif", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  await expect(page.getByRole("img", { name: "HOSHI" }).first()).toBeVisible();
  await expect(page.locator('[lang="ja"]').first()).toHaveText("ホシ");
  await expect(page.getByRole("heading", { name: "Details" })).toBeVisible();

  await page.getByRole("button", { name: "Sembunyikan panel Details" }).click();
  await expect(page.getByRole("heading", { name: "Details" })).toBeHidden();

  await page.getByRole("button", { name: "Tampilkan panel Details" }).click();
  await expect(page.getByRole("heading", { name: "Details" })).toBeVisible();

  // Navigasi utama default minimalis (hanya tampil menu aktif) & dapat diperluas/diringkas
  const nav = page.getByRole("navigation", { name: "Navigasi utama" });
  await expect(nav.getByRole("link", { name: "Chat", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Settings", exact: true })).toBeHidden();
  await nav.getByRole("button", { name: "Tampilkan semua menu navigasi" }).click();
  await expect(nav.getByRole("link", { name: "Settings", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Data Agent", exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "Ringkas menu navigasi" }).click();
  await expect(nav.getByRole("link", { name: "Settings", exact: true })).toBeHidden();

  // Persistensi state terbuka saat reload
  await nav.getByRole("button", { name: "Tampilkan semua menu navigasi" }).click();
  await page.reload();
  await expect(
    page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Settings", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ringkas menu navigasi" }).click();
});

test("navigasi dan panel Details berjalan sebagai drawer pada layar 390px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await page.getByRole("button", { name: "Buka navigasi" }).click();
  await expect(page.getByRole("dialog", { name: "Menu navigasi" })).toBeVisible();
  await page.getByRole("button", { name: "Tutup navigasi" }).click();

  await page.getByRole("button", { name: "Buka panel Details" }).click();
  await expect(page.getByRole("dialog", { name: "Panel Details" })).toBeVisible();
  await page.getByRole("button", { name: "Tutup panel Details" }).click();
});

test("endpoint /api/health mengembalikan status sehat", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.status).toBe("ok");
  expect(body.db).toBe("up");
  expect(body.pgvector).toBe(true);
});
