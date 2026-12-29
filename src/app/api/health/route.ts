import { NextResponse } from "next/server";
import { getPool } from "@/server/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const pool = getPool();
    await pool.query("SELECT 1");
    const extResult = await pool.query<{ extname: string }>(
      "SELECT extname FROM pg_extension WHERE extname = 'vector'",
    );

    return NextResponse.json({
      status: "ok",
      db: "up",
      pgvector: extResult.rows.length > 0,
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "DB_UNAVAILABLE",
          message: "Database tidak dapat dijangkau.",
        },
      },
      { status: 503 },
    );
  }
}
