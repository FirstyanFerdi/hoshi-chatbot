# Roadmap
## Track A: Chatbot HOSHI (selesai)
0 Fondasi, 1 Provider, 2 Chat, 3 Project dan layout, 4 RAG, 5 Agent, 6 Fitur tambahan, 7 Finalisasi.
Tiap fase harus bisa didemokan. Fase 1-2 adalah inti; jika waktu mepet, fase 6 boleh dipangkas dengan persetujuan.

## Track B: Data Agent Harness (rencana baru)
8 Fondasi Harness, preset NVIDIA & xAI, & skema DB aditif
9 Workspace terisolasi, guard anti-SSRF, & tools file/dataset
10 Sandbox Docker `run_python` & deployment model lokal
11 Agent loop Data Agent, approval gate, persistensi & resume
12 UI Mode "Data Agent" (selaras design system HOSHI)
13 Uji penuh 1 klasifikasi + 1 regresi, audit keamanan, & dokumentasi akhir

## Track C: 12 Fitur Lanjutan Data Agent (menunggu persetujuan)
- **Fase A (`docs/plan/fase-a.md`) — Kecerdasan Agent**: #1 Rencana dulu (checklist bisa diedit & disetujui), #2 Self-correction terstruktur maks 3×, #3 Cek data leakage & overfitting sebelum pilih model, #4 Penjelasan model (feature importance & SHAP).
- **Fase B (`docs/plan/fase-b.md`) — Data dan Hasil**: #5 Data Health Score 0–100 (rumus transparan sebelum & sesudah cleaning), #7 Leaderboard model (+ waktu latih & tanda terpilih), #9 Tanya data bahasa biasa (tabel/grafik + kode), #11 Riwayat eksperimen (hash, param, seed, bandingkan, rerun).
- **Fase C (`docs/plan/fase-c.md`) — Tampilan dan Ekspor**: #6 Timeline agent live (status, durasi, detail), #8 Laporan otomatis PDF & Word, #10 Export `.ipynb` reprodusibel, #12 Perbandingan 2 LLM pada dataset/rencana/seed sama dengan workspace terpisah.
