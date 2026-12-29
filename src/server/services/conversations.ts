import { asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type {
  ConversationMode,
  CreateConversationInput,
  UpdateConversationInput,
} from "@/lib/validators/chat";
import { getDb } from "@/server/db/client";
import {
  attachments,
  conversations,
  documents,
  messages,
  traces,
  usageLogs,
  type MessageSource,
} from "@/server/db/schema";
import { removeUploadedFile } from "@/server/rag/storage";
import type { AttachmentDTO } from "./attachments";
import type { AgentTraceEntry } from "@/server/agent/loop";

export interface TraceDTO {
  id: string;
  messageId: string;
  step: number;
  kind: "tool_call" | "tool_result" | "retrieval" | "reasoning" | "status" | "error";
  name: string;
  input: Record<string, unknown> | null;
  output: Record<string, unknown> | null;
  durationMs: number | null;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  projectId: string | null;
  title: string;
  providerId: string | null;
  model: string | null;
  mode: ConversationMode;
  createdAt: string;
  updatedAt: string;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  status: "streaming" | "completed" | "stopped" | "error";
  providerId: string | null;
  model: string | null;
  compareGroupId: string | null;
  compareSlot: "a" | "b" | null;
  sources: MessageSource[] | null;
  attachments?: AttachmentDTO[];
  traces?: TraceDTO[];
  inputTokens?: number;
  outputTokens?: number;
  latencyMs?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: MessageDTO[];
}

function toConversationSummary(row: typeof conversations.$inferSelect): ConversationSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    providerId: row.providerId,
    model: row.model,
    mode: row.mode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMessageDTO(
  row: typeof messages.$inferSelect,
  usage?: { inputTokens: number; outputTokens: number; latencyMs: number },
  msgTraces?: TraceDTO[],
  msgAttachments?: AttachmentDTO[],
): MessageDTO {
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role,
    content: row.content,
    status: row.status,
    providerId: row.providerId,
    model: row.model,
    compareGroupId: row.compareGroupId,
    compareSlot: row.compareSlot,
    sources: row.sources,
    attachments: msgAttachments ?? [],
    traces: msgTraces ?? [],
    inputTokens: usage?.inputTokens,
    outputTokens: usage?.outputTokens,
    latencyMs: usage?.latencyMs,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listConversations(query?: string): Promise<ConversationSummary[]> {
  const db = getDb();
  const trimmed = query?.trim();

  if (!trimmed) {
    const rows = await db
      .select()
      .from(conversations)
      .orderBy(desc(conversations.updatedAt));
    return rows.map(toConversationSummary);
  }

  const pattern = `%${trimmed}%`;
  const rows = await db
    .select()
    .from(conversations)
    .where(
      or(
        ilike(conversations.title, pattern),
        sql`EXISTS (
          SELECT 1 FROM ${messages}
          WHERE ${messages.conversationId} = ${conversations.id}
            AND (
              to_tsvector('simple', ${messages.content}) @@ plainto_tsquery('simple', ${trimmed})
              OR ${messages.content} ILIKE ${pattern}
            )
        )`,
      ),
    )
    .orderBy(desc(conversations.updatedAt));

  return rows.map(toConversationSummary);
}

export async function getConversationById(
  id: string,
): Promise<ConversationSummary | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, id))
    .limit(1);
  return rows[0] ? toConversationSummary(rows[0]) : null;
}

export async function getConversationWithMessages(
  id: string,
): Promise<ConversationDetail | null> {
  const db = getDb();
  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, id))
    .limit(1);

  if (!conv) return null;

  const msgRows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt), asc(messages.id));

  const usageMap = new Map<
    string,
    { inputTokens: number; outputTokens: number; latencyMs: number }
  >();
  const traceMap = new Map<string, TraceDTO[]>();
  const attachmentMap = new Map<string, AttachmentDTO[]>();

  if (msgRows.length > 0) {
    const msgIds = msgRows.map((m) => m.id);
    const [usageRows, traceRows, attachmentRows] = await Promise.all([
      db
        .select({
          messageId: usageLogs.messageId,
          inputTokens: usageLogs.inputTokens,
          outputTokens: usageLogs.outputTokens,
          latencyMs: usageLogs.latencyMs,
        })
        .from(usageLogs)
        .where(inArray(usageLogs.messageId, msgIds)),
      db
        .select()
        .from(traces)
        .where(inArray(traces.messageId, msgIds))
        .orderBy(asc(traces.step), asc(traces.createdAt)),
      db
        .select()
        .from(attachments)
        .where(inArray(attachments.messageId, msgIds))
        .orderBy(asc(attachments.createdAt)),
    ]);

    for (const u of usageRows) {
      if (u.messageId) {
        usageMap.set(u.messageId, {
          inputTokens: u.inputTokens,
          outputTokens: u.outputTokens,
          latencyMs: u.latencyMs,
        });
      }
    }

    for (const t of traceRows) {
      const list = traceMap.get(t.messageId) ?? [];
      list.push({
        id: t.id,
        messageId: t.messageId,
        step: t.step,
        kind: t.kind,
        name: t.name,
        input: t.input,
        output: t.output,
        durationMs: t.durationMs,
        createdAt: t.createdAt.toISOString(),
      });
      traceMap.set(t.messageId, list);
    }

    for (const a of attachmentRows) {
      if (!a.messageId) continue;
      const list = attachmentMap.get(a.messageId) ?? [];
      list.push({
        id: a.id,
        messageId: a.messageId,
        filename: a.filename,
        mime: a.mime,
        size: a.size,
        url: `/api/attachments/${a.id}`,
        createdAt: a.createdAt.toISOString(),
      });
      attachmentMap.set(a.messageId, list);
    }
  }

  return {
    ...toConversationSummary(conv),
    messages: msgRows.map((m) =>
      toMessageDTO(
        m,
        usageMap.get(m.id),
        traceMap.get(m.id),
        attachmentMap.get(m.id),
      ),
    ),
  };
}

