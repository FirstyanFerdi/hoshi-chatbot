# AGENTS.md: HOSHI Chatbot
Tugas mata kuliah Sistem Cerdas (semester 7). Chatbot web multi-LLM dengan RAG, agent tools, dan UI sesuai docs/design/.

## Stack
Next.js (App Router) + TypeScript strict, Tailwind CSS, Drizzle ORM, PostgreSQL + pgvector (Docker), Zod, Vitest, Playwright.
Pakai versi stabil terbaru; cek dokumentasi resmi sebelum memakai API library.

## Urutan baca
1. docs/PRD.md, docs/FEATURES.md
2. docs/ARCHITECTURE.md, DATABASE.md, API.md, LLM_PROVIDERS.md, AGENT_TOOLS.md, RAG.md
3. docs/DESIGN_SYSTEM.md, SECURITY.md, TESTING.md, DEPLOYMENT.md
4. docs/plan/ROADMAP.md, PROGRESS.md, lalu file fase aktif

## Aturan utama
- Kerjakan satu fase per giliran. Di akhir fase: jalankan lint, typecheck, test, perbarui PROGRESS.md, laporkan, lalu **BERHENTI dan minta persetujuan**.
- Minta persetujuan juga untuk: mengganti stack, menambah layanan berbayar, menghapus data/volume, mengubah skema secara destruktif.
- Jangan mengarang hasil test. Kalau gagal atau belum dicoba, katakan.
- Jika dokumen saling bertentangan atau kurang jelas, tanya. Keputusan dicatat di docs/DECISIONS.md.
- Ikuti .agents/rules/ dan gunakan .agents/skills/ yang relevan.

## Perintah (dibuat di Fase 0)
`npm run dev | build | lint | typecheck | test | test:e2e | db:generate | db:migrate`
