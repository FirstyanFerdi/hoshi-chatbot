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
