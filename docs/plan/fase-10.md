# Fase 10: Sandbox Docker `run_python` & Deployment Model Lokal

## Tujuan
Menjalankan kode Python analisis/pemodelan dalam container Docker terisolasi dan menyajikan model terbaik melalui endpoint prediksi lokal yang aman.

## Tugas
- [x] Buat `docker/python-sandbox/Dockerfile` (non-root UID `1000:1000`, `pandas`, `numpy`, `scipy`, `statsmodels`, `matplotlib`, `seaborn`, `scikit-learn`, `openpyxl`, `joblib`).
- [x] Integrasikan service sandbox ke `docker-compose.yml` sesuai opsi arsitektur yang disetujui user (Opsi A broker ephemeral container vs Opsi C sidecar `network_mode: none` + IPC socket/volume): tanpa internet, non-root, batas CPU/RAM/PID/timeout, `data/raw` read-only, tanpa akses database & API key.
- [x] Implementasi `src/server/harness/python-runner.ts` (`run_python`): eksekusi skrip, tangkap `stdout`/`stderr`/exit code/durasi/grafik baru, terminasi bersih saat Stop/timeout.
- [x] Implementasi tool `deploy_model` (simpan `model.joblib` + `metadata.json` skema fitur & metrik) dan API lokal:
  - `POST /api/agent/models/[id]/predict` (validasi Zod + inferensi di sandbox Python, bukan deserialisasi di Node.js)
  - `GET /api/agent/models/[id]` & `GET /api/agent/models/[id]/download`
- [x] Test isolasi nyata sandbox (tanpa internet, tidak bisa menulis `data/raw`, tidak melihat env/DB, timeout terputus, dan `predict` bekerja).

## Penutup
- [x] lint, typecheck, test lulus
- [x] PROGRESS.md diperbarui
- [x] laporkan dan minta persetujuan
