import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { getAnalyticsSummary } from "@/server/services/analytics";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getAnalyticsSummary();
    return NextResponse.json({ data });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat ringkasan analitik.", 500);
  }
}
