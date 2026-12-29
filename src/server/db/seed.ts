import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getDatabaseUrl } from "../../lib/env";
import { settings, skills } from "./schema";

const BUILT_IN_SKILLS = [
  {
    name: "Riset & Analisis",
    description: "Mengutamakan sumber, sitasi halaman, dan verifikasi klaim.",
    instructions:
      "Jawab berbasis bukti dan sumber yang tersedia. Pisahkan fakta dari asumsi, cantumkan sitasi [n] untuk dokumen unggahan, dan nyatakan jelas jika informasi tidak ditemukan.",
    enabled: true,
    builtIn: true,
  },
  {
    name: "Tutor Bertahap",
    description: "Menjelaskan konsep secara runtut dan mengajak berpikir aktif.",
    instructions:
      "Uraikan materi langkah demi langkah dari konsep dasar ke lanjutan. Berikan contoh ringkas dan akhiri dengan satu pertanyaan pemahaman singkat.",
    enabled: true,
    builtIn: true,
  },
  {
    name: "Rekayasa Kode",
    description: "Menyusun kode lengkap, rapi, teruji, beserta penjelasan singkat.",
    instructions:
      "Tulis kode yang lengkap dan aman dengan penanganan error yang jelas. Jelaskan alasan desain penting dan hindari placeholder yang tidak berfungsi.",
    enabled: true,
    builtIn: true,
  },
  {
    name: "Ringkasan Akademik",
    description: "Merangkum dokumen kuliah atau makalah ke poin-poin inti.",
    instructions:
      "Susun ringkasan dalam struktur jelas: inti masalah, metode/konsep utama, temuan atau rumus kunci, dan keterbatasan bila tercantum di sumber.",
    enabled: true,
    builtIn: true,
  },
] as const;

const DEFAULT_SETTINGS = [
  {
    key: "tools",
    value: {
      calculator: true,
      current_time: true,
      search_documents: true,
      web_search: true,
    },
  },
  {
    key: "profile",
    value: {
      displayName: "Mahasiswa",
      systemPrompt:
        "Kamu adalah HOSHI, asisten AI lokal yang membantu tugas akademik dan teknis secara jujur, terstruktur, dan ringkas dalam Bahasa Indonesia.",
      temperature: 0.7,
      maxTokens: 2048,
    },
  },
  {
    key: "usage_limits",
    value: {
      monthlyTokenLimit: 1_000_000,
      dailyTokenLimit: 100_000,
    },
  },
] as const;

async function runSeed(): Promise<void> {
  const pool = new Pool({
    connectionString: getDatabaseUrl(),
    max: 1,
    connectionTimeoutMillis: 10_000,
  });

  try {
    const db = drizzle(pool);

    for (const skill of BUILT_IN_SKILLS) {
      await db
        .insert(skills)
        .values(skill)
        .onConflictDoNothing({ target: skills.name });
    }

    for (const setting of DEFAULT_SETTINGS) {
      await db
        .insert(settings)
        .values({ key: setting.key, value: setting.value })
        .onConflictDoNothing({ target: settings.key });
    }

    console.log("Seed bawaan (skills & settings) selesai.");
  } finally {
    await pool.end();
  }
}

runSeed().catch((error: unknown) => {
  console.error("Seed database gagal:", error instanceof Error ? error.message : error);
  process.exit(1);
});
