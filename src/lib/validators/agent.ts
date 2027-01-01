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
  randomSeed: z
    .number()
    .int({ error: "Seed harus bilangan bulat." })
    .min(0, { error: "Seed minimal 0." })
    .max(999_999, { error: "Seed maksimal 999.999." })
    .default(42),
  requirePlanApproval: z.boolean().default(false),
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
    userGuidance: z.string().trim().max(1000).optional(),
  })
  .optional();

export const planStepEditSchema = z.object({
  operation: z.union([z.literal(1), z.literal(2)]),
  stepNumber: z.number().int().min(1).max(20),
  enabled: z.boolean().optional(),
  notes: z.string().trim().max(600).optional(),
});

export const updateAgentPlanSchema = z.object({
  randomSeed: z.number().int().min(0).max(999_999).optional(),
  steps: z.array(planStepEditSchema).min(1).max(40),
});

export const createQaMessageSchema = z.object({
  question: z
    .string({ error: "Pertanyaan wajib diisi." })
    .trim()
    .min(3, { error: "Pertanyaan minimal 3 karakter." })
    .max(1000, { error: "Pertanyaan maksimal 1.000 karakter." }),
});

export const rerunExperimentSchema = z
  .object({
    randomSeed: z.number().int().min(0).max(999_999).optional(),
    maxSteps: z.number().int().min(5).max(100).optional(),
    providerId: z.uuid({ error: "ID provider tidak valid." }).optional(),
    model: z.string().trim().min(1).max(160).optional(),
    paramsNote: z.string().trim().max(500).optional(),
    requirePlanApproval: z.boolean().default(false),
  })
  .optional();

export const exportReportSchema = z.object({
  format: z.enum(["pdf", "docx"]),
});

export const createComparisonSchema = z.object({
  sourceProjectId: z.uuid({ error: "Pilih project sumber dataset yang valid." }),
  datasetFilename: z
    .string({ error: "Pilih file dataset." })
    .trim()
    .min(1, { error: "Nama file dataset wajib dipilih." })
    .max(200),
  label: z
    .string({ error: "Label perbandingan wajib diisi." })
    .trim()
    .min(3, { error: "Label minimal 3 karakter." })
    .max(120),
  goal: z
    .string({ error: "Tujuan analisis wajib diisi." })
    .trim()
    .min(10, { error: "Tujuan minimal 10 karakter." })
    .max(4000),
  randomSeed: z.number().int().min(0).max(999_999).default(42),
  maxSteps: z.number().int().min(5).max(100).default(40),
  providerAId: z.uuid({ error: "Pilih provider A yang valid." }),
  modelA: z.string().trim().min(1, { error: "Model A wajib diisi." }).max(160),
  providerBId: z.uuid({ error: "Pilih provider B yang valid." }),
  modelB: z.string().trim().min(1, { error: "Model B wajib diisi." }).max(160),
  skipOptionalSteps: z.array(z.enum(["1.6", "2.5"])).default([]),
});

export type CreateAgentRunInput = z.infer<typeof createAgentRunSchema>;
export type ApproveAgentActionInput = z.infer<typeof approveAgentActionSchema>;
export type UpdateAgentPlanInput = z.infer<typeof updateAgentPlanSchema>;
export type CreateQaMessageInput = z.infer<typeof createQaMessageSchema>;
export type RerunExperimentInput = z.infer<typeof rerunExperimentSchema>;
export type ExportReportInput = z.infer<typeof exportReportSchema>;
export type CreateComparisonInput = z.infer<typeof createComparisonSchema>;
