import { and, desc, eq, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { chunkExtractedPages } from "@/server/rag/chunking";
import { embedPassages } from "@/server/rag/embeddings";
import { extractDocumentPages } from "@/server/rag/extract";
import {
  detectDocumentType,
  DocumentValidationError,
  removeUploadedFile,
  sanitizeOriginalFilename,
  saveUploadedBuffer,
} from "@/server/rag/storage";

export interface DocumentDTO {
  id: string;
  projectId: string | null;
  conversationId: string | null;
  filename: string;
  mime: string;
  size: number;
  pageCount: number | null;
  chunkCount: number;
  status: "processing" | "ready" | "failed";
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

function toDocumentDTO(
  row: typeof documents.$inferSelect,
  chunkCount = 0,
): DocumentDTO {
  return {
    id: row.id,
    projectId: row.projectId,
    conversationId: row.conversationId,
    filename: row.filename,
    mime: row.mime,
    size: row.size,
    pageCount: row.pageCount,
    chunkCount,
    status: row.status,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listDocuments(filter?: {
  projectId?: string | null;
  conversationId?: string | null;
}): Promise<DocumentDTO[]> {
  const db = getDb();

  const whereClause =
    filter?.projectId && filter?.conversationId
      ? or(
          eq(documents.projectId, filter.projectId),
          eq(documents.conversationId, filter.conversationId),
        )
      : filter?.projectId
        ? eq(documents.projectId, filter.projectId)
        : filter?.conversationId
          ? eq(documents.conversationId, filter.conversationId)
          : undefined;

  const rows = whereClause
    ? await db
        .select({
          doc: documents,
          chunkCount: sql<string>`count(${chunks.id})`,
        })
        .from(documents)
        .leftJoin(chunks, eq(chunks.documentId, documents.id))
        .where(whereClause)
        .groupBy(documents.id)
        .orderBy(desc(documents.createdAt))
    : await db
        .select({
          doc: documents,
          chunkCount: sql<string>`count(${chunks.id})`,
        })
        .from(documents)
        .leftJoin(chunks, eq(chunks.documentId, documents.id))
        .groupBy(documents.id)
        .orderBy(desc(documents.createdAt));

  return rows.map((row) => toDocumentDTO(row.doc, Number(row.chunkCount)));
}

export async function getDocumentById(id: string): Promise<DocumentDTO | null> {
  const db = getDb();
  const [row] = await db
    .select({
      doc: documents,
      chunkCount: sql<string>`count(${chunks.id})`,
    })
    .from(documents)
    .leftJoin(chunks, eq(chunks.documentId, documents.id))
    .where(eq(documents.id, id))
    .groupBy(documents.id)
    .limit(1);

  return row ? toDocumentDTO(row.doc, Number(row.chunkCount)) : null;
}

export async function ingestDocument(params: {
  filename: string;
  buffer: Buffer;
  projectId?: string | null;
  conversationId?: string | null;
}): Promise<DocumentDTO> {
  const safeName = sanitizeOriginalFilename(params.filename);
  const { ext, mime } = detectDocumentType(safeName, params.buffer);
  const storedFilename = await saveUploadedBuffer(params.buffer, ext);

  const db = getDb();
  const [doc] = await db
    .insert(documents)
    .values({
      projectId: params.projectId ?? null,
      conversationId: params.conversationId ?? null,
      filename: safeName,
      mime,
      size: params.buffer.length,
      status: "processing",
      error: null,
      path: storedFilename,
    })
    .returning();

  if (!doc) {
    await removeUploadedFile(storedFilename);
    throw new Error("Gagal mencatat dokumen ke database.");
  }

  try {
    const pages = await extractDocumentPages(params.buffer, ext);
    const chunkItems = chunkExtractedPages(pages);
    if (chunkItems.length === 0) {
      throw new DocumentValidationError(
        "EMPTY_CHUNKS",
        "Tidak ada potongan teks valid yang dapat dibuat dari dokumen.",
        422,
      );
    }

    const embeddings = await embedPassages(chunkItems.map((c) => c.content));

    await db.transaction(async (tx) => {
      await tx.insert(chunks).values(
        chunkItems.map((chunk, idx) => ({
          documentId: doc.id,
          ordinal: chunk.ordinal,
          page: chunk.page,
          content: chunk.content,
          embedding: embeddings[idx]!,
        })),
      );

      await tx
        .update(documents)
        .set({
          pageCount: pages.length,
          status: "ready",
          error: null,
          updatedAt: new Date(),
        })
        .where(eq(documents.id, doc.id));
    });

    const updated = await getDocumentById(doc.id);
    if (!updated) throw new Error("Gagal memuat status dokumen.");
    return updated;
  } catch (error) {
    const message =
      error instanceof DocumentValidationError
        ? error.message
        : error instanceof Error
          ? `Gagal memproses dokumen: ${error.message.slice(0, 200)}`
          : "Gagal memproses dokumen.";

    await db
      .update(documents)
      .set({
        status: "failed",
        error: message,
        updatedAt: new Date(),
      })
      .where(and(eq(documents.id, doc.id)));

    const failedDoc = await getDocumentById(doc.id);
    if (failedDoc) {
      return failedDoc;
    }
    throw error;
  }
}

export async function deleteDocument(id: string): Promise<boolean> {
  const db = getDb();
  const [deleted] = await db
    .delete(documents)
    .where(eq(documents.id, id))
    .returning({ id: documents.id, path: documents.path });

  if (!deleted) {
    return false;
  }

  await removeUploadedFile(deleted.path);
  return true;
}
