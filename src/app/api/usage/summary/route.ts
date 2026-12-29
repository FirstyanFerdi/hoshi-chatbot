import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { getUsageSummary } from "@/server/services/usage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getUsageSummary();
    return NextResponse.json({ data });
  } catch {
    return apiError("DB_ERROR", "Gagal menghitung ringkasan usage.", 500);
  }
}
