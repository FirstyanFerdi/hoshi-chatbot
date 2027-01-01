# OPERASI 2 — Rantai Prompt Pemodelan & Deployment

Operasi 2 **hanya dijalankan setelah seluruh output Operasi 1 lolos Gate Check deterministik**.

## Langkah 1: tentukan_jenis_masalah — Jenis Masalah, Target, dan Metrik
- **Tujuan**: Menetapkan jenis masalah (`classification` atau `regression`), kolom target final, daftar fitur yang diizinkan (bebas leakage), serta metrik evaluasi utama & sekunder.
- **Input**: `reports/laporan_analisis.md`, `state/problem_spec.json`, `data/processed/clean_dataset.csv`.
- **Tools**: `read_file`, `write_file`
- **File Output**: `state/modeling_plan.json`
- **Kriteria Selesai**: `state/modeling_plan.json` valid JSON memuat `problem_type`, `target_column`, `drop_columns`, `primary_metric`, `secondary_metrics`, `random_seed`, dan `algorithms` (minimal 3 algoritma + 1 baseline).
- **Prompt**:
  Tetapkan rencana pemodelan ke `state/modeling_plan.json`:
  - Klasifikasi: mis. `f1_macro` atau `roc_auc` (utama), `accuracy`, `precision`, `recall`.
  - Regresi: mis. `rmse` (utama), `mae`, `r2`.
  Cantumkan kolom yang harus dibuang agar bebas data leakage dan minimal 1 baseline (`Dummy*`) + 3 algoritma nyata.

## Langkah 2: split_data — Split Train / Validation / Test
- **Tujuan**: Membagi data menjadi `train`, `validation`, dan `test` secara reprodusibel (default 70% / 15% / 15% atau 60% / 20% / 20% stratified untuk klasifikasi).
- **Input**: `data/processed/clean_dataset.csv`, `state/modeling_plan.json`.
- **Tools**: `write_file`, `run_python`
- **File Output**: `scripts/06_split.py`, `data/processed/splits.json`, `data/processed/train.csv`, `data/processed/val.csv`, `data/processed/test.csv`
- **Kriteria Selesai**: `train.csv`, `val.csv`, `test.csv`, dan `splits.json` terbentuk tanpa overlap baris dan dengan seed tetap.
- **Prompt**:
  Tulis dan jalankan `scripts/06_split.py`.
  Gunakan `stratify` untuk klasifikasi bila ukuran kelas mencukupi.
  Simpan `train.csv`, `val.csv`, dan `test.csv` ke `data/processed/` serta ringkasan ukuran, distribusi target tiap split, dan `random_seed` ke `data/processed/splits.json`.
  Dilarang menyentuh `test.csv` selama preprocessing maupun pemilihan model!

## Langkah 3: preprocessing_train_only — Pipeline Preprocessing Bebas Leakage
- **Tujuan**: Menyusun modul preprocessing `scikit-learn` (`Pipeline` + `ColumnTransformer`) yang **hanya di-fit pada data train**.
- **Input**: `data/processed/train.csv`, `state/modeling_plan.json`.
- **Tools**: `write_file`, `run_python`
- **File Output**: `scripts/preprocessing.py`
- **Kriteria Selesai**: `scripts/preprocessing.py` menyediakan fungsi `build_preprocessor(X_train)` dan lulus uji import/fit hanya pada `train.csv` tanpa error.
- **Prompt**:
  Tulis `scripts/preprocessing.py` yang mendeteksi fitur numerik dan kategorikal dari `X_train` saja.
  Gunakan `SimpleImputer` + `StandardScaler` untuk numerik dan `SimpleImputer` + `OneHotEncoder(handle_unknown="ignore")` untuk kategorikal di dalam `ColumnTransformer`.
  Pastikan tidak ada pemanggilan `.fit()` pada data validation atau test.

## Langkah 4: latih_kandidat — Latih Baseline & Minimal 3 Algoritma
- **Tujuan**: Melatih 1 model baseline (`DummyClassifier`/`DummyRegressor`) dan minimal 3 algoritma berbeda di dalam `Pipeline(preprocessor, estimator)` menggunakan data train saja.
- **Input**: `data/processed/train.csv`, `data/processed/val.csv`, `scripts/preprocessing.py`, `state/modeling_plan.json`.
- **Tools**: `write_file`, `run_python`
- **File Output**: `scripts/07_train.py`, `models/candidates/training_summary.json`
- **Kriteria Selesai**: `models/candidates/training_summary.json` valid JSON berisi hasil pelatihan minimal 4 model (1 baseline + ≥ 3 algoritma) beserta nama file artifact kandidat di `models/candidates/`. *(Wajib persetujuan pengguna sebelum `run_python` fase training.)*
- **Prompt**:
  Minta persetujuan pengguna sebelum menjalankan training.
  Tulis dan jalankan `scripts/07_train.py` untuk melatih baseline (`Dummy*`) dan minimal 3 algoritma sesuai `problem_type` (mis. LogisticRegression/RandomForest/GradientBoosting/ExtraTrees atau Ridge/RandomForestRegressor/GradientBoostingRegressor/HistGradientBoostingRegressor).
  Simpan tiap pipeline terlatih ke `models/candidates/<nama>.joblib` dan ringkasan metrik validation ke `models/candidates/training_summary.json` (sertakan `train_duration_ms`, `random_seed`, `params`, dan `train_metrics` bila tersedia untuk leaderboard dan riwayat eksperimen).

