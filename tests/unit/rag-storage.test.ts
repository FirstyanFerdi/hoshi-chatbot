import { describe, expect, it } from "vitest";
import {
  detectDocumentType,
  MAX_DOCUMENT_BYTES,
  resolveSafeUploadPath,
  sanitizeOriginalFilename,
} from "@/server/rag/storage";

describe("RAG storage & upload validation", () => {
  it("mendeteksi magic bytes PDF, DOCX, TXT, dan MD secara akurat", () => {
    const pdfBuf = Buffer.from("%PDF-1.7\nhello");
    expect(detectDocumentType("kuliah.pdf", pdfBuf)).toEqual({
      ext: "pdf",
      mime: "application/pdf",
    });

    const docxBuf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    expect(detectDocumentType("modul.docx", docxBuf).ext).toBe("docx");

    expect(detectDocumentType("catatan.md", Buffer.from("# Judul\nIsi")).ext).toBe("md");
    expect(detectDocumentType("catatan.txt", Buffer.from("Teks biasa")).ext).toBe("txt");
  });

  it("menolak file palsu (ekstensi tidak cocok magic bytes), biner, kosong, terlalu besar, dan ekstensi terlarang", () => {
    expect(() => detectDocumentType("palsu.pdf", Buffer.from("bukan pdf"))).toThrow(
      /format PDF/i,
    );
    expect(() => detectDocumentType("palsu.docx", Buffer.from("bukan zip"))).toThrow(
      /format DOCX/i,
    );
    expect(() =>
      detectDocumentType("biner.txt", Buffer.from([0x41, 0x00, 0x42, 0x43])),
    ).toThrow(/biner/i);
    expect(() => detectDocumentType("kosong.txt", Buffer.alloc(0))).toThrow(/kosong/i);
    expect(() => detectDocumentType("script.exe", Buffer.from("MZ"))).toThrow(
      /tidak didukung/i,
    );
    expect(() =>
      detectDocumentType("besar.txt", Buffer.alloc(MAX_DOCUMENT_BYTES + 1, 0x61)),
    ).toThrow(/20 MB/i);
  });

  it("mencegah path traversal pada nama file", () => {
    expect(sanitizeOriginalFilename("../../etc/passwd")).toBe("passwd");
    const safePath = resolveSafeUploadPath("../../secret.txt");
    expect(safePath.endsWith("uploads\\secret.txt") || safePath.endsWith("uploads/secret.txt")).toBe(
      true,
    );
  });
});
