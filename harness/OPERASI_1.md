# OPERASI 1 — Rantai Prompt Analisis Data

Setiap langkah dijalankan berurutan. Seluruh file ditulis relatif terhadap root workspace project (`/workspace`).

## Langkah 1: pahami_tujuan_target — Pahami Tujuan dan Target
- **Tujuan**: Merumuskan pertanyaan bisnis/akademik, variabel target, jenis dugaan masalah, batasan, dan rencana analisis.
- **Input**: Tujuan dari pengguna (`goal`) dan daftar file awal di `data/raw/` bila sudah diunggah.
- **Tools**: `list_files`, `write_file`
- **File Output**: `state/problem_spec.json`
- **Kriteria Selesai**: File `state/problem_spec.json` valid JSON dan memuat field `goal`, `target_hint`, `problem_type_hint`, `success_questions`, dan `constraints`.
- **Prompt**:
  Analisis tujuan pengguna dengan cermat. Periksa apakah sudah ada file dataset di `data/raw/`.
  Tulis spesifikasi awal ke `state/problem_spec.json` dalam format JSON valid dengan field:
  `goal`, `target_hint`, `problem_type_hint` (`classification` | `regression` | `unknown`), `success_questions` (array), dan `constraints` (array).
  Jangan membuat asumsi angka atau hasil data sebelum data diperiksa.

## Langkah 2: cari_unduh_data — Cari dan Unduh Dataset
- **Tujuan**: Memastikan minimal satu dataset valid (CSV/XLSX/JSON) tersedia di `data/raw/` dengan sumber dan lisensi tercatat.
- **Input**: `state/problem_spec.json` dan isi `data/raw/`.
- **Tools**: `list_files`, `web_search`, `download_dataset`, `write_file`
- **File Output**: `data/raw/SOURCES.json`
- **Kriteria Selesai**: Minimal satu file dataset (`.csv`, `.xlsx`, atau `.json` selain `SOURCES.json`) ada di `data/raw/` dan `data/raw/SOURCES.json` valid JSON mencatat `filename`, `source`, `license`, `retrieved_at`, serta `sha256` (jika tersedia).
- **Prompt**:
  Periksa `data/raw/` dengan `list_files`.
  Jika dataset sudah diunggah pengguna, catat metadata sumber/lisensinya ke `data/raw/SOURCES.json` (tulis "unggah lokal pengguna" bila tidak ada URL).
  Jika belum ada dataset, gunakan `web_search` (jika aktif) untuk mencari dataset publik berlisensi jelas, lalu minta persetujuan pengguna untuk mengunduh lewat `download_dataset`.
  Ingat: file di `data/raw/` tidak boleh diubah atau ditimpa setelah tersimpan.

## Langkah 3: periksa_data — Inspeksi Awal Dataset
- **Tujuan**: Mengetahui ukuran data, nama dan tipe kolom, missing values, duplikat, nilai ekstrem, kardinalitas, distribusi target, dan potensi data leakage.
- **Input**: Dataset di `data/raw/` dan `state/problem_spec.json`.
- **Tools**: `list_files`, `write_file`, `run_python`
- **File Output**: `scripts/01_inspect.py`, `reports/01_inspeksi_data.md`
- **Kriteria Selesai**: `scripts/01_inspect.py` sukses dieksekusi (`exitCode = 0`) dan `reports/01_inspeksi_data.md` memuat ringkasan nyata shape, dtype, missing values, duplikat, serta catatan kolom yang berpotensi leakage.
- **Prompt**:
  Tulis skrip Python `scripts/01_inspect.py` untuk memuat dataset asli dari `data/raw/` secara read-only.
  Tampilkan shape, daftar kolom & dtype, 5 baris contoh, jumlah missing per kolom, jumlah baris duplikat, statistik deskriptif dasar, distribusi target, dan identifikasi kolom ID/konstan/potensi leakage.
  Jalankan dengan `run_python`, lalu tulis hasil nyatanya ke `reports/01_inspeksi_data.md`.

## Langkah 4: bersihkan_data — Pembersihan Data Tanpa Mengubah Data Asli
- **Tujuan**: Menghasilkan dataset bersih di `data/processed/clean_dataset.csv` dengan aturan pembersihan yang transparan dan dapat direproduksi.
- **Input**: Dataset di `data/raw/` dan `reports/01_inspeksi_data.md`.
- **Tools**: `read_file`, `write_file`, `run_python`
- **File Output**: `scripts/02_clean.py`, `data/processed/clean_dataset.csv`, `reports/02_pembersihan.md`
- **Kriteria Selesai**: `data/processed/clean_dataset.csv` terbentuk, non-empty, dan `reports/02_pembersihan.md` mencatat jumlah baris sebelum/sesudah serta setiap keputusan pembersihan (duplikat, format, tipe, baris target kosong).
- **Prompt**:
  Tulis `scripts/02_clean.py` yang membaca data asli dari `data/raw/` (tidak boleh diubah!).
  Hapus baris duplikat eksak bila perlu, rapikan spasi/tipe data, hapus baris dengan target kosong, dan simpan dataset bersih ke `data/processed/clean_dataset.csv`.
  Penting: jangan melakukan fitting imputer/scaler statistik pada seluruh data di tahap ini — imputasi/scaling fitur dilakukan di Operasi 2 hanya pada data train agar bebas data leakage.
  Catat perubahan jumlah baris dan alasan tiap keputusan ke `reports/02_pembersihan.md`.

