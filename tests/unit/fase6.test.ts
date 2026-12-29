import { describe, expect, it } from "vitest";
import { compareChatRequestSchema } from "@/lib/validators/chat";
import {
  patchSettingsSchema,
  profileSettingsSchema,
  usageLimitsSchema,
} from "@/lib/validators/settings";
import { createSkillSchema, updateSkillSchema } from "@/lib/validators/skill";
import { detectImageType, MAX_IMAGE_BYTES } from "@/server/services/attachments";
import { composeSystemPrompt } from "@/server/services/modes";

describe("Fase 6: mode & system prompt composition", () => {
  it("menggabungkan basePrompt, displayName, mode, projectSkills, dan ragAppendix", () => {
    const umum = composeSystemPrompt({
      basePrompt: "Asisten dasar.",
      displayName: "Budi",
      mode: "umum",
    });
    expect(umum).toContain("Asisten dasar.");
    expect(umum).toContain("Nama pengguna: Budi.");
    expect(umum).not.toContain("Mode aktif:");

    const research = composeSystemPrompt({
      basePrompt: "Asisten dasar.",
      mode: "research",
      projectSkills: [
        { name: "Sitasi IEEE", instructions: "Gunakan format [1]." },
      ],
      ragAppendix: "<dokumen_referensi>isi</dokumen_referensi>",
    });
    expect(research).toContain("Mode aktif: Research.");
    expect(research).toContain("Sitasi IEEE: Gunakan format [1].");
    expect(research).toContain("<dokumen_referensi>");

    expect(
      composeSystemPrompt({ basePrompt: "Base", mode: "tutor" }),
    ).toContain("Mode aktif: Tutor.");
    expect(
      composeSystemPrompt({ basePrompt: "Base", mode: "coding" }),
    ).toContain("Mode aktif: Coding.");
  });
});

describe("Fase 6: validasi gambar magic bytes", () => {
  it("menerima JPEG dan PNG valid", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(detectImageType(jpeg)).toEqual({ ext: "jpg", mime: "image/jpeg" });

    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]);
    expect(detectImageType(png)).toEqual({ ext: "png", mime: "image/png" });
  });

  it("menolak file kosong, SVG/HTML palsu, dan ukuran > 5 MB", () => {
    expect(() => detectImageType(Buffer.alloc(0))).toThrow(/kosong/i);
    expect(() =>
      detectImageType(Buffer.from("<svg><script>alert(1)</script></svg>")),
    ).toThrow(/JPG dan PNG/i);
    expect(() =>
      detectImageType(Buffer.alloc(MAX_IMAGE_BYTES + 1, 0xff)),
    ).toThrow(/5 MB/i);
  });
});

describe("Fase 6: validator skill, settings, dan compare", () => {
  it("memvalidasi skill kustom dan menolak payload kosong", () => {
    expect(
      createSkillSchema.safeParse({
        name: "Ringkas Bab",
        instructions: "Buat ringkasan dalam 5 poin utama.",
      }).success,
    ).toBe(true);
    expect(
      createSkillSchema.safeParse({ name: "A", instructions: "ok" }).success,
    ).toBe(false);
    expect(updateSkillSchema.safeParse({}).success).toBe(false);
  });

  it("memvalidasi profile, batas usage, dan compare request", () => {
    expect(
      profileSettingsSchema.safeParse({
        displayName: "Mahasiswa Sistem Cerdas",
        systemPrompt: "Bantu belajar dengan jelas dan terstruktur.",
        temperature: 0.4,
        maxTokens: 1024,
      }).success,
    ).toBe(true);
    expect(
      profileSettingsSchema.safeParse({
        displayName: "X",
        systemPrompt: "Pendek sekali",
        temperature: 3.5,
        maxTokens: 50,
      }).success,
    ).toBe(false);
    expect(
      usageLimitsSchema.safeParse({
        dailyTokenLimit: 50000,
        monthlyTokenLimit: 500000,
      }).success,
    ).toBe(true);
    expect(patchSettingsSchema.safeParse({}).success).toBe(false);

    const uuid = "11111111-1111-4111-8111-111111111111";
    expect(
      compareChatRequestSchema.safeParse({
        content: "Bandingkan dua algoritma",
        mode: "coding",
        slotA: { providerId: uuid, model: "model-a" },
        slotB: { providerId: uuid, model: "model-b" },
      }).success,
    ).toBe(true);
    expect(
      compareChatRequestSchema.safeParse({
        content: "",
        slotA: { providerId: uuid, model: "model-a" },
        slotB: { providerId: uuid, model: "model-b" },
      }).success,
    ).toBe(false);
  });
});
