# HOSHI Chatbot (ホシ)

Chatbot web cerdas multi-provider LLM dengan **RAG lokal**, **agent tools**, **panel transparansi jejak proses**, **perbandingan dua model**, **diagram Mermaid**, **lampiran gambar (vision)**, serta **Dashboard & Analytics**. Dibangun sebagai tugas mata kuliah **Sistem Cerdas (Semester 7)**.

> Aplikasi berjalan **lokal untuk satu pengguna** (tanpa login, hanya mendengarkan di `127.0.0.1`). Jangan mengekspos aplikasi ini ke internet publik.

---

## Fitur Utama

- **Multi-Provider LLM (F03)**: OpenAI-compatible (OpenAI, OpenRouter, Groq, DeepSeek, Ollama, LM Studio), Anthropic Messages API, dan Google Gemini API. API key dienkripsi **AES-256-GCM** di PostgreSQL; antarmuka hanya menerima `hasKey` dan 4 karakter terakhir.
- **Chat Streaming & Editor Kaya (F01, F02, F04)**: SSE streaming dengan tombol **Stop**, **Ulangi**, **Edit pesan**, judul otomatis/manual, Markdown/GFM (tabel, blok kode berwarna + tombol salin), rumus **KaTeX**, dan diagram **Mermaid** (`securityLevel: "strict"` dengan fallback kode mentah).
- **Projects, Skills, Pencarian, & Ekspor (F05–F08, F12, F20)**: Pengelompokan chat & dokumen dalam project, skill bawaan/kustom (`+ Add Skills`), pencarian judul & isi chat (`to_tsvector('simple')` + `ILIKE`), menu `Share` lokal, ekspor Markdown, dan halaman cetak PDF (`/chat/[id]/print`).
- **RAG Lokal & Sitasi Halaman (F09)**: Upload PDF/DOCX/TXT/MD (validasi magic bytes, maks 20 MB, nama UUID), ekstraksi teks per halaman (`unpdf`, `mammoth`), embedding lokal **`Xenova/multilingual-e5-small`** (384 dimensi) tanpa API key berbayar, penyimpanan **pgvector HNSW**, dan sitasi `[n]` ke cuplikan & halaman sumber.
- **Agent Loop & Jejak Proses (F10, F11, F19)**: Registry tool (`/tools`, toggle aktif/nonaktif), loop maks 5 langkah & timeout 20 detik/tool, 4 tool (`calculator` parser aman tanpa `eval`, `current_time`, `search_documents`, `web_search` Tavily opsional), dan panel lipat **Jejak Proses** real-time & tersimpan.
- **Fitur Lanjutan (F13–F18)**: Mode percakapan (`Umum`, `Research`, `Tutor`, `Coding`), input suara Web Speech API (otomatis tersembunyi bila tidak didukung), lampiran gambar JPG/PNG untuk model vision (maks 5 MB), **Bandingkan Model** berdampingan (`/api/chat/compare`), **Dashboard**, **Analytics** (tren 14 hari, per model, aktivitas tool), **Profile**, dan batas kuota token.

---

## Prasyarat

- **Docker Desktop** (disarankan untuk menjalankan seluruh stack)
- **Node.js 22 LTS** (jika menjalankan mode pengembangan lokal di luar Docker)

---

## Menjalankan Cepat dengan Docker (Direkomendasikan)

```bash
cp .env.example .env
```

Edit `.env` lalu isi:
- `POSTGRES_PASSWORD`: password acak untuk PostgreSQL lokal.
- `APP_ENCRYPTION_KEY`: **64 karakter hex (32 byte)**, hasilkan dengan:
  ```bash
  openssl rand -hex 32
  ```
- `TAVILY_API_KEY`: opsional (kosongkan jika tidak menggunakan tool `web_search`).

Jalankan seluruh stack (otomatis membuat tabel, index `pgvector`, 4 skill bawaan, dan 3 pengaturan default):

```bash
docker compose --profile full up --build -d
```

Buka **http://127.0.0.1:3000** (atau `http://localhost:3000`).

### Menghentikan & Backup

```bash
# Berhenti tanpa menghapus data
docker compose --profile full down

# Backup database
docker compose exec -T db pg_dump -U hoshi hoshi > backup.sql

# Cek log aplikasi
docker compose logs -f app
```

> **Perhatian:** `docker compose --profile full down -v` akan menghapus seluruh data database, dokumen upload, dan cache model embedding. Jangan mengganti `APP_ENCRYPTION_KEY` setelah menyimpan provider karena key lama yang terenkripsi tidak akan bisa didekripsi.

---

## Mode Pengembangan Lokal

```bash
docker compose up -d db
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

### Data Demo Opsional (Tanpa API Key)

Untuk mengisi 1 project demo dan 1 percakapan contoh (Markdown, KaTeX, Mermaid, dan jejak `calculator`) secara idempoten:

```bash
npm run db:demo
```

---

## Perintah Penting

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server pengembangan Next.js |
| `npm run build` | Build produksi Next.js (`output: "standalone"`) |
| `npm run lint` | Pemeriksaan ESLint |
| `npm run typecheck` | Pemeriksaan TypeScript strict |
| `npm run test` | Unit & integration test (Vitest) |
| `npm run test:e2e` | End-to-end test (Playwright) |
| `npm run db:generate` | Generate migrasi Drizzle |
| `npm run db:migrate` | Terapkan migrasi ke PostgreSQL |
| `npm run db:seed` | Seed idempoten skill bawaan & setting default |
| `npm run db:demo` | Seed idempoten data demo tanpa API key |

Evaluasi kualitas retrieval RAG (18 pasangan pertanyaan Bahasa Indonesia):

```bash
npx tsx scripts/eval-rag.ts
```

---

## Menghubungkan Ollama Lokal

Jika aplikasi berjalan di dalam Docker dan Ollama berjalan di komputer host, gunakan Base URL:

```text
http://host.docker.internal:11434/v1
```

---

## Catatan Keamanan

- Port database (`127.0.0.1:5432`) dan aplikasi (`127.0.0.1:3000`) hanya terikat ke localhost.
- Seluruh panggilan API ke provider LLM dieksekusi di server; request yang mengubah data divalidasi header `Origin` (CSRF guard).
- `safeFetch` membatasi protokol `http`/`https` dan menolak redirect lintas host agar API key tidak bocor.
- Markdown tanpa HTML mentah (`rehype-raw` tidak dipasang) dan Mermaid memakai `securityLevel: "strict"`.
- Upload dokumen & gambar diverifikasi magic bytes, dibatasi ukuran, disimpan dengan nama UUID di `uploads/`, serta dihapus otomatis saat dokumen/project/percakapan terkait dihapus.
- Dokumen & hasil web dibingkai sebagai **DATA, bukan instruksi** untuk mitigasi prompt injection.

Lihat laporan lengkap tugas mata kuliah di [LAPORAN_TUGAS.md](LAPORAN_TUGAS.md) serta rincian desain di folder [docs/](docs/).

---

## Troubleshooting Singkat

- **Port `5432` sudah dipakai**: ubah mapping di `docker-compose.yml` menjadi `127.0.0.1:5433:5432` dan sesuaikan `DATABASE_URL`.
- **Aplikasi menolak start karena `APP_ENCRYPTION_KEY`**: pastikan berisi tepat 64 karakter hex (`0-9`, `a-f`).
- **Unduhan model embedding pertama kali**: `Xenova/multilingual-e5-small` diunduh sekali ke volume `modelcache` (`/app/.cache`), lalu digunakan offline pada upload berikutnya.
