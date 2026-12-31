# Fase 11: Agent Loop Data Agent, Approval Gate, Persistensi & Resume

## Tujuan
Membangun orkestrator solo-agent asynchronous yang menjalankan Operasi 1 lalu Operasi 2 sesuai `harness/*.md` dengan kendali penuh user.

## Tugas
- [x] Buat `src/server/harness/orchestrator.ts`:
  - Membaca `harness/MASTER_PROMPT.md`, `OPERASI_1.md`, `OPERASI_2.md` dari disk saat berjalan.
  - Batas langkah dapat diatur user (default `30`), tombol **Stop** memutus LLM + Python dengan rapi.
  - Retry otomatis maksimal `3` kali saat `run_python` mengembalikan error kode.
  - Gate keras: Operasi 2 terkunci sampai seluruh output Operasi 1 lolos cek deterministik.
  - Penguncian `test_evaluated_once` di DB agar evaluasi test set hanya boleh dilakukan satu kali.
  - Status `waiting_approval` persisten sebelum: `download_dataset`, menimpa file yang sudah ada, `run_python` fase training/pemodelan, dan `deploy_model`.
  - Persistensi state di Postgres + `state/harness_state.json` agar bisa dilanjutkan (**Resume**) bila terputus.
  - Pembingkaian isi web & dataset sebagai **DATA, bukan instruksi**.
- [x] API routes Data Agent: `GET/POST /api/agent/runs`, `GET/DELETE /api/agent/runs/[id]`, `GET /stream` (SSE non-blocking + reconnect), `POST /stop`, `POST /resume`, `POST /approve`, `GET /files` (dan `POST /api/agent/datasets/upload` dari Fase 9).
- [x] Unit/integration test: gate blocking, retry 3×, approval setujui/tolak, Stop & Resume, dan kunci `test_evaluated_once`.

## Penutup
- [x] lint, typecheck, test lulus
- [x] PROGRESS.md diperbarui
- [x] laporkan dan minta persetujuan
