# Laporan Tugas Mata Kuliah Sistem Cerdas (Semester 7)

## HOSHI Chatbot (ホシ): Chatbot Web Multi-LLM dengan RAG Lokal, Agent Tools, dan Transparansi Jejak Proses

---

## 1. Latar Belakang & Permasalahan

Sebagian besar antarmuka chatbot AI umum memiliki dua keterbatasan utama untuk kebutuhan akademik:
1. **Keterikatan pada satu provider (vendor lock-in)** sehingga pengguna sulit berpindah atau membandingkan jawaban antar model (OpenAI, Anthropic, Gemini, OpenRouter, Groq, Ollama, LM Studio).
2. **Kurangnya transparansi penalaran & sumber** — pengguna tidak melihat apakah jawaban berasal dari dokumen kuliah yang valid, perhitungan eksak, atau asumsi model belaka.

**HOSHI (ホシ, *bintang*)** dibangun sebagai asisten web lokal satu pengguna (*single-user localhost*) yang menjawab kedua masalah tersebut melalui arsitektur multi-LLM agnostik, *Retrieval-Augmented Generation* (RAG) lokal berbasis `pgvector`, *agent loop* dengan *tool calling* aman, serta panel **Jejak Proses** yang hanya menampilkan kejadian nyata.

---

## 2. Tujuan & Ruang Lingkup

### Tujuan
- Mengganti dan membandingkan model lintas provider tanpa mengubah kode sumber.
- Menjawab pertanyaan berdasarkan dokumen unggahan Bahasa Indonesia (PDF/DOCX/TXT/MD) dengan sitasi nomor halaman dan cuplikan teks.
- Menjalankan *agent loop* terbatas dengan pemanggilan tool terkontrol serta memperlihatkan argumen, hasil ringkas, durasi, dan penggunaan token.
- Menyediakan antarmuka responsif (desktop 3 kolom hingga mobile 360px) sesuai desain referensi tanpa mengekspos API key ke browser.

### Di Luar Cakupan
- Autentikasi multi-user & hosting publik.
- Melatih model LLM sendiri.
- Menu *Scheduled* serta integrasi *Google Drive* / *Slack* (sengaja tidak dibuat meskipun terlihat pada gambar referensi).

---

## 3. Arsitektur Sistem & Stack Teknologi

| Lapisan | Teknologi |
|---|---|
| Frontend & API | Next.js `16.5.3` (App Router, Turbopack, `output: "standalone"`), React `19.3.1`, TypeScript `5.9.3` (`strict`, `noUncheckedIndexedAccess`) |
| Styling & Visual | Tailwind CSS `4.3.5`, `lucide-react`, `Chivo Mono` + `DotGothic16`, `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `rehype-highlight`, `mermaid@13.0.0` |
| Database & Vektor | PostgreSQL `17` + ekstensi `pgvector` (`pgvector/pgvector:pg17` di Docker), Drizzle ORM `0.45.4` |
| Embedding & Parsing | `@huggingface/transformers@4.4.0` (`Xenova/multilingual-e5-small`, 384 dimensi), `unpdf@3.1.0`, `mammoth@1.13.1` |
| Validasi & Keamanan | Zod `4.6.7`, `node:crypto` (AES-256-GCM), `safeFetch` anti-SSRF/redirect, validasi header `Origin` |
| Pengujian | Vitest `5.1.2` (unit & route), Playwright `1.66.1` (E2E & visual desktop/mobile) |

```mermaid
flowchart LR
  U["Pengguna (Localhost)"] --> UI["Next.js App Router UI"]
  UI --> API["Route Handlers /api/* (Zod + Origin Guard)"]
  API --> DB[("PostgreSQL 17 + pgvector")]
  API --> RAG["RAG Pipeline (unpdf, mammoth, e5-small)"]
  RAG --> DB
  API --> AGENT["Agent Loop (maks 5 langkah, timeout 20s)"]
  AGENT --> TOOLS["calculator / current_time / search_documents / web_search"]
  AGENT --> LLM["LLM Adapters (OpenAI-compat, Anthropic, Gemini)"]
  API --> FS["Volume uploads/ (UUID, magic bytes)"]
