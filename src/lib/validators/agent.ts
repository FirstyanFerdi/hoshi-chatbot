import { z } from "zod";

export const createAgentRunSchema = z.object({
  projectId: z.uuid({ error: "Pilih project yang valid." }),
  providerId: z.uuid({ error: "Pilih provider LLM yang valid." }),
  model: z
    .string({ error: "Nama model wajib diisi." })
    .trim()
    .min(1, { error: "Nama model tidak boleh kosong." })
    .max(160, { error: "Nama model maksimal 160 karakter." }),
  goal: z
    .string({ error: "Tujuan analisis wajib diisi." })
    .trim()
    .min(10, { error: "Tujuan analisis minimal 10 karakter." })
    .max(4000, { error: "Tujuan analisis maksimal 4.000 karakter." }),
  maxSteps: z
    .number()
    .int({ error: "Batas langkah harus bilangan bulat." })
    .min(5, { error: "Batas langkah minimal 5." })
    .max(100, { error: "Batas langkah maksimal 100." })
    .default(30),
  autoStart: z.boolean().default(true),
});

export const approveAgentActionSchema = z.object({
  approvalId: z.uuid({ error: "ID persetujuan tidak valid." }),
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().max(500).optional(),
});

export const resumeAgentRunSchema = z
  .object({
    maxSteps: z.number().int().min(5).max(100).optional(),
  })
  .optional();

export type CreateAgentRunInput = z.infer<typeof createAgentRunSchema>;
export type ApproveAgentActionInput = z.infer<typeof approveAgentActionSchema>;
