# Progress
Fase aktif: 4

| Fase | Status | Disetujui | Catatan |
|---|---|---|---|
| 0 | selesai | ya | Fondasi Next.js 16, Drizzle 12 tabel + migrasi + seed idempoten, `/api/health`, layout 3 kolom responsif, Docker `--profile full` sehat, commit `0ee4278`. |
| 1 | selesai | ya | Enkripsi AES-256-GCM, guard URL/redirect/Origin, parser SSE, 3 adapter LLM + tool calling ready, CRUD API + draft test, halaman `/settings` + 8 preset, commit `a4ea556`. |
| 2 | selesai | ya | `/api/chat` SSE, Markdown/GFM/KaTeX/highlight tanpa HTML mentah, Stop/Ulangi/Edit pesan, judul otomatis & manual, riwayat sidebar, anggaran konteks + ringkasan lama, pencatatan `usage_logs` & bar `Usage`, commit `51690cc`. |
| 3 | selesai | ya | Projects (`/projects`, `/projects/[id]`), skill per project (`+ Add Skills` optimistik), pencarian judul & isi chat (`to_tsvector('simple')` + `ILIKE`), menu `Share` lokal, ekspor Markdown & cetak PDF `/chat/[id]/print`, panel `Details` & tombol `Share` selaras referensi, commit `3ec2a55`. |
| 4 | selesai | menunggu | Upload PDF/DOCX/TXT/MD (magic bytes, maks 20 MB, UUID), `unpdf` + deteksi scan + `mammoth`, chunking 350/50, embedding lokal `Xenova/multilingual-e5-small` di standalone Docker, pgvector top-5 + ambang `0.78`, guard `<dokumen_referensi>`, sitasi UI & cetak; evaluasi 18 soal ID: `350/50` hit@5 `1.0000` MRR `0.9722`, `140/25` hit@5 `1.0000` MRR `1.0000`; unit 36/36 & E2E 7/7 lulus. |
| 5 | belum | - | |
| 6 | belum | - | |
| 7 | belum | - | |
