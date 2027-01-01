import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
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

// --- Track B: Data Agent Harness (skema aditif; tidak mengubah tabel lama) ---

export const harnessRunStatusEnum = pgEnum("harness_run_status", [
  "running",
  "waiting_approval",
  "paused",
  "completed",
  "failed",
  "stopped",
]);

export const harnessStepStatusEnum = pgEnum("harness_step_status", [
  "pending",
  "running",
  "waiting_approval",
  "passed",
  "failed",
  "skipped",
]);

export const harnessEventKindEnum = pgEnum("harness_event_kind", [
  "status",
  "thought",
  "tool_call",
  "tool_result",
  "python_run",
  "approval_request",
  "approval_decision",
  "gate_check",
  "error",
  "usage",
]);

export const harnessApprovalStatusEnum = pgEnum("harness_approval_status", [
  "pending",
  "approved",
  "rejected",
]);

export const modelProblemTypeEnum = pgEnum("model_problem_type", [
  "classification",
  "regression",
]);

export const harnessComparisons = pgTable(
  "harness_comparisons",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    label: text("label").notNull(),
    datasetFilename: text("dataset_filename").notNull(),
    datasetSha256: text("dataset_sha256").notNull(),
    goal: text("goal").notNull(),
    approvedPlanJson: jsonb("approved_plan_json").$type<Record<string, unknown> | null>(),
    randomSeed: integer("random_seed").notNull().default(42),
    maxSteps: integer("max_steps").notNull().default(40),
    projectAId: uuid("project_a_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    projectBId: uuid("project_b_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    runAId: uuid("run_a_id"),
    runBId: uuid("run_b_id"),
    providerAId: uuid("provider_a_id").references(() => providers.id, {
      onDelete: "set null",
    }),
    providerBId: uuid("provider_b_id").references(() => providers.id, {
      onDelete: "set null",
    }),
    modelA: text("model_a").notNull(),
    modelB: text("model_b").notNull(),
    status: text("status").notNull().default("running"),
    summaryJson: jsonb("summary_json").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("harness_comparisons_created_idx").on(table.createdAt),
    index("harness_comparisons_status_idx").on(table.status),
  ],
);

export const harnessRuns = pgTable(
  "harness_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    providerId: uuid("provider_id").references(() => providers.id, {
      onDelete: "set null",
    }),
    model: text("model").notNull(),
    goal: text("goal").notNull(),
    status: harnessRunStatusEnum("status").notNull().default("paused"),
    currentOperation: integer("current_operation").notNull().default(1),
    currentStep: integer("current_step").notNull().default(1),
    maxSteps: integer("max_steps").notNull().default(30),
    stepsUsed: integer("steps_used").notNull().default(0),
    randomSeed: integer("random_seed").notNull().default(42),
    planStatus: text("plan_status").notNull().default("approved"),
    planJson: jsonb("plan_json").$type<Record<string, unknown> | null>(),
    leakageAuditJson: jsonb("leakage_audit_json").$type<Record<string, unknown> | null>(),
    explainabilityJson: jsonb("explainability_json").$type<Record<string, unknown> | null>(),
    dataHealthJson: jsonb("data_health_json").$type<Record<string, unknown> | null>(),
    comparisonId: uuid("comparison_id").references(() => harnessComparisons.id, {
      onDelete: "set null",
    }),
    testEvaluatedOnce: boolean("test_evaluated_once").notNull().default(false),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    error: text("error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("harness_runs_project_idx").on(table.projectId),
    index("harness_runs_status_idx").on(table.status),
    index("harness_runs_created_idx").on(table.createdAt),
  ],
);

export const harnessSteps = pgTable(
  "harness_steps",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => harnessRuns.id, { onDelete: "cascade" }),
    operation: integer("operation").notNull(),
    stepNumber: integer("step_number").notNull(),
    stepKey: text("step_key").notNull(),
    title: text("title").notNull(),
    status: harnessStepStatusEnum("status").notNull().default("pending"),
    retryCount: integer("retry_count").notNull().default(0),
    expectedOutputs: jsonb("expected_outputs").$type<string[]>().notNull().default([]),
    verifiedOutputs: jsonb("verified_outputs").$type<string[]>().notNull().default([]),
    summary: text("summary"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("harness_steps_run_op_step_idx").on(
      table.runId,
      table.operation,
      table.stepNumber,
    ),
  ],
);

