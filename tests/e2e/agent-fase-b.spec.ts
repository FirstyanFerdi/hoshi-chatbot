import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

function sendToolCalls(
  res: http.ServerResponse,
  calls: Array<{ id: string; name: string; args: Record<string, unknown> }>,
) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  calls.forEach((c, idx) => {
    res.write(
      `data: ${JSON.stringify({
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: idx,
                  id: c.id,
                  function: { name: c.name, arguments: JSON.stringify(c.args) },
                },
              ],
            },
          },
        ],
      })}\n\n`,
    );
  });
  res.write(
    `data: ${JSON.stringify({
      choices: [{ delta: {}, finish_reason: "tool_calls" }],
      usage: { prompt_tokens: 50, completion_tokens: 30 },
    })}\n\n`,
  );
  res.write("data: [DONE]\n\n");
  res.end();
}

function sendText(res: http.ServerResponse, text: string) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);
  res.write(
    `data: ${JSON.stringify({
      choices: [{ delta: {}, finish_reason: "stop" }],
      usage: { prompt_tokens: 30, completion_tokens: 20 },
    })}\n\n`,
  );
  res.write("data: [DONE]\n\n");
  res.end();
}

function parseStep(messages: Array<{ role?: string; content?: string }>) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role === "user" && typeof m.content === "string") {
      const match = /Operasi\s+(\d+),\s*Langkah\s+(\d+)/i.exec(m.content);
      if (match) return { op: Number(match[1]), step: Number(match[2]) };
    }
  }
  return { op: 1, step: 1 };
}

