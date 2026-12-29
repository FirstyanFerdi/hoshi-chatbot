import { describe, expect, it } from "vitest";
import {
  buildContextMessages,
  estimateTokens,
  generateConversationTitle,
} from "@/server/services/context";

describe("context builder & title generator", () => {
  it("membuat judul otomatis yang ringkas dan bebas markdown", () => {
    expect(generateConversationTitle("")).toBe("Percakapan Baru");
    expect(generateConversationTitle("# Jelaskan **RAG** dalam AI")).toBe(
      "Jelaskan RAG dalam AI",
    );
    const longTitle = generateConversationTitle(
      "Bagaimana cara merancang pipeline retrieval augmented generation untuk materi kuliah semester tujuh?",
    );
    expect(longTitle.endsWith("…")).toBe(true);
    expect(longTitle.length).toBeLessThanOrEqual(56);
  });

  it("menjaga semua pesan bila muat dalam anggaran token", () => {
    const res = buildContextMessages({
      systemPrompt: "Anda adalah HOSHI.",
      messages: [
        { role: "user", content: "Halo" },
        { role: "assistant", content: "Halo juga!" },
      ],
      tokenBudget: 4000,
      reserveForOutput: 500,
    });
    expect(res.summarizedCount).toBe(0);
    expect(res.messages).toHaveLength(2);
    expect(res.estimatedInputTokens).toBeGreaterThan(estimateTokens("Halo"));
  });

  it("meringkas pesan lama ketika riwayat melebihi anggaran namun menjaga pesan terbaru", () => {
    const longChunk = "penjelasan panjang tentang agen cerdas dan RAG ".repeat(30);
    const res = buildContextMessages({
      systemPrompt: "Sistem singkat.",
      messages: [
        { role: "user", content: `Topik lama 1: ${longChunk}` },
        { role: "assistant", content: `Jawaban lama 1: ${longChunk}` },
        { role: "user", content: `Topik lama 2: ${longChunk}` },
        { role: "assistant", content: `Jawaban lama 2: ${longChunk}` },
        { role: "user", content: "Pertanyaan terbaru" },
      ],
      tokenBudget: 1200,
      reserveForOutput: 300,
    });

    expect(res.summarizedCount).toBeGreaterThan(0);
    expect(res.messages[res.messages.length - 1]?.content).toBe("Pertanyaan terbaru");
    expect(res.systemPrompt).toContain("Ringkasan percakapan sebelumnya:");
  });
});
