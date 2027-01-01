# Laporan Tugas Mata Kuliah Sistem Cerdas (Semester 7)

## HOSHI Chatbot & Data Agent Harness (ホシ): Chatbot Web Multi-LLM dengan RAG Lokal, Agent Tools, dan Solo-Agent Analisis Data → Pemodelan ML → Deployment Lokal

---

## 1. Latar Belakang & Permasalahan

1. **Keterikatan vendor (*vendor lock-in*)** pada antarmuka chatbot umum menyulitkan pergantian dan perbandingan model lintas provider (Gemini, NVIDIA NIM, Grok xAI, GPT, Claude, Ollama, LM Studio, dan lainnya).
2. **Kurangnya transparansi sumber & proses** pada jawaban AI maupun pipeline analisis data/ML.
3. **Risiko eksekusi kode & kebocoran data (*data leakage*)** saat mengotomatisasi siklus analisis data hingga pemodelan AI tanpa isolasi sandbox, gerbang persetujuan manusia, dan penguncian *test set*.

**HOSHI (ホシ, *bintang*)** mengatasi ketiga tantangan tersebut dalam satu aplikasi web lokal (*single-user localhost*) dengan dua mode yang saling melengkapi: **Chat Biasa** (Track A, Fase 0–7) dan **Data Agent Harness** (Track B, Fase 8–13).

---

## 2. Tujuan & Ruang Lingkup

### Tujuan
- Mengganti dan membandingkan model lintas **10 preset provider** tanpa mengubah kode.
- Menjawab pertanyaan berbasis dokumen Bahasa Indonesia (PDF/DOCX/TXT/MD) dengan RAG lokal (`pgvector`) dan sitasi nomor halaman.
- Menjalankan solo agent **Data Agent** (`/agent` dan `/agent/[runId]`) untuk siklus penuh: **Operasi 1** (analisis data 8 langkah) → **Gate Check deterministik** → **Operasi 2** (pemodelan ML & deployment 8 langkah).
- Mengisolasi eksekusi kode Python di container Docker terpisah tanpa internet, non-root, tanpa akses database/API key, serta meminta persetujuan manusia sebelum aksi berisiko.
- Mempertahankan transparansi penuh dengan angka nyata (tanpa *chain-of-thought* atau metrik karangan).

### Di Luar Cakupan
- Autentikasi multi-user & hosting publik.
- Melatih model LLM sendiri.
- Menu *Scheduled* serta integrasi *Google Drive* / *Slack* (meskipun tampil pada gambar referensi).

---

## 3. Arsitektur Sistem & Stack Teknologi

| Lapisan | Teknologi |
|---|---|
| Frontend & API | Next.js `16.5.3` (App Router, Turbopack, `output: "standalone"`), React `19.3.1`, TypeScript `5.9.3` (`strict`, `noUncheckedIndexedAccess`) |
| Styling & Visual | Tailwind CSS `4.3.5`, `lucide-react`, `Chivo Mono` + `DotGothic16`, `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `rehype-highlight`, `mermaid@13.0.0` |
| Database & Vektor | PostgreSQL `17` + `pgvector` (`pgvector/pgvector:pg17`), Drizzle ORM `0.45.4` (**17 tabel**: 12 Track A + 5 aditif Track B) |
| Embedding & Parsing | `@huggingface/transformers@4.4.0` (`Xenova/multilingual-e5-small`, 384 dim), `unpdf@3.1.0`, `mammoth@1.13.1` |
| Python ML Sandbox | `python:3.12-slim` non-root UID/GID `1000:1000` (`pandas`, `numpy`, `scipy`, `statsmodels`, `matplotlib`, `seaborn`, `scikit-learn`, `openpyxl`, `joblib`) |
| Broker Isolasi | `docker/sandbox-executor` (`docker:28-cli` + Node) di jaringan `sandbox_net` (`internal: true`) — Opsi A |
| Validasi & Keamanan | Zod `4.6.7`, AES-256-GCM (`node:crypto`), `url-guard.ts` + `dataset-url-guard.ts` (anti-SSRF), `requireSameOrigin` (CSRF) |
| Pengujian | Vitest `5.1.2` (unit & route), Playwright `1.66.1` (E2E & visual `1440px`/`390px`) |

```mermaid
flowchart LR
  U["Pengguna (Localhost)"] --> UI["Next.js UI (Chat & /agent)"]
  UI --> API["Route Handlers /api/* (Zod + Origin Guard)"]
  API --> DB[("PostgreSQL 17 + pgvector (17 tabel)")]
  API --> RAG["RAG Lokal (unpdf, mammoth, e5-small)"]
  API --> HARNESS["Orchestrator (harness/*.md, Gate, Approval)"]
  HARNESS --> LLM["10 Preset LLM (incl. Gemini, NVIDIA, xAI, GPT, Claude)"]
  HARNESS --> WS["Volume workspaces/ (data/raw read-only)"]
  HARNESS --> BROKER["sandbox-executor (sandbox_net internal)"]
  BROKER --> PY["hoshi-python-sandbox (--network none, UID 1000)"]
