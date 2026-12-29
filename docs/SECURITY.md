# Keamanan
- API key dienkripsi AES-256-GCM dengan APP_ENCRYPTION_KEY (IV acak per data). Aplikasi menolak start jika key tidak valid.
- Panggilan LLM hanya dari server.
- Hanya listen di localhost karena tanpa login. Jangan diekspos ke internet.
- Base URL: hanya http/https, tolak redirect ke host lain agar key tidak bocor.
- Validasi Origin pada request yang mengubah data.
- Upload: batasi ukuran dan tipe, nama file diganti UUID, cegah path traversal.
- Markdown disanitasi; tanpa HTML mentah; Mermaid securityLevel strict.
- Prompt injection: konten dokumen/web tidak boleh memicu aksi di luar tool baca.
