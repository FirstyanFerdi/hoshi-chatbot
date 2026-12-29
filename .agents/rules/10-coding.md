# Coding
- TypeScript strict, hindari `any`. Validasi semua input dengan Zod.
- Server Component secara default; "use client" hanya jika perlu.
- Logika di src/server dan src/lib; route handler tipis.
- Akses DB hanya lewat Drizzle di src/server/db.
- File komponen PascalCase, lainnya kebab-case. Fungsi kecil dan fokus.
- Komentar menjelaskan alasan, bukan mengulang kode.
- Tambah dependensi hanya jika perlu; catat alasannya di docs/DECISIONS.md.
