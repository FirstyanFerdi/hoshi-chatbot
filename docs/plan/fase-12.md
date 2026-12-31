# Fase 12: UI Mode "Data Agent"

## Tujuan
Menghadirkan antarmuka Data Agent yang selaras dengan design system HOSHI tanpa merusak chat biasa (`/`, `/chat/[id]`).

## Tugas
- [x] Tambah navigasi sidebar **`Data Agent`** (`/agent`) di `AppShell.tsx`.
- [x] Halaman `/agent`: form mulai run baru (pilih project, provider/model termasuk NVIDIA & xAI, tombol `Ambil Model`, tujuan analisis, batas langkah default `30`, upload CSV/XLSX/JSON opsional ke `data/raw/`) dan daftar riwayat run + status.
- [x] Halaman `/agent/[runId]`:
  - Stepper progres **Operasi 1** → **Gate** → **Operasi 2** (status, retry count, output terverifikasi).
  - Kartu persetujuan interaktif (`Setujui` / `Tolak` + catatan & diff overwrite).
  - Panel log live non-blocking (SSE replay + reconnect): kode/eksekusi Python, `stdout`/`stderr`, tabel perbandingan model (baseline + ≥ 3 algoritma, Validation vs Test), galeri grafik PNG + lightbox & pratinjau laporan.
  - Tombol **Stop**, **Lanjutkan (Resume)** (+ perpanjang batas langkah bila kuota habis), unduh laporan & `model.joblib`, serta **Form Uji Prediksi** ke `/api/agent/models/[id]/predict`.
  - State kosong/loading/error/sukses, aksesibel, responsif `1440px` & `390px`.
- [x] Playwright E2E test UI Data Agent (`tests/e2e/agent-harness.spec.ts` dengan mock LLM + upload CSV + approval tolak/setujui dengan diff + Stop/Resume + cek tab + overflow 390px) dan regresi seluruh 9 E2E lama.
- [x] Perbaikan bug nyata yang tertangkap E2E:
  - `src/lib/url-guard.ts` & `src/lib/sse.ts`: pertahankan listener `abort` selama body/SSE stream terbuka agar Stop memutus koneksi seketika.
  - `src/server/harness/orchestrator.ts`: lacak `entry.done` agar Stop lalu langsung Lanjutkan tidak tertahan di `Dijeda`, plus guard `controller.signal.aborted`.
  - `src/server/harness/workspace.ts`: izinkan `subPath = ""` saat `allowRoot: true` agar `listWorkspaceFiles` root (tab `Grafik & Laporan` & tool `list_files`) bekerja normal.
  - Scope pemilihan `providerId` di `chat.spec.ts`, `rag.spec.ts`, `projects-layout.spec.ts` agar tidak memanggil provider asli milik pengguna.

## Penutup
- [x] lint, typecheck, test & E2E lulus + cek screenshot 1440px/390px
- [x] PROGRESS.md diperbarui
- [x] laporkan dan minta persetujuan