```

---

## 4. Track A — Chatbot Multi-LLM, RAG Lokal & Agent Chat (Fase 0–7)

### 4.1 Adapter Multi-LLM (10 Preset)
Tiga adapter (`openai-compatible`, `anthropic`, `gemini`) memakai `fetch` bawaan + parser SSE internal (`src/lib/sse.ts`), termasuk **preset NVIDIA NIM** (`https://integrate.api.nvidia.com/v1`) dan **Grok (xAI)** (`https://api.x.ai/v1`), fallback sekali tanpa `stream_options` pada HTTP 400, serta pemeliharaan listener `abort` selama body/SSE stream terbuka agar tombol **Stop** memutus streaming seketika.

### 4.2 Evaluasi RAG Lokal (`scripts/eval-rag.ts`)
Dievaluasi pada korpus Bahasa Indonesia `tests/fixtures/materi-sistem-cerdas.md` (6 halaman) dengan **18 pasangan kueri–halaman** (`tests/rag-eval.json`), `DEFAULT_MIN_SIMILARITY = 0.78`:

| Konfigurasi Chunking | Jumlah Chunk | hit@5 | MRR | Rentang Skor Hit |
|---|---:|---:|---:|---|
| `350 token / overlap 50` (aktif) | 6 | `1.0000` | `0.9722` | `0.8339 – 0.8927` |
| `140 token / overlap 25` (pembanding) | 17 | `1.0000` | `1.0000` | `0.8628 – 0.9354` |

### 4.3 Agent Chat Loop (`/tools`)
Maksimal 5 langkah, timeout 20 detik/tool, pemotongan hasil `1200` token; 4 tool (`calculator` aman dengan `Object.hasOwn`, `current_time`, `search_documents`, `web_search` Tavily opsional), plus panel **Jejak Proses** live & tersimpan.

---

## 5. Track B — Data Agent Harness (Fase 8–13)

### 5.1 Dokumen Harness Runtime (`harness/`)
- **`MASTER_PROMPT.md`**: orkestrator yang membaca Operasi 1 lalu Operasi 2 secara berurutan, dengan penyimpanan status persisten.
- **`OPERASI_1.md` (8 langkah)**: `pahami_tujuan_target`, `cari_unduh_data`, `periksa_data`, `bersihkan_data`, `eda`, `uji_statistik`, `visualisasi`, `laporan_temuan`.
- **`OPERASI_2.md` (8 langkah)**: `tentukan_jenis_masalah`, `split_data`, `preprocessing_train_only`, `latih_kandidat` (baseline + ≥ 3 algoritma), `evaluasi_validation`, `pilih_model_terbaik`, `uji_test_sekali`, `deploy_model`.
- Setiap langkah memuat `Tujuan`, `Input`, `Tools`, `File Output`, `Kriteria Selesai`, dan `Prompt`.