## Langkah 5: evaluasi_validation — Evaluasi & Perbandingan pada Validation Set
- **Tujuan**: Membandingkan seluruh kandidat model secara adil hanya menggunakan validation set beserta grafik perbandingan.
- **Input**: `models/candidates/training_summary.json`, `data/processed/val.csv`.
- **Tools**: `write_file`, `run_python`
- **File Output**: `reports/05_perbandingan_model.md`, `artifacts/charts/model_comparison.png`
- **Kriteria Selesai**: `reports/05_perbandingan_model.md` memuat tabel perbandingan seluruh kandidat (baseline + ≥ 3 algoritma) pada metrik utama & sekunder, dan `artifacts/charts/model_comparison.png` terbentuk (> 0 byte).
- **Prompt**:
  Buat tabel perbandingan seluruh kandidat model berdasarkan **validation set saja** (termasuk perbandingan selisih terhadap baseline) dan simpan grafik batang perbandingan ke `artifacts/charts/model_comparison.png`.
  Tulis analisis kelebihan/keterbatasan tiap kandidat ke `reports/05_perbandingan_model.md`.

## Langkah 6: pilih_model_terbaik — Pilih Model Terbaik dari Validation
- **Tujuan**: Memilih satu kandidat terbaik **murni berdasarkan metrik utama validation set** (dan mencatat alasan bila ada tie-breaker seperti kesederhanaan/latensi).
- **Input**: `models/candidates/training_summary.json`, `reports/05_perbandingan_model.md`, `state/modeling_plan.json`.
- **Tools**: `read_file`, `write_file`, `run_python`
- **File Output**: `models/best/selection.json`, `models/best/model.joblib`
- **Kriteria Selesai**: `models/best/selection.json` valid JSON memuat `selected_model`, `algorithm`, `primary_metric`, `validation_metrics`, `selection_reason`, dan `models/best/model.joblib` ada.
- **Prompt**:
  Pilih model terbaik **hanya dari hasil validation** (jangan melihat test set!).
  Salin pipeline terbaik ke `models/best/model.joblib` dan simpan keputusan lengkapnya ke `models/best/selection.json`.

## Langkah 7: uji_test_sekali — Evaluasi Akhir Satu Kali pada Test Set
- **Tujuan**: Mengukur kemampuan generalisasi model terpilih pada test set yang belum pernah dilihat **tepat satu kali**.
- **Input**: `models/best/model.joblib`, `models/best/selection.json`, `data/processed/test.csv`.
- **Tools**: `write_file`, `run_python`
- **File Output**: `scripts/08_eval_test.py`, `reports/06_evaluasi_test.md`, `models/best/test_metrics.json`
- **Kriteria Selesai**: `models/best/test_metrics.json` valid JSON berisi metrik test nyata dan `reports/06_evaluasi_test.md` membandingkan validation vs test secara jujur. Sistem mengunci flag `test_evaluated_once = true`.
- **Prompt**:
  Evaluasi `models/best/model.joblib` pada `data/processed/test.csv` **SATU KALI SAJA**.
  Laporkan seluruh metrik (termasuk confusion matrix / residual summary) dan selisih terhadap validation set (deteksi potensi overfitting/underfitting) ke `reports/06_evaluasi_test.md` dan `models/best/test_metrics.json`.
  Dilarang mengubah hyperparameter atau memilih ulang model setelah melihat hasil test set.

## Langkah 8: deploy_model — Deployment Model Lokal & Laporan Pemodelan
- **Tujuan**: Mendaftarkan model terbaik ke endpoint prediksi lokal HOSHI dan menyusun laporan akhir pemodelan.
- **Input**: `models/best/model.joblib`, `models/best/selection.json`, `models/best/test_metrics.json`, `data/processed/train.csv`, `data/raw/SOURCES.json`.
- **Tools**: `read_file`, `write_file`, `deploy_model`
- **File Output**: `models/deployed/metadata.json`, `reports/laporan_pemodelan.md`
- **Kriteria Selesai**: Persetujuan pengguna diberikan, `deploy_model` berhasil mendaftarkan model aktif di database & `models/deployed/metadata.json`, dan `reports/laporan_pemodelan.md` merangkum seluruh pipeline + hasil nyata + cara menggunakan endpoint prediksi.
- **Prompt**:
  Susun metadata skema fitur lengkap (nama fitur, tipe numerik/kategorikal, rentang/nilai contoh dari `train.csv` saja).
  Minta persetujuan pengguna sebelum memanggil `deploy_model`.
  Setelah deploy sukses, tulis `reports/laporan_pemodelan.md` yang merangkum jenis masalah, split, preprocessing train-only, tabel perbandingan kandidat, alasan pemilihan model, evaluasi test 1×, dan keterbatasan model.
