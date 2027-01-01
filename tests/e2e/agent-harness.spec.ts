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
      usage: { prompt_tokens: 40, completion_tokens: 20 },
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
      usage: { prompt_tokens: 30, completion_tokens: 12 },
    })}\n\n`,
  );
  res.write("data: [DONE]\n\n");
  res.end();
}

test("UI Data Agent /agent dan /agent/[runId]: upload CSV, approval tolak/setujui dengan diff, Stop/Resume, tab & responsif 390px", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);

  let chatCallCount = 0;
  let waitingForStop = false;
  let resumeCalled = false;
  let holdTimer: ReturnType<typeof setInterval> | null = null;
  const openResList: http.ServerResponse[] = [];

  const mockServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-harness-model" }] }));
      return;
    }

    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        chatCallCount += 1;

        if (chatCallCount === 1) {
          sendToolCall(res, "call_h_1", "write_file", {
            path: "state/problem_spec.json",
            content: JSON.stringify(
              {
                goal: "E2E Initial",
                target_hint: "target",
                problem_type_hint: "classification",
                success_questions: ["Apa akurasi model?"],
                constraints: ["Evaluasi test 1x"],
              },
              null,
              2,
            ),
          });
          return;
        }

        if (chatCallCount === 2) {
          sendToolCall(res, "call_h_2", "write_file", {
            path: "state/problem_spec.json",
            content: JSON.stringify(
              {
                goal: "E2E Overwrite Reject",
                target_hint: "target",
                problem_type_hint: "classification",
                success_questions: ["Apa F1?"],
                constraints: ["Evaluasi test 1x"],
              },
              null,
              2,
            ),
          });
          return;
        }

        if (chatCallCount === 3) {
          sendToolCall(res, "call_h_3", "write_file", {
            path: "state/problem_spec.json",
            content: JSON.stringify(
              {
                goal: "E2E Overwrite Approve",
                target_hint: "target",
                problem_type_hint: "classification",
                success_questions: ["Apa ROC-AUC?"],
                constraints: ["Evaluasi test 1x"],
              },
              null,
              2,
            ),
          });
          return;
        }

        if (chatCallCount === 4) {
          // Tahan koneksi agar pengguna dapat mengklik tombol Stop secara deterministik.
          waitingForStop = true;
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write(": waiting for stop\n\n");
          openResList.push(res);
          holdTimer = setInterval(() => {
            try {
              res.write(": ping\n\n");
            } catch {
              if (holdTimer) clearInterval(holdTimer);
            }
          }, 500);
          req.on("close", () => {
            if (holdTimer) {
              clearInterval(holdTimer);
              holdTimer = null;
            }
          });
          return;
        }

        resumeCalled = true;
        sendTextReply(res, "Mock berhasil dilanjutkan setelah Stop dan Resume.");
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const port = (mockServer.address() as AddressInfo).port;

  // Buat project & provider mock terisolasi (JANGAN hapus provider milik pengguna!)
  const projRes = await request.post("/api/projects", {
    data: {
      name: "E2E Data Agent Workspace",
      description: "Project sementara pengujian E2E Fase 12.",
    },
  });
  expect(projRes.status()).toBe(201);
  const projectId = ((await projRes.json()) as { data: { id: string } }).data.id;

  const provRes = await request.post("/api/providers", {
    data: {
      name: "Mock Harness E2E",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "mock-harness-model",
      supportsTools: true,
      supportsVision: false,
    },
  });
  expect(provRes.status()).toBe(201);
  const providerId = ((await provRes.json()) as { data: { id: string } }).data.id;

  let runId: string | null = null;

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    // Buka daftar navigasi yang ter-collapse, lalu klik Data Agent (otomatis kembali minimalis)
    await page.getByRole("button", { name: "Tampilkan semua menu navigasi" }).click();
    await page.getByRole("link", { name: "Data Agent", exact: true }).click();
    await expect(page).toHaveURL(/\/agent$/);
    await expect(
      page.getByRole("button", { name: "Tampilkan semua menu navigasi" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Data Agent Harness" })).toBeVisible();

    // Pilih project & provider mock
    await page.getByLabel("Project Workspace").selectOption(projectId);
    await page.getByLabel("Provider LLM").selectOption(providerId);
    await page.getByLabel("Model LLM").fill("mock-harness-model");
    await page.getByLabel("Batas Langkah (5–100)").fill("15");
    await page
      .getByLabel("Tujuan Analisis & Pemodelan")
      .fill("Uji alur UI Data Agent dengan dataset sampel klasifikasi biner.");

    // Unggah dataset CSV kecil secara manual
    await page.getByLabel("Pilih File").setInputFiles({
      name: "sample_e2e.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("x1,x2,target\n1.0,2.0,0\n2.5,3.1,1\n0.5,1.2,0\n3.2,4.0,1\n"),
    });
    await page.getByLabel("Sumber").fill("sintetis E2E");
    await page.getByLabel("Lisensi").fill("MIT");
    await page.getByRole("button", { name: "Unggah Dataset" }).click();
    await expect(page.getByText(/sample_e2e\.csv.*read-only/i)).toBeVisible({
      timeout: 15_000,
    });

    // Nonaktifkan tinjau rencana agar pengujian ini langsung masuk ke approval gate aksi
    await page.getByLabel("Tinjau rencana sebelum eksekusi").uncheck();

    // Mulai run baru
    await page.getByRole("button", { name: "Mulai Data Agent" }).click();
    await expect(page).toHaveURL(/\/agent\/[0-9a-f-]{36}$/, { timeout: 15_000 });
    runId = page.url().split("/agent/")[1] ?? null;
    expect(runId).toBeTruthy();

    // Tunggu approval card overwrite pertama (dengan diff preview)
    const approvalRegion = page.getByRole("region", {
      name: "Permintaan persetujuan tertunda",
    });
    await expect(approvalRegion).toBeVisible({ timeout: 25_000 });
    await expect(approvalRegion.getByText(/Timpa file state\/problem_spec\.json/)).toBeVisible();
    await expect(approvalRegion.getByText(/E2E Initial/)).toBeVisible();

    // Tolak dengan catatan
    await approvalRegion.getByLabel(/Catatan untuk Agent/).fill("Tolak percobaan pertama");
    await approvalRegion.getByRole("button", { name: "Tolak" }).click();

    // Approval card kedua muncul setelah ditolak -> Setujui
    await expect(approvalRegion.getByText(/E2E Overwrite Approve/)).toBeVisible({
      timeout: 25_000,
    });
    await approvalRegion.getByRole("button", { name: "Setujui" }).click();

    // Tunggu sampai call ke-4 benar-benar sedang menahan stream -> klik Stop secara deterministik
    await expect.poll(() => waitingForStop, { timeout: 20_000 }).toBe(true);
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByRole("button", { name: "Lanjutkan" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Dihentikan").first()).toBeVisible();

    // Klik Lanjutkan -> memastikan resume memanggil LLM kembali
    await page.getByRole("button", { name: "Lanjutkan" }).click();
    await expect
      .poll(() => resumeCalled, { timeout: 15_000 })
      .toBe(true);
    await expect(
      page.getByText(/Mock berhasil dilanjutkan setelah Stop dan Resume\./).first(),
    ).toBeVisible({ timeout: 15_000 });

    // Cek seluruh tab utama
    const mainArea = page.getByRole("main");
    await page.getByRole("tab", { name: /Langkah/ }).click();
    await expect(mainArea.getByText("Operasi 1 · Analisis Data")).toBeVisible();
    await expect(mainArea.getByText("Gate Operasi 1 → Operasi 2:")).toBeVisible();
    await expect(mainArea.getByText("Operasi 2 · Pemodelan & Deploy")).toBeVisible();

    await page.getByRole("tab", { name: /Model & Prediksi/ }).click();
    await expect(
      mainArea.getByRole("heading", { name: /Perbandingan Model/ }),
    ).toBeVisible();
    await expect(
      mainArea.getByRole("heading", { name: /Uji Prediksi Model Lokal/ }),
    ).toBeVisible();

    await page.getByRole("tab", { name: /Grafik & Laporan/ }).click();
    await expect(mainArea.getByText("state/problem_spec.json")).toBeVisible();

    // Cek responsif 390px tanpa horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Buka navigasi" }).click();
    await expect(page.getByRole("dialog", { name: "Menu navigasi" })).toBeVisible();
    await page.getByRole("button", { name: "Tutup navigasi" }).click();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  } finally {
    if (holdTimer) clearInterval(holdTimer);
    for (const r of openResList) {
      try {
        r.end();
      } catch {
        // ignore
      }
    }
    if (runId) {
      await request.delete(`/api/agent/runs/${runId}`).catch(() => undefined);
    }
    await request.delete(`/api/providers/${providerId}`).catch(() => undefined);
    await request.delete(`/api/projects/${projectId}`).catch(() => undefined);
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
