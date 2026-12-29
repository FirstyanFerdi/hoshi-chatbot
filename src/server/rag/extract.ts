import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { type AllowedDocExt, DocumentValidationError } from "./storage";

export interface ExtractedPage {
  page: number;
  text: string;
}

function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractDocumentPages(
  buffer: Buffer,
  ext: AllowedDocExt,
): Promise<ExtractedPage[]> {
  if (ext === "pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    try {
      const { text } = await extractText(pdf, { mergePages: false });
      const rawPages = Array.isArray(text) ? text : [String(text ?? "")];
      const pages: ExtractedPage[] = rawPages
        .map((pageText, index) => ({
          page: index + 1,
          text: normalizeText(pageText),
        }))
        .filter((p) => p.text.length > 0);

      const totalChars = pages.reduce((sum, p) => sum + p.text.length, 0);
      if (totalChars < 20) {
        throw new DocumentValidationError(
          "SCANNED_PDF",
          "PDF ini tampak berupa hasil scan tanpa teks yang dapat diekstrak. Unggah PDF berbasis teks.",
          422,
        );
      }
      return pages;
    } finally {
      await pdf.loadingTask.destroy();
    }
  }

  if (ext === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    const raw = result.value ?? "";
    const segments = raw.includes("\f") ? raw.split("\f") : [raw];
    const pages = segments
      .map((seg, idx) => ({ page: idx + 1, text: normalizeText(seg) }))
      .filter((p) => p.text.length > 0);

    if (pages.length === 0) {
      throw new DocumentValidationError(
        "EMPTY_DOCUMENT",
        "Dokumen DOCX tidak berisi teks yang dapat diekstrak.",
        422,
      );
    }
    return pages;
  }

  const raw = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  const segments = raw.includes("\f") ? raw.split("\f") : [raw];
  const pages = segments
    .map((seg, idx) => ({ page: idx + 1, text: normalizeText(seg) }))
    .filter((p) => p.text.length > 0);

  if (pages.length === 0) {
    throw new DocumentValidationError(
      "EMPTY_DOCUMENT",
      "Dokumen teks tidak memiliki isi yang dapat diindeks.",
      422,
    );
  }
  return pages;
}
