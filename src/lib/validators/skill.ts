import { z } from "zod";

export const createSkillSchema = z.object({
  name: z
    .string({ error: "Nama skill wajib diisi." })
    .trim()
    .min(2, { error: "Nama skill minimal 2 karakter." })
    .max(80, { error: "Nama skill maksimal 80 karakter." }),
  description: z
    .string()
    .trim()
    .max(240, { error: "Deskripsi maksimal 240 karakter." })
    .default(""),
  instructions: z
    .string({ error: "Instruksi skill wajib diisi." })
    .trim()
    .min(5, { error: "Instruksi skill minimal 5 karakter." })
    .max(4000, { error: "Instruksi skill maksimal 4.000 karakter." }),
  enabled: z.boolean().default(true),
});

export const updateSkillSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, { error: "Nama skill minimal 2 karakter." })
      .max(80, { error: "Nama skill maksimal 80 karakter." })
      .optional(),
    description: z
      .string()
      .trim()
      .max(240, { error: "Deskripsi maksimal 240 karakter." })
      .optional(),
    instructions: z
      .string()
      .trim()
      .min(5, { error: "Instruksi skill minimal 5 karakter." })
      .max(4000, { error: "Instruksi skill maksimal 4.000 karakter." })
      .optional(),
    enabled: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    error: "Tidak ada perubahan skill yang dikirim.",
  });

export type CreateSkillInput = z.infer<typeof createSkillSchema>;
export type UpdateSkillInput = z.infer<typeof updateSkillSchema>;
