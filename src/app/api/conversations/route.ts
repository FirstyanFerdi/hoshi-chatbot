import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { createConversationSchema } from "@/lib/validators/chat";
import {
  createConversation,
  listConversations,
} from "@/server/services/conversations";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? undefined;
  try {
    const data = await listConversations(q);
    return NextResponse.json({ data });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat riwayat percakapan.", 500);
  }
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let body: unknown = {};
  try {
    const text = await request.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = createConversationSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data percakapan tidak valid.",
      400,
    );
  }

  try {
    const created = await createConversation(parsed.data);
    return NextResponse.json({ data: created }, { status: 201 });
  } catch {
    return apiError("DB_ERROR", "Gagal membuat percakapan baru.", 500);
  }
}