```

---

## 4. Komponen Sistem Cerdas

### 4.1 Adapter Multi-LLM & Streaming SSE
Tiga adapter terpadu (`openai-compatible`, `anthropic`, `gemini`) menggunakan `fetch` bawaan dan parser SSE internal:
- Mendukung *streaming* token bertahap (`delta`), *reasoning* resmi provider, *tool calling* (termasuk penggabungan `tool_result` paralel pada adapter Anthropic), input multimodal gambar (`base64`), dan pelaporan token (`usage`).
- Mode **Bandingkan Model** (`/api/chat/compare`) mengeksekusi dua model secara paralel dan menandai slot `a`/`b` beserta durasi serta token masing-masing.
- `safeFetch` menolak protokol non-`http`/`https` dan menolak redirect lintas host agar API key tidak bocor.

### 4.2 Memori Percakapan & Anggaran Konteks
Pada `src/server/services/context.ts`, sistem menerapkan anggaran konteks default `8192` token dengan cadangan output `2048` token. Pesan lama yang melebihi anggaran dipadatkan secara deterministik menjadi ringkasan pada *system prompt*, sedangkan pesan terakhir selalu dipertahankan.

### 4.3 Pipeline RAG Lokal & Evaluasi Retrieval
1. **Validasi & Penyimpanan**: file PDF/DOCX/TXT/MD dicek *magic bytes*, batas 20 MB, disimpan dengan nama UUID di `uploads/`. PDF hasil scan (tanpa teks terekstrak) ditolak dengan pesan jelas.
2. **Ekstraksi & Chunking**: `unpdf` (per halaman untuk PDF) dan `mammoth` (DOCX), dipecah per kalimat/paragraf dengan ukuran **350 token, overlap 50 token** (mempertahankan nomor halaman).
3. **Embedding Lokal**: `Xenova/multilingual-e5-small` (384 dimensi) dengan prefiks `passage:` / `query:`. Model di-cache di volume Docker `modelcache` sehingga berjalan offline setelah unduhan pertama.
4. **Vector Search**: indeks HNSW cosine (`chunks_embedding_hnsw_idx`) mengambil top-5 chunk dengan ambang kemiripan `DEFAULT_MIN_SIMILARITY = 0.78`.
5. **Mitigasi Prompt Injection**: potongan dokumen dibungkus dalam tag `<dokumen_referensi>` dengan instruksi eksplisit agar diperlakukan sebagai **DATA, bukan instruksi**.

#### Hasil Evaluasi Retrieval Nyata (`scripts/eval-rag.ts`)
Dievaluasi pada korpus uji Bahasa Indonesia `tests/fixtures/materi-sistem-cerdas.md` (6 halaman) dengan **18 pasangan kueri–halaman** di `tests/rag-eval.json`:

| Konfigurasi Chunking | Jumlah Chunk | hit@5 | MRR | Rentang Skor Hit |
|---|---:|---:|---:|---|
| `350 token / overlap 50` (aktif) | 6 | `1.0000` | `0.9722` | `0.8339 – 0.8927` |
| `140 token / overlap 25` (pembanding) | 17 | `1.0000` | `1.0000` | `0.8628 – 0.9354` |

> Keterbatasan evaluasi: korpus uji masih berukuran 6 halaman sehingga ambang `0.78` perlu dikalibrasi ulang saat digunakan pada kumpulan PDF besar (ratusan halaman).

### 4.4 Agent Loop & Tool Calling
- Registry `/tools` menyimpan status aktif/nonaktif tool di `settings.tools`.
- Batas eksekusi (`src/server/agent/loop.ts`): maksimal **5 langkah** (`tools` dilepas pada langkah ke-5 agar model menyusun jawaban akhir), **timeout 20 detik/tool**, pemotongan hasil tool `1200` token.
- Error JSON, validasi Zod, error runtime, atau tool nonaktif dikembalikan ke model sebagai `role: "tool"` sehingga percakapan tetap pulih tanpa *crash*.
- Empat tool:
  1. `calculator` — parser matematika *recursive-descent* tanpa `eval`/`Function` dengan proteksi `Object.hasOwn(...)` terhadap lookup prototype (`constructor`, `toString`, `__proto__`).
  2. `current_time` — waktu saat ini sesuai zona waktu IANA browser (fallback `UTC`).
  3. `search_documents` — retrieval top-5 pada dokumen project/chat aktif.
  4. `web_search` — Tavily Search API via `safeFetch`; otomatis nonaktif bila `TAVILY_API_KEY` kosong.

---

## 5. Skema Database & Audit Keamanan

### Skema Database (12 Tabel)
`providers`, `projects`, `conversations`, `messages` (dengan indeks GIN `to_tsvector('simple', content)` untuk pencarian Bahasa Indonesia), `attachments`, `documents`, `chunks` (`vector(384)` + indeks HNSW cosine), `traces`, `usage_logs`, `skills`, `project_skills`, dan `settings` (`profile`, `tools`, `usage_limits`).

### Audit `docs/SECURITY.md`

| Kontrol Keamanan | Status | Implementasi / Bukti |
|---|---|---|
| Enkripsi API key AES-256-GCM + IV acak | Terpenuhi | `src/lib/crypto.ts`; `instrumentation.ts` menolak start bila `APP_ENCRYPTION_KEY` tidak valid |
| Penyembunyian API key di UI/API | Terpenuhi | Hanya mengembalikan `hasKey` dan 4 karakter terakhir; pesan error disanitasi |
| Panggilan LLM hanya dari server | Terpenuhi | Semua adapter berjalan di Route Handler server |
| Bind hanya localhost | Terpenuhi | `docker-compose.yml` mengikat `127.0.0.1:5432` dan `127.0.0.1:3000` |
| Guard URL & redirect lintas host | Terpenuhi | `src/lib/url-guard.ts` (`http`/`https` saja, `redirect: "manual"`) |
| Validasi Origin (CSRF) & Zod | Terpenuhi | Seluruh route `POST`/`PATCH`/`DELETE` memanggil `requireSameOrigin(request)` dan Zod |
| Upload aman + cleanup file fisik | Terpenuhi | Magic bytes, maks 20 MB (dokumen) / 5 MB (gambar), UUID, path guard, dan hapus fisik otomatis saat dokumen/project/chat/pesan terhapus |
| Header keamanan HTTP dasar | Terpenuhi | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin` (`poweredByHeader: false`) |
| Markdown & Mermaid aman | Terpenuhi | Tanpa `rehype-raw`, filter `urlTransform`, Mermaid `securityLevel: "strict"` |
| Mitigasi prompt injection | Terpenuhi | Pembingkaian `<dokumen_referensi>` dan `securityNotice` sebagai DATA |

