# Progress
Fase aktif: 9

| Fase | Status | Disetujui | Catatan |
|---|---|---|---|
| 0 | selesai | ya | Fondasi Next.js 16, Drizzle 12 tabel + migrasi + seed idempoten, `/api/health`, layout 3 kolom responsif, Docker `--profile full` sehat, commit `0ee4278`. |
| 1 | selesai | ya | Enkripsi AES-256-GCM, guard URL/redirect/Origin, parser SSE, 3 adapter LLM + tool calling ready, CRUD API + draft test, halaman `/settings` + 8 preset, commit `a4ea556`. |
| 2 | selesai | ya | `/api/chat` SSE, Markdown/GFM/KaTeX/highlight tanpa HTML mentah, Stop/Ulangi/Edit pesan, judul otomatis & manual, riwayat sidebar, anggaran konteks + ringkasan lama, pencatatan `usage_logs` & bar `Usage`, commit `51690cc`. |
| 3 | selesai | ya | Projects (`/projects`, `/projects/[id]`), skill per project (`+ Add Skills` optimistik), pencarian judul & isi chat (`to_tsvector('simple')` + `ILIKE`), menu `Share` lokal, ekspor Markdown & cetak PDF `/chat/[id]/print`, panel `Details` & tombol `Share` selaras referensi, commit `3ec2a55`. |
| 4 | selesai | ya | Upload PDF/DOCX/TXT/MD (magic bytes, maks 20 MB, UUID), `unpdf` + deteksi scan + `mammoth`, chunking 350/50, embedding lokal `Xenova/multilingual-e5-small` di standalone Docker, pgvector top-5 + ambang `0.78`, guard `<dokumen_referensi>`, sitasi UI & cetak; evaluasi 18 soal ID: `350/50` hit@5 `1.0000` MRR `0.9722`, `140/25` hit@5 `1.0000` MRR `1.0000`; unit 36/36 & E2E 7/7 lulus, commit `ad020a5`. |
| 5 | selesai | ya | Registry tool (`settings.tools`), agent loop (maks 5 langkah, timeout 20 dtk/tool, potong hasil 1200 token, error dikembalikan ke model), 4 tool (`calculator` parser aman dengan `Object.hasOwn`, `current_time`, `search_documents`, `web_search` Tavily nonaktif tanpa key), penggabungan `tool_result` paralel di adapter Anthropic, `/api/tools`, halaman `/tools`, panel `Jejak Proses` live + tersimpan di DB; unit 48/48 & E2E 8/8 lulus, commit `1035475`. |
| 6 | selesai | ya | Mode (`Umum`/`Research`/`Tutor`/`Coding`) & CRUD Skills kustom (`/api/skills`, `/settings#skills`), input suara Web Speech API, lampiran gambar JPG/PNG magic bytes 5 MB (`/api/attachments`) + guard `supportsVision`, Bandingkan Model paralel (`/api/chat/compare`), Mermaid `13.0.0` `securityLevel: "strict"` + fallback, `/dashboard`, `/analytics`, `/profile` + batas usage (`/api/settings`), navigasi sidebar penuh; perbaikan `stepMismatch` HTML5 di `ProfileManager.tsx`; unit 53/53 & E2E 9/9 lulus, commit `f793ac5`. |
| 7 | selesai | ya | Audit `SECURITY.md` penuh (seluruh route mutasi pakai `requireSameOrigin`), cleanup otomatis file fisik `uploads/` saat hapus project/chat/pesan, `migrate` Docker otomatis menjalankan `db:migrate && db:seed`, header keamanan (`nosniff`, `DENY`, `same-origin`), halaman `not-found.tsx` & `error.tsx`, `scripts/seed-demo.ts` (`npm run db:demo`, idempoten), `README.md`, `LAPORAN_TUGAS.md`; unit 53/53, E2E 9/9 (volume `/app/uploads` otomatis bersih), & uji Docker volume kosong terisolasi (`skills=4`, `settings=3`, semua route 200, 404) lulus, commit `363ed00`. |

## Track B: Data Agent Harness
| Fase | Status | Disetujui | Catatan |
|---|---|---|---|
| 8 | selesai | ya | Preset NVIDIA NIM (`https://integrate.api.nvidia.com/v1`) & xAI Grok (`https://api.x.ai/v1`), fallback `stream_options` HTTP 400 di `openai-compatible`, dokumen `harness/{MASTER_PROMPT,OPERASI_1,OPERASI_2}.md` (8+8 langkah lengkap), `loader.ts` & `gate.ts`, migrasi Drizzle aditif `0001_cuddly_snowbird.sql` (total 17 tabel, diuji idempoten 2×); lint/typecheck lulus, unit 18/18 file (58/58 test) lulus, commit `d84c6dd`. |
| 9 | selesai | menunggu | `dataset-url-guard.ts` (anti-SSRF DNS+IPv4/IPv6+redirect+50 MB), `workspace.ts` (per project UUID, anti-traversal/symlink, `data/raw` read-only `0o444` & `SOURCES.json` + SHA-256), tools `list_files`/`read_file`/`write_file`/`edit_file`/`download_dataset`/`web_search` (approval sebelum overwrite/edit/download), endpoint `/api/agent/datasets/upload`; lint/typecheck lulus, unit 19/19 file (65/65 test) lulus. |
| 10 | belum | - | Container Docker `python-sandbox` terisolasi (`run_python`) & `deploy_model` + endpoint prediksi lokal. |
| 11 | belum | - | Agent loop Data Agent (default 30 langkah, Stop, retry 3×, approval gate, resume, test-once). |
| 12 | belum | - | UI `/agent` & `/agent/[runId]` (stepper, approval card, kode/tabel/grafik, unduh, form prediksi). |
| 13 | belum | - | Uji end-to-end 1 klasifikasi + 1 regresi, audit sandbox, pembaruan docs & `LAPORAN_TUGAS.md`. |
