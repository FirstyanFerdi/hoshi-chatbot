# HOSHI Chatbot (ホシ)

**Chatbot web multi-provider LLM dengan RAG lokal (`pgvector`), *agent tools*, perbandingan dua model, diagram Mermaid, lampiran gambar (*vision*), dan panel transparansi jejak proses.**

Dibangun sebagai tugas mata kuliah **Sistem Cerdas (Semester 7)**.

> **Peringatan Keamanan:** HOSHI dirancang untuk **satu pengguna lokal (*localhost*, tanpa login)**. Aplikasi dan PostgreSQL hanya diikat ke `127.0.0.1`. Jangan mengekspos port aplikasi atau database ke internet publik.

---

## Daftar Isi

1. [Gambaran Umum](#gambaran-umum)
2. [Daftar Lengkap Fitur (F01–F20)](#daftar-lengkap-fitur-f01f20)
3. [Arsitektur Sistem](#arsitektur-sistem)
4. [Stack Teknologi](#stack-teknologi)
5. [Desain UI & Responsivitas](#desain-ui--responsivitas)
6. [Prasyarat](#prasyarat)
7. [Instalasi & Menjalankan](#instalasi--menjalankan)
   - [Opsi A: Semua di Docker (Direkomendasikan)](#opsi-a-semua-di-docker-direkomendasikan)
   - [Opsi B: Pengembangan Lokal (DB di Docker, App di Host)](#opsi-b-pengembangan-lokal-db-di-docker-app-di-host)
   - [Data Demo Opsional (Tanpa API Key)](#data-demo-opsional-tanpa-api-key)
8. [Variabel Lingkungan (`.env`)](#variabel-lingkungan-env)
9. [Konfigurasi Provider LLM (10 Preset)](#konfigurasi-provider-llm-10-preset)
10. [Struktur Direktori Proyek](#struktur-direktori-proyek)
11. [Skema Basis Data & Seed Bawaan](#skema-basis-data--seed-bawaan)
12. [Halaman Aplikasi & Referensi API](#halaman-aplikasi--referensi-api)
13. [Arsitektur Komponen Sistem Cerdas](#arsitektur-komponen-sistem-cerdas)
    - [Pipeline RAG Lokal & Evaluasi](#pipeline-rag-lokal--evaluasi)
    - [Agent Loop & 4 Tools](#agent-loop--4-tools)
    - [Memori Percakapan & Anggaran Konteks](#memori-percakapan--anggaran-konteks)
    - [Mode Percakapan & Skills](#mode-percakapan--skills)
14. [Daftar Perintah NPM](#daftar-perintah-npm)
15. [Pengujian & Kualitas Kode](#pengujian--kualitas-kode)
16. [Keamanan & Privasi](#keamanan--privasi)
17. [Operasional: Log, Backup, Restore, & Reset](#operasional-log-backup-restore--reset)
18. [Troubleshooting](#troubleshooting)
19. [Keterbatasan yang Diketahui](#keterbatasan-yang-diketahui)
20. [Riwayat Fase Pengembangan](#riwayat-fase-pengembangan)
21. [Dokumentasi Terkait](#dokumentasi-terkait)

---

## Gambaran Umum

Chatbot AI umum biasanya terkunci pada satu penyedia model (*vendor lock-in*) dan menyembunyikan bagaimana jawaban diperoleh. **HOSHI (ホシ, *bintang*)** menyelesaikan hal tersebut dengan:

- **Multi-provider tanpa ubah kode**: berpindah bebas antara model cloud maupun lokal (OpenAI, OpenRouter, Groq, DeepSeek, Ollama, LM Studio, Anthropic, Gemini) per percakapan.
- **RAG lokal sepenuhnya gratis**: dokumen kuliah diekstrak, dipecah per halaman, di-embed di server lokal memakai `Xenova/multilingual-e5-small`, dan disimpan di PostgreSQL `pgvector` tanpa API embedding berbayar.
- **Transparansi penuh**: panel lipat **Jejak Proses** hanya menampilkan kejadian nyata (tool yang dipanggil, argumen JSON, hasil ringkas, potongan sumber + skor kemiripan, durasi ms, *reasoning* resmi provider, serta token). Tidak ada *chain-of-thought* rekayasa.
- **Siap untuk kuliah & eksplorasi teknis**: mendukung rumus matematika KaTeX, diagram Mermaid aman, blok kode berwarna dengan tombol salin, ekspor Markdown, dan cetak PDF.

### Di Luar Cakupan
Sesuai [docs/PRD.md](docs/PRD.md): tidak mencakup autentikasi multi-user, hosting publik, pelatihan model sendiri, menu *Scheduled*, maupun integrasi *Google Drive* dan *Slack* (meskipun tampil pada gambar referensi).

---

## Daftar Lengkap Fitur (F01–F20)

| ID | Fitur | Deskripsi Singkat | Lokasi Utama |
|---|---|---|---|
| **F01** | Chat streaming | SSE bertahap, tombol **Stop**, **Ulangi** | `/`, `/chat/[id]` |
| **F02** | Markdown kaya | GFM tabel, blok kode berwarna + tombol salin, rumus KaTeX (tanpa HTML mentah) | `/chat/[id]` |
| **F03** | Provider bebas | Tambah/edit/hapus provider, preset, Tes Koneksi (draft & tersimpan), ambil daftar model, pilih model per chat | `/settings`, composer |
| **F04** | Riwayat percakapan | Simpan otomatis, judul otomatis/manual, edit pesan (linear), hapus dengan konfirmasi | Sidebar, header chat |
| **F05** | Project | Kelompokkan chat & dokumen, deskripsi, status (`active`, `in_progress`, `completed`, `archived`) | `/projects`, `/projects/[id]` |
| **F06** | Pencarian | Cari judul dan isi pesan memakai PostgreSQL FTS (`to_tsvector('simple')`) + `ILIKE` | Sidebar `Cari chat…` |
| **F07** | Ekspor | Unduh Markdown (`.md`) dan cetak PDF melalui tampilan cetak bersih | Menu `Share`, `/chat/[id]/print` |
| **F08** | Panel Details | Info project, status, dokumen, skills project (`+ Add Skills`), status DB; bisa disembunyikan / jadi drawer | Kanan / drawer |
| **F09** | RAG lokal | Upload PDF/DOCX/TXT/MD (magic bytes, maks 20 MB), chunking per halaman, embedding lokal, sitasi `[n]` | Panel Details & `/projects/[id]` |
| **F10** | Agent tools | `calculator`, `current_time`, `search_documents`, `web_search` (Tavily opsional) | Agent loop (`/api/chat`) |
| **F11** | Jejak proses | Tool, argumen `arg:`, hasil ringkas, chunk, skor, durasi ms, token; live & persisten | Bubble jawaban AI |
| **F12** | Mode & Skills | Mode `Umum`, `Research`, `Tutor`, `Coding`, ditambah CRUD skill kustom & bawaan | Composer, `/settings#skills` |
| **F13** | Input suara | Web Speech API (`id-ID`); tombol mikrofon otomatis disembunyikan bila browser tak mendukung | Composer |
| **F14** | Baca gambar | Upload JPG/PNG (magic bytes, maks 5 MB) ke model vision; pesan jelas & HTTP `400` jika provider tak mendukung | Composer (ikon klip) |
| **F15** | Bandingkan model | Kirim 1 prompt ke 2 model/provider paralel berdampingan (slot A/B), lengkap dengan durasi & token | Tombol `Bandingkan` |
| **F16** | Diagram Mermaid | Render blok ```` ```mermaid ```` dengan `securityLevel: "strict"`, tombol lihat kode/salin, fallback error + kode mentah | Pesan AI & cetak |
| **F17** | Dashboard & Analytics | KPI, kuota harian/bulanan, tren token 14 hari, rincian token & latensi per model, aktivitas tool | `/dashboard`, `/analytics` |
| **F18** | Profile & Settings | Nama tampilan, system prompt default, temperature, batas token output, batas kuota harian/bulanan | `/profile`, `/settings` |
| **F19** | Tools page | Aktif/nonaktifkan masing-masing tool secara persisten; status `Aktif` / `Nonaktif` / `Perlu API key` | `/tools` |
| **F20** | Share lokal | Salin Markdown, unduh `.md`, dan cetak PDF (tanpa tautan publik) | Tombol `Share` di header chat |

---

## Arsitektur Sistem

```mermaid
flowchart LR
  User["Pengguna (Browser Localhost)"] --> UI["Next.js App Router UI (React 19)"]
  UI --> API["Route Handlers /api/* (Zod + Origin CSRF Guard)"]
  API --> DB[("PostgreSQL 17 + pgvector (HNSW & GIN)")]
  API --> FS["Volume uploads/ (UUID, Magic Bytes)"]
  API --> RAG["RAG Pipeline (unpdf, mammoth, e5-small)"]
  RAG --> DB
  RAG --> CACHE["Volume .cache/ (Model Embedding Offline)"]
  API --> AGENT["Agent Loop (maks 5 langkah, timeout 20s)"]
  AGENT --> TOOLS["calculator | current_time | search_documents | web_search"]
  AGENT --> LLM["LLM Adapters (OpenAI-compatible | Anthropic | Gemini)"]
  LLM --> EXT["Provider Cloud / Ollama / LM Studio"]
```

---

## Stack Teknologi

Versi utama sesuai [package.json](package.json) dan [Dockerfile](Dockerfile):

| Lapisan | Pustaka / Runtime | Versi |
|---|---|---|
| Runtime Container | Node.js LTS (`node:22-slim`, glibc untuk ONNX Runtime) | `22` |
| Framework Web | `next` (App Router, Turbopack, `output: "standalone"`) | `16.5.3` |
| UI Library | `react`, `react-dom` | `19.3.1` |
| Bahasa | `typescript` (`strict`, `noUncheckedIndexedAccess`) | `5.9.3` |
| Styling | `tailwindcss`, `@tailwindcss/postcss`, `lucide-react` | `4.3.5`, `1.96.0` |
| ORM & Database | `drizzle-orm`, `drizzle-kit`, `pg`, `pgvector/pgvector:pg17` | `0.45.4`, `0.31.11`, `8.23.1`, PG `17` |
| Validasi | `zod` | `4.6.7` |
| Markdown, Math, Code | `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `rehype-highlight`, `katex` | `10.1.0`, `4.0.1`, `6.0.0`, `7.0.1`, `7.0.2`, `0.19.4` |
| Diagram | `mermaid` (lazy import di klien, `securityLevel: "strict"`) | `13.0.0` |
| RAG & Dokumen | `@huggingface/transformers` (`Xenova/multilingual-e5-small`), `unpdf`, `mammoth` | `4.4.0`, `3.1.0`, `1.13.1` |
| Testing | `vitest`, `@testing-library/react`, `jsdom`, `@playwright/test` | `5.1.2`, `16.3.3`, `31.3.0`, `1.66.1` |
| Lint & Utilitas | `eslint`, `eslint-config-next`, `tsx`, `dotenv` | `9.39.5`, `16.5.3`, `4.23.16`, `18.0.10` |

---

## Desain UI & Responsivitas

Mengacu pada [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md), [docs/design/referensi-dashboard.png](docs/design/referensi-dashboard.png), dan [docs/design/referensi-branding.png](docs/design/referensi-branding.png):

- **Layout 3 kolom** berbingkai gelap membulat (jarak antar panel `6px`, radius `12px`):
  - **Sidebar kiri (`260px`)**: logo **HOSHI (ホシ)**, menu atas (`Dashboard`, `Chat`, `Projects`, `Tools`, `Settings`), kotak `Cari chat…`, daftar `Riwayat`, menu bawah (`Profile`, `Analytics`), serta bar **`Usage`** berbasis kuota token (berwarna peringatan ≥ 80%, bahaya ≥ 100%).
  - **Area utama (fleksibel)**: konten chat/halaman dan panel **composer terpisah** di bawah (chip Mode, Provider, Model, tombol `Bandingkan`, klip gambar, mikrofon bila didukung, tombol kirim oranye).
  - **Panel Details kanan (`300px`)**: info project/status, dokumen RAG, skills project, kesehatan sistem; bisa disembunyikan.
- **Responsivitas**:
  - `≥ 1100px`: 3 kolom penuh.
  - `768px – 1099px`: panel Details berubah menjadi *drawer*.
  - `< 768px` (teruji sampai `390px`): Sidebar dan Details keduanya menjadi *drawer*.
- **Palet Warna**: `--accent: #FF6200`, `--ink: #0F0F0F`, `--surface: #EEEADE`, `--card: #FBF8F0`, `--canvas: #C3B89B`, `--sidebar: #222220`, `--success: #16A34A`.
- **Tipografi**: `Chivo Mono` (`next/font/google`) untuk antarmuka/teks utama, `DotGothic16` untuk katakana `ホシ` pada logo.
- **Kontras**: teks putih di atas `#FF6200` hanya dipakai untuk ukuran `≥ 14px` bobot `600` (badge kecil memakai teks gelap).

---

## Prasyarat

- **Docker Desktop** (Docker Engine + Docker Compose v2) — wajib untuk PostgreSQL `pgvector`, dan sangat disarankan untuk menjalankan seluruh stack.
- **Node.js 22 LTS** — hanya diperlukan bila menjalankan mode pengembangan lokal di luar Docker.
- *(Opsional)* **Ollama** atau **LM Studio** bila ingin memakai LLM lokal tanpa API key cloud.
- *(Opsional)* API key dari provider cloud pilihan (OpenAI, OpenRouter, Groq, DeepSeek, Anthropic, atau Gemini) dan/atau `TAVILY_API_KEY` untuk tool `web_search`.

---

## Instalasi & Menjalankan

### Opsi A: Semua di Docker (Direkomendasikan)

1. **Salin file konfigurasi lingkungan**:
   ```bash
   cp .env.example .env
   ```
   *(Di Windows PowerShell: `Copy-Item .env.example .env`)*

2. **Buat `APP_ENCRYPTION_KEY` (wajib tepat 64 karakter hex / 32 byte)**:
   - Git Bash / Linux / macOS:
     ```bash
     openssl rand -hex 32
     ```
   - Alternatif dengan Node.js (lintas OS):
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - Isi `POSTGRES_PASSWORD` (password kuat untuk DB lokal) dan `APP_ENCRYPTION_KEY` di `.env`.

3. **Bangun dan jalankan seluruh stack**:
   ```bash
   docker compose --profile full up --build -d
   ```
   Container `migrate` akan otomatis menunggu database sehat lalu menjalankan **`npm run db:migrate && npm run db:seed`** (membuat 17 tabel — 12 Track A + 5 aditif Track B, indeks `pgvector` HNSW & GIN `'simple'`, 4 skill bawaan, dan 3 pengaturan default).

4. **Verifikasi layanan sehat**:
   ```bash
   curl http://127.0.0.1:3000/api/health
   ```
   Respon yang diharapkan:
   ```json
   {"status":"ok","db":"up","pgvector":true,"timestamp":"..."}
   ```

5. Buka **http://127.0.0.1:3000** (atau `http://localhost:3000`).

### Opsi B: Pengembangan Lokal (DB di Docker, App di Host)

```bash
cp .env.example .env         # isi POSTGRES_PASSWORD, APP_ENCRYPTION_KEY, dan DATABASE_URL
docker compose up -d db      # jalankan hanya PostgreSQL + pgvector
npm install
npm run db:migrate           # terapkan skema Drizzle
npm run db:seed              # isi 4 skill bawaan & 3 setting default (idempoten)
npm run dev                  # buka http://localhost:3000
```

> Catatan untuk Windows: jika perintah `npm` di komputer host bermasalah (mis. konflik modul global `npm`), seluruh perintah build, lint, typecheck, dan test dapat dijalankan di dalam container `node:22-slim` (lihat bagian [Pengujian & Kualitas Kode](#pengujian--kualitas-kode)).

### Data Demo Opsional (Tanpa API Key)

Ingin langsung melihat contoh Markdown, rumus KaTeX, diagram Mermaid, `Jejak Proses` (`calculator`), Dashboard, dan Analytics tanpa menghubungkan API key terlebih dahulu? Jalankan:

```bash
npm run db:demo
```

Script [scripts/seed-demo.ts](scripts/seed-demo.ts) bersifat **idempoten** (aman dijalankan berulang kali) dan menambahkan:
- 1 project: **Demo Sistem Cerdas** (tertaut ke skill `Riset & Analisis` & `Ringkasan Akademik`).
- 1 percakapan: **Demo: Algoritma A*, Mermaid & Jejak Tool** (model `demo-offline`).
- 1 contoh trace `calculator` (`(12+8)*sqrt(16) = 80`) dan 1 log token (`300` token).
- **0 provider** dan **0 API key**.

---

## Variabel Lingkungan (`.env`)

Berdasarkan [.env.example](.env.example) dan [src/lib/env.ts](src/lib/env.ts):

| Variabel | Wajib | Default / Format | Keterangan |
|---|---|---|---|
| `POSTGRES_USER` | Ya | `hoshi` | User PostgreSQL pada container `db`. |
| `POSTGRES_PASSWORD` | Ya | — | Password PostgreSQL lokal (ganti dari nilai contoh). |
| `POSTGRES_DB` | Ya | `hoshi` | Nama database PostgreSQL. |
| `DATABASE_URL` | Ya (lokal) | `postgresql://user:pass@localhost:5432/hoshi` | Dipakai saat CLI/Next.js berjalan di host. Di Docker Compose full stack, nilainya otomatis diarahkan ke host `db:5432`. |
| `APP_ENCRYPTION_KEY` | Ya | **64 karakter hex** (`[0-9a-fA-F]{64}`) | Kunci AES-256-GCM untuk enkripsi API key provider. Server **menolak start** via [src/instrumentation.ts](src/instrumentation.ts) bila kosong/tidak valid. |
| `TAVILY_API_KEY` | Opsional | kosong | Jika diisi, tool `web_search` aktif memakai Tavily Search API. Jika kosong, `web_search` otomatis berstatus `Perlu API key` (nonaktif). |

> **Penting:** Jangan pernah mengganti `APP_ENCRYPTION_KEY` setelah menyimpan provider LLM di database, karena ciphertext API key lama tidak dapat didekripsi dengan kunci berbeda.

---

## Konfigurasi Provider LLM (10 Preset)

Buka **`/settings`** → klik **Tambah Provider**, lalu pilih salah satu preset dari [src/server/llm/presets.ts](src/server/llm/presets.ts):

| Preset | Adapter | Base URL Default | Wajib Key | Tools Default | Vision Default |
|---|---|---|---|---|---|
| **OpenAI** | `openai_compatible` | `https://api.openai.com/v1` | Ya | Ya | Ya |
| **OpenRouter** | `openai_compatible` | `https://openrouter.ai/api/v1` | Ya | Ya | Ya |
| **Groq** | `openai_compatible` | `https://api.groq.com/openai/v1` | Ya | Ya | Tidak |
| **DeepSeek** | `openai_compatible` | `https://api.deepseek.com/v1` | Ya | Ya | Tidak |
| **NVIDIA NIM** | `openai_compatible` | `https://integrate.api.nvidia.com/v1` | Ya | Ya | Tidak |
| **Grok (xAI)** | `openai_compatible` | `https://api.x.ai/v1` | Ya | Ya | Ya |
| **Ollama Lokal** | `openai_compatible` | `http://localhost:11434/v1` | Tidak | Ya | Tidak |
| **LM Studio Lokal** | `openai_compatible` | `http://localhost:1234/v1` | Tidak | Ya | Tidak |
| **Anthropic** | `anthropic` | `https://api.anthropic.com/v1` | Ya | Ya | Ya |
| **Google Gemini** | `gemini` | `https://generativelanguage.googleapis.com/v1beta` | Ya | Ya | Ya |

> **Tips Ollama / LM Studio di Docker:**
> - Saat HOSHI berjalan di dalam Docker, ubah Base URL menjadi **`http://host.docker.internal:11434/v1`** (Ollama) atau **`http://host.docker.internal:1234/v1`** (LM Studio).
> - Di Linux, pastikan Ollama menerima koneksi dari bridge Docker (mis. `OLLAMA_HOST=0.0.0.0:11434`).
> - Kemampuan *Tools* dan *Vision* bisa disesuaikan per provider lewat checkbox di form **Settings** bila Anda memakai model spesifik (mis. `llava` di Ollama).

---

## Struktur Direktori Proyek

```text
hoshi-chatbot/
├── docker/
│   ├── init.sql                     # Aktivasi ekstensi pgvector saat DB dibuat
│   ├── python-sandbox/              # Image python:3.12-slim non-root + library ML
│   └── sandbox-executor/            # Broker docker:28-cli terisolasi (sandbox_net internal)
├── harness/                         # MASTER_PROMPT.md, OPERASI_1.md, OPERASI_2.md
├── docs/                            # PRD, arsitektur, keamanan, API, desain, rencana fase 0–13
│   ├── design/                      # referensi-dashboard.png & referensi-branding.png
│   └── plan/                        # ROADMAP.md, PROGRESS.md, fase-0.md .. fase-13.md
├── drizzle/                         # File migrasi SQL hasil Drizzle Kit
├── public/                          # Aset statis (favicon.svg)
├── scripts/
│   ├── eval-rag.ts                  # Evaluasi hit@5 dan MRR pipeline RAG
│   └── seed-demo.ts                 # Seeder data demo opsional (idempoten, tanpa API key)
├── src/
│   ├── instrumentation.ts           # Validasi APP_ENCRYPTION_KEY saat runtime startup
│   ├── app/
│   │   ├── page.tsx                 # / — Chat baru
│   │   ├── dashboard/page.tsx       # /dashboard — Ringkasan KPI & kuota
│   │   ├── chat/[id]/page.tsx       # /chat/[id] — Ruang percakapan
│   │   ├── chat/[id]/print/page.tsx # /chat/[id]/print — Tampilan cetak PDF
│   │   ├── projects/                # /projects & /projects/[id]
│   │   ├── tools/page.tsx           # /tools — Aktif/nonaktif agent tools
│   │   ├── settings/page.tsx        # /settings — Provider LLM & Skills (#skills)
│   │   ├── profile/page.tsx         # /profile — Profil, system prompt, & batas kuota
│   │   ├── analytics/page.tsx       # /analytics — Grafik 14 hari, per model, aktivitas tool
│   │   ├── agent/                   # /agent, /agent/[runId], /agent/experiments, /agent/compare/[id]
│   │   ├── error.tsx / not-found.tsx
│   │   └── api/                     # 43 Route Handler REST & SSE (lihat tabel API)
│   ├── components/
│   │   ├── agent/                   # Komponen Data Agent (Plan, Timeline, Data Health, Leaderboard, QA, Compare)
│   │   ├── chat/                    # ChatWorkspace, MessageBubble, MarkdownRenderer, MermaidBlock, ShareMenu, PrintToolbar
│   │   ├── documents/               # DocumentPanel (upload & daftar dokumen RAG)
│   │   ├── layout/                  # AppShell, HoshiLogo, HealthBadge
│   │   ├── profile/                 # ProfileManager
│   │   ├── projects/                # ProjectsManager, ProjectDetailClient
│   │   ├── settings/                # ProvidersManager, SkillsManager
│   │   └── tools/                   # ToolsManager
│   ├── lib/                         # env, crypto, url-guard, origin, sse, api-response, export-markdown, validators/
│   └── server/
│       ├── agent/                   # calculator, types, tools, registry, loop
│       ├── db/                      # schema (20 tabel: 12 Track A + 5 Track B + 3 Track C), client, migrate, seed
│       ├── harness/                 # loader, gate, workspace, tools, python-runner, deploy, orchestrator, intelligence, fase-b, fase-c
│       ├── llm/                     # types, presets (10 preset), errors, registry, adapters/
│       ├── rag/                     # storage, extract, chunking, embeddings, retrieval
│       └── services/                # analytics, attachments, context, conversations, documents, modes, projects, providers, settings, shell, skills, usage
├── tests/
│   ├── fixtures/                    # materi-sistem-cerdas.md (6 halaman Bahasa Indonesia)
│   ├── rag-eval.json                # 18 pasangan kueri–halaman untuk evaluasi RAG
│   ├── unit/                        # 24 file / 90 unit & route test (Vitest)
│   └── e2e/                         # 11 file E2E test / 13 skenario (Playwright)
├── Dockerfile                       # Multi-stage node:22-slim (deps -> builder -> runner)
├── docker-compose.yml               # Services: db, migrate, python-sandbox, sandbox-executor, app
├── next.config.ts                   # standalone, tracing onnxruntime, security headers
├── LAPORAN_TUGAS.md                 # Laporan akademik lengkap Sistem Cerdas
└── README.md
```

---

## Skema Basis Data & Seed Bawaan

Skema lengkap didefinisikan di [src/server/db/schema.ts](src/server/db/schema.ts) (**20 tabel total** — 12 tabel Track A di bawah + 5 tabel aditif Track B: `harness_runs`, `harness_steps`, `harness_events`, `harness_approvals`, `deployed_models` + 3 tabel aditif Track C: `harness_experiments`, `harness_qa_messages`, `harness_comparisons`):

| Tabel | Peran Utama | Indeks Penting |
|---|---|---|
| `providers` | Konfigurasi provider LLM, `api_key_encrypted` (AES-256-GCM), `api_key_last4`, flag `supports_tools` & `supports_vision` | Primary key UUID |
| `projects` | Kelompok kerja (`name`, `description`, `status`) | Primary key UUID |
| `conversations` | Percakapan (`project_id`, `title`, `provider_id`, `model`, `mode`) | `project_id`, `updated_at` |
| `messages` | Pesan (`role`, `content`, `status`, `provider_id`, `model`, `compare_group_id`, `compare_slot`, `sources` jsonb) | `(conversation_id, created_at)`, `compare_group_id`, GIN `to_tsvector('simple', content)` |
| `attachments` | Lampiran gambar JPG/PNG (`message_id` nullable saat draft, `mime`, `size`, `path` UUID) | `message_id` |
| `documents` | Metadata dokumen RAG (`project_id`/`conversation_id`, `page_count`, `status`, `error`, `path` UUID) | `project_id`, `conversation_id` |
| `chunks` | Potongan teks dokumen beserta vektor `embedding vector(384)` | `(document_id, ordinal)`, **HNSW `vector_cosine_ops`** |
| `traces` | Jejak eksekusi nyata (`step`, `kind`, `name`, `input`, `output`, `duration_ms`) | `(message_id, step)` |
| `usage_logs` | Log token & latensi per panggilan LLM (`provider_id`, `message_id`, `model`, `input_tokens`, `output_tokens`, `latency_ms`) | `created_at`, `model`, `message_id` |
| `skills` | Skill bawaan (`built_in: true`) dan skill kustom | `UNIQUE(name)` |
| `project_skills` | Relasi many-to-many antara `projects` dan `skills` | Composite PK `(project_id, skill_id)` |
| `settings` | Pasangan key–jsonb (`tools`, `profile`, `usage_limits`) | `UNIQUE(key)` |

### Data Seed Bawaan (`npm run db:seed`)
- **4 skill bawaan**: `Riset & Analisis`, `Tutor Bertahap`, `Rekayasa Kode`, `Ringkasan Akademik` (tidak dapat dihapus, tetapi bisa diedit atau dinonaktifkan).
- **3 setting default**:
  - `tools`: seluruh 4 tool diset `true` (`web_search` tetap nonaktif otomatis bila `TAVILY_API_KEY` kosong).
  - `profile`: `displayName: "Mahasiswa"`, `temperature: 0.7`, `maxTokens: 2048`, dan system prompt Bahasa Indonesia default.
  - `usage_limits`: `dailyTokenLimit: 100000`, `monthlyTokenLimit: 1000000`.

---

## Halaman Aplikasi & Referensi API

### Halaman Antarmuka
| Route | Keterangan |
|---|---|
| `/` | Percakapan baru (default entry point) |
| `/chat/[id]` | Ruang percakapan aktif (streaming, compare, Mermaid, sitasi, jejak proses) |
| `/chat/[id]/print` | Halaman cetak bersih untuk simpan ke PDF via dialog browser |
| `/dashboard` | KPI ringkas, kuota harian/bulanan, token per model, 5 percakapan terbaru |
| `/projects` | Daftar & buat project baru |
| `/projects/[id]` | Detail project: chat terkait, dokumen RAG, status, dan skills |
| `/tools` | Daftar 4 agent tool beserta switch aktif/nonaktif dan status API key |
| `/settings` | Manajemen provider LLM & manajemen Skills (`#skills`) |
| `/profile` | Nama tampilan, system prompt default, temperature, batas output, & batas kuota token |
| `/analytics` | Grafik tren token 14 hari, tabel token/latensi per model, dan statistik tool |
| `/agent` | Hub Data Agent Harness (tab `Run Baru` & `Bandingkan LLM`) |
| `/agent/[runId]` | Monitor run (Log Live, Timeline, Langkah, Model & Prediksi, Tanya Data, Grafik & Laporan) |
| `/agent/experiments` | Riwayat eksperimen (filter, bandingkan 2–4, `Jalankan Ulang`) |
| `/agent/compare/[id]` | Perbandingan berdampingan 2 LLM pada dataset & rencana identik (workspace terpisah) |

### Endpoint API (`src/app/api/`)

Seluruh error dikembalikan dalam format seragam `{ "error": { "code": "...", "message": "..." } }`. Seluruh input divalidasi dengan **Zod**, dan seluruh endpoint mutasi (`POST`, `PATCH`, `DELETE`) mewajibkan **Origin same-origin** (CSRF guard).

| Endpoint | Metode | Keterangan |
|---|---|---|
| `/api/health` | `GET` | Status server, PostgreSQL, dan ekstensi `pgvector` |
| `/api/providers` | `GET`, `POST` | List (hanya `hasKey` + `keyLast4`) & tambah provider |
| `/api/providers/[id]` | `GET`, `PATCH`, `DELETE` | Detail aman, edit, & hapus provider |
| `/api/providers/[id]/test` | `POST` | Uji koneksi provider tersimpan |
| `/api/providers/[id]/models` | `GET` | Ambil daftar model dari provider |
| `/api/providers/test` | `POST` | Uji koneksi draft sebelum disimpan |
| `/api/projects` | `GET`, `POST` | Daftar & buat project |
| `/api/projects/[id]` | `GET`, `PATCH`, `DELETE` | Detail, edit/assign skill, & hapus project (beserta file dokumen fisik) |
| `/api/conversations` | `GET`, `POST` | Daftar (`?q=` pencarian judul/isi FTS+ILIKE) & buat chat |
| `/api/conversations/[id]` | `GET`, `PATCH`, `DELETE` | Detail (pesan, traces, attachments), ubah judul/mode/project, & hapus (beserta file fisik) |
| `/api/conversations/[id]/export` | `GET` | Ekspor percakapan sebagai file Markdown (`.md`) |
| `/api/chat` | `POST` | Chat streaming **SSE** (RAG, agent loop, mode, skills, gambar vision, edit/ulangi) |
| `/api/chat/compare` | `POST` | Bandingkan 2 model paralel via **SSE** bertanda `slot: "a" \| "b"` |
| `/api/documents` | `GET`, `POST` | List & upload dokumen multipart (`PDF`/`DOCX`/`TXT`/`MD`, maks 20 MB) |
| `/api/documents/[id]` | `DELETE` | Hapus dokumen, chunks, dan file fisik |
| `/api/attachments` | `POST` | Upload gambar multipart (`JPG`/`PNG`, maks 5 MB) |
| `/api/attachments/[id]` | `GET`, `DELETE` | Sajikan gambar (`nosniff`, MIME terverifikasi) & hapus lampiran |
| `/api/skills` | `GET`, `POST` | Daftar semua skill & tambah skill kustom |
| `/api/skills/[id]` | `GET`, `PATCH`, `DELETE` | Detail, edit/toggle, & hapus skill kustom (skill bawaan dilindungi) |
| `/api/tools` | `GET`, `PATCH` | Status & toggle aktif/nonaktif 4 agent tool |
| `/api/settings` | `GET`, `PATCH` | Baca & ubah `profile`, `usageLimits`, dan `tools` |
| `/api/usage/summary` | `GET` | Ringkasan pemakaian harian/bulanan untuk progress bar `Usage` sidebar |
| `/api/analytics` | `GET` | KPI, tren 14 hari, rincian token/latensi per model, aktivitas tool, chat terbaru |

#### Format Request & SSE `/api/chat`
```json
{
  "conversationId": "uuid-opsional",
  "projectId": "uuid-opsional",
  "content": "Jelaskan algoritma A* dan hitung (12+8)*sqrt(16)",
  "providerId": "uuid-wajib",
  "model": "nama-model",
  "mode": "umum | research | tutor | coding",
  "attachmentIds": [],
  "timezone": "Asia/Jakarta"
}
```
Event SSE yang dipancarkan: `meta`, `status`, `sources`, `tool_start`, `tool_result`, `reasoning`, `delta`, `usage`, `error`, dan `done` (pada `/api/chat/compare`, tiap event slot menyertakan `slot: "a" | "b"`, ditutup dengan `compare_done`).

---

## Arsitektur Komponen Sistem Cerdas

### Pipeline RAG Lokal & Evaluasi
- **Parsing**: `unpdf` mengekstrak teks PDF per halaman (menolak PDF hasil scan yang kosong teks); `mammoth` mengekstrak DOCX; `.txt`/`.md` divalidasi UTF-8 non-biner.
- **Chunking**: `350 token` dengan `overlap 50 token` ([src/server/rag/chunking.ts](src/server/rag/chunking.ts)).
- **Embedding**: `@huggingface/transformers` dengan **`Xenova/multilingual-e5-small`** (384 dimensi, prefiks `passage:` / `query:`). Unduhan pertama tersimpan di volume `.cache/` agar unggahan berikutnya berjalan offline.
- **Retrieval**: `pgvector` cosine distance dengan indeks HNSW, mengambil top-5 chunk di atas ambang `DEFAULT_MIN_SIMILARITY = 0.78`.
- **Prompt Injection Framing**: isi dokumen dibungkus `<dokumen_referensi>` dengan instruksi agar diperlakukan sebagai **DATA, bukan instruksi**.

Hasil evaluasi nyata pada [tests/fixtures/materi-sistem-cerdas.md](tests/fixtures/materi-sistem-cerdas.md) (6 halaman Bahasa Indonesia, **18 pasangan soal–halaman** di [tests/rag-eval.json](tests/rag-eval.json)):

| Konfigurasi Chunking | Jumlah Chunk | `hit@5` | `MRR` | Rentang Skor Hit |
|---|---:|---:|---:|---|
| **`350 token / overlap 50` (aktif)** | 6 | `1.0000` | `0.9722` | `0.8339 – 0.8927` |
| `140 token / overlap 25` (pembanding) | 17 | `1.0000` | `1.0000` | `0.8628 – 0.9354` |

### Agent Loop & 4 Tools
Dikelola di [src/server/agent/loop.ts](src/server/agent/loop.ts) dan [src/server/agent/tools.ts](src/server/agent/tools.ts):
- **Batas keamanan**: maksimal **5 langkah** (`tools` dilepas pada langkah ke-5 agar model menyusun jawaban akhir), **timeout 20 detik/tool**, pemotongan hasil tool `1200` token.
- **Pemulihan error**: error parsing JSON, validasi Zod, error runtime, timeout, atau tool nonaktif/tidak dikenal dikirim kembali ke model sebagai `role: "tool"` JSON sehingga chat tidak gagal.
- **Provider tanpa tool calling** (`supportsTools: false`): agent otomatis dimatikan dengan catatan `agent_disabled` di **Jejak Proses**, sedangkan retrieval RAG langsung tetap berjalan bila ada dokumen siap pakai.

| Tool | Fungsi | Catatan Keamanan |
|---|---|---|
| `calculator` | Aritmetika, `^`, unary, konstanta (`pi`, `e`), fungsi (`sqrt`, `abs`, `sin`, `cos`, `tan`, `log`, `ln`, `exp`, `floor`, `ceil`, `round`, `min`, `max`, `pow`) | Parser *recursive-descent* tanpa `eval`/`Function`, `Object.hasOwn(...)`, maks 256 karakter, `\|eksponen\| ≤ 1000` |
| `current_time` | Tanggal/jam saat ini sesuai zona waktu browser | Fallback aman ke `UTC` bila zona waktu tidak valid |
| `search_documents` | Cari top-5 potongan relevan pada dokumen chat/project aktif | Output ditandai sebagai DATA; otomatis menautkan sitasi `[n]` |
| `web_search` | Pencarian web via Tavily Search API | Memakai `safeFetch`; otomatis nonaktif bila `TAVILY_API_KEY` kosong |

### Memori Percakapan & Anggaran Konteks
Pada [src/server/services/context.ts](src/server/services/context.ts), anggaran konteks default adalah **`8192` token** dengan cadangan output **`2048` token**. Pesan terakhir selalu dipertahankan; pesan lama yang melebihi anggaran dipadatkan secara deterministik menjadi ringkasan pada *system prompt*.

### Mode Percakapan & Skills
Pada [src/server/services/modes.ts](src/server/services/modes.ts), *system prompt* dirangkai secara terurut dari: prompt dasar (`/profile`) → nama pengguna → instruksi mode (`umum`, `research`, `tutor`, `coding`) → instruksi skill aktif milik project → blok konteks RAG `<dokumen_referensi>`.

---

## Daftar Perintah NPM

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Jalankan Next.js dalam mode pengembangan |
| `npm run build` | Build produksi Next.js (`output: "standalone"`) |
| `npm run start` | Jalankan server produksi hasil build |
| `npm run lint` | Pemeriksaan ESLint (`eslint .`) |
| `npm run typecheck` | Pemeriksaan TypeScript strict (`tsc --noEmit`) |
| `npm run test` | Jalankan seluruh unit & route test (Vitest) |
| `npm run test:watch` | Vitest dalam mode *watch* |
| `npm run test:e2e` | Jalankan seluruh E2E test (Playwright) |
| `npm run db:generate` | Generate file migrasi SQL Drizzle baru |
| `npm run db:migrate` | Terapkan migrasi SQL ke PostgreSQL |
| `npm run db:seed` | Isi idempoten 4 skill bawaan & 3 setting default |
| `npm run db:demo` | Isi idempoten data demo tanpa API key |

Evaluasi retrieval RAG:
```bash
npx tsx scripts/eval-rag.ts
```

---

## Pengujian & Kualitas Kode

### Menjalankan di Host (Node.js)
```bash
npm run lint
npm run typecheck
npm run test
npm run test:e2e
```

### Menjalankan via Container Docker (Direkomendasikan bila `npm` host bermasalah)
```bash
# Lint, typecheck, dan 17 file / 53 unit test
docker run --rm \
  -v "${PWD}:/app" \
  -v "hoshi_tmp_nm:/app/node_modules" \
  -w /app node:22-slim \
  sh -c "npm run lint && npm run typecheck && npm run test"

# Seluruh 9 skenario Playwright E2E (memakai 127.0.0.1 agar terhindar dari HSTS .app)
docker run --rm \
  --network container:hoshi-chatbot-app-1 \
  -e PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 \
  -v "${PWD}:/app" \
  -v "hoshi_tmp_nm:/app/node_modules" \
  -w /app mcr.microsoft.com/playwright:v1.66.1-noble \
  npx playwright test --workers=1 --reporter=list
```

> Catatan hasil akhir Track B (Fase 13):
> - `lint` & `typecheck`: **0 error, 0 warning**.
> - Unit test (`vitest run`): **21/21 file, 72/72 test lulus**.
> - E2E (`playwright test`): **10/10 skenario lulus** (`agent-harness`, `agent`, `chat`, `fase6`, `projects-layout`, `providers`, `rag`, dan 3 `smoke`).
> - Uji end-to-end Data Agent Harness nyata (`Breast Cancer Wisconsin` klasifikasi & `Diabetes` regresi) lulus penuh dari Operasi 1 → Gate → Operasi 2 → `deploy_model` → HTTP `/predict` (valid `200`, invalid `400`, download `.joblib`) — rincian lengkap angka nyata ada di [LAPORAN_TUGAS.md](LAPORAN_TUGAS.md).

## Track B: Data Agent Harness (Solo Agent)

Selain chat biasa (`/` dan `/chat/[id]`), HOSHI memiliki mode **`Data Agent`** (`/agent` dan `/agent/[runId]`) untuk menjalankan siklus analisis data hingga pemodelan ML dan deployment endpoint prediksi lokal:

- **Otak Agent Fleksibel**: mendukung Gemini, **NVIDIA NIM** (`https://integrate.api.nvidia.com/v1`), **Grok (xAI)** (`https://api.x.ai/v1`), OpenAI, Anthropic, OpenRouter, Groq, DeepSeek, Ollama, LM Studio, dan endpoint OpenAI-compatible lainnya (total **10 preset**).
- **Dokumen Harness Runtime** (`harness/`): `MASTER_PROMPT.md` (orkestrator), `OPERASI_1.md` (8 langkah analisis data), dan `OPERASI_2.md` (8 langkah pemodelan & deployment). Operasi 2 dikunci oleh **Gate Check deterministik** sampai seluruh output Operasi 1 valid.
- **8 Tool Terisolasi**: `web_search`, `download_dataset` (anti-SSRF DNS+IPv4/IPv6+redirect, maks 50 MB, `SOURCES.json` + SHA-256), `list_files`, `read_file`, `write_file`, `edit_file`, `run_python`, dan `deploy_model`.
- **Keamanan Sandbox (Opsi A)**: `app` tidak mem-mount `/var/run/docker.sock`. Eksekusi Python & inferensi model dikirim ke `sandbox-executor` di jaringan internal `sandbox_net` (`internal: true`) yang menjalankan container ephemeral `hoshi-python-sandbox:latest` (`--rm`, `--network none`, `--user 1000:1000`, `--read-only`, `1 CPU / 1 GB RAM / 128 PID`, `data/raw:ro`, tanpa database & API key).
- **Kendali Pengguna & Anti-Leakage**: batas langkah default `30` (`5–100`), tombol **Stop** (abort LLM + `docker kill`) & **Lanjutkan**, retry otomatis maks `3×` pada error Python, status `waiting_approval` persisten sebelum unduh/timpa/edit/training/deploy, serta kunci permanen `test_evaluated_once`.
- **UI & Uji Prediksi**: stepper Operasi 1 → Gate → Operasi 2, kartu persetujuan + diff preview, streaming log SSE non-blocking, tabel perbandingan model (baseline + ≥ 3 algoritma, Validation vs Test), galeri grafik PNG + unduh laporan/`model.joblib`, dan form uji prediksi ke `POST /api/agent/models/[id]/predict`.
- **Endpoint Data Agent**: `/api/agent/datasets/upload`, `/api/agent/runs`, `/api/agent/runs/[id]{,/stream,/stop,/resume,/approve,/files,/plan,/plan/approve,/qa,/export/report,/export/notebook}`, `/api/agent/experiments{,/[id]/rerun}`, `/api/agent/comparisons{,/[id]}`, dan `/api/agent/models/[id]{,/predict,/download}`.
- **Token Internal Opsional**: isi `SANDBOX_EXECUTOR_TOKEN` di `.env` untuk mengamankan komunikasi internal `app` → `sandbox-executor`.

## Track C: 12 Fitur Lanjutan Data Agent (Fase A, B, C)

Seluruh 12 fitur lanjutan selesai dan terintegrasi pada **20 tabel PostgreSQL** (migrasi aditif `0002`–`0004`) dengan library sandbox tambahan (`shap-0.54.1`, `reportlab-4.5.1`, `python-docx-1.2.0`, `nbformat-5.11.1`):

- **Fase A — Kecerdasan Agent**:
  1. **Rencana Dulu** (`AgentPlanEditorCard`, `PATCH /plan`, `POST /plan/approve`): checklist Operasi 1 → Gate Check → Operasi 2 terkunci, langkah opsional `1.6`/`2.5` toggleable, catatan per langkah & `randomSeed` diinjeksi ke prompt.
  2. **Self-Correction Terstruktur (maks 3×)**: mendeteksi error Python dan anomali hasil (`clean_dataset.csv` kosong, `NaN`/`Infinity`), log ke `state/self_correction_log.json`, SSE `self_correction`, input `userGuidance` saat resume.
  3. **Audit Data Leakage & Overfitting** (pasca `2.4`, tanpa sentuh `test.csv`): overlap `train ∩ val`, korelasi ekstrem `|ρ| ≥ 0.98`, pemindaian statis `.fit()`, gap `train` vs `val` tiap kandidat (`models/best/leakage_audit.json`, `reports/audit_leakage_overfitting.md`).
  4. **Penjelasan Model (Feature Importance & SHAP)** (pasca `2.6`, tanpa sentuh `test.csv`): `shap.TreeExplainer`/`LinearExplainer` (fallback jujur `permutation_importance`), `explainability.json`, `shap_summary.png` & `feature_importance.png`.
- **Fase B — Data dan Hasil**:
  5. **Data Health Score (0–100)** (`AgentDataHealthCard`, pasca `1.4`): rumus eksplisit `30×(1−missing) + 25×(1−duplikat) + 20×(1−tipe_bermasalah) + 25×(1−outlier_IQR)` sebelum vs sesudah cleaning.
  7. **Leaderboard Model** (`AgentModelComparison`): sortir `Skor Validation`, `Waktu Latih`, `Gap Overfitting`, badge `Terpilih`/`Baseline`, grafik batang perbandingan & waktu latih (peringkat murni dari validation set).
  9. **Tanya Data Bahasa Biasa** (`AgentDataQaPanel`, tab `Tanya Data`, `/api/agent/runs/[id]/qa`): LLM→Python di sandbox terisolasi, blokir `test.csv`/tulis `data/raw`/modul jaringan, tabel `__TABLE__`, grafik `qa_*.png` + lightbox, kode collapsible + salin.
  11. **Riwayat Eksperimen** (`/agent/experiments`, `harness_experiments`): pencatatan otomatis SHA-256 dataset, seed, parameter, waktu latih, metrik validation & test (hanya model terpilih), filter, bandingkan 2–4, dan `Jalankan Ulang`.
- **Fase C — Tampilan dan Ekspor**:
  6. **Timeline Agent Live** (`AgentTimeline`, tab `Timeline`): status, timer berjalan langsung, durasi eksak, jumlah tool call, dan detail expandable (`stdout`/`stderr`/self-correction).
  8. **Laporan Otomatis PDF & Word** (`POST /api/agent/runs/[id]/export/report`): `reportlab` & `python-docx` membaca seluruh output & grafik PNG nyata di workspace.
  10. **Export `.ipynb` Reprodusibel** (`GET /api/agent/runs/[id]/export/notebook`): `nbformat` v4 + `nbformat.validate(nb)` disusun berurutan dari `scripts/`.
  12. **Perbandingan 2 LLM** (tab `Bandingkan LLM` di `/agent`, `/agent/compare/[id]`): 1 dataset (SHA-256 identik), 1 rencana & seed, disalin ke **dua workspace terpisah** (`project_a_id !== project_b_id`) dengan perbandingan status, durasi, token, self-correction, dan skor model.

> Hasil verifikasi akhir Track C (Fase C): `eslint .` `0` error/warning, `tsc --noEmit` `0` error, **`vitest run` 24/24 file (90/90 test)**, **`playwright test` 13/13 skenario lulus**, ekspor nyata PDF (`%PDF-`, `3.098 B`), DOCX (`504b0304`, `37.611 B`), dan `.ipynb` (`nbformat 4`, `7 sel`, replay berurutan `3/3` sel kode sukses di sandbox).

---

## Keamanan & Privasi

Seluruh poin [docs/SECURITY.md](docs/SECURITY.md) telah diimplementasikan dan diaudit:

- **API Key**: dienkripsi **AES-256-GCM** dengan IV acak per record (`src/lib/crypto.ts`). Aplikasi menolak start bila `APP_ENCRYPTION_KEY` invalid. Endpoint `GET` hanya mengembalikan `hasKey` dan 4 karakter terakhir; pesan error provider disanitasi agar tidak membocorkan key.
- **Boundary Server & Jaringan**: panggilan LLM hanya dari server; port DB (`127.0.0.1:5432`) dan web (`127.0.0.1:3000`) terikat ke localhost; `safeFetch` membatasi protokol `http`/`https` dan menolak redirect lintas host.
- **Proteksi Request**: validasi Zod pada semua input dan validasi header `Origin` (`requireSameOrigin`) pada seluruh route mutasi (`POST`/`PATCH`/`DELETE`).
- **Header Keamanan HTTP**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `poweredByHeader: false`.
- **Upload & Cleanup Aman**: cek magic bytes (PDF/DOCX/TXT/MD maks 20 MB; JPG/PNG maks 5 MB), ganti nama dengan UUID, cegah *path traversal*, sajikan gambar dengan `nosniff`, dan hapus file fisik otomatis ketika dokumen, project, percakapan, atau pesan terkait dihapus.
- **Sanitasi Render**: Markdown tanpa `rehype-raw` + filter `urlTransform`; Mermaid `securityLevel: "strict"`.
- **Mitigasi Prompt Injection**: konten dokumen dan hasil web dibingkai sebagai **DATA, bukan instruksi** dan tidak dapat memicu aksi di luar tool baca.
- **Kebersihan Git**: `.env`, `.env.*` (kecuali `.env.example`), kunci privat, dump SQL, `uploads/`, `.cache/`, dan artefak test dikecualikan melalui [.gitignore](.gitignore).

---

## Operasional: Log, Backup, Restore, & Reset

```bash
# Lihat log aplikasi secara langsung
docker compose logs -f app

# Cek status container
docker compose --profile full ps

# Hentikan layanan tanpa menghapus data
docker compose --profile full down

# Backup database PostgreSQL
docker compose exec -T db pg_dump -U hoshi hoshi > backup.sql

# Restore database PostgreSQL
Get-Content backup.sql | docker compose exec -T db psql -U hoshi -d hoshi   # PowerShell
# Linux/macOS: cat backup.sql | docker compose exec -T db psql -U hoshi -d hoshi

# Hapus SELURUH data & volume (HATI-HATI: tidak bisa dibatalkan!)
docker compose --profile full down -v
```

---

## Troubleshooting

| Gejala | Penyebab Umum & Solusi |
|---|---|
| Port `5432` sudah digunakan | Ubah mapping di `docker-compose.yml` menjadi `127.0.0.1:5433:5432` dan sesuaikan `DATABASE_URL`. |
| Container `app` langsung keluar / error `APP_ENCRYPTION_KEY` | Pastikan `APP_ENCRYPTION_KEY` di `.env` terisi tepat **64 karakter hex** (`0-9`, `a-f`). |
| Ollama gagal dihubungi dari Docker | Ganti Base URL dari `localhost` ke **`http://host.docker.internal:11434/v1`**. Di Linux pastikan Ollama listen pada `0.0.0.0:11434`. |
| PDF ditolak saat upload | PDF hasil scan gambar (tanpa layer teks) sengaja ditolak agar RAG tidak menghasilkan chunk kosong; gunakan PDF berbasis teks, DOCX, TXT, atau MD. |
| Upload dokumen pertama kali lambat | `Xenova/multilingual-e5-small` sedang diunduh sekali ke volume `modelcache` (`/app/.cache`). Unggahan berikutnya jauh lebih cepat dan offline. |
| Tool `web_search` berstatus `Perlu API key` | Isi `TAVILY_API_KEY` di `.env`, lalu jalankan ulang container `app` (`docker compose --profile full up -d app`). |
| Gambar ditolak saat kirim chat (`VISION_NOT_SUPPORTED`) | Provider/model yang dipilih memiliki `supportsVision = false`. Pilih provider yang mendukung vision atau aktifkan opsi vision di `/settings` (hanya bila model memang mendukungnya). |
| Tombol mikrofon tidak muncul | Browser tersebut tidak mendukung Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`). Coba Chrome/Edge terbaru. |
| Diagram Mermaid menampilkan peringatan kuning | Sintaks diagram dari model tidak valid; HOSHI menampilkan pesan error beserta kode mentah sehingga tidak membuat chat rusak. |
| Playwright gagal `ERR_SSL_PROTOCOL_ERROR` ke `http://app:3000` | Domain `.app` masuk daftar HSTS preloaded Chromium; gunakan `--network container:hoshi-chatbot-app-1` dan `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000`. |

---

## Keterbatasan yang Diketahui

- **Uji layanan & perangkat eksternal nyata**: pengujian otomatis dijalankan dengan server tiruan lokal; panggilan nyata ke Tavily (`web_search`), model vision eksternal berbayar, dan mikrofon fisik (`SpeechRecognition`) belum diuji langsung di lingkungan otomatis.
- **Kalibrasi RAG skala besar**: ambang kemiripan `0.78` dikalibrasi pada korpus uji 6 halaman Bahasa Indonesia. Untuk koleksi PDF besar (ratusan halaman), ambang tersebut perlu dikalibrasi ulang atau diperkuat dengan *hybrid search* / *reranking*.
- **Batas kuota token**: peringatan kuota harian/bulanan bersifat informatif (banner peringatan & warna progress bar), tidak memblokir pengguna lokal secara keras.
- **Peringatan minor Vitest**: `vitest.config.ts` memunculkan catatan kompatibilitas loader ESM versi mayor mendatang yang tidak memengaruhi hasil pengujian.

---

## Riwayat Fase Pengembangan

Seluruh fase tercatat rapi di [docs/plan/PROGRESS.md](docs/plan/PROGRESS.md):

| Fase | Ringkasan | Commit |
|---|---|---|
| **0** | Fondasi Next.js 16, Drizzle 12 tabel + migrasi + seed idempoten, `/api/health`, layout 3 kolom, Docker | `0ee4278` |
| **1** | Enkripsi AES-256-GCM, guard URL/redirect/Origin, parser SSE, 3 adapter LLM, API & halaman `/settings` (8 preset) | `a4ea556` |
| **2** | Chat streaming SSE, Markdown/GFM/KaTeX/highlight, Stop/Ulangi/Edit, riwayat, konteks, `usage_logs` | `51690cc` |
| **3** | Projects, skill per project (`+ Add Skills`), pencarian FTS `'simple'`, `Share`, ekspor `.md`/PDF, panel Details | `3ec2a55` |
| **4** | Pipeline RAG lokal (`unpdf`, `mammoth`, `multilingual-e5-small`, `pgvector`), sitasi halaman, evaluasi `hit@5`/`MRR` | `ad020a5` |
| **5** | Registry tool, agent loop (5 langkah / 20s), 4 tool (`calculator` aman, waktu, RAG, web), `/tools`, `Jejak Proses` | `1035475` |
| **6** | Mode & Skills kustom, suara, vision + guard, Bandingkan Model, Mermaid strict, `/dashboard`, `/analytics`, `/profile` | `f793ac5` |
| **0–7** | Track A: Multi-LLM chatbot, RAG lokal, agent tools, Mode/Skills, Voice/Vision, Bandingkan Model, Mermaid, Dashboard/Analytics/Profile, audit keamanan | `0ee4278`..`75638f6` |
| **8** | Preset NVIDIA NIM & xAI Grok, fallback `stream_options`, dokumen `harness/*.md`, `loader.ts`/`gate.ts`, migrasi DB aditif (17 tabel) | `d84c6dd` |
| **9** | Anti-SSRF `dataset-url-guard.ts`, workspace sandboxed (`data/raw` read-only + SHA-256), tools file/dataset, `/api/agent/datasets/upload` | `f9a4bd9` |
| **10** | Sandbox Docker Opsi A (`python-sandbox` + `sandbox-executor`), `run_python`, `deploy_model`, API `/api/agent/models/[id]{,/predict,/download}` | `6c7a6b9` |
| **11** | Orkestrator `orchestrator.ts` (Op 1 → Gate → Op 2, retry 3×, approval persisten, `test_evaluated_once`, Stop/Resume), 7 API `/api/agent/runs/*` | `d9b3fea` |
| **12** | UI `/agent` & `/agent/[runId]`, perbaikan abort SSE & race Stop/Resume & `listWorkspaceFiles` root, Playwright E2E `agent-harness.spec.ts` | `ebdb200` |
| **13** | Uji end-to-end penuh 1 klasifikasi + 1 regresi nyata, audit keamanan & regresi penuh, pembaruan docs, `README.md`, & `LAPORAN_TUGAS.md` | `c7f0fde` |
| **A** | Track C Fase A: Rencana Dulu, Self-Correction 3×, Audit Leakage & Overfitting, SHAP/Feature Importance (`0002`, `shap-0.54.1`) | `08d048f` |
| **B** | Track C Fase B: Data Health Score 0–100, Leaderboard sortir, Tanya Data sandbox (`test.csv` diblokir), Riwayat Eksperimen (`0003`) | `3345a1a` |
| **C** | Track C Fase C: Timeline Agent live, Laporan otomatis PDF/Word, Export `.ipynb`, Perbandingan 2 LLM workspace terpisah (`0004`, 20 tabel) | commit terbaru di `main` |

---

## Dokumentasi Terkait

- **[LAPORAN_TUGAS.md](LAPORAN_TUGAS.md)** — laporan tugas akhir mata kuliah Sistem Cerdas (latar belakang, arsitektur, evaluasi RAG, audit keamanan, hasil pengujian).
- **[docs/PRD.md](docs/PRD.md)** — kebutuhan produk & ruang lingkup.
- **[docs/FEATURES.md](docs/FEATURES.md)** — daftar fitur & kriteria penerimaan F01–F20.
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**, **[docs/DATABASE.md](docs/DATABASE.md)**, **[docs/API.md](docs/API.md)** — rancangan teknis.
- **[docs/LLM_PROVIDERS.md](docs/LLM_PROVIDERS.md)**, **[docs/AGENT_TOOLS.md](docs/AGENT_TOOLS.md)**, **[docs/RAG.md](docs/RAG.md)** — spesifikasi AI.
- **[docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)** — panduan visual & token desain.
- **[docs/SECURITY.md](docs/SECURITY.md)**, **[docs/TESTING.md](docs/TESTING.md)**, **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** — keamanan, pengujian, & Docker.
- **[docs/DECISIONS.md](docs/DECISIONS.md)** — catatan seluruh keputusan teknis selama pengembangan.