### 5.2 Orkestrator, Gate Keras, Retry, Approval & Resume
- **`src/server/harness/orchestrator.ts`**: default batas langkah `30` (`5–100`), retry otomatis maksimal `3×` pada error `run_python`, **Gate Check deterministik** (`gate.ts`) sebelum Operasi 2, kunci permanen **`test_evaluated_once`**, status persisten **`waiting_approval`** sebelum `download_dataset`, menimpa/mengedit file, `run_python` fase training (termasuk heuristik), dan `deploy_model`, serta persistensi ganda Postgres + `state/harness_state.json`.
- **UI `/agent` & `/agent/[runId]`**: form mulai run + upload dataset opsional, stepper 16 langkah + Gate, kartu persetujuan + diff preview overwrite, streaming SSE non-blocking (`Log Live`), tabel perbandingan model, galeri grafik PNG + unduh laporan/`model.joblib`, dan form uji prediksi dinamis.

---

## 6. Hasil Uji End-to-End 2 Dataset Nyata (Fase 13)

> **Catatan Metodologi Jujur**: kedua eksperimen dijalankan penuh melalui **orkestrator HOSHI nyata**, **workspace nyata (`data/raw` read-only + SHA-256)**, **container sandbox Python Docker nyata (`--network none`, non-root `1000:1000`, `1 CPU / 1 GB RAM`)**, **Gate Check nyata**, **approval gate nyata (`waiting_approval` → `approved`)**, **kunci `test_evaluated_once` nyata**, **deployment Postgres nyata (`deployed_models`)**, dan **HTTP `POST /api/agent/models/[id]/predict` nyata**. Pergerakan langkah dikendalikan oleh **driver mock LLM deterministik lokal** (`scratch/run-fase13-e2e.mjs`) agar tidak memboroskan kuota API eksternal milik pengguna sekaligus menjaga seluruh metrik 100% nyata hasil eksekusi Python dan dapat direproduksi.

### 6.1 Klasifikasi — Breast Cancer Wisconsin (Diagnostic)
- **Sumber**: `scikit-learn sklearn.datasets.load_breast_cancer` (UCI Machine Learning Repository, Wolberg et al., 1995)
- **Lisensi**: `CC BY 4.0 (UCI) / BSD-3-Clause (scikit-learn)`
- **SHA-256 Dataset (`data/raw/breast_cancer.csv`, `121.385` byte)**: `75a1d74a59df9cb0a78ecc0a36085bf8a85239557f178d3b8d758e88b26416e1`
- **Data & Split**: `569` baris × `31` kolom (`30` fitur numerik, `0` missing, `0` duplikat); split `70/15/15` *stratified* seed `42` → train `398` (`0:148, 1:250`), val `85` (`0:32, 1:53`), test `86` (`0:32, 1:54`).
- **EDA & Uji Statistik Nyata** (`worst perimeter`, fitur |Spearman| tertinggi = `0.7963`, outlier IQR = `15`):
  - Shapiro-Wilk: `W = 0.9126`, `p = 1.3733e-17`
  - Korelasi Spearman vs target: `ρ = -0.7963`, `p = 6.7427e-126`
  - Mann-Whitney U: `U = 73826.00`, `p = 2.5830e-80`
- **Perbandingan Kandidat (Validation Set, metrik utama `f1_macro`)**:

| Model | Peran | Val `f1_macro` | Val `accuracy` | Val `precision_macro` | Val `recall_macro` | Val `roc_auc` |
|---|---|---:|---:|---:|---:|---:|
| `DummyClassifier` | Baseline | `0.3841` | `0.6235` | `0.3118` | `0.5000` | `0.5000` |
| **`LogisticRegression`** | **Terpilih** | **`0.9875`** | **`0.9882`** | **`0.9848`** | **`0.9906`** | **`1.0000`** |
| `RandomForestClassifier` | Kandidat | `0.9875` | `0.9882` | `0.9848` | `0.9906` | `0.9997` |
| `GradientBoostingClassifier` | Kandidat | `0.9749` | `0.9765` | `0.9749` | `0.9749` | `0.9994` |

