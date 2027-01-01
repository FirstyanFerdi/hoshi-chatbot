# Fase A: Kecerdasan Agent (Fitur #1, #2, #3, #4)

## Tujuan
Meningkatkan keandalan, kendali manusia, dan ketepatan metodologi Data Agent tanpa merusak alur `/`, `/chat/[id]`, maupun `/agent` yang sudah berjalan.

## Skema DB Aditif (Migrasi Drizzle `0002_*`)
Kolom baru *nullable / ber-default aman* pada `harness_runs` (tanpa mengubah atau menghapus data/tabel lama):
- `plan_json jsonb` — checklist rencana langkah Operasi 1 → Operasi 2 yang bisa diedit dan disetujui.
- `plan_status text default 'approved'` — nilai: `'pending_approval' | 'approved'` (run lama tetap `'approved'`).
- `random_seed integer default 42` — seed reprodusibilitas.
- `leakage_audit_json jsonb` — ringkasan hasil audit leakage & overfitting (berasal dari eksekusi Python).

*(Tidak menambah nilai enum Postgres untuk menjaga kompatibilitas penuh; menunggu persetujuan rencana memakai status `waiting_approval` + `plan_status = 'pending_approval'`.)*

## Library Sandbox Baru (`docker/python-sandbox/requirements.txt`)
- `shap` — dipasang saat build image `hoshi-python-sandbox:latest` (verifikasi kompatibilitas wheel `python:3.12-slim` + `numpy>=2.0`). Jika suatu model tidak mendukung `SHAP` (`TreeExplainer`/`LinearExplainer`), fallback eksplisit ke `sklearn.inspection.permutation_importance` / `feature_importances_` / `coef_` dan dicatat jujur di field `method_used`.

## Rincian Fitur & Tugas
1. **Fitur #1 — Rencana Dulu (Editable Plan Checklist)**
   - Tambah opsi `"Tinjau rencana sebelum eksekusi"` (default aktif) pada form `/agent` (`requirePlanApproval`, default `false` pada API lama demi kompatibilitas mundur).
   - Orkestrator menyusun draft checklist langkah Operasi 1 (1–8) lalu Operasi 2 (1–8) ke `plan_json` dan berhenti di `waiting_approval`.
   - API: `PATCH /api/agent/runs/[id]/plan` (edit catatan/prompt/toggle langkah opsional; urutan Operasi 1 → Gate → Operasi 2 dan langkah inti wajib terkunci), `POST /api/agent/runs/[id]/plan/approve` (validasi Zod + CSRF + mulai eksekusi).
   - UI: `AgentPlanEditorCard.tsx` pada `/agent/[runId]`.
2. **Fitur #2 — Self-Correction Terstruktur (maks 3×)**
   - Deteksi tidak hanya error `run_python` (`exitCode !== 0` / `timedOut`), tetapi juga **hasil janggal nyata**: `clean_dataset.csv` kosong, `NaN`/`inf` pada metrik, prediksi konstan pada data multi-kelas, atau file output wajib 0 byte.
   - Simpan log terstruktur (`attempt`, `trigger`, `symptom`, `diagnosis`, `fixSummary`, `scriptPath`) ke `state/self_correction_log.json` dan event SSE (`subtype: "self_correction"`).
   - Jika tetap gagal setelah 3× perbaikan: berhenti jujur dengan status `failed`/`paused`, tampilkan ringkasan 3 percobaan & kotak arahan pengguna (`userGuidance` di `POST /api/agent/runs/[id]/resume`).
3. **Fitur #3 — Cek Data Leakage & Overfitting (Sebelum Pilih Model)**
   - Jalankan skrip audit Python deterministik di sandbox **setelah `07_train.py`, sebelum `pilih_model_terbaik`**, hanya membaca `train.csv`, `val.csv`, skrip preprocessing, dan kandidat model (**test set dilarang disentuh**).
   - Pemeriksaan nyata berbasis angka: overlap baris eksak `train` ∩ `val`, korelasi/prediktabilitas fitur tunggal ekstrem (`|ρ| ≥ 0.98`), deteksi pola `.fit(`/`fit_transform(` pada data penuh di skrip cleaning/preprocessing, dan gap overfitting (`train_metric` vs `val_metric`) tiap kandidat model (`low` / `moderate` / `high`).
   - Output: `models/best/leakage_audit.json`, `reports/audit_leakage_overfitting.md`, `harness_runs.leakage_audit_json`, dan kartu peringatan + saran perbaikan di tab `Model & Prediksi`.
4. **Fitur #4 — Penjelasan Model (Feature Importance & SHAP)**
   - Skrip Python deterministik di sandbox setelah model terbaik dipilih, dihitung pada data **`train`/`val` saja** (bukan `test.csv`).
   - Hasilkan `models/best/explainability.json` (ranking fitur global, `method_used`, arah pengaruh jika tersedia, ringkasan bahasa sederhana berbasis angka nyata), `reports/penjelasan_model.md`, serta grafik `artifacts/charts/feature_importance.png` dan `artifacts/charts/shap_summary.png` (bila didukung).
   - UI kartu **Penjelasan Model** di tab `Model & Prediksi`.

## Verifikasi & Cara Mencoba
- Unit test parser/validasi rencana terkunci, logika deteksi anomali self-correction, dan parsing JSON audit/explainability.
- Rebuild image `hoshi-python-sandbox` & `app`, jalankan `lint`, `typecheck`, seluruh unit test, E2E Playwright (baru + regresi lama), serta 1 alur nyata `Breast Cancer` yang memperlihatkan edit/setujui rencana, self-correction nyata (dengan error sengaja lalu pulih), audit leakage/overfitting, dan grafik SHAP/importance.
- Cara mencoba: buka `/agent` → centang `Tinjau rencana sebelum eksekusi` → edit catatan langkah → `Setujui Rencana` → pantau tab `Log Live` & `Model & Prediksi`.

## Status
- [x] Disetujui pengguna untuk eksekusi (`Setuju, lanjut Fase A`)
- [x] Implementasi selesai (migrasi `0002_fase_a_intelligence.sql`, `shap-0.54.1` di `hoshi-python-sandbox`, API rencana/approve/resume, UI `AgentPlanEditorCard` & `AgentIntelligenceCards`)
- [x] Verifikasi lulus (`eslint` 0/0, `tsc` 0, `vitest` 22/22 file / 78/78 test, E2E Playwright 11/11, verifikasi penuh `Breast Cancer Wisconsin`: rencana + self-correction 1/3 + audit leakage + SHAP `shap_linear` + lock test 1× + deploy + `/predict` 200)
- [ ] Menunggu persetujuan pengguna sebelum lanjut ke Fase B
