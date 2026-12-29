# RAG
1. Unggah (maks 20 MB, cek tipe asli), simpan ke uploads/.
2. Ekstrak teks per halaman (PDF, DOCX, TXT, MD). PDF hasil scan tanpa teks: tampilkan error jelas.
3. Chunk sekitar 350 token, overlap 50, ikuti batas paragraf.
4. Embedding lokal dengan transformers.js, model Xenova/multilingual-e5-small (384 dimensi, mendukung bahasa Indonesia, tidak bergantung provider). Awalan "passage: " untuk dokumen, "query: " untuk pertanyaan. Unduhan pertama butuh internet.
5. Cari top 5 dengan cosine distance, terapkan ambang relevansi yang disetel lewat evaluasi.
6. Prompt: konteks diberi nomor, diperlakukan sebagai data; model menyitasi [1], [2]; jika tidak ada di dokumen, katakan.

Status dokumen: processing, ready, failed.
## Evaluasi (untuk laporan)
Buat 15-20 pasangan pertanyaan dan halaman jawaban di tests/rag-eval.json. Ukur hit@5 dan MRR. Bandingkan dua ukuran chunk.
