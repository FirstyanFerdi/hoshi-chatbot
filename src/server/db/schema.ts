import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
  vector,
} from "drizzle-orm/pg-core";

export interface MessageSource {
  index: number;
  documentId: string;
  filename: string;
  page?: number | null;
  chunkId: string;
  snippet: string;
  score: number;
}

export const providerTypeEnum = pgEnum("provider_type", [
  "openai_compatible",
  "anthropic",
  "gemini",
]);

export const projectStatusEnum = pgEnum("project_status", [
  "active",
  "in_progress",
  "completed",
  "archived",
]);

export const conversationModeEnum = pgEnum("conversation_mode", [
  "umum",
  "research",
  "tutor",
  "coding",
]);

export const messageRoleEnum = pgEnum("message_role", [
  "user",
  "assistant",
  "system",
  "tool",
]);

export const messageStatusEnum = pgEnum("message_status", [
  "streaming",
  "completed",
  "stopped",
  "error",
]);

export const compareSlotEnum = pgEnum("compare_slot", ["a", "b"]);

export const documentStatusEnum = pgEnum("document_status", [
  "processing",
  "ready",
  "failed",
]);

export const traceKindEnum = pgEnum("trace_kind", [
  "tool_call",
  "tool_result",
  "retrieval",
  "reasoning",
  "status",
  "error",
]);

export const providers = pgTable("providers", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  type: providerTypeEnum("type").notNull(),
  baseUrl: text("base_url").notNull(),
  apiKeyEncrypted: text("api_key_encrypted"),
  apiKeyLast4: varchar("api_key_last4", { length: 4 }),
  defaultModel: text("default_model"),
  supportsTools: boolean("supports_tools").notNull().default(true),
  supportsVision: boolean("supports_vision").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const projects = pgTable("projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  status: projectStatusEnum("status").notNull().default("in_progress"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull().default("Percakapan Baru"),
    providerId: uuid("provider_id").references(() => providers.id, {
      onDelete: "set null",
    }),
    model: text("model"),
    mode: conversationModeEnum("mode").notNull().default("umum"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("conversations_project_idx").on(table.projectId),
    index("conversations_updated_idx").on(table.updatedAt),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: messageRoleEnum("role").notNull(),
    content: text("content").notNull().default(""),
    status: messageStatusEnum("status").notNull().default("completed"),
    providerId: uuid("provider_id").references(() => providers.id, {
      onDelete: "set null",
    }),
    model: text("model"),
    compareGroupId: uuid("compare_group_id"),
    compareSlot: compareSlotEnum("compare_slot"),
    sources: jsonb("sources").$type<MessageSource[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("messages_conversation_created_idx").on(table.conversationId, table.createdAt),
    index("messages_compare_group_idx").on(table.compareGroupId),
    // Gunakan konfigurasi 'simple' karena PostgreSQL tidak memiliki stemmer Bahasa Indonesia bawaan.
    index("messages_content_fts_idx").using(
      "gin",
      sql`to_tsvector('simple', ${table.content})`,
    ),
  ],
);

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // Nullable agar unggahan bisa dibuat terlebih dahulu via /api/attachments lalu ditautkan saat pesan dikirim.
    messageId: uuid("message_id").references(() => messages.id, {
      onDelete: "cascade",
    }),
    filename: text("filename").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    path: text("path").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("attachments_message_idx").on(table.messageId)],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "cascade",
    }),
    filename: text("filename").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    pageCount: integer("page_count"),
    status: documentStatusEnum("status").notNull().default("processing"),
    error: text("error"),
    path: text("path").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("documents_project_idx").on(table.projectId),
    index("documents_conversation_idx").on(table.conversationId),
  ],
);

export const chunks = pgTable(
  "chunks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    page: integer("page"),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: 384 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("chunks_document_ordinal_idx").on(table.documentId, table.ordinal),
    index("chunks_embedding_hnsw_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops"),
    ),
  ],
);

export const traces = pgTable(
  "traces",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    step: integer("step").notNull(),
    kind: traceKindEnum("kind").notNull(),
    name: text("name").notNull(),
    input: jsonb("input").$type<Record<string, unknown> | null>(),
    output: jsonb("output").$type<Record<string, unknown> | null>(),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("traces_message_step_idx").on(table.messageId, table.step)],
);

export const usageLogs = pgTable(
  "usage_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    messageId: uuid("message_id").references(() => messages.id, {
      onDelete: "cascade",
    }),
    providerId: uuid("provider_id").references(() => providers.id, {
      onDelete: "set null",
    }),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    latencyMs: integer("latency_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("usage_logs_created_idx").on(table.createdAt),
    index("usage_logs_model_idx").on(table.model),
    index("usage_logs_message_idx").on(table.messageId),
  ],
);

export const skills = pgTable("skills", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description").notNull().default(""),
  instructions: text("instructions").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  builtIn: boolean("built_in").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const projectSkills = pgTable(
  "project_skills",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.skillId] })],
);

export const settings = pgTable("settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  key: text("key").notNull().unique(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