- **Evaluasi Test Set 1× (`LogisticRegression`)**:
  - `f1_macro`: val `0.9875` → test **`0.9875`** (`Δ = -0.0001`)
  - `accuracy`: val `0.9882` → test **`0.9884`** (`Δ = +0.0001`)
  - `precision_macro`: val `0.9848` → test **`0.9909`** (`Δ = +0.0061`)
  - `recall_macro`: val `0.9906` → test **`0.9844`** (`Δ = -0.0062`)
  - `roc_auc`: val `1.0000` → test **`0.9954`** (`Δ = -0.0046`)
  - Confusion matrix test: `[[31, 1], [0, 54]]`
- **Verifikasi Operasional & Kunci**: `status = completed` (`stepsUsed = 34`, `approvals = 2`, `test_evaluated_once = true`, percobaan kedua menyentuh `test.csv` **ditolak orkestrator** `probeBlocked = true`), 3 grafik PNG (`correlation_heatmap.png` 118.516 B, `eda_summary.png` 51.066 B, `model_comparison.png` 48.869 B), unduh `model.joblib` (`5.515` byte), prediksi valid HTTP `200` (`prediction = 1`, `probabilities = {"0": 0.05779, "1": 0.94221}`, `2698 ms`), input kosong HTTP `400`.

### 6.2 Regresi — Diabetes Progression
- **Sumber**: `scikit-learn sklearn.datasets.load_diabetes` (Efron et al., 2004, *Least Angle Regression*)
- **Lisensi**: `BSD-3-Clause (scikit-learn)`
- **SHA-256 Dataset (`data/raw/diabetes.csv`, `95.137` byte)**: `f16718c1e6602b419193b9a023dbe278ae7f85ff343158813d7040a9f7512dec`
- **Data & Split**: `442` baris × `11` kolom (`10` fitur numerik, `0` missing, `0` duplikat); split `70/15/15` seed `42` → train `309`, val `66`, test `67`.
- **EDA & Uji Statistik Nyata** (`s5`, fitur |Spearman| tertinggi = `0.5894`, outlier IQR = `4`):
  - Shapiro-Wilk: `W = 0.9911`, `p = 9.5563e-03`
  - Korelasi Spearman vs target: `ρ = 0.5894`, `p = 1.0678e-42`
  - Mann-Whitney U (`<= median` vs `> median`): `U = 10526.50`, `p = 4.3031e-25`
- **Perbandingan Kandidat (Validation Set, metrik utama `rmse`, makin kecil makin baik)**:

| Model | Peran | Val `rmse` | Val `mae` | Val `r2` |
|---|---|---:|---:|---:|
| `DummyRegressor` | Baseline | `71.7984` | `62.0430` | `-0.0081` |
| **`Ridge`** | **Terpilih** | **`49.7950`** | **`38.0710`** | **`0.5151`** |
| `RandomForestRegressor` | Kandidat | `51.8915` | `39.1542` | `0.4734` |
| `GradientBoostingRegressor` | Kandidat | `53.4138` | `42.4420` | `0.4421` |

- **Evaluasi Test Set 1× (`Ridge`)**:
  - `rmse`: val `49.7950` → test **`56.1724`** (`Δ = +6.3774`)
  - `mae`: val `38.0710` → test **`45.6290`** (`Δ = +7.5580`)
  - `r2`: val `0.5151` → test **`0.4443`** (`Δ = -0.0708`)
  - Residual summary: `mean = 8.1766`, `std = 55.9936`, `min = -134.8863`, `max = 107.0382`
- **Verifikasi Operasional & Kunci**: `status = completed` (`stepsUsed = 34`, `approvals = 2`, `test_evaluated_once = true`, `probeBlocked = true`), 3 grafik PNG (`correlation_heatmap.png` 91.412 B, `eda_summary.png` 108.343 B, `model_comparison.png` 46.431 B), unduh `model.joblib` (`2.851` byte), prediksi valid HTTP `200` (`prediction = 157.5775`, `2253 ms`), input kosong HTTP `400`.

---

