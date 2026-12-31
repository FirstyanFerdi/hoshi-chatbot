# Keamanan
- API key dienkripsi AES-256-GCM dengan APP_ENCRYPTION_KEY (IV acak per data). Aplikasi menolak start jika key tidak valid.
- Panggilan LLM hanya dari server.
- Hanya listen di localhost karena tanpa login. Jangan diekspos ke internet.
- Base URL: hanya http/https, tolak redirect ke host lain agar key tidak bocor.
- Validasi Origin pada request yang mengubah data.
- Upload: batasi ukuran dan tipe, nama file diganti UUID, cegah path traversal.
- Markdown disanitasi; tanpa HTML mentah; Mermaid securityLevel strict.
- Prompt injection: konten dokumen/web tidak boleh memicu aksi di luar tool baca.

## Keamanan Data Agent Harness (Track B)
- **Isolasi `run_python` (Opsi A)**: container `app` **tidak** mem-mount `/var/run/docker.sock`. Broker terpisah `sandbox-executor` berjalan di jaringan Docker `sandbox_net` (`internal: true`) dan meluncurkan container ephemeral `hoshi-python-sandbox:latest` dengan: `--rm`, `--network none`, `--user 1000:1000`, `--read-only`, `--tmpfs /tmp:rw,noexec,nosuid,size=256m`, `--cpus 1`, `--memory 1g --memory-swap 1g`, `--pids-limit 128`, `--cap-drop ALL`, `--security-opt no-new-privileges`, `volume-subpath` hanya ke workspace project aktif + `data/raw:ro`, tanpa variabel rahasia/DB/API key.
- **Anti-SSRF `download_dataset`**: `src/lib/dataset-url-guard.ts` terpisah dari `url-guard.ts` (tetap mengizinkan localhost untuk Ollama/LM Studio). Menolak non-`http`/`https`, hostname internal/localhost, resolusi DNS loopback/RFC1918/CGNAT/link-local/metadata/ULA/IPv4-mapped pada setiap hop redirect (`redirect: "manual"`), batas ukuran `50 MB`, timeout `60 dtk`.
- **Workspace & Imutabilitas Data Asli**: validasi UUID `projectId`, normalisasi POSIX anti-traversal, pemeriksaan escape symlink via `lstat` + `realpath`, file di `data/raw/` berizin `0o444` (kecuali `SOURCES.json` provenance + SHA-256).
- **Gerbang Persetujuan Manusia**: status `waiting_approval` persisten wajib disetujui sebelum: `download_dataset`, menimpa/mengedit file yang sudah ada, `run_python` fase training (termasuk heuristik deteksi skrip training), dan `deploy_model`.
- **Anti-Leakage & Prompt Injection**: flag `test_evaluated_once` mengunci akses ulang `test.csv` setelah evaluasi test selesai; isi web, nama kolom, dan isi dataset ditandai eksplisit sebagai **DATA, bukan instruksi**.
