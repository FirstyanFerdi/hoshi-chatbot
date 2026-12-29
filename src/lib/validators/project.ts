import { z } from "zod";

export const projectStatusSchema = z.enum([
  "active",
  "in_progress",
  "completed",
  "archived",
]);

export type ProjectStatus = z.infer<typeof projectStatusSchema>;

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  active: "Aktif",
  in_progress: "In Progress",
  completed: "Selesai",
  archived: "Diarsipkan",
};

export const createProjectSchema = z.object({
  name: z
    .string({ error: "Nama project wajib diisi." })
    .trim()
    .min(1, { error: "Nama project wajib diisi." })
    .max(100, { error: "Nama project maksimal 100 karakter." }),
  description: z
    .string()
    .trim()
    .max(1000, { error: "Deskripsi maksimal 1000 karakter." })
    .default(""),
  status: projectStatusSchema.default("in_progress"),
  skillIds: z.array(z.uuid({ error: "ID skill tidak valid." })).optional(),
});

export const updateProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, { error: "Nama project tidak boleh kosong." })
      .max(100, { error: "Nama project maksimal 100 karakter." })
      .optional(),
    description: z
      .string()
      .trim()
      .max(1000, { error: "Deskripsi maksimal 1000 karakter." })
      .optional(),
    status: projectStatusSchema.optional(),
    skillIds: z.array(z.uuid({ error: "ID skill tidak valid." })).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    error: "Tidak ada perubahan yang dikirim.",
  });

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