test("Fase B E2E: Data Health before/after, Leaderboard sortir, Tanya Data sandbox + guard test.csv, Eksperimen compare & rerun", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);

  const sent = new Set<string>();
  let qaCallMode: "test_block" | "valid" = "test_block";

  // Dataset kotor sengaja: ada duplikat, missing, dan outlier ekstrem!
  const dirtyCsv = [
    "f1,f2,target",
    "1.0,10,0",
    "1.0,10,0",
    "1.2,,0",
    "1.1,11,0",
    "1.3,10.5,0",
    "1.4,12,0",
    "1.5,11.2,0",
    "1.6,10.8,0",
    "1.7,11.5,0",
    "1.8,10.2,0",
    "1.9,11.1,0",
    "999.0,11.0,0",
    "5.0,20,1",
    "5.0,20,1",
    "5.1,21,1",
    "5.2,22,1",
    "5.3,20.5,1",
    "5.4,21.5,1",
    "5.5,20.8,1",
    "5.6,22.2,1",
    "5.7,21.0,1",
    "5.8,20.2,1",
    "5.9,21.8,1",
    "6.0,22.5,1",
  ].join("\n");

  const mockServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-fase-b" }] }));
      return;
    }

    if (req.url === "/v1/chat/completions" && req.method === "POST") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const parsed = JSON.parse(body) as {
          messages?: Array<{ role?: string; content?: string }>;
        };
        const msgs = parsed.messages ?? [];
        const sys = msgs.find((m) => m.role === "system")?.content ?? "";

        // Jalur Q&A (Fitur #9)
        if (sys.includes("asisten Python data analyst")) {
          if (qaCallMode === "test_block") {
            sendText(
              res,
              "```python\nimport pandas as pd\ndf = pd.read_csv('data/processed/test.csv')\nprint(len(df))\n```",
            );
          } else {
            sendText(
              res,
              "```python\nimport json, matplotlib\nmatplotlib.use('Agg')\nimport matplotlib.pyplot as plt, pandas as pd\ndf = pd.read_csv('data/processed/clean_dataset.csv')\nvc = df['target'].value_counts().sort_index()\nrows = [{'kelas': int(k), 'jumlah': int(v)} for k, v in vc.items()]\nprint('Total baris bersih:', len(df))\nprint('__TABLE__:' + json.dumps(rows))\nfig, ax = plt.subplots(figsize=(5,3))\nax.bar([str(r['kelas']) for r in rows], [r['jumlah'] for r in rows], color='#FF6200')\nax.set_title('Distribusi Target QA')\nplt.tight_layout()\nfig.savefig('artifacts/charts/qa_target.png', dpi=120)\nplt.close(fig)\n```",
            );
          }
          return;
        }
        if (sys.includes("merangkum hasil eksekusi Python")) {
          sendText(res, "Ringkasan nyata dari stdout: dataset bersih memiliki kelas 0 dan 1 seimbang.");
          return;
        }

        const { op, step } = parseStep(msgs);
        const once = (
          key: string,
          calls: Array<{ id: string; name: string; args: Record<string, unknown> }>,
        ) => {
          if (sent.has(key)) {
            sendText(res, `Langkah ${op}.${step} selesai.`);
            return;
          }
          sent.add(key);
          sendToolCalls(res, calls);
        };

        if (op === 1 && step === 1) {
          return once("1.1", [
            { id: "b11", name: "write_file", args: { path: "state/problem_spec.json", content: '{"goal":"Fase B dirty","target_hint":"target"}' } },
          ]);
        }
        if (op === 1 && step === 2) {
          return once("1.2", [{ id: "b12", name: "list_files", args: { path: "data/raw" } }]);
        }
        if (op === 1 && step === 3) {
          return once("1.3", [
            { id: "b13w", name: "write_file", args: { path: "scripts/01_inspect.py", content: "import pandas as pd\ndf = pd.read_csv('data/raw/dirty_fb.csv')\nprint(df.shape)\n" } },
            { id: "b13m", name: "write_file", args: { path: "reports/01_inspeksi_data.md", content: "# Inspeksi\nSelesai." } },
          ]);
        }
        if (op === 1 && step === 4) {
          return once("1.4", [
            {
              id: "b14w",
              name: "write_file",
              args: {
                path: "scripts/02_clean.py",
                content:
                  "import pandas as pd\ndf = pd.read_csv('data/raw/dirty_fb.csv').drop_duplicates().copy()\ndf['f2'] = df['f2'].fillna(df['f2'].median())\nq1, q3 = df['f1'].quantile(0.25), df['f1'].quantile(0.75)\niqr = q3 - q1\ndf = df[(df['f1'] >= q1 - 1.5*iqr) & (df['f1'] <= q3 + 1.5*iqr)]\ndf.to_csv('data/processed/clean_dataset.csv', index=False)\nwith open('reports/02_pembersihan.md', 'w') as f: f.write('# Cleaning\\nBersih.')\nprint('clean_rows', len(df))\n",
              },
            },
            { id: "b14r", name: "run_python", args: { scriptPath: "scripts/02_clean.py", phase: "analysis" } },
          ]);
        }
        if (op === 1 && step === 5) {
          return once("1.5", [
            { id: "b15w", name: "write_file", args: { path: "scripts/03_eda.py", content: "print('eda_ok')\n" } },
            { id: "b15", name: "write_file", args: { path: "reports/03_eda.md", content: "# EDA\nOK." } },
          ]);
        }
        if (op === 1 && step === 6) {
          return once("1.6", [
            { id: "b16w", name: "write_file", args: { path: "scripts/04_stat_tests.py", content: "print('stat_ok')\n" } },
            { id: "b16", name: "write_file", args: { path: "reports/04_uji_statistik.md", content: "# Stat\nOK." } },
          ]);
        }
        if (op === 1 && step === 7) {
          return once("1.7", [
            {
              id: "b17w",
              name: "write_file",
              args: {
                path: "scripts/05_visualize.py",
                content:
                  "import matplotlib\nmatplotlib.use('Agg')\nimport matplotlib.pyplot as plt\nfig, ax = plt.subplots()\nax.plot([0,1],[0,1])\nfig.savefig('artifacts/charts/eda_summary.png')\nplt.close(fig)\nprint('ok')\n",
              },
            },
            { id: "b17", name: "run_python", args: { scriptPath: "scripts/05_visualize.py", phase: "analysis" } },
          ]);
        }
        if (op === 1 && step === 8) return once("1.8", [{ id: "b18", name: "write_file", args: { path: "reports/laporan_analisis.md", content: "# Laporan Op 1\nOK." } }]);
        if (op === 2 && step === 1) return once("2.1", [{ id: "b21", name: "write_file", args: { path: "state/modeling_plan.json", content: '{"problem_type":"classification","primary_metric":"f1_macro","target_column":"target"}' } }]);
        if (op === 2 && step === 2) {
          return once("2.2", [
            {
              id: "b22w",
              name: "write_file",
              args: {
                path: "scripts/06_split.py",
                content:
                  "import json, pandas as pd\nfrom sklearn.model_selection import train_test_split\ndf=pd.read_csv('data/processed/clean_dataset.csv')\ntr,tmp=train_test_split(df,test_size=0.4,random_state=42,stratify=df['target'])\nva,te=train_test_split(tmp,test_size=0.5,random_state=42,stratify=tmp['target'])\ntr.to_csv('data/processed/train.csv',index=False)\nva.to_csv('data/processed/val.csv',index=False)\nte.to_csv('data/processed/test.csv',index=False)\nopen('data/processed/splits.json','w').write(json.dumps({'train':len(tr),'val':len(va),'test':len(te)}))\nprint('split_ok')\n",
              },
            },
            { id: "b22", name: "run_python", args: { scriptPath: "scripts/06_split.py", phase: "analysis" } },
          ]);
        }
        if (op === 2 && step === 3) {
          return once("2.3", [
            { id: "b23", name: "write_file", args: { path: "scripts/preprocessing.py", content: "from sklearn.compose import ColumnTransformer\nfrom sklearn.preprocessing import StandardScaler\ndef build_preprocessor(X):\n    return ColumnTransformer([('num', StandardScaler(), list(X.columns))])\n" } },
          ]);
        }
        if (op === 2 && step === 4) {
          return once("2.4", [
            {
              id: "b24w",
              name: "write_file",
              args: {
                path: "scripts/07_train.py",
                content:
                  "import json, time, joblib, pandas as pd\nfrom sklearn.dummy import DummyClassifier\nfrom sklearn.linear_model import LogisticRegression\nfrom sklearn.ensemble import RandomForestClassifier\nfrom sklearn.metrics import f1_score\nfrom sklearn.pipeline import Pipeline\nimport sys; sys.path.insert(0,'scripts')\nfrom preprocessing import build_preprocessor\ntr=pd.read_csv('data/processed/train.csv'); va=pd.read_csv('data/processed/val.csv')\nXtr,ytr=tr.drop(columns=['target']),tr['target']; Xva,yva=va.drop(columns=['target']),va['target']\ncands=[]\nfor name,algo,is_b,est,params in [('dummy','DummyClassifier',True,DummyClassifier(strategy='most_frequent'),{'strategy':'most_frequent'}),('logreg','LogisticRegression',False,LogisticRegression(random_state=42),{'C':1.0}),('rf','RandomForestClassifier',False,RandomForestClassifier(n_estimators=50,random_state=42),{'n_estimators':50})]:\n    t0=time.perf_counter()\n    pipe=Pipeline([('pre',build_preprocessor(Xtr)),('model',est)])\n    pipe.fit(Xtr,ytr)\n    dur=max(1,int((time.perf_counter()-t0)*1000))\n    art=f'models/candidates/{name}.joblib'; joblib.dump(pipe,art)\n    f1v=round(float(f1_score(yva,pipe.predict(Xva),average='macro')),6)\n    f1t=round(float(f1_score(ytr,pipe.predict(Xtr),average='macro')),6)\n    cands.append({'name':name,'algorithm':algo,'is_baseline':is_b,'params':params,'random_seed':42,'train_duration_ms':dur,'artifact':art,'train_metrics':{'f1_macro':f1t},'validation_metrics':{'f1_macro':f1v},'overfitting_gap':round(f1t-f1v,6)})\nopen('models/candidates/training_summary.json','w').write(json.dumps({'problem_type':'classification','primary_metric':'f1_macro','candidates':cands},indent=2))\nprint('train_ok')\n",
              },
            },
            { id: "b24r", name: "run_python", args: { scriptPath: "scripts/07_train.py", phase: "training", timeoutSec: 120 } },
          ]);
        }
        if (op === 2 && step === 5) {
          return once("2.5", [
            { id: "b25w", name: "write_file", args: { path: "reports/05_perbandingan_model.md", content: "# Perbandingan\nOK." } },
            { id: "b25r", name: "run_python", args: { code: "import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt; fig,ax=plt.subplots(); ax.bar(['a','b'],[0.5,1]); fig.savefig('artifacts/charts/model_comparison.png'); plt.close(fig); print('ok')", phase: "analysis" } },
          ]);
        }
        if (op === 2 && step === 6) {
          return once("2.6", [
            { id: "b26", name: "run_python", args: { code: "import json, shutil; d=json.load(open('models/candidates/training_summary.json')); best=sorted(d['candidates'],key=lambda c:c['validation_metrics']['f1_macro'],reverse=True)[0]; shutil.copyfile(best['artifact'],'models/best/model.joblib'); open('models/best/selection.json','w').write(json.dumps({'selected_model':best['name'],'algorithm':best['algorithm'],'primary_metric':'f1_macro','validation_metrics':best['validation_metrics'],'selection_reason':'Skor validation terbaik.'})); print('sel_ok')", phase: "analysis" } },
          ]);
        }
        if (op === 2 && step === 7) {
          return once("2.7", [
            {
              id: "b27w",
              name: "write_file",
              args: {
                path: "scripts/08_eval_test.py",
                content:
                  "import json, joblib, pandas as pd\nfrom sklearn.metrics import f1_score\np=joblib.load('models/best/model.joblib')\nte=pd.read_csv('data/processed/test.csv')\nf1=round(float(f1_score(te['target'],p.predict(te.drop(columns=['target'])),average='macro')),6)\nopen('models/best/test_metrics.json','w').write(json.dumps({'test_metrics':{'f1_macro':f1}}))\nopen('reports/06_evaluasi_test.md','w').write(f'# Test\\nf1={f1}')\nprint('test_ok', f1)\n",
              },
            },
            { id: "b27", name: "run_python", args: { scriptPath: "scripts/08_eval_test.py", phase: "analysis" } },
          ]);
        }
        sendText(res, "Fase B mock selesai.");
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const port = (mockServer.address() as AddressInfo).port;

  const projRes = await request.post("/api/projects", {
    data: { name: "E2E Fase B Project", description: "Verifikasi Fase B." },
  });
  const projectId = ((await projRes.json()) as { data: { id: string } }).data.id;

  const provRes = await request.post("/api/providers", {
    data: {
      name: "Mock Fase B E2E",
      type: "openai_compatible",
      baseUrl: `http://127.0.0.1:${port}/v1`,
      defaultModel: "mock-fase-b",
      supportsTools: true,
      supportsVision: false,
    },
  });
  const providerId = ((await provRes.json()) as { data: { id: string } }).data.id;

  const fd = new FormData();
  // Playwright request.post supports multipart
  const upRes = await request.post("/api/agent/datasets/upload", {
    multipart: {
      projectId,
      source: "sintetis Fase B",
      license: "MIT",
      file: {
        name: "dirty_fb.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(dirtyCsv),
      },
    },
  });
  expect(upRes.status()).toBe(201);
  void fd;

  const runRes = await request.post("/api/agent/runs", {
    data: {
      projectId,
      providerId,
      model: "mock-fase-b",
      goal: "Uji Fase B data health, leaderboard, QA, dan riwayat eksperimen.",
      maxSteps: 50,
      randomSeed: 42,
      requirePlanApproval: false,
      autoStart: true,
    },
  });
  const runId = ((await runRes.json()) as { data: { id: string } }).data.id;
  let rerunId: string | null = null;

  try {
    // Tunggu sampai langkah 2.7 selesai (setujui training otomatis saat muncul)
    type DetailSnap = {
      run: {
        status: string;
        currentOperation: number;
        currentStep: number;
        dataHealthJson: { before?: { score: number }; after?: { score: number } } | null;
      };
      approvals: Array<{ id: string; status: string }>;
    };
    const deadline = Date.now() + 120_000;
    let detail: DetailSnap | null = null;
    while (Date.now() < deadline) {
      const r = await request.get(`/api/agent/runs/${runId}`);
      const snap = ((await r.json()) as { data: DetailSnap }).data;
      detail = snap;
      if (snap.run.status === "waiting_approval") {
        const pending = snap.approvals.find((a) => a.status === "pending");
        if (pending) {
          await request.post(`/api/agent/runs/${runId}/approve`, {
            data: { approvalId: pending.id, decision: "approved" },
          });
        }
      } else if (snap.run.currentOperation === 2 && snap.run.currentStep >= 8) {
        // Berhenti di 2.8 sebelum deploy_model agar cepat & bersih
        await request.post(`/api/agent/runs/${runId}/stop`);
        break;
      } else if (snap.run.status === "failed" || snap.run.status === "completed") {
        break;
      }
      await new Promise((r) => setTimeout(r, 700));
    }

    const finalSnap = detail as DetailSnap | null;
    expect(finalSnap?.run.dataHealthJson?.before?.score).toBeDefined();
    expect(finalSnap?.run.dataHealthJson?.after?.score).toBeDefined();
    // Dataset setelah cleaning harus lebih sehat daripada dataset kotor!
    expect(finalSnap!.run.dataHealthJson!.after!.score).toBeGreaterThan(
      finalSnap!.run.dataHealthJson!.before!.score,
    );

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/agent/${runId}`);

    // Tab Model & Prediksi: Data Health Score & Leaderboard sortir
    await page.getByRole("tab", { name: /Model & Prediksi/ }).click();
    await expect(page.getByRole("heading", { name: /Data Health Score/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Leaderboard Model/ })).toBeVisible();
    await page.getByRole("button", { name: "Waktu Latih" }).click();
    await page.getByRole("button", { name: "Gap Overfitting" }).click();
    await page.getByRole("button", { name: "Skor Validation" }).click();

    // Tab Tanya Data: 1) test.csv diblokir guard, 2) query valid + tabel + grafik PNG
    await page.getByRole("tab", { name: /Tanya Data/ }).click();
    qaCallMode = "test_block";
    await page.getByLabel("Pertanyaan tentang dataset").fill("Coba baca test.csv");
    await page.getByRole("button", { name: "Tanya", exact: true }).click();
    await expect(page.getByText(/diblokir oleh guard keamanan/i)).toBeVisible({
      timeout: 20_000,
    });

    qaCallMode = "valid";
    await page
      .getByLabel("Pertanyaan tentang dataset")
      .fill("Tampilkan distribusi kelas target");
    await page.getByRole("button", { name: "Tanya", exact: true }).click();
    await expect(page.getByText(/Ringkasan nyata dari stdout/i)).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText(/qa_target\.png/)).toBeVisible();

    // Buka halaman Riwayat Eksperimen: filter project, cek tercatat, bandingkan 2, lalu jalankan ulang!
    await page.goto("/agent/experiments");
    await expect(page.getByRole("heading", { name: /Riwayat Eksperimen/ })).toBeVisible();
    await page.getByLabel("Filter Project").selectOption(projectId);
    const checkboxes = page.locator("tbody input[type='checkbox']");
    await expect(checkboxes).toHaveCount(3);
    await checkboxes.nth(0).check();
    await checkboxes.nth(1).check();
    await expect(
      page.getByRole("region", { name: "Perbandingan eksperimen terpilih" }),
    ).toBeVisible();

    // Jalankan ulang salah satu eksperimen dengan seed baru 999
    await page.getByRole("button", { name: "Jalankan Ulang" }).first().click();
    await page.getByLabel("Random Seed Baru").fill("999");
    await page.getByLabel("Tinjau rencana dulu sebelum mulai").check();
    await page.getByRole("button", { name: "Mulai Re-eksperimen" }).click();
    await expect(page).toHaveURL(/\/agent\/[0-9a-f-]{36}$/, { timeout: 15_000 });
    rerunId = page.url().split("/agent/")[1] ?? null;
    expect(rerunId).toBeTruthy();
    expect(rerunId).not.toBe(runId);
    await expect(page.getByText("999").first()).toBeVisible();

    // Responsif 390px tanpa horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  } finally {
    if (rerunId) await request.delete(`/api/agent/runs/${rerunId}`).catch(() => undefined);
    await request.delete(`/api/agent/runs/${runId}`).catch(() => undefined);
    await request.delete(`/api/providers/${providerId}`).catch(() => undefined);
    await request.delete(`/api/projects/${projectId}`).catch(() => undefined);
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
