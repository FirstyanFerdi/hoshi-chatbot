# HOSHI Chatbot (ホシ)
Chatbot cerdas multi-provider LLM dengan RAG, agent tools, dan panel transparansi.
Status: rancangan. Kode dibuat bertahap oleh agent (lihat PROMPT_AWAL.md).

## Menjalankan (setelah Fase 0)
Butuh Docker Desktop dan Node.js LTS.

    cp .env.example .env      # isi POSTGRES_PASSWORD dan APP_ENCRYPTION_KEY
    docker compose up -d db
    npm install && npm run db:migrate && npm run dev

Semua di Docker: `docker compose --profile full up --build`. Buka http://localhost:3000.
