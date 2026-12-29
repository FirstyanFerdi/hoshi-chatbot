import { z } from "zod";

export const conversationModeSchema = z.enum([
  "umum",
  "research",
  "tutor",
  "coding",
]);

export type ConversationMode = z.infer<typeof conversationModeSchema>;

export const createConversationSchema = z.object({
  projectId: z.uuid({ error: "ID project tidak valid." }).nullable().optional(),
  title: z
    .string()
    .trim()
    .min(1, { error: "Judul tidak boleh kosong." })
    .max(120, { error: "Judul maksimal 120 karakter." })
    .optional(),
  providerId: z.uuid({ error: "ID provider tidak valid." }).nullable().optional(),
  model: z
    .string()
    .trim()
    .max(160, { error: "Nama model maksimal 160 karakter." })
    .nullable()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null)),
  mode: conversationModeSchema.default("umum"),
});

export const updateConversationSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, { error: "Judul tidak boleh kosong." })
      .max(120, { error: "Judul maksimal 120 karakter." })
      .optional(),
    projectId: z.uuid({ error: "ID project tidak valid." }).nullable().optional(),
    providerId: z.uuid({ error: "ID provider tidak valid." }).nullable().optional(),
    model: z
      .string()
      .trim()
      .max(160, { error: "Nama model maksimal 160 karakter." })
      .nullable()
      .optional()
      .transform((value) => {
        if (value === undefined) return undefined;
        return value && value.length > 0 ? value : null;
      }),
    mode: conversationModeSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    error: "Tidak ada perubahan yang dikirim.",
  });

export const chatRequestSchema = z
  .object({
    conversationId: z.uuid({ error: "ID percakapan tidak valid." }).optional(),
    projectId: z.uuid({ error: "ID project tidak valid." }).nullable().optional(),
    content: z
      .string()
      .trim()
      .max(32_000, { error: "Pesan terlalu panjang (maksimal 32.000 karakter)." })
      .optional(),
    providerId: z.uuid({ error: "Pilih provider terlebih dahulu." }),
    model: z
      .string({ error: "Pilih atau ketik nama model terlebih dahulu." })
      .trim()
      .min(1, { error: "Nama model tidak boleh kosong." })
      .max(160, { error: "Nama model maksimal 160 karakter." }),
    mode: conversationModeSchema.default("umum"),
    attachmentIds: z.array(z.uuid({ error: "ID lampiran tidak valid." })).default([]),
    timezone: z.string().trim().max(80).optional(),
    editMessageId: z.uuid({ error: "ID pesan edit tidak valid." }).optional(),
    regenerateMessageId: z
      .uuid({ error: "ID pesan ulangi tidak valid." })
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.editMessageId && data.regenerateMessageId) {
      ctx.addIssue({
        code: "custom",
        message: "Tidak dapat menggabungkan edit dan ulangi secara bersamaan.",
      });
    }
    if (!data.regenerateMessageId && (!data.content || data.content.length === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["content"],
        message: "Pesan tidak boleh kosong.",
      });
    }
    if ((data.editMessageId || data.regenerateMessageId) && !data.conversationId) {
      ctx.addIssue({
        code: "custom",
        path: ["conversationId"],
        message: "ID percakapan wajib diisi untuk edit atau ulangi pesan.",
      });
    }
  });

export const compareTargetSchema = z.object({
  providerId: z.uuid({ error: "Pilih provider untuk kedua slot." }),
  model: z
    .string({ error: "Nama model wajib diisi." })
    .trim()
    .min(1, { error: "Nama model tidak boleh kosong." })
    .max(160, { error: "Nama model maksimal 160 karakter." }),
});

export const compareChatRequestSchema = z.object({
  conversationId: z.uuid({ error: "ID percakapan tidak valid." }).optional(),
  projectId: z.uuid({ error: "ID project tidak valid." }).nullable().optional(),
  content: z
    .string({ error: "Pesan tidak boleh kosong." })
    .trim()
    .min(1, { error: "Pesan tidak boleh kosong." })
    .max(32_000, { error: "Pesan terlalu panjang (maksimal 32.000 karakter)." }),
  mode: conversationModeSchema.default("umum"),
  attachmentIds: z.array(z.uuid({ error: "ID lampiran tidak valid." })).default([]),
  timezone: z.string().trim().max(80).optional(),
  slotA: compareTargetSchema,
  slotB: compareTargetSchema,
});

export type CreateConversationInput = z.infer<typeof createConversationSchema>;
export type UpdateConversationInput = z.infer<typeof updateConversationSchema>;
export type ChatRequestInput = z.infer<typeof chatRequestSchema>;
export type CompareChatRequestInput = z.infer<typeof compareChatRequestSchema>;
