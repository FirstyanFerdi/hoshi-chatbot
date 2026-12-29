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
