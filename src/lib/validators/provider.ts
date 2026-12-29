import { z } from "zod";
import { normalizeBaseUrl } from "@/lib/url-guard";

export const providerTypeSchema = z.enum([
  "openai_compatible",
  "anthropic",
  "gemini",
]);

export type ProviderType = z.infer<typeof providerTypeSchema>;

export const uuidParamSchema = z.uuid({ error: "ID tidak valid." });

const baseUrlFieldSchema = z
  .string({ error: "Base URL wajib diisi." })
  .trim()
  .min(1, { error: "Base URL wajib diisi." })
  .max(500, { error: "Base URL terlalu panjang." })
  .superRefine((value, ctx) => {
    try {
      normalizeBaseUrl(value);
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        message:
          error instanceof Error
            ? error.message
            : "Base URL tidak valid.",
      });
    }
  })
  .transform((value) => normalizeBaseUrl(value));

export const createProviderSchema = z.object({
  name: z
    .string({ error: "Nama provider wajib diisi." })
    .trim()
    .min(1, { error: "Nama provider wajib diisi." })
    .max(80, { error: "Nama provider maksimal 80 karakter." }),
  type: providerTypeSchema,
  baseUrl: baseUrlFieldSchema,
  apiKey: z.string().trim().max(512, { error: "API key terlalu panjang." }).optional(),
  defaultModel: z
    .string()
    .trim()
    .max(160, { error: "Nama model maksimal 160 karakter." })
    .nullable()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null)),
  supportsTools: z.boolean().default(true),
  supportsVision: z.boolean().default(false),
});

export const updateProviderSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, { error: "Nama provider wajib diisi." })
      .max(80, { error: "Nama provider maksimal 80 karakter." })
      .optional(),
    type: providerTypeSchema.optional(),
    baseUrl: baseUrlFieldSchema.optional(),
    apiKey: z
      .string()
      .trim()
      .max(512, { error: "API key terlalu panjang." })
      .optional(),
    clearApiKey: z.boolean().optional(),
    defaultModel: z
      .string()
      .trim()
      .max(160, { error: "Nama model maksimal 160 karakter." })
      .nullable()
      .optional()
      .transform((value) => {
        if (value === undefined) return undefined;
        return value && value.length > 0 ? value : null;
      }),
    supportsTools: z.boolean().optional(),
    supportsVision: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    error: "Tidak ada perubahan yang dikirim.",
  });

export const testDraftProviderSchema = z.object({
  providerId: z.uuid({ error: "ID provider tidak valid." }).optional(),
  type: providerTypeSchema,
  baseUrl: baseUrlFieldSchema,
  apiKey: z.string().trim().max(512, { error: "API key terlalu panjang." }).optional(),
  clearApiKey: z.boolean().optional(),
});

export type CreateProviderInput = z.infer<typeof createProviderSchema>;
export type UpdateProviderInput = z.infer<typeof updateProviderSchema>;
export type TestDraftProviderInput = z.infer<typeof testDraftProviderSchema>;
