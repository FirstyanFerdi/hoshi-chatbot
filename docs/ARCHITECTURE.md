# Arsitektur
Browser -> Route Handlers Next.js -> services -> (PostgreSQL | LLM provider | embedding lokal | web search)

    src/
      app/            (dashboard) projects, chat/[id], tools, analytics, settings, profile; api/
      components/     layout/, chat/, details/, settings/, ui/
      server/         db/ (schema, client), llm/ (adapters), agent/ (loop, tools), rag/, services/
      lib/            crypto, env, validators, sse
      hooks/  types/
    drizzle/  tests/{unit,e2e}/  public/

## Alur pesan
1. Validasi, simpan pesan user.
2. Rakit konteks: system prompt + mode + skill + riwayat yang muat dalam anggaran token (ringkas bagian lama).
3. Agent loop, maksimal 5 langkah: model minta tool -> validasi -> jalankan -> kirim hasil kembali.
4. Alirkan SSE: `delta`, `tool_start`, `tool_result`, `sources`, `usage`, `error`, `done`.
5. Simpan jawaban, sumber, dan jejak. Jika di-abort, simpan sebagian dengan status `stopped`.

Model tanpa tool calling: matikan agent, lakukan retrieval langsung jika ada dokumen, dan beri tahu user.
Jangan menampilkan "chain of thought" karangan; panel hanya berisi kejadian nyata dan reasoning yang dikirim provider.

## Track B: Data Agent Harness (Solo Agent)
Route `/agent` dan `/agent/[runId]` menjalankan orkestrator solo-agent asynchronous yang terpisah penuh dari alur chat biasa:

- **Dokumen runtime**: `harness/MASTER_PROMPT.md`, `harness/OPERASI_1.md` (8 langkah), `harness/OPERASI_2.md` (8 langkah) dibaca dari disk saat berjalan oleh `src/server/harness/loader.ts`.
- **Orkestrator**: `src/server/harness/orchestrator.ts` — default `maxSteps = 30`, retry otomatis maksimal `3×` saat `run_python` error, barrier keras `checkOperation1Gate` (`src/server/harness/gate.ts`) sebelum Operasi 2, kunci permanen `test_evaluated_once`, status `waiting_approval` persisten sebelum unduh/timpa/edit/training/deploy, Stop (`controller.abort()` + `/cancel` sandbox) + Resume identity-safe (`entry.done`).
- **Workspace terisolasi**: `workspaces/<projectId>/` dengan 9 subfolder (`data/raw` read-only `0o444` kecuali `SOURCES.json`, `data/processed`, `scripts`, `artifacts/charts`, `reports`, `models/{candidates,best,deployed}`, `state/harness_state.json`).
- **Isolasi Python (Opsi A)**: container `app` tidak memegang `/var/run/docker.sock`. Eksekusi Python & inferensi model dikirim lewat jaringan internal `sandbox_net` (`internal: true`) ke broker `sandbox-executor` (`docker/sandbox-executor/server.mjs`), yang meluncurkan container ephemeral `hoshi-python-sandbox:latest` (`--rm`, `--network none`, `--user 1000:1000`, `--read-only`, `1 CPU / 1 GB RAM / 128 PID`, `data/raw:ro`, tanpa DB/API key).
- **8 Tool Harness**: `web_search`, `download_dataset`, `list_files`, `read_file`, `write_file`, `edit_file`, `run_python`, `deploy_model`.