export async function createConversation(
  input: CreateConversationInput,
): Promise<ConversationSummary> {
  const db = getDb();
  const [created] = await db
    .insert(conversations)
    .values({
      projectId: input.projectId ?? null,
      title: input.title ?? "Percakapan Baru",
      providerId: input.providerId ?? null,
      model: input.model ?? null,
      mode: input.mode ?? "umum",
    })
    .returning();

  if (!created) {
    throw new Error("Gagal membuat percakapan baru.");
  }
  return toConversationSummary(created);
}

export async function updateConversation(
  id: string,
  input: Partial<UpdateConversationInput>,
): Promise<ConversationSummary | null> {
  const db = getDb();
  const patch: Partial<typeof conversations.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.title !== undefined) patch.title = input.title;
  if (input.projectId !== undefined) patch.projectId = input.projectId;
  if (input.providerId !== undefined) patch.providerId = input.providerId;
  if (input.model !== undefined) patch.model = input.model;
  if (input.mode !== undefined) patch.mode = input.mode;

  const [updated] = await db
    .update(conversations)
    .set(patch)
    .where(eq(conversations.id, id))
    .returning();

  return updated ? toConversationSummary(updated) : null;
}

export async function deleteConversation(id: string): Promise<boolean> {
  const db = getDb();
  const [convDocs, convMsgRows] = await Promise.all([
    db
      .select({ path: documents.path })
      .from(documents)
      .where(eq(documents.conversationId, id)),
    db
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.conversationId, id)),
  ]);

  const convAtts =
    convMsgRows.length > 0
      ? await db
          .select({ path: attachments.path })
          .from(attachments)
          .where(
            inArray(
              attachments.messageId,
              convMsgRows.map((m) => m.id),
            ),
          )
      : [];

  const deleted = await db
    .delete(conversations)
    .where(eq(conversations.id, id))
    .returning({ id: conversations.id });

  if (deleted.length === 0) return false;

  await Promise.allSettled([
    ...convDocs.map((d) => removeUploadedFile(d.path)),
    ...convAtts.map((a) => removeUploadedFile(a.path)),
  ]);
  return true;
}

export async function createMessage(params: {
  conversationId: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  status: "streaming" | "completed" | "stopped" | "error";
  providerId?: string | null;
  model?: string | null;
  compareGroupId?: string | null;
  compareSlot?: "a" | "b" | null;
}): Promise<typeof messages.$inferSelect> {
  const db = getDb();
  const [created] = await db
    .insert(messages)
    .values({
      conversationId: params.conversationId,
      role: params.role,
      content: params.content,
      status: params.status,
      providerId: params.providerId ?? null,
      model: params.model ?? null,
      compareGroupId: params.compareGroupId ?? null,
      compareSlot: params.compareSlot ?? null,
    })
    .returning();

  if (!created) {
    throw new Error("Gagal menyimpan pesan.");
  }

  await db
    .update(conversations)
    .set({ updatedAt: new Date() })
    .where(eq(conversations.id, params.conversationId));

  return created;
}

export async function updateMessage(
  id: string,
  patch: {
    content?: string;
    status?: "streaming" | "completed" | "stopped" | "error";
    sources?: MessageSource[] | null;
  },
): Promise<void> {
  const db = getDb();
  await db
    .update(messages)
    .set({
      ...(patch.content !== undefined ? { content: patch.content } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.sources !== undefined ? { sources: patch.sources } : {}),
      updatedAt: new Date(),
    })
    .where(eq(messages.id, id));
}

export async function saveMessageTraces(
  messageId: string,
  entries: AgentTraceEntry[],
): Promise<void> {
  if (entries.length === 0) return;
  const db = getDb();
  await db.insert(traces).values(
    entries.map((entry) => ({
      messageId,
      step: entry.step,
      kind: entry.kind,
      name: entry.name,
      input: entry.input,
      output: entry.output,
      durationMs: entry.durationMs,
    })),
  );
}

export async function getOrderedMessages(conversationId: string) {
  const db = getDb();
  return db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt), asc(messages.id));
}

export async function deleteMessagesFrom(
  conversationId: string,
  targetMessageId: string,
  inclusive: boolean,
): Promise<{
  removedCount: number;
  target: typeof messages.$inferSelect | null;
  remaining: Array<typeof messages.$inferSelect>;
}> {
  const ordered = await getOrderedMessages(conversationId);
  const index = ordered.findIndex((item) => item.id === targetMessageId);
  if (index === -1) {
    return { removedCount: 0, target: null, remaining: ordered };
  }

  const target = ordered[index] ?? null;
  const toDelete = ordered.slice(inclusive ? index : index + 1);
  if (toDelete.length > 0) {
    const db = getDb();
    const deleteIds = toDelete.map((item) => item.id);
    const attRows = await db
      .select({ path: attachments.path })
      .from(attachments)
      .where(inArray(attachments.messageId, deleteIds));

    await db.delete(messages).where(inArray(messages.id, deleteIds));
    await Promise.allSettled(attRows.map((a) => removeUploadedFile(a.path)));
  }

  const remaining = ordered.slice(0, inclusive ? index : index + 1);
  return { removedCount: toDelete.length, target, remaining };
}
