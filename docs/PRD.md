# PRD
## Masalah
Chatbot umum terkunci pada satu provider dan tidak menunjukkan bagaimana jawaban diperoleh.
## Solusi
"HOSHI" (ホシ, bintang): chat multi-provider, bisa membaca dokumen (RAG), memilih tool sendiri (agent), dan menampilkan jejak prosesnya.
## Pengguna
Satu pengguna lokal (mahasiswa). Tanpa login; aplikasi hanya terbuka di localhost.
## Komponen Sistem Cerdas
Agent loop (pilih aksi, amati hasil, ulangi), retrieval semantik, memori percakapan, evaluasi retrieval.
## Di luar cakupan
Multi-user, hosting publik, melatih model sendiri, menu Scheduled, koneksi Google Drive dan Slack (ada di gambar referensi, jangan dibuat).
## Berhasil jika
- Provider bisa diganti tanpa mengubah kode.
- Jawaban dari dokumen menyertakan sumber.
- Jejak agent terlihat di UI.
- `docker compose --profile full up --build` jalan di komputer bersih.
