import "dotenv/config";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getDatabaseUrl } from "../src/lib/env";
import {
  conversations,
  messages,
  projects,
  projectSkills,
  skills,
  traces,
  usageLogs,
} from "../src/server/db/schema";

const DEMO_PROJECT_NAME = "Demo Sistem Cerdas";
const DEMO_CONV_TITLE = "Demo: Algoritma A*, Mermaid & Jejak Tool";

async function runDemoSeed(): Promise<void> {
  const pool = new Pool({
    connectionString: getDatabaseUrl(),
    max: 1,
    connectionTimeoutMillis: 10_000,
  });

  try {
    const db = drizzle(pool);

    let [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.name, DEMO_PROJECT_NAME))
      .limit(1);

    if (!project) {
      [project] = await db
        .insert(projects)
        .values({
          name: DEMO_PROJECT_NAME,
          description:
            "Data demo opsional untuk menampilkan Markdown, rumus KaTeX, diagram Mermaid, dan jejak tool agent tanpa memerlukan API key.",
          status: "in_progress",
        })
        .returning();
    }

    if (project) {
      const builtIn = await db
        .select({ id: skills.id, name: skills.name })
        .from(skills);
      for (const s of builtIn) {
        if (s.name === "Riset & Analisis" || s.name === "Ringkasan Akademik") {
          await db
            .insert(projectSkills)
            .values({ projectId: project.id, skillId: s.id })
            .onConflictDoNothing();
        }
      }
    }

    const [existingConv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.title, DEMO_CONV_TITLE))
      .limit(1);

    if (!existingConv && project) {
      const [conv] = await db
        .insert(conversations)
        .values({
          projectId: project.id,
          title: DEMO_CONV_TITLE,
          mode: "research",
          model: "demo-offline",
        })
        .returning();

      if (conv) {
        await db.insert(messages).values({
          conversationId: conv.id,
          role: "user",
          content:
            "Jelaskan rumus evaluasi A*, hitung (12+8)*sqrt(16), dan tampilkan alur RAG HOSHI dalam diagram Mermaid.",
          status: "completed",
        });

        const [assistant] = await db
          .insert(messages)
          .values({
            conversationId: conv.id,
            role: "assistant",
            model: "demo-offline",
            status: "completed",
            content: [
              "Berikut ringkasan **algoritma A\\*** dan contoh output fitur HOSHI:",
              "",
              "$$f(n) = g(n) + h(n)$$",
              "",
              "| Komponen | Arti |",
              "|---|---|",
              "| $g(n)$ | Biaya aktual dari simpul awal ke simpul $n$ |",
              "| $h(n)$ | Estimasi heuristik dari simpul $n$ ke tujuan |",
              "| Hasil hitung tool | `(12+8)*sqrt(16) = 80` |",
              "",
              "```mermaid",
              "flowchart LR",
              "  A[Unggah PDF/DOCX/MD] --> B[Chunking 350/50]",
              "  B --> C[multilingual-e5-small]",
              "  C --> D[(pgvector HNSW)]",
              "  D --> E[Top-5 + Sitasi]",
              "```",
              "",
              "> Catatan: ini data demo lokal (tanpa panggilan API eksternal).",
            ].join("\n"),
          })
          .returning();

        if (assistant) {
          await db.insert(traces).values({
            messageId: assistant.id,
            step: 1,
            kind: "tool_result",
            name: "calculator",
            input: { expression: "(12+8)*sqrt(16)" },
            output: { ok: true, summary: "(12+8)*sqrt(16) = 80" },
            durationMs: 1,
          });

          await db.insert(usageLogs).values({
            messageId: assistant.id,
            providerId: null,
            model: "demo-offline",
            inputTokens: 120,
            outputTokens: 180,
            latencyMs: 420,
          });
        }
      }
    }

    console.log("Seed data demo selesai (idempoten, tanpa API key).");
  } finally {
    await pool.end();
  }
}

runDemoSeed().catch((error: unknown) => {
  console.error("Seed demo gagal:", error instanceof Error ? error.message : error);
  process.exit(1);
});
