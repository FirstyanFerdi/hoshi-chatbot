import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

test("halaman Tools, agent loop calculator, jejak proses, dan provider tanpa tool calling", async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);

  const capturedBodies: Array<{
    tools?: Array<{ function?: { name?: string } }>;
    messages?: Array<{ role: string; content?: string | null }>;
  }> = [];
  let chatCallCount = 0;

  const mockServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-agent-model" }] }));
      return;
    }

    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        chatCallCount += 1;
        const parsed = JSON.parse(body) as {
          tools?: Array<{ function?: { name?: string } }>;
          messages?: Array<{ role: string; content?: string | null }>;
        };
        capturedBodies.push(parsed);

        res.writeHead(200, { "Content-Type": "text/event-stream" });

        if (chatCallCount === 1) {
          // Langkah 1: minta model memanggil calculator
          res.write(
            `data: ${JSON.stringify({
              choices: [
                {
                  delta: {
                    tool_calls: [
                      {
                        index: 0,
                        id: "call_e2e_calc_1",
                        function: {
                          name: "calculator",
                          arguments: '{"expression":"(12+8)*sqrt(16)"}',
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
              usage: { prompt_tokens: 45, completion_tokens: 18 },
            })}\n\n`,
          );
          res.write("data: [DONE]\n\n");
          res.end();
          return;
        }

        if (chatCallCount === 2) {
          // Langkah 2: setelah menerima hasil tool, kirim jawaban akhir
          res.write(
            `data: ${JSON.stringify({
              choices: [{ delta: { content: "Hasilnya adalah 80." } }],
            })}\n\n`,
          );
          res.write(
            `data: ${JSON.stringify({
              choices: [{ delta: {}, finish_reason: "stop" }],
              usage: { prompt_tokens: 65, completion_tokens: 12 },
            })}\n\n`,
          );
          res.write("data: [DONE]\n\n");
          res.end();
          return;
        }

        // Panggilan 3: provider tanpa tool calling
        res.write(
          `data: ${JSON.stringify({
            choices: [{ delta: { content: "Jawaban tanpa mode agent." } }],
          })}\n\n`,
        );
        res.write(
          `data: ${JSON.stringify({
            choices: [{ delta: {}, finish_reason: "stop" }],
            usage: { prompt_tokens: 20, completion_tokens: 8 },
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

  const toolProvRes = await request.post("/api/providers", {
    data: {
      name: "Mock Agent E2E",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "mock-agent-model",
      supportsTools: true,
      supportsVision: false,
    },
  });
  const toolProviderId = ((await toolProvRes.json()) as { data: { id: string } }).data.id;

  const noToolProvRes = await request.post("/api/providers", {
    data: {
      name: "Mock NoTools E2E",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "mock-agent-model",
      supportsTools: false,
      supportsVision: false,
    },
  });
  const noToolProviderId = ((await noToolProvRes.json()) as { data: { id: string } }).data.id;

  const createdConvIds: string[] = [];

  try {
    // 1. Uji halaman /tools & toggle persistensi
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/tools");

    await expect(page.getByRole("heading", { name: "Agent Tools", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Calculator", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Current Time", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Search Documents", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Web Search", exact: true })).toBeVisible();
    await expect(page.getByText("Perlu API key")).toBeVisible();
    await expect(
      page.getByRole("switch", { name: "Aktifkan tool Web Search" }),
    ).toBeDisabled();

    const calcSwitch = page.getByRole("switch", { name: "Aktifkan tool Calculator" });
    await expect(calcSwitch).toBeChecked();

    const offPromise = page.waitForResponse(
      (res) => res.url().includes("/api/tools") && res.request().method() === "PATCH",
    );
    await calcSwitch.click();
    expect((await offPromise).status()).toBe(200);
    await expect(calcSwitch).not.toBeChecked();

    await page.reload();
    await expect(
      page.getByRole("switch", { name: "Aktifkan tool Calculator" }),
    ).not.toBeChecked();

    const onPromise = page.waitForResponse(
      (res) => res.url().includes("/api/tools") && res.request().method() === "PATCH",
    );
    await page.getByRole("switch", { name: "Aktifkan tool Calculator" }).click();
    expect((await onPromise).status()).toBe(200);
    await expect(
      page.getByRole("switch", { name: "Aktifkan tool Calculator" }),
    ).toBeChecked();

    // 2. Uji agent loop calculator live + persistensi Jejak Proses
    await page.goto("/");
    await page.getByLabel("Pilih provider").selectOption(toolProviderId);
    await page.getByLabel("Model LLM").fill("mock-agent-model");
    await page.getByLabel("Tulis pesan").fill("Hitung (12+8)*sqrt(16)");
    await page.getByRole("button", { name: "Kirim pesan" }).click();

    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
    const convId1 = page.url().split("/chat/")[1];
    if (convId1) createdConvIds.push(convId1);

    await expect(page.getByText("Hasilnya adalah 80.")).toBeVisible({
      timeout: 20_000,
    });

    // Verifikasi server tiruan menerima tools & tool_result
    expect(capturedBodies[0]?.tools?.some((t) => t.function?.name === "calculator")).toBe(
      true,
    );
    const sentToolMsg = capturedBodies[1]?.messages?.find((m) => m.role === "tool");
    expect(sentToolMsg?.content).toContain('"result":80');

    // Buka Jejak Proses secara live (sebelum reload)
    const traceRegion = page.getByRole("region", { name: "Jejak proses" });
    await expect(traceRegion).toBeVisible();
    await traceRegion.getByRole("button", { name: /Jejak Proses/i }).click();
    await expect(traceRegion.getByText("Langkah 1 · calculator")).toBeVisible();
    await expect(
      traceRegion.getByText('arg: {"expression":"(12+8)*sqrt(16)"}'),
    ).toBeVisible();
    await expect(traceRegion.getByText(/= 80/)).toBeVisible();
    await expect(traceRegion.getByText(/\d+ ms/)).toBeVisible();

    // Reload dan pastikan Jejak Proses tetap tersimpan di Postgres
    await page.reload();
    const persistedTrace = page.getByRole("region", { name: "Jejak proses" });
    await expect(persistedTrace).toBeVisible();
    await persistedTrace.getByRole("button", { name: /Jejak Proses/i }).click();
    await expect(persistedTrace.getByText("Langkah 1 · calculator")).toBeVisible();
    await expect(
      persistedTrace.getByText('arg: {"expression":"(12+8)*sqrt(16)"}'),
    ).toBeVisible();

    // 3. Uji provider dengan supportsTools = false -> agent nonaktif & status tercatat
    await page.goto("/");
    await page.getByLabel("Pilih provider").selectOption(noToolProviderId);
    await page.getByLabel("Model LLM").fill("mock-agent-model");
    await page.getByLabel("Tulis pesan").fill("Halo tanpa tool");
    await page.getByRole("button", { name: "Kirim pesan" }).click();

    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
    const convId2 = page.url().split("/chat/")[1];
    if (convId2) createdConvIds.push(convId2);

    await expect(page.getByText("Jawaban tanpa mode agent.")).toBeVisible({
      timeout: 20_000,
    });
    expect(capturedBodies[2]?.tools).toBeUndefined();

    const disabledTrace = page.getByRole("region", { name: "Jejak proses" });
    await disabledTrace.getByRole("button", { name: /Jejak Proses/i }).click();
    await expect(disabledTrace.getByText("agent_disabled")).toBeVisible();
    await expect(
      disabledTrace.getByText(/tidak mendukung tool calling/i),
    ).toBeVisible();
  } finally {
    await request.patch("/api/tools", {
      data: {
        tools: {
          calculator: true,
          current_time: true,
          search_documents: true,
          web_search: true,
        },
      },
    });
    for (const id of createdConvIds) {
      await request.delete(`/api/conversations/${id}`);
    }
    await request.delete(`/api/providers/${toolProviderId}`);
    await request.delete(`/api/providers/${noToolProviderId}`);
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
