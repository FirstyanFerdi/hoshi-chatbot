# Docker
Pengembangan: `docker compose up -d db`, lalu `npm run dev`.
Semua di Docker: `docker compose --profile full up --build`.
Log: `docker compose logs -f app`. Berhenti: `docker compose --profile full down`.
`down -v` menghapus seluruh data.
Backup: `docker compose exec -T db pg_dump -U hoshi hoshi > backup.sql`
Port 5432 terpakai: ubah mapping menjadi 127.0.0.1:5433:5432 dan sesuaikan DATABASE_URL.
Jangan ganti APP_ENCRYPTION_KEY setelah menyimpan provider.
