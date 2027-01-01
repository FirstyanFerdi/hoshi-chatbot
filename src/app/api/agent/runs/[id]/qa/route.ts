import { asc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { createQaMessageSchema } from "@/lib/validators/agent";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getDb } from "@/server/db/client";
import { harnessQaMessages } from "@/server/db/schema";
import { answerDataQuestion, toQaDTO } from "@/server/harness/fase-b";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID run tidak valid.", 400);
  }

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(harnessQaMessages)
      .where(eq(harnessQaMessages.runId, id))
      .orderBy(asc(harnessQaMessages.createdAt));

    return NextResponse.json({
      data: rows.map(toQaDTO),
    });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat riwayat tanya data.", 500);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID run tidak valid.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = createQaMessageSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Pertanyaan tidak valid.",
      400,
    );
  }

  try {
    const message = await answerDataQuestion({
      runId: id,
      question: parsed.data.question,
    });
    return NextResponse.json({ data: message }, { status: 201 });
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Gagal memproses pertanyaan data.";
    const status = /tidak ditemukan/i.test(msg)
      ? 404
      : /Belum ada dataset|Provider LLM/i.test(msg)
        ? 400
        : 500;
    return apiError("QA_ERROR", msg, status);
  }
}
