import type { ConversationMode } from "@/lib/validators/chat";

export interface ModeMeta {
  value: ConversationMode;
  label: string;
  chipLabel: string;
  description: string;
  instruction: string;
}

export const MODE_LIST: readonly ModeMeta[] = [
  {
    value: "umum",
    label: "Umum",
    chipLabel: "Umum",
    description: "Asisten serba guna yang ringkas, jelas, dan akurat.",
    instruction: "",
  },
  {
    value: "research",
    label: "Research",
    chipLabel: "Research Mode",
    description: "Utamakan sumber, sitasi halaman, dan verifikasi fakta.",
    instruction:
      "Mode aktif: Research. Utamakan bukti dari sumber dokumen/tool yang tersedia, sertakan sitasi [1], [2] jika ada, pisahkan fakta dari opini, dan nyatakan secara jujur jika sumber belum cukup.",
  },
  {
    value: "tutor",
    label: "Tutor",
    chipLabel: "Tutor Mode",
    description: "Jelaskan bertahap dan ajukan pertanyaan reflektif.",
    instruction:
      "Mode aktif: Tutor. Jelaskan konsep secara bertahap dengan bahasa mudah dipahami, beri contoh konkret singkat, dan akhiri dengan satu pertanyaan pemahaman singkat untuk membantu pengguna belajar.",
  },
  {
    value: "coding",
    label: "Coding",
    chipLabel: "Coding Mode",
    description: "Sertakan kode lengkap, analisis singkat, dan edge case.",
    instruction:
      "Mode aktif: Coding. Berikan kode lengkap yang bersih dan aman, jelaskan alur solusi secara ringkas, sebutkan kompleksitas atau edge case penting, dan gunakan blok kode bertanda bahasa.",
  },
];

export const MODE_MAP: Record<ConversationMode, ModeMeta> = {
  umum: MODE_LIST[0]!,
  research: MODE_LIST[1]!,
  tutor: MODE_LIST[2]!,
  coding: MODE_LIST[3]!,
};

export interface SkillInstructionItem {
  name: string;
  instructions: string;
}

export function composeSystemPrompt(params: {
  basePrompt: string;
  displayName?: string;
  mode: ConversationMode;
  projectSkills?: SkillInstructionItem[];
  ragAppendix?: string;
}): string {
  const parts: string[] = [];

  if (params.basePrompt.trim()) {
    parts.push(params.basePrompt.trim());
  }

  if (params.displayName && params.displayName.trim()) {
    parts.push(`Nama pengguna: ${params.displayName.trim()}.`);
  }

  const modeInstruction = MODE_MAP[params.mode]?.instruction;
  if (modeInstruction) {
    parts.push(modeInstruction);
  }

  if (params.projectSkills && params.projectSkills.length > 0) {
    const skillBlock = params.projectSkills
      .map((s) => `- ${s.name}: ${s.instructions}`)
      .join("\n");
    parts.push(`Skill aktif untuk project ini:\n${skillBlock}`);
  }

  if (params.ragAppendix && params.ragAppendix.trim()) {
    parts.push(params.ragAppendix.trim());
  }

  return parts.join("\n\n");
}
