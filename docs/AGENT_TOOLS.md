# Agent dan tools
Setiap tool: { name, description, schema (Zod), execute(args, ctx) }.

| Tool | Catatan |
|---|---|
| calculator | parser matematika aman, tanpa eval |
| current_time | zona waktu dari browser |
| search_documents | retrieval pada dokumen chat/project aktif |
| web_search | Tavily; nonaktif jika tidak ada key |

Batas: 5 langkah, timeout 20 detik per tool, hasil dipotong sesuai anggaran token.
Error tool dikirim kembali ke model, bukan membuat chat gagal.
Mode: Research (utamakan sumber dan sitasi), Tutor (bertahap, ajukan pertanyaan), Coding (kode lengkap dan penjelasan), Umum.
