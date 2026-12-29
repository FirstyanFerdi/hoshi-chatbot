import { estimateTokens } from "@/server/services/context";
import type { ExtractedPage } from "./extract";

export const DEFAULT_CHUNK_TOKENS = 350;
export const DEFAULT_CHUNK_OVERLAP_TOKENS = 50;

export interface DocumentChunk {
  ordinal: number;
  page: number;
  content: string;
  approxTokens: number;
}

export interface ChunkOptions {
  chunkTokens?: number;
  overlapTokens?: number;
}

function splitLongParagraph(text: string, maxTokens: number): string[] {
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const parts: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (current && estimateTokens(candidate) > maxTokens) {
      parts.push(current.trim());
      if (estimateTokens(sentence) > maxTokens) {
        // Fallback pecah per kata jika satu kalimat sangat panjang.
        const words = sentence.split(/\s+/);
        let wordBuf = "";
        for (const word of words) {
          const next = wordBuf ? `${wordBuf} ${word}` : word;
          if (wordBuf && estimateTokens(next) > maxTokens) {
            parts.push(wordBuf.trim());
            wordBuf = word;
          } else {
            wordBuf = next;
          }
        }
        current = wordBuf;
      } else {
        current = sentence;
      }
    } else {
      current = candidate;
    }
  }

  if (current.trim()) {
    parts.push(current.trim());
  }
  return parts;
}

function takeTailOverlap(text: string, overlapTokens: number): string {
  if (overlapTokens <= 0 || !text) return "";
  const targetChars = Math.floor(overlapTokens * 3.5);
  if (text.length <= targetChars) return text.trim();

  const tail = text.slice(text.length - targetChars);
  const firstSpace = tail.indexOf(" ");
  return (firstSpace >= 0 ? tail.slice(firstSpace + 1) : tail).trim();
}

export function chunkExtractedPages(
  pages: ExtractedPage[],
  options: ChunkOptions = {},
): DocumentChunk[] {
  const chunkTokens = Math.max(80, options.chunkTokens ?? DEFAULT_CHUNK_TOKENS);
  const overlapTokens = Math.max(
    0,
    Math.min(Math.floor(chunkTokens / 2), options.overlapTokens ?? DEFAULT_CHUNK_OVERLAP_TOKENS),
  );

  const chunks: DocumentChunk[] = [];
  let ordinal = 0;

  for (const page of pages) {
    const rawParagraphs = page.text
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const units: string[] = [];
    for (const para of rawParagraphs) {
      if (estimateTokens(para) > chunkTokens) {
        units.push(...splitLongParagraph(para, chunkTokens));
      } else {
        units.push(para);
      }
    }

    let current = "";
    for (const unit of units) {
      const candidate = current ? `${current}\n\n${unit}` : unit;
      if (current && estimateTokens(candidate) > chunkTokens) {
        const trimmed = current.trim();
        chunks.push({
          ordinal,
          page: page.page,
          content: trimmed,
          approxTokens: estimateTokens(trimmed),
        });
        ordinal += 1;

        const overlap = takeTailOverlap(trimmed, overlapTokens);
        const withOverlap = overlap ? `${overlap}\n\n${unit}` : unit;
        current =
          estimateTokens(withOverlap) <= chunkTokens * 1.15
            ? withOverlap
            : unit;
      } else {
        current = candidate;
      }
    }

    if (current.trim()) {
      const trimmed = current.trim();
      chunks.push({
        ordinal,
        page: page.page,
        content: trimmed,
        approxTokens: estimateTokens(trimmed),
      });
      ordinal += 1;
    }
  }

  return chunks;
}
