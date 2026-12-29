import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { attachments } from "@/server/db/schema";
import type { LLMContentPart } from "@/server/llm/types";
import {
  DocumentValidationError,
  resolveSafeUploadPath,
  sanitizeOriginalFilename,
  UPLOAD_ROOT,
} from "@/server/rag/storage";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface AttachmentDTO {
  id: string;
  messageId: string | null;
  filename: string;
  mime: string;
  size: number;
  url: string;
  createdAt: string;
}

export function detectImageType(
  buffer: Buffer,
): { ext: "jpg" | "png"; mime: "image/jpeg" | "image/png" } {
  if (buffer.length === 0) {
    throw new DocumentValidationError("EMPTY_FILE", "File gambar kosong.");
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new DocumentValidationError(
      "FILE_TOO_LARGE",
      "Ukuran gambar melebihi batas maksimal 5 MB.",
      413,
    );
  }

  // Magic bytes JPEG: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  // Magic bytes PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }

  throw new DocumentValidationError(
    "INVALID_IMAGE_TYPE",
    "Format gambar tidak didukung. Hanya JPG dan PNG valid yang diizinkan.",
  );
}

function toAttachmentDTO(row: typeof attachments.$inferSelect): AttachmentDTO {
  return {
    id: row.id,
    messageId: row.messageId,
    filename: row.filename,
    mime: row.mime,
    size: row.size,
    url: `/api/attachments/${row.id}`,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createImageAttachment(params: {
  filename: string;
  buffer: Buffer;
}): Promise<AttachmentDTO> {
  const { ext, mime } = detectImageType(params.buffer);
  const safeOriginal = sanitizeOriginalFilename(params.filename);

  await mkdir(UPLOAD_ROOT, { recursive: true });
  const storedFilename = `att-${randomUUID()}.${ext}`;
  const fullPath = resolveSafeUploadPath(storedFilename);
  await writeFile(fullPath, params.buffer);

  const db = getDb();
  try {
    const [created] = await db
      .insert(attachments)
      .values({
        messageId: null,
        filename: safeOriginal,
        mime,
        size: params.buffer.length,
        path: storedFilename,
      })
      .returning();

    if (!created) {
      throw new Error("Gagal menyimpan metadata gambar.");
    }
    return toAttachmentDTO(created);
  } catch (error) {
    await unlink(fullPath).catch(() => undefined);
    throw error;
  }
}

export async function getAttachmentRecord(id: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(attachments)
    .where(eq(attachments.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function getAttachmentsByIds(ids: string[]) {
  if (ids.length === 0) return [];
  const db = getDb();
  return db.select().from(attachments).where(inArray(attachments.id, ids));
}

export async function linkAttachmentsToMessage(
  ids: string[],
  messageId: string,
): Promise<void> {
  if (ids.length === 0) return;
  const db = getDb();
  await db
    .update(attachments)
    .set({ messageId })
    .where(inArray(attachments.id, ids));
}

export async function deleteAttachment(id: string): Promise<boolean> {
  const db = getDb();
  const [deleted] = await db
    .delete(attachments)
    .where(eq(attachments.id, id))
    .returning();
  if (!deleted) return false;
  try {
    const fullPath = resolveSafeUploadPath(path.basename(deleted.path));
    await unlink(fullPath);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code !== "ENOENT") {
      throw error;
    }
  }
  return true;
}

export async function readAttachmentBuffer(storedPath: string): Promise<Buffer> {
  const fullPath = resolveSafeUploadPath(path.basename(storedPath));
  return readFile(fullPath);
}

export async function loadAttachmentImageParts(
  ids: string[],
  text: string,
): Promise<{
  content: string | LLMContentPart[];
  records: Array<typeof attachments.$inferSelect>;
}> {
  if (ids.length === 0) {
    return { content: text, records: [] };
  }

  const records = await getAttachmentsByIds(ids);
  if (records.length === 0) {
    return { content: text, records: [] };
  }

  const parts: LLMContentPart[] = [{ type: "text", text }];
  for (const rec of records) {
    if (rec.mime !== "image/jpeg" && rec.mime !== "image/png") continue;
    const buffer = await readAttachmentBuffer(rec.path);
    parts.push({
      type: "image",
      mimeType: rec.mime,
      base64Data: buffer.toString("base64"),
    });
  }

  return {
    content: parts.length > 1 ? parts : text,
    records,
  };
}