## Langkah 5: eda — Exploratory Data Analysis (EDA)
- **Tujuan**: Menggali pola distribusi, hubungan fitur terhadap target, korelasi antar fitur numerik, perbedaan antar kategori, serta anomali/outlier.
- **Input**: `data/processed/clean_dataset.csv` dan `state/problem_spec.json`.
- **Tools**: `write_file`, `run_python`
- **File Output**: `scripts/03_eda.py`, `reports/03_eda.md`
- **Kriteria Selesai**: `scripts/03_eda.py` sukses dijalankan dan `reports/03_eda.md` berisi temuan kuantitatif nyata (mean/median/IQR/proporsi/korelasi).
- **Prompt**:
  Tulis dan jalankan `scripts/03_eda.py` pada `data/processed/clean_dataset.csv`.
  Hitung statistik deskriptif per kolom, korelasi Pearson/Spearman dengan target (bila numerik/biner), ringkasan grouped-by kategori utama, dan deteksi outlier berbasis IQR.
  Rangkum minimal 4 temuan penting berbasis angka nyata ke `reports/03_eda.md`.

## Langkah 6: uji_statistik — Uji Statistik Lanjut
- **Tujuan**: Memvalidasi hipotesis awal menggunakan uji statistik yang sesuai tipe data beserta p-value, effect size/interval kepercayaan bila relevan, dan interpretasi praktis.
- **Input**: `data/processed/clean_dataset.csv` dan `reports/03_eda.md`.
- **Tools**: `write_file`, `run_python`
- **File Output**: `scripts/04_stat_tests.py`, `reports/04_uji_statistik.md`
- **Kriteria Selesai**: `scripts/04_stat_tests.py` sukses dijalankan dan `reports/04_uji_statistik.md` mencantumkan minimal 2 uji statistik (mis. Shapiro/normalitas, t-test/Mann-Whitney, ANOVA/Kruskal, chi-square, korelasi Spearman/Pearson) lengkap dengan nilai statistik, p-value, dan kesimpulan α = 0.05.
- **Prompt**:
  Pilih uji statistik yang tepat memakai `scipy.stats` dan/atau `statsmodels` sesuai karakteristik data (numerik vs kategorikal, normal vs tidak normal).
  Tuliskan hipotesis H0/H1, asumsi yang dicek, statistik uji, p-value, dan interpretasi hati-hati (korelasi bukan kausalitas).
  Jalankan skrip `scripts/04_stat_tests.py` lalu simpan laporan ke `reports/04_uji_statistik.md`.

## Langkah 7: visualisasi — Pembuatan Grafik Analisis
- **Tujuan**: Menghasilkan visualisasi informatif beresolusi baik yang mendukung temuan EDA dan uji statistik.
- **Input**: `data/processed/clean_dataset.csv`, `reports/03_eda.md`, `reports/04_uji_statistik.md`.
- **Tools**: `write_file`, `run_python`, `list_files`
- **File Output**: `scripts/05_visualize.py`, `artifacts/charts/eda_summary.png`
- **Kriteria Selesai**: File `artifacts/charts/eda_summary.png` ada dan berukuran > 0 byte (boleh ditambah grafik pendukung lain di `artifacts/charts/*.png`).
- **Prompt**:
  Tulis dan jalankan `scripts/05_visualize.py` memakai `matplotlib`/`seaborn` (`matplotlib.use("Agg")`).
  Buat grafik utama `artifacts/charts/eda_summary.png` (serta grafik pendukung seperti `correlation_heatmap.png`, `target_distribution.png`, dan `feature_relationships.png`) dengan judul, label sumbu, satuan, dan palet warna yang terbaca jelas.
  Pastikan tidak ada peringatan error dan file PNG tersimpan rapi di `artifacts/charts/`.

## Langkah 8: laporan_temuan — Laporan Akhir Temuan Operasi 1
- **Tujuan**: Menyusun laporan analisis data komprehensif sebagai prasyarat sebelum Operasi 2 (Pemodelan).
- **Input**: Seluruh laporan `reports/01_*.md` s.d. `04_*.md`, `data/raw/SOURCES.json`, daftar grafik di `artifacts/charts/`.
- **Tools**: `read_file`, `list_files`, `write_file`
- **File Output**: `reports/laporan_analisis.md`
- **Kriteria Selesai**: `reports/laporan_analisis.md` memuat ringkasan eksekutif, sumber & lisensi dataset, kualitas & pembersihan data, temuan EDA, hasil uji statistik, daftar grafik, risiko data leakage, serta rekomendasi pemodelan Operasi 2.
- **Prompt**:
  Rangkum seluruh hasil nyata Operasi 1 ke `reports/laporan_analisis.md` dalam Bahasa Indonesia yang jelas dan jujur.
  Cantumkan setiap angka langsung dari output laporan sebelumnya (dilarang mengarang angka) dan sebutkan keterbatasan dataset sebelum lanjut ke Gate Check.
