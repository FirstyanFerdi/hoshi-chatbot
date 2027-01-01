# Fase C: Tampilan dan Ekspor (Fitur #6, #8, #10, #12)

## Tujuan
Menyempurnakan visibilitas eksekusi langsung, ekspor laporan profesional & notebook reprodusibel, serta perbandingan objektif dua model LLM pada eksperimen identik dengan workspace terpisah penuh.

## Skema DB Aditif
- Kolom baru di `harness_runs`: `comparison_id uuid` (nullable, FK `harness_comparisons` `on delete set null`).
- Tabel baru **`harness_comparisons`**: `id`, `project_id`, `label`, `dataset_filename`, `dataset_sha256`, `goal`, `approved_plan_json jsonb`, `random_seed`, `max_steps`, `project_a_id`, `project_b_id`, `run_a_id`, `run_b_id`, `status`, `summary_json jsonb`, `created_at`, `updated_at`.

## Library Sandbox Baru (`docker/python-sandbox/requirements.txt`)
Dipasang saat build image `hoshi-python-sandbox:latest`:
- `reportlab` — generator PDF murni Python (tabel, teks UTF-8, gambar PNG matplotlib).
- `python-docx` — generator Word `.docx` (heading, tabel, gambar PNG matplotlib).
- `nbformat` — generator dan validator schema Jupyter Notebook `.ipynb`.

## Rincian Fitur & Tugas
1. **Fitur #6 — Timeline Agent Live**
   - Catat `started_at`, `finished_at`, dan `duration_ms` riil per langkah & per pemanggilan tool/Python pada `harness_steps` dan `harness_events`.
   - Komponen **`AgentTimeline.tsx`** di `/agent/[runId]` (tab `Timeline`): tampilan kronologis vertikal menampilkan status (`Menunggu`, `Berjalan` + timer langsung, `Butuh Izin`, `Self-Correcting rX`, `Lulus`, `Gagal`), durasi eksak tiap langkah, jumlah tool call, serta detail expandable kode/stdout/stderr/perbaikan.
2. **Fitur #8 — Laporan Otomatis PDF & Word (`.pdf` & `.docx`)**
   - Generator deterministik di dalam sandbox membaca seluruh output JSON/MD/PNG nyata di workspace: Tujuan, Sumber & Lisensi (SHA-256), Data Health Score & Cleaning, EDA & Uji Statistik, Audit Leakage & Overfitting, Leaderboard & Pemilihan Model, Evaluasi Test Set 1×, Penjelasan Model (Feature Importance/SHAP), dan Keterbatasan.
   - API: `POST /api/agent/runs/[id]/export/report` (`format: "pdf" | "docx"`, CSRF + validasi Zod) & unduh dengan `X-Content-Type-Options: nosniff`.
   - Tombol **`Unduh PDF`** & **`Unduh Word (.docx)`** pada tab `Grafik & Laporan`.
3. **Fitur #10 — Export `.ipynb` Reprodusibel**
   - Generator deterministik menyusun `artifacts/notebook/hoshi_pipeline.ipynb` menggunakan `nbformat` dari skrip nyata yang dieksekusi di `scripts/` secara berurutan (inspeksi → cleaning → Data Health → EDA → statistik → visualisasi → split → preprocessing train-only → training → audit leakage → compare → select → eval test 1× → explainability).
   - Verifikasi ganda: validasi skema `nbformat.validate()` + uji jalankan ulang berurutan di sandbox terisolasi (`--network none`).
   - API: `GET /api/agent/runs/[id]/export/notebook` + tombol **`Unduh .ipynb`** di tab `Grafik & Laporan`.
4. **Fitur #12 — Perbandingan 2 LLM (Dataset, Rencana & Seed Sama; Workspace Terpisah)**
   - Saat user memulai perbandingan di `/agent` (tab **`Bandingkan LLM`**):
     - Pilih 1 dataset (disalin identik ke **dua project/workspace terpisah**: `project_a_id !== project_b_id` dengan SHA-256 sama!), 1 tujuan, 1 rencana checklist disetujui, 1 `random_seed`, dan 2 pasangan Provider/Model (A vs B — lintas provider seperti Gemini, NVIDIA NIM, xAI Grok, GPT, Claude, Ollama).
     - Keduanya dijalankan memakai `approved_plan_json` & `random_seed` identik. Workspace, file, artifact, dan model terpisah penuh.
   - API: `GET/POST /api/agent/comparisons`, `GET/DELETE /api/agent/comparisons/[id]`.
   - Halaman **`/agent/compare/[id]`**: perbandingan berdampingan Model A vs Model B (status, durasi total, total token in/out, jumlah langkah/self-correction, skor validation & test, tombol buka run & artefak masing-masing).

## Verifikasi & Cara Mencoba
- Unit test validasi PDF/DOCX non-empty & header valid, validasi `nbformat` `.ipynb` + uji eksekusi berurutan, serta isolasi workspace `project_a_id !== project_b_id`.
- `lint`, `typecheck`, seluruh unit test, rebuild Docker (`python-sandbox` + `app`), regresi penuh Playwright E2E, serta pembaruan `README.md`, `docs/`, `LAPORAN_TUGAS.md`, dan `PROGRESS.md`.
- Cara mencoba: buka `/agent/[runId]` → tab **Timeline** → tab **Grafik & Laporan** (unduh PDF/Word/`.ipynb`) → `/agent` tab **Bandingkan LLM** → buka `/agent/compare/[id]`.

## Status
- [x] Disetujui pengguna untuk eksekusi (`lanjut ke Fase C`)
- [x] Implementasi selesai (migrasi `0004_fase_c_display_export.sql`, `reportlab-4.5.1`/`python-docx-1.2.0`/`nbformat-5.11.1` di `hoshi-python-sandbox`, `src/server/harness/fase-c.ts`, API ekspor PDF/DOCX/`.ipynb` & perbandingan 2 LLM, UI `AgentTimeline`, tombol ekspor di `AgentArtifactsGallery`, `AgentCompareForm`, `/agent/compare/[id]`, polish `whitespace-nowrap` di `AgentExperimentsClient`)
- [x] Verifikasi lulus (`eslint` 0/0, `tsc` 0, `vitest` 24/24 file / 90/90 test, E2E Playwright 13/13, uji nyata PDF `%PDF-` 3.098 B, DOCX `504b0304` 37.611 B, `.ipynb` `nbformat 4` 7 sel + replay berurutan 3/3 sel kode di sandbox, perbandingan 2 LLM workspace terpisah `SHA 75a1d74a59df` & `cmpOverflow390=false`)
- [x] Audit menyeluruh selesai & disetujui (`ya tinjau keseluruhan project`) — `removeWorkspace()`, `.dockerignore` diperkuat, `isSafeQaPythonCode` diperketat, reset status step `running` saat `paused`/`stopped`, sinkronisasi `README.md`, 46 folder yatim `/app/workspaces` dibersihkan, 13/13 E2E lulus dengan 0 sisa workspace yatim
