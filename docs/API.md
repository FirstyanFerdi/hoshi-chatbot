# API
Error: `{ "error": { "code", "message" } }`. Semua input divalidasi Zod.

| Route | Metode |
|---|---|
| /api/providers, /api/providers/:id | GET POST PATCH DELETE |
| /api/providers/:id/test, /models | POST, GET |
| /api/projects, /:id | CRUD |
| /api/conversations, /:id | CRUD, GET dengan ?q= |
| /api/conversations/:id/export | GET |
| /api/chat | POST -> SSE |
| /api/chat/compare | POST -> SSE (ditandai slot a/b) |
| /api/documents, /:id | POST multipart, GET, DELETE |
| /api/attachments | POST |
| /api/skills, /:id | CRUD |
| /api/tools, /api/settings | GET PATCH |
| /api/analytics, /api/health | GET |

Body /api/chat: `{ conversationId, content, providerId, model, mode, attachmentIds[] }`.
GET provider hanya mengembalikan `hasKey` dan 4 karakter terakhir.

## Data Agent Harness (Track B)
Seluruh route mutasi (`POST`/`DELETE`) wajib lolos `requireSameOrigin(request)` dan validasi Zod.

| Route | Metode | Keterangan |
|---|---|---|
| /api/agent/datasets/upload | GET, POST | Daftar `data/raw/SOURCES.json` (`?projectId=`), unggah manual CSV/XLSX/JSON maks 50 MB |
| /api/agent/runs | GET, POST | Riwayat run (`?projectId=` opsional), buat & jalankan run baru (`maxSteps` 5–100, default 30) |
| /api/agent/runs/:id | GET, DELETE | Detail run (`run`, `steps`, `approvals`, `events`, `deployedModels`), hentikan & hapus run |
| /api/agent/runs/:id/stream | GET | SSE non-blocking (`harness_event`, `?afterSeq=` replay + live + keepalive 15 dtk) |
| /api/agent/runs/:id/stop | POST | Abort LLM stream & kirim `/cancel` ke `sandbox-executor` (`docker kill`) |
| /api/agent/runs/:id/resume | POST | Lanjutkan run dari `paused`/`stopped`/`failed` (opsional perpanjang `maxSteps`) |
| /api/agent/runs/:id/approve | POST | Keputusan `approved`/`rejected` + catatan opsional untuk `approvalId` tertunda |
| /api/agent/runs/:id/files | GET | Daftar file workspace, pratinjau teks/JSON/MD, tampilkan PNG, atau `?download=1` |
| /api/agent/models/:id | GET | Metadata publik model aktif/deployed |
| /api/agent/models/:id/predict | POST | Validasi `features` terhadap `featureSchema`, inferensi di sandbox Python terisolasi |
| /api/agent/models/:id/download | GET | Unduh artifact `model.joblib` (`attachment`, `nosniff`) |
