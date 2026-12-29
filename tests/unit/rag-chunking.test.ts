import { describe, expect, it } from "vitest";
import { chunkExtractedPages } from "@/server/rag/chunking";

describe("RAG chunking", () => {
  it("mempertahankan nomor halaman dan mengikuti batas paragraf dengan overlap", () => {
    const para1 = "Paragraf pertama tentang agen cerdas dan sensor. ".repeat(14).trim();
    const para2 = "Paragraf kedua membahas heuristik A* dan jarak Manhattan. ".repeat(14).trim();
    const para3 = "Paragraf halaman dua mengenai embedding multilingual dan RAG. ".repeat(8).trim();

    const chunks = chunkExtractedPages(
      [
        { page: 1, text: `${para1}\n\n${para2}` },
        { page: 2, text: para3 },
      ],
      { chunkTokens: 220, overlapTokens: 35 },
    );

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0]?.page).toBe(1);
    expect(chunks[chunks.length - 1]?.page).toBe(2);
    // Pastikan ordinal berurutan dari 0
    expect(chunks.map((c) => c.ordinal)).toEqual(chunks.map((_, i) => i));
    // Pastikan ada overlap antar chunk di halaman yang sama
    const tailWords = chunks[0]!.content.split(/\s+/).slice(-4).join(" ");
    expect(chunks[1]?.content).toContain(tailWords);
  });
});
