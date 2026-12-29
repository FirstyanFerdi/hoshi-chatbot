import { describe, expect, it } from "vitest";
import {
  formatConversationToMarkdown,
  sanitizeExportFilename,
} from "@/lib/export-markdown";

describe("export markdown helpers", () => {
  it("membersihkan nama file ekspor agar aman dari path traversal", () => {
    expect(sanitizeExportFilename("../Riset Sistem Cerdas: Bab 1!", "md")).toBe(
      "riset-sistem-cerdas-bab-1.md",
    );
    expect(sanitizeExportFilename("   ", "md")).toBe("percakapan-hoshi.md");
  });

  it("memformat percakapan lengkap beserta project, model, status stopped, dan sumber", () => {
    const md = formatConversationToMarkdown(
      {
        id: "11111111-1111-4111-8111-111111111111",
        projectId: "22222222-2222-4222-8222-222222222222",
        title: "Diskusi RAG",
        providerId: null,
        model: "mock-model",
        mode: "research",
        createdAt: "2026-12-29T04:00:00.000Z",
        updatedAt: "2026-12-29T04:05:00.000Z",
        messages: [
          {
            id: "a",
            conversationId: "11111111-1111-4111-8111-111111111111",
            role: "user",
            content: "Apa itu cosine similarity?",
            status: "completed",
            providerId: null,
            model: null,
            compareGroupId: null,
            compareSlot: null,
            sources: null,
            createdAt: "2026-12-29T04:00:00.000Z",
            updatedAt: "2026-12-29T04:00:00.000Z",
          },
          {
            id: "b",
            conversationId: "11111111-1111-4111-8111-111111111111",
            role: "assistant",
            content: "Ukuran kemiripan sudut vektor [1].",
            status: "stopped",
            providerId: null,
            model: "mock-model",
            compareGroupId: null,
            compareSlot: null,
            sources: [
              {
                index: 1,
                documentId: "d1",
                filename: "materi-rag.pdf",
                page: 3,
                chunkId: "c1",
                snippet: "...",
                score: 0.9,
              },
            ],
            createdAt: "2026-12-29T04:01:00.000Z",
            updatedAt: "2026-12-29T04:01:00.000Z",
          },
        ],
      },
      { projectName: "Sistem Cerdas" },
    );

    expect(md).toContain("# Diskusi RAG");
    expect(md).toContain("- **Project:** Sistem Cerdas");
    expect(md).toContain("_dihentikan_");
    expect(md).toContain("[1] materi-rag.pdf, hlm. 3");
  });
});
