import { asc, eq } from "drizzle-orm";
import { decryptSecret, encryptSecret, getSecretLast4 } from "@/lib/crypto";
import type {
  CreateProviderInput,
  ProviderType,
  TestDraftProviderInput,
  UpdateProviderInput,
} from "@/lib/validators/provider";
import { getDb } from "@/server/db/client";
import { providers } from "@/server/db/schema";
import { getLLMAdapter } from "@/server/llm/registry";
import type { LLMProviderConfig, LLMTestResult } from "@/server/llm/types";

export interface ProviderPublic {
  id: string;
  name: string;
  type: ProviderType;
  baseUrl: string;
  hasKey: boolean;
  keyLast4: string | null;
  defaultModel: string | null;
  supportsTools: boolean;
  supportsVision: boolean;
  createdAt: string;
  updatedAt: string;
}

const publicColumns = {
  id: providers.id,
  name: providers.name,
  type: providers.type,
  baseUrl: providers.baseUrl,
  apiKeyEncrypted: providers.apiKeyEncrypted,
  apiKeyLast4: providers.apiKeyLast4,
  defaultModel: providers.defaultModel,
  supportsTools: providers.supportsTools,
  supportsVision: providers.supportsVision,
  createdAt: providers.createdAt,
  updatedAt: providers.updatedAt,
};

type ProviderRow = {
  id: string;
  name: string;
  type: ProviderType;
  baseUrl: string;
  apiKeyEncrypted: string | null;
  apiKeyLast4: string | null;
  defaultModel: string | null;
  supportsTools: boolean;
  supportsVision: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function toPublic(row: ProviderRow): ProviderPublic {
  const hasKey = Boolean(row.apiKeyEncrypted);
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    baseUrl: row.baseUrl,
    hasKey,
    keyLast4: hasKey ? row.apiKeyLast4 : null,
    defaultModel: row.defaultModel,
    supportsTools: row.supportsTools,
    supportsVision: row.supportsVision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toRuntimeConfig(row: ProviderRow): LLMProviderConfig {
  const apiKey = row.apiKeyEncrypted ? decryptSecret(row.apiKeyEncrypted) : null;
  return {
    id: row.id,
    type: row.type,
    baseUrl: row.baseUrl,
    apiKey,
    defaultModel: row.defaultModel,
    supportsTools: row.supportsTools,
    supportsVision: row.supportsVision,
  };
}

export async function listProviders(): Promise<ProviderPublic[]> {
  const db = getDb();
  const rows = await db
    .select(publicColumns)
    .from(providers)
    .orderBy(asc(providers.createdAt));
  return rows.map(toPublic);
}

export async function getProviderById(id: string): Promise<ProviderPublic | null> {
  const db = getDb();
  const rows = await db
    .select(publicColumns)
    .from(providers)
    .where(eq(providers.id, id))
    .limit(1);
  const row = rows[0];
  return row ? toPublic(row) : null;
}

export async function getProviderRuntimeConfig(
  id: string,
): Promise<LLMProviderConfig | null> {
  const db = getDb();
  const rows = await db
    .select(publicColumns)
    .from(providers)
    .where(eq(providers.id, id))
    .limit(1);
  const row = rows[0];
  return row ? toRuntimeConfig(row) : null;
}

export async function createProvider(
  input: CreateProviderInput,
): Promise<ProviderPublic> {
  const db = getDb();
  const cleanKey = input.apiKey && input.apiKey.length > 0 ? input.apiKey : null;
  const apiKeyEncrypted = cleanKey ? encryptSecret(cleanKey) : null;
  const apiKeyLast4 = cleanKey ? getSecretLast4(cleanKey) : null;

  const [created] = await db
    .insert(providers)
    .values({
      name: input.name,
      type: input.type,
      baseUrl: input.baseUrl,
      apiKeyEncrypted,
      apiKeyLast4,
      defaultModel: input.defaultModel,
      supportsTools: input.supportsTools,
      supportsVision: input.supportsVision,
    })
    .returning(publicColumns);

  if (!created) {
    throw new Error("Gagal menyimpan provider baru.");
  }

  return toPublic(created);
}

export async function updateProvider(
  id: string,
  input: UpdateProviderInput,
): Promise<ProviderPublic | null> {
  const db = getDb();
  const patch: Partial<typeof providers.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) patch.name = input.name;
  if (input.type !== undefined) patch.type = input.type;
  if (input.baseUrl !== undefined) patch.baseUrl = input.baseUrl;
  if (input.defaultModel !== undefined) patch.defaultModel = input.defaultModel;
  if (input.supportsTools !== undefined) patch.supportsTools = input.supportsTools;
  if (input.supportsVision !== undefined) patch.supportsVision = input.supportsVision;

  if (input.apiKey && input.apiKey.length > 0) {
    patch.apiKeyEncrypted = encryptSecret(input.apiKey);
    patch.apiKeyLast4 = getSecretLast4(input.apiKey);
  } else if (input.clearApiKey === true) {
    patch.apiKeyEncrypted = null;
    patch.apiKeyLast4 = null;
  }

  const [updated] = await db
    .update(providers)
    .set(patch)
    .where(eq(providers.id, id))
    .returning(publicColumns);

  return updated ? toPublic(updated) : null;
}

export async function deleteProvider(id: string): Promise<boolean> {
  const db = getDb();
  const deleted = await db
    .delete(providers)
    .where(eq(providers.id, id))
    .returning({ id: providers.id });
  return deleted.length > 0;
}

export async function testSavedProvider(
  id: string,
  signal?: AbortSignal,
): Promise<LLMTestResult | null> {
  const cfg = await getProviderRuntimeConfig(id);
  if (!cfg) return null;
  const adapter = getLLMAdapter(cfg.type);
  return adapter.test(cfg, signal);
}

export async function testDraftProvider(
  input: TestDraftProviderInput,
  signal?: AbortSignal,
): Promise<LLMTestResult> {
  let apiKey: string | null =
    input.apiKey && input.apiKey.length > 0 ? input.apiKey : null;

  if (!apiKey && !input.clearApiKey && input.providerId) {
    const existing = await getProviderRuntimeConfig(input.providerId);
    if (existing) {
      apiKey = existing.apiKey ?? null;
    }
  }

  const adapter = getLLMAdapter(input.type);
  return adapter.test(
    {
      type: input.type,
      baseUrl: input.baseUrl,
      apiKey,
    },
    signal,
  );
}

export async function listProviderModels(
  id: string,
  signal?: AbortSignal,
): Promise<string[] | null> {
  const cfg = await getProviderRuntimeConfig(id);
  if (!cfg) return null;
  const adapter = getLLMAdapter(cfg.type);
  return adapter.listModels(cfg, signal);
}
