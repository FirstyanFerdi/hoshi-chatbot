import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getDatabaseUrl } from "@/lib/env";
import * as schema from "./schema";

type HoshiDatabase = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __hoshiPgPool?: Pool;
  __hoshiDb?: HoshiDatabase;
};

export function getPool(): Pool {
  if (!globalForDb.__hoshiPgPool) {
    globalForDb.__hoshiPgPool = new Pool({
      connectionString: getDatabaseUrl(),
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return globalForDb.__hoshiPgPool;
}

export function getDb(): HoshiDatabase {
  if (!globalForDb.__hoshiDb) {
    globalForDb.__hoshiDb = drizzle(getPool(), { schema });
  }
  return globalForDb.__hoshiDb;
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__hoshiPgPool) {
    await globalForDb.__hoshiPgPool.end();
    globalForDb.__hoshiPgPool = undefined;
    globalForDb.__hoshiDb = undefined;
  }
}

export { schema };