---

## 6. Hasil Pengujian Aktual

Seluruh pengujian dijalankan tanpa memakai API key eksternal asli (server tiruan lokal).

- **Static Check** (`node:22-slim`):
  - `npm run lint` (`eslint .`) → **lulus** (0 error, 0 warning).
  - `npm run typecheck` (`tsc --noEmit`) → **lulus** (0 error).
- **Unit & Route Test** (`vitest run`):
  - **17/17 file, 53/53 test lulus** (2.80s), mencakup kriptografi, URL/redirect guard, origin CSRF, 3 adapter + tool calling paralel Anthropic, context builder, Markdown XSS guard, storage & chunking & retrieval RAG, kalkulator aman + proteksi prototype, agent loop (error recovery, batas 5 langkah, timeout, abort), mode/skills/magic-bytes gambar/settings/compare.
- **Docker Build & Uji Volume Kosong** (`hoshi-clean-verify`, volume terpisah):
  - `docker compose --profile full up --build -d` sukses (`next build` + standalone).
  - Migrasi dan seed otomatis berjalan dari volume kosong: `skills = 4`, `settings = 3`.
  - `/api/health` → `200 OK` (`{"status":"ok","db":"up","pgvector":true}`) dengan 3 header keamanan aktif.
  - Status HTTP: `/` `200`, `/dashboard` `200`, `/projects` `200`, `/tools` `200`, `/settings` `200`, `/profile` `200`, `/analytics` `200`, `/tidak-ada` `404`.
- **Playwright E2E** (`mcr.microsoft.com/playwright:v1.66.1-noble`, `--workers=1`):
  - **9/9 test lulus** (23.9s): `agent`, `chat`, `fase6`, `projects-layout`, `providers`, `rag`, dan 3 `smoke`.
  - Volume `/app/uploads` terverifikasi **kosong otomatis** sesudah `rag.spec.ts` dan `fase6.spec.ts` menghapus project/percakapan uji.
- **Verifikasi Visual Responsif** (`1440×900` dan `390×844`):
  - Seluruh halaman utama (`/`, `/chat/[id]`, `/dashboard`, `/projects`, `/tools`, `/settings`, `/profile`, `/analytics`) terverifikasi tanpa *horizontal overflow*, tanpa error konsol, dan tanpa request gagal (`4xx`/`5xx`).
- **Data Demo Idempoten**:
  - `npm run db:demo` dijalankan 2× beruntun menghasilkan tepat: `1` project, `1` percakapan demo, `2` pesan, `1` trace, `1` usage log, `0` provider, `4` skill bawaan.

---

## 7. Keterbatasan & Pengembangan Lanjutan

- **Pengenalan suara fisik & model vision asli**: E2E berjalan pada Chromium headless dengan server tiruan sehingga mikrofon fisik (`SpeechRecognition`) dan model vision berbayar nyata belum diuji langsung.
- **Pencarian web (`web_search`)**: hanya logika ketersediaan (`TAVILY_API_KEY` kosong vs terisi) yang diuji karena tidak ada key Tavily di lingkungan uji.
- **Kalibrasi RAG skala besar**: ambang `0.78` diuji pada dokumen 6 halaman; korpus kuliah yang jauh lebih besar dapat memerlukan *hybrid search* (BM25 + vektor) atau *reranking*.
- **Peringatan kuota**: batas kuota token harian/bulanan bersifat informatif (banner peringatan & indikator warna bar `Usage`), tidak memblokir pengguna lokal secara keras.
- **Lingkungan host Windows**: perintah `npm` bawaan di `E:\node` host mengalami konflik modul global lama (`minipass`); seluruh build & verifikasi dijalankan menggunakan container Docker `node:22-slim` dan `mcr.microsoft.com/playwright:v1.66.1-noble`.

---

## 8. Cara Menjalankan & Akun/Data Demo

1. Salin `.env.example` menjadi `.env`, isi `POSTGRES_PASSWORD` dan `APP_ENCRYPTION_KEY` (`openssl rand -hex 32`).
2. Jalankan `docker compose --profile full up --build -d`.
3. (Opsional) Jalankan `npm run db:demo` untuk mengisi data contoh tanpa API key.
4. Buka `http://127.0.0.1:3000`. Untuk chat langsung dengan AI, tambahkan provider (mis. Ollama, OpenRouter, Groq, OpenAI, Anthropic, atau Gemini) melalui halaman **Settings**.
