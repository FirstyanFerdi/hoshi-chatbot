# Fase B: Data dan Hasil (Fitur #5, #7, #9, #11)

## Tujuan
Menyajikan kualitas data terukur, perbandingan model interaktif, antarmuka tanya jawab data berbasis eksekusi kode nyata, dan pelacakan riwayat eksperimen yang dapat dibandingkan serta dijalankan ulang.

## Skema DB Aditif
- Kolom baru di `harness_runs`: `data_health_json jsonb` (nullable).
- Tabel baru **`harness_experiments`**: `id`, `run_id`, `project_id`, `dataset_filename`, `dataset_sha256`, `problem_type`, `target_column`, `algorithm`, `is_baseline`, `params jsonb`, `random_seed`, `primary_metric_name`, `validation_metrics jsonb`, `test_metrics jsonb` (nullable — hanya model terpilih setelah evaluasi 1×), `train_duration_ms`, `model_artifact_path`, `parent_experiment_id` (nullable), `created_at`.
- Tabel baru **`harness_qa_messages`**: `id`, `run_id`, `project_id`, `question`, `answer_text`, `code`, `stdout`, `table_json jsonb`, `chart_paths jsonb`, `exit_code`, `duration_ms`, `created_at`.

## Rincian Fitur & Tugas
1. **Fitur #5 — Data Health Score 0–100 (Sebelum & Sesudah Cleaning)**
   - Dihitung deterministik oleh skrip Python di sandbox pada `data/raw/*` (sebelum cleaning) dan `data/processed/clean_dataset.csv` (sesudah cleaning).
   - **Rumus eksplisit (total 100 poin, ditampilkan lengkap di UI & laporan)**:
     - Missing values (`30` poin): `30 × (1 − missing_ratio)`
     - Duplikat baris (`25` poin): `25 × (1 − duplicate_ratio)`
     - Konsistensi tipe data (`20` poin): `20 × (1 − bad_dtype_ratio)`
     - Outlier IQR (`25` poin): `25 × (1 − outlier_cell_ratio_capped)`
     - Skor akhir = `clamp(round(jumlah, 2), 0, 100)`.
   - Output: `state/data_health.json`, `harness_runs.data_health_json`, dan komponen **`AgentDataHealthCard.tsx`** (perbandingan Sebelum vs Sesudah + delta + breakdown rumus).
2. **Fitur #7 — Leaderboard Model**
   - Perluas `07_train.py` untuk merekam `train_duration_ms` (`time.perf_counter()`), `params`, `random_seed`, `train_metrics`, `validation_metrics`, `overfitting_gap`, dan peringkat murni berdasarkan **validation set** (test set tidak dipakai merangking!).
   - Upgrade `AgentModelComparison.tsx` menjadi leaderboard dengan fitur sortir (skor validasi, waktu latih, gap overfitting), tanda **Model Terpilih**, badge **Baseline**, dan grafik batang perbandingan skor & waktu latih berdampingan.
3. **Fitur #9 — Tanya Data dengan Bahasa Biasa**
   - API: `GET/POST /api/agent/runs/[id]/qa` (Zod + CSRF).
   - LLM menulis skrip Python *read-only* terhadap `data/processed/clean_dataset.csv` / `data/raw/*` (akses `test.csv` diblokir oleh guard!) → dieksekusi di **sandbox Docker terisolasi** (`--network none`, non-root, timeout `60 dtk`).
   - Skrip dapat mengeluarkan tabel JSON (`__TABLE__`) dan/atau grafik PNG (`artifacts/charts/qa_*.png`). LLM merangkum jawaban **hanya mengutip angka dari `stdout`/tabel nyata**.
   - UI tab **`Tanya Data`** (`AgentDataQaPanel.tsx`): input pertanyaan, riwayat tersimpan dari `harness_qa_messages`, tabel hasil, grafik inline + lightbox, dan kode Python collapsible dengan tombol salin.
4. **Fitur #11 — Riwayat Eksperimen**
   - Otomatis menyimpan baris `harness_experiments` setelah training dan evaluasi test 1× selesai (`dataset_sha256`, parameter, seed, metrik, waktu latih, artifact).
   - API: `GET /api/agent/experiments` (filter `projectId`, `datasetSha256`, `algorithm`), `POST /api/agent/experiments/[id]/rerun` (buat run baru dengan dataset/seed/parameter yang bisa diubah, catat `parent_experiment_id`).
   - UI: halaman `/agent/experiments` (dan tautan dari `/agent` & `/agent/[runId]`) dengan filter, perbandingan 2–4 eksperimen berdampingan, dan tombol **`Jalankan Ulang`**.

## Verifikasi & Cara Mencoba
- Unit test rumus Data Health Score (termasuk dataset kotor dengan missing/duplikat/tipe campur/outlier), guard larangan `test.csv` di Q&A, serta API eksperimen & rerun.
- `lint`, `typecheck`, seluruh unit test, rebuild Docker `app`, E2E Playwright (termasuk Q&A sandbox nyata, Data Health before/after, Leaderboard sortir, & Compare/Rerun Eksperimen).
- Cara mencoba: buka `/agent/[runId]` → cek kartu **Data Health Score** → buka tab **Model & Prediksi** (Leaderboard) → tab **Tanya Data** (ajukan pertanyaan bahasa Indonesia) → halaman **Eksperimen** untuk bandingkan & jalankan ulang.

## Status
- [x] Disetujui pengguna untuk eksekusi (`lanjut ke Fase B`)
- [x] Implementasi selesai (migrasi `0003_fase_b_data_results.sql`, `src/server/harness/fase-b.ts`, API `qa`/`experiments`/`rerun`, UI `AgentDataHealthCard`, upgrade Leaderboard `AgentModelComparison`, `AgentDataQaPanel`, `/agent/experiments`, polish strip markdown `step.tujuan` di `AgentPlanEditorCard`)
- [x] Verifikasi lulus (`eslint` 0/0, `tsc` 0, `vitest` 23/23 file / 86/86 test, E2E Playwright 12/12, verifikasi visual `1440px` & `390px`: Data Health `96.97 → 100.00` Δ `+3.03`, Leaderboard sortir, guard `test.csv` Q&A, tabel/grafik `qa_target.png`, eksperimen compare & rerun)
- [ ] Menunggu persetujuan pengguna sebelum lanjut ke Fase C
