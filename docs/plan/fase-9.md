# Fase 9: Workspace Sandboxed, Guard Anti-SSRF, & Tools File/Dataset

## Tujuan
Menyediakan ruang kerja file aman per project dan tools dataset/file yang tidak dapat merusak data asli atau menjangkau jaringan internal.

## Tugas
- [x] Buat `src/lib/dataset-url-guard.ts` (khusus `download_dataset`, tidak mengubah `url-guard.ts` untuk Ollama/LM Studio): hanya `http`/`https`, resolve DNS lalu blokir loopback/RFC1918/link-local/CGNAT/metadata/IPv6 internal, cek ulang tiap redirect hop, batas ukuran file (default 50 MB).
- [x] Buat `src/server/harness/workspace.ts`: struktur `workspaces/<projectId>/` (`data/raw`, `data/processed`, `scripts`, `artifacts/charts`, `reports`, `models/best`, `models/deployed`, `state`), cegah traversal & symlink escape, **blokir mutasi apa pun pada `data/raw/`**.
- [x] Buat tools harness: `list_files`, `read_file`, `write_file`, `edit_file` (tandai wajib persetujuan saat menimpa file yang sudah ada + ringkasan diff), dan `download_dataset` (CSV/XLSX/JSON + cek format/ekstensi + SHA-256 + catat sumber & lisensi ke `data/raw/SOURCES.json`).
- [x] Endpoint upload dataset manual ke `data/raw/` (aman jika tanpa `TAVILY_API_KEY` atau dataset lokal dari dosen).
- [x] Unit test traversal, symlink, imutabilitas `data/raw`, anti-SSRF IP privat/redirect, dan deteksi overwrite.

## Penutup
- [x] lint, typecheck, unit test lulus
- [x] PROGRESS.md diperbarui
- [x] laporkan dan minta persetujuan
