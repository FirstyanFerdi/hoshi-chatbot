import "dotenv/config";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { getDatabaseUrl } from "../../lib/env";

async function runMigrations(): Promise<void> {
  const pool = new Pool({
    connectionString: getDatabaseUrl(),
    max: 1,
    connectionTimeoutMillis: 10_000,
  });

  try {
    // Pastikan ekstensi pgvector tersedia sebelum migrasi indeks HNSW dijalankan.
    await pool.query("CREATE EXTENSION IF NOT EXISTS vector;");
    const db = drizzle(pool);
    const migrationsFolder = path.resolve(process.cwd(), "drizzle");
    await migrate(db, { migrationsFolder });
    console.log("Migrasi database selesai.");
  } finally {
    await pool.end();
  }
}

runMigrations().catch((error: unknown) => {
  console.error("Migrasi database gagal:", error instanceof Error ? error.message : error);
  process.exit(1);
});