## 7. Audit Keamanan Menyeluruh (`docs/SECURITY.md`)

| Kontrol | Status | Bukti Nyata |
|---|---|---|
| API key AES-256-GCM & masked `GET` | Lulus | `crypto.ts`, `instrumentation.ts`; hanya `hasKey` + `keyLast4` |
| Bind hanya localhost | Lulus | `docker inspect`: `app` → `127.0.0.1:3000`, `db` → `127.0.0.1:5432` |
| `docker.sock` tidak di-mount di `app` | Lulus | `docker inspect hoshi-chatbot-app-1`: hanya volume `modelcache`, `uploads`, `workspaces` |
| `sandbox-executor` di jaringan internal | Lulus | Hanya `hoshi-chatbot_sandbox_net` (`Internal = true`) |
| Isolasi `hoshi-python-sandbox` | Lulus | Uji Fase 10: `uid=1000`, `gid=1000`, `leaked_secrets=[]`, internet diblokir, `data/raw` `EROFS` (errno 30), batas 1 CPU / 1 GB RAM / 128 PID, timeout kill `exitCode=137` |
| Anti-SSRF `download_dataset` | Lulus | Unit test `harness-fase9.test.ts`: DNS + IPv4/IPv6 + redirect + batas 50 MB |
| Path traversal & symlink escape | Lulus | Unit test symlink escape Linux (`lstat`+`realpath`); request path invalid ditolak `400`/`404` |
| CSRF `Origin` & Zod | Lulus | `UPLOAD_CSRF=403`, `RUNS_CSRF=403`, `PREDICT_CSRF=403`, `MODEL_BAD_ID=400`, `MODEL_DL_BAD=400` |
| Header keamanan HTTP | Lulus | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin` |
| Approval gate & anti-leakage | Lulus | `waiting_approval` terverifikasi (tolak+catatan, setujui+diff, training, deploy); `test_evaluated_once` memblokir akses ulang `test.csv` (`probeBlocked=true`) |
| Prompt injection & XSS | Lulus | Tag `<dokumen_referensi>`, `securityNotice` DATA, Markdown tanpa `rehype-raw`, Mermaid `strict` |

---

## 8. Keterbatasan & Pengembangan Lanjutan

- **Pengujian LLM cloud nyata untuk 16 langkah penuh**: uji otomatis Fase 13 memakai driver mock LLM deterministik; eksekusi langsung dengan Gemini/NVIDIA/xAI/GPT/Claude memakai orkestrator dan tool yang sama persis, namun kualitas kepatuhan instruksi bergantung pada kapasitas model pilihan pengguna.
- **Layanan/perangkat eksternal**: `web_search` (Tavily), model vision berbayar nyata, dan mikrofon fisik belum diuji otomatis.
- **Kalibrasi RAG skala besar**: ambang `0.78` dikalibrasi pada korpus 6 halaman; koleksi PDF besar dapat memerlukan *hybrid search* atau *reranking*.
- **Host Windows**: `npm` global host di `E:\node` bermasalah (`minipass`), sehingga build dan verifikasi dijalankan lewat Docker `node:22-slim` dan `mcr.microsoft.com/playwright:v1.66.1-noble`.

---

## 9. Hasil Regresi Akhir (Fase 13)

- **`npm run lint` (`eslint .`)**: lulus (`exit 0`, 0 error, 0 warning).
- **`npm run typecheck` (`tsc --noEmit`)**: lulus (`exit 0`, 0 error).
- **`npm run test` (`vitest run`)**: **21/21 file, 72/72 test lulus** (`3.52s`).
- **Docker Build & Up (`docker compose --profile full up --build -d app`)**: lulus (`exit 0`), `db` healthy, `migrate` & `python-sandbox` exit 0, `sandbox-executor` & `app` aktif.
- **Playwright E2E (`npx playwright test --workers=1 --reporter=list`)**: **10/10 lulus (`22.5s`)**:
  - `agent-harness.spec.ts` (`4.6s`), `agent.spec.ts` (`1.8s`), `chat.spec.ts` (`2.6s`), `fase6.spec.ts` (`2.6s`), `projects-layout.spec.ts` (`2.1s`), `providers.spec.ts` (`1.3s`), `rag.spec.ts` (`4.5s`), `smoke.spec.ts` ×3 (`431ms`, `472ms`, `15ms`).
- **Uji End-to-End 2 Dataset Publik (`scratch/run-fase13-e2e.mjs`)**: keduanya `status = completed`, `stepsUsed = 34`, `approvals = 2`, `test_evaluated_once = true`, `probeBlocked = true`, prediksi valid `200`, input kosong `400`, unduh `.joblib` berhasil.

## 10. Cara Menjalankan

1. Salin `.env.example` menjadi `.env`, isi `POSTGRES_PASSWORD` dan `APP_ENCRYPTION_KEY` (`openssl rand -hex 32`). Opsional: `TAVILY_API_KEY`, `SANDBOX_EXECUTOR_TOKEN`.
2. Jalankan `docker compose --profile full up --build -d`.
3. (Opsional) `npm run db:demo` untuk mengisi data contoh chat tanpa API key.
4. Buka `http://127.0.0.1:3000`: gunakan **Chat** (`/`) atau **Data Agent** (`/agent`). Tambahkan provider LLM di **Settings**.

