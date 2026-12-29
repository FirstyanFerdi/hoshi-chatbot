# Keputusan
| Tanggal | Keputusan | Alasan |
|---|---|---|
| 2026-12-29 | Next.js + TypeScript, Postgres di Docker, semua fitur | pilihan pemilik proyek |
| 2026-12-29 | Embedding lokal, tanpa login | tidak bergantung provider; hanya lokal (bisa diubah) |
| 2026-12-29 | Nama produk HOSHI (ホシ) | pilihan pemilik proyek |
| 2026-12-29 | Label menu utama mengikuti referensi (`Dashboard`, `Projects`, `Tools`, `Settings`, `Profile`, `Analytics`, `Usage`, `Details`, `Skills`, `Share`); teks konten/pesan/error dalam Bahasa Indonesia | selaras dengan `docs/DESIGN_SYSTEM.md` & disetujui pemilik proyek |
| 2026-12-29 | Route `/` menampilkan chat baru (`Dashboard` di `/dashboard` saat Fase 6); menu dan tombol untuk fitur fase mendatang disembunyikan sampai fasenya dibuat | hindari tombol mati sesuai `.agents/rules/20-ui.md` |
| 2026-12-29 | Git diinisialisasi lokal dengan `.gitignore` diperkuat (`.env.*`, kunci, dump SQL di luar `docker/init.sql` & `drizzle/`, artefak test, log); commit dilakukan di akhir setiap Fase N sebelum lanjut | permintaan pemilik proyek untuk keamanan commit lokal |
| 2026-12-29 | Skema DB: `tools`, `profile`, `usage_limits` di `settings` jsonb; tambah `project_skills`; tambah `messages.provider_id/model/compare_slot`, `documents.size/page_count`, `usage_logs.provider_id` nullable; GIN full-text config `'simple'` | hindari migrasi ulang di Fase 2–6 dan dukung pencarian Bahasa Indonesia |
| 2026-12-29 | Bar `Usage` dihitung dari kuota token (bukan USD); teks putih pada `#FF6200` minimal 14px bobot 600 (atau teks `--ink` untuk ukuran kecil) | tidak menyimpan tabel harga model & menjaga kontras terbaca |
| 2026-12-29 | `Dockerfile` tetap memakai `node:22-slim` (LTS); `typescript` dipin `5.9.3` dan `eslint` `9.39.5` mengikuti peer dependency `eslint-config-next@16.5.3` | menjaga kompatibilitas build Docker dan plugin ESLint/Next 16 |
| 2026-12-29 | Validasi `APP_ENCRYPTION_KEY` bersifat lazy di `env.ts` dan dijalankan saat runtime server via `instrumentation.ts` (bukan saat `next build` atau `db:migrate`) | mencegah build stage Docker dan service `migrate` gagal karena tidak menerima secret |
| 2026-12-29 | Tambah `db:seed` (selain script wajib di `AGENTS.md`) untuk mengisi skill bawaan secara idempoten; `dotenv` dipakai untuk CLI (`drizzle.config.ts`, `migrate.ts`, `seed.ts`) | `DATABASE.md` mewajibkan seed skill bawaan |
| 2026-12-29 | Dependensi Fase 0: `next@16.5.3`, `react@19.3.1`, `drizzle-orm@0.45.4`, `drizzle-kit@0.31.11`, `pg@8.23.1`, `zod@4.6.7`, `lucide-react@1.96.0`, `tailwindcss@4.3.5`, `vitest@5.1.2`, `@playwright/test@1.66.1`, `tsx@4.23.16`, `dotenv@18.0.10` | versi stabil terbaru yang kompatibel (dicek via npm registry & peerDependencies) |
| 2026-12-29 | Fase 1 memakai `fetch` bawaan + `node:crypto` + parser SSE internal (tanpa SDK provider eksternal) dan menambah endpoint `POST /api/providers/test` untuk uji koneksi draft sebelum simpan | kontrol penuh atas `redirect: "manual"`, timeout, abort, sanitasi error, serta ukuran bundle lebih kecil |
