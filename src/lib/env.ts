import { z } from "zod";

const databaseUrlSchema = z
  .string({ error: "DATABASE_URL wajib diisi." })
  .min(1, { error: "DATABASE_URL wajib diisi." })
  .refine(
    (value) => value.startsWith("postgres://") || value.startsWith("postgresql://"),
    { error: "DATABASE_URL harus menggunakan protokol postgres:// atau postgresql://." },
  );

const encryptionKeySchema = z
  .string({ error: "APP_ENCRYPTION_KEY wajib diisi." })
  .regex(/^[0-9a-fA-F]{64}$/, {
    error:
      "APP_ENCRYPTION_KEY tidak valid. Harus berupa 64 karakter hex (32 byte) — hasilkan dengan `openssl rand -hex 32`.",
  });

const runtimeEnvSchema = z.object({
  DATABASE_URL: databaseUrlSchema,
  APP_ENCRYPTION_KEY: encryptionKeySchema,
  TAVILY_API_KEY: z.string().trim().optional(),
});

export type RuntimeEnv = z.infer<typeof runtimeEnvSchema>;

export function getDatabaseUrl(source: NodeJS.ProcessEnv = process.env): string {
  const parsed = databaseUrlSchema.safeParse(source.DATABASE_URL);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "DATABASE_URL tidak valid.");
  }
  return parsed.data;
}

export function getEncryptionKeyHex(source: NodeJS.ProcessEnv = process.env): string {
  const parsed = encryptionKeySchema.safeParse(source.APP_ENCRYPTION_KEY);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "APP_ENCRYPTION_KEY tidak valid.");
  }
  return parsed.data;
}

export function getEncryptionKeyBytes(source: NodeJS.ProcessEnv = process.env): Buffer {
  return Buffer.from(getEncryptionKeyHex(source), "hex");
}

export function getTavilyApiKey(source: NodeJS.ProcessEnv = process.env): string | undefined {
  const value = source.TAVILY_API_KEY?.trim();
  return value ? value : undefined;
}

export function validateRuntimeEnv(source: NodeJS.ProcessEnv = process.env): RuntimeEnv {
  const parsed = runtimeEnvSchema.safeParse({
    DATABASE_URL: source.DATABASE_URL,
    APP_ENCRYPTION_KEY: source.APP_ENCRYPTION_KEY,
    TAVILY_API_KEY: source.TAVILY_API_KEY,
  });

  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `- ${issue.path.join(".")}: ${issue.message}`).join("\n");
    throw new Error(`Konfigurasi environment tidak valid:\n${details}`);
  }

  return parsed.data;
}
