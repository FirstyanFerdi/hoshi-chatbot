# Fase 12: UI Mode "Data Agent"

## Tujuan
Menghadirkan antarmuka Data Agent yang selaras dengan design system HOSHI tanpa merusak chat biasa (`/`, `/chat/[id]`).

## Tugas
- [ ] Tambah navigasi sidebar **`Data Agent`** (`/agent`) di `AppShell.tsx`.
- [ ] Halaman `/agent`: form mulai run baru (pilih project, provider/model termasuk NVIDIA & xAI, tujuan analisis, batas langkah default `30`, upload/URL dataset opsional) dan daftar riwayat run + status.
- [ ] Halaman `/agent/[runId]`:
  - Stepper progres **Operasi 1** → **Gate** → **Operasi 2** (status, retry count).
  - Kartu persetujuan interaktif (`Setujui` / `Tolak` + catatan & diff overwrite).
  - Panel log live non-blocking: kode Python, `stdout`/`stderr`, tabel hasil, perbandingan model (baseline + ≥ 3 algoritma, Validation vs Test), galeri grafik PNG.
  - Tombol **Stop**, **Lanjutkan (Resume)**, unduh laporan & model, serta **Form Uji Prediksi** ke `/api/agent/models/[id]/predict`.
  - State kosong/loading/error/sukses, aksesibel, responsif `1440px` & `390px`.
- [ ] Playwright E2E test UI Data Agent (dengan mock LLM + approval/reject + Stop/Resume) dan regresi seluruh 9 E2E lama.

## Penutup
- [ ] lint, typecheck, test & E2E lulus + cek screenshot 1440px/390px
- [ ] PROGRESS.md diperbarui
- [ ] laporkan dan minta persetujuan