export const harnessEvents = pgTable(
  "harness_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => harnessRuns.id, { onDelete: "cascade" }),
    stepId: uuid("step_id").references(() => harnessSteps.id, {
      onDelete: "set null",
    }),
    seq: integer("seq").notNull(),
    kind: harnessEventKindEnum("kind").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("harness_events_run_seq_idx").on(table.runId, table.seq)],
);

export const harnessApprovals = pgTable(
  "harness_approvals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => harnessRuns.id, { onDelete: "cascade" }),
    stepId: uuid("step_id").references(() => harnessSteps.id, {
      onDelete: "set null",
    }),
    toolName: text("tool_name").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: harnessApprovalStatusEnum("status").notNull().default("pending"),
    decisionNote: text("decision_note"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("harness_approvals_run_status_idx").on(table.runId, table.status),
  ],
);

export const deployedModels = pgTable(
  "deployed_models",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => harnessRuns.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    problemType: modelProblemTypeEnum("problem_type").notNull(),
    targetColumn: text("target_column").notNull(),
    algorithm: text("algorithm").notNull(),
    primaryMetricName: text("primary_metric_name").notNull(),
    validationMetrics: jsonb("validation_metrics")
      .$type<Record<string, number | string>>()
      .notNull()
      .default({}),
    testMetrics: jsonb("test_metrics")
      .$type<Record<string, number | string>>()
      .notNull()
      .default({}),
    featureSchema: jsonb("feature_schema")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    artifactPath: text("artifact_path").notNull(),
    datasetSource: text("dataset_source"),
    datasetLicense: text("dataset_license"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("deployed_models_project_idx").on(table.projectId),
    index("deployed_models_run_idx").on(table.runId),
  ],
);

// --- Track C Fase B: Data Health, Eksperimen, dan Tanya Data ---

export const harnessExperiments = pgTable(
  "harness_experiments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => harnessRuns.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    datasetFilename: text("dataset_filename").notNull(),
    datasetSha256: text("dataset_sha256").notNull(),
    problemType: text("problem_type").notNull(),
    targetColumn: text("target_column").notNull().default("target"),
    modelName: text("model_name").notNull(),
    algorithm: text("algorithm").notNull(),
    isBaseline: boolean("is_baseline").notNull().default(false),
    isSelected: boolean("is_selected").notNull().default(false),
    params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
    randomSeed: integer("random_seed").notNull().default(42),
    primaryMetricName: text("primary_metric_name").notNull(),
    validationMetrics: jsonb("validation_metrics")
      .$type<Record<string, number | string>>()
      .notNull()
      .default({}),
    trainMetrics: jsonb("train_metrics")
      .$type<Record<string, number | string>>()
      .notNull()
      .default({}),
    testMetrics: jsonb("test_metrics").$type<Record<string, number | string> | null>(),
    overfittingGap: doublePrecision("overfitting_gap"),
    trainDurationMs: integer("train_duration_ms"),
    modelArtifactPath: text("model_artifact_path"),
    parentExperimentId: uuid("parent_experiment_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("harness_experiments_project_idx").on(table.projectId),
    index("harness_experiments_run_idx").on(table.runId),
    index("harness_experiments_sha_idx").on(table.datasetSha256),
    index("harness_experiments_algo_idx").on(table.algorithm),
  ],
);

export const harnessQaMessages = pgTable(
  "harness_qa_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => harnessRuns.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    answerText: text("answer_text").notNull(),
    code: text("code").notNull().default(""),
    stdout: text("stdout").notNull().default(""),
    tableJson: jsonb("table_json").$type<Array<Record<string, unknown>> | null>(),
    chartPaths: jsonb("chart_paths").$type<string[]>().notNull().default([]),
    exitCode: integer("exit_code").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("harness_qa_messages_run_created_idx").on(table.runId, table.createdAt),
  ],
);