---

## 11. Track C — 12 Fitur Lanjutan Data Agent (Fase A–C)

| Fase | Fitur | Bukti Verifikasi Nyata |
|---|---|---|
| **A** (`08d048f`) | #1 Rencana Dulu (checklist terkunci Op 1 → Gate → Op 2, opsional `1.6`/`2.5`, `randomSeed`), #2 Self-Correction maks `3×` (error & anomali), #3 Audit Leakage & Overfitting (tanpa sentuh `test.csv`), #4 Penjelasan Model (`shap-0.54.1` + fallback `permutation_importance`) | Migrasi `0002` (5 kolom `harness_runs`); `eslint` 0/0, `tsc` 0, unit `22/22` (`78/78`), E2E `11/11`; uji penuh Breast Cancer (seed `2027`, self-correction `1/3` pulih, leakage `low` overlap `0`, `shap_linear` aktif, `LogisticRegression` val `f1_macro=0.9874`, test `f1_macro=1.0000`, `predict` `200`). |
| **B** (`3345a1a`) | #5 Data Health Score `0–100` (rumus `30/25/20/25`), #7 Leaderboard sortir & grafik waktu latih, #9 Tanya Data bahasa biasa di sandbox (`test.csv` diblokir), #11 Riwayat Eksperimen (`/agent/experiments`, compare 2–4 & `Jalankan Ulang`) | Migrasi `0003` (19 tabel); `eslint` 0/0, `tsc` 0, unit `23/23` (`86/86`), E2E `12/12`; dataset kotor `96.97 → 100.00` (`Δ +3.03`), `selectedWithTest=1`, `nonSelectedWithTest=0`, waktu latih nyata (`Dummy 28 ms`, `LogReg 5 ms`, `RF 74 ms`), `expOverflow390=false`. |
| **C** (terbaru) | #6 Timeline Agent live (durasi, timer, expandable detail), #8 Laporan otomatis PDF (`reportlab-4.5.1`) & Word (`python-docx-1.2.0`), #10 Export `.ipynb` (`nbformat-5.11.1`), #12 Perbandingan 2 LLM workspace terpisah (`projectAId !== projectBId`) | Migrasi `0004` (20 tabel); `eslint` 0/0, `tsc` 0, unit **`24/24` (`90/90`)**, E2E **`13/13`**; ekspor nyata PDF **`3.098 B`** (`%PDF-`, `nosniff`), DOCX **`37.611 B`** (`504b0304`), `.ipynb` **`7.930 B`** (`nbformat 4`, `7 sel`, replay berurutan `3/3` sel kode lulus di sandbox `--network none`), perbandingan 2 LLM `SHA 75a1d74a59df` (`800/400` vs `1100/550` token, `cmpOverflow390=false`). |
