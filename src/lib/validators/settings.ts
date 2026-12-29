import { z } from "zod";

export const profileSettingsSchema = z.object({
  displayName: z
    .string({ error: "Nama tampilan wajib diisi." })
    .trim()
    .min(1, { error: "Nama tampilan tidak boleh kosong." })
    .max(80, { error: "Nama tampilan maksimal 80 karakter." }),
  systemPrompt: z
    .string({ error: "System prompt wajib diisi." })
    .trim()
    .min(5, { error: "System prompt minimal 5 karakter." })
    .max(6000, { error: "System prompt maksimal 6.000 karakter." }),
  temperature: z
    .number({ error: "Temperature harus berupa angka." })
    .finite()
    .min(0, { error: "Temperature minimal 0." })
    .max(2, { error: "Temperature maksimal 2." }),
  maxTokens: z
    .number({ error: "Batas token output harus berupa angka." })
    .int({ error: "Batas token output harus bilangan bulat." })
    .min(128, { error: "Batas token output minimal 128." })
    .max(16_384, { error: "Batas token output maksimal 16.384." }),
});

export const usageLimitsSchema = z.object({
  dailyTokenLimit: z
    .number({ error: "Batas harian harus berupa angka." })
    .int({ error: "Batas harian harus bilangan bulat." })
    .min(1_000, { error: "Batas harian minimal 1.000 token." })
    .max(100_000_000, { error: "Batas harian maksimal 100.000.000 token." }),
  monthlyTokenLimit: z
    .number({ error: "Batas bulanan harus berupa angka." })
    .int({ error: "Batas bulanan harus bilangan bulat." })
    .min(1_000, { error: "Batas bulanan minimal 1.000 token." })
    .max(1_000_000_000, { error: "Batas bulanan maksimal 1.000.000.000 token." }),
});

export const patchSettingsSchema = z
  .object({
    profile: profileSettingsSchema.partial().optional(),
    usageLimits: usageLimitsSchema.partial().optional(),
    tools: z.record(z.string(), z.boolean()).optional(),
  })
  .refine(
    (data) =>
      (data.profile && Object.keys(data.profile).length > 0) ||
      (data.usageLimits && Object.keys(data.usageLimits).length > 0) ||
      (data.tools && Object.keys(data.tools).length > 0),
    { error: "Tidak ada pengaturan yang diubah." },
  );

export type ProfileSettingsInput = z.infer<typeof profileSettingsSchema>;
export type UsageLimitsInput = z.infer<typeof usageLimitsSchema>;
export type PatchSettingsInput = z.infer<typeof patchSettingsSchema>;
