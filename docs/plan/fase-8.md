# Fase 8: Fondasi Harness, Preset NVIDIA & xAI, & Skema DB Aditif

## Tujuan
Menyiapkan otak LLM tambahan (NVIDIA NIM & xAI Grok), dokumen orkestrasi runtime di `harness/`, loader/gate deterministik, serta skema database aditif tanpa menyentuh fitur chat lama.

## Tugas
- [x] Tambah preset **NVIDIA** (`https://integrate.api.nvidia.com/v1`) dan **xAI (Grok)** (`https://api.x.ai/v1`) di `src/server/llm/presets.ts`, verifikasi fallback `stream_options` pada adapter `openai-compatible`.
- [x] Buat dokumen harness yang dibaca runtime:
  - `harness/MASTER_PROMPT.md` (orkestrator Operasi 1 → gate → Operasi 2, persistensi & resume)
  - `harness/OPERASI_1.md` (8 langkah analisis: tujuan/target, cari/unduh data, periksa, bersihkan, EDA, uji statistik, visualisasi, laporan temuan)
  - `harness/OPERASI_2.md` (8 langkah pemodelan: jenis masalah, split train/val/test, preprocessing train-only, ≥ 3 algoritma + baseline, evaluasi validation, pilih terbaik dari val, uji 1× test, deploy)
  - Tiap langkah memuat: **Tujuan, Input, Prompt, Tools, File Output, Kriteria Selesai**.
- [x] Tambah tabel aditif di `src/server/db/schema.ts` + migrasi Drizzle: `harness_runs`, `harness_steps`, `harness_events`, `harness_approvals`, `deployed_models`.
- [x] Buat `src/server/harness/loader.ts` (parsing `harness/*.md` di runtime) dan `src/server/harness/gate.ts` (cek deterministik output Operasi 1 sebelum membuka Operasi 2).
- [x] Unit test preset/adapter NVIDIA & xAI, loader, dan gate checker.

## Penutup
- [x] lint, typecheck, unit test lulus (termasuk 53 test lama)
- [x] PROGRESS.md diperbarui
- [x] laporkan dan minta persetujuan
