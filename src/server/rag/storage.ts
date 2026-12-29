import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const UPLOAD_ROOT = path.resolve(process.cwd(), "uploads");
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024; // 20 MB

export type AllowedDocExt = "pdf" | "docx" | "txt" | "md";

export class DocumentValidationError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "DocumentValidationError";
    this.code = code;
    this.status = status;
  }
}

export function sanitizeOriginalFilename(rawName: string): string {
  const base = path.basename(rawName).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!base) return "dokumen";
  return base.slice(0, 160);
}

function getLowerExtension(filename: string): string {
  const ext = path.extname(filename).toLowerCase().replace(/^\./, "");
  return ext;
}

function isProbablyUtf8Text(buffer: Buffer): boolean {
  // Tolak byte NUL atau porsi karakter kontrol biner tinggi.
  const sampleLength = Math.min(buffer.length, 4096);
  let suspicious = 0;
  for (let i = 0; i < sampleLength; i++) {
    const byte = buffer[i]!;
    if (byte === 0) return false;
    if (byte < 0x09 || (byte > 0x0d && byte < 0x20)) {
      suspicious += 1;
    }
  }
  return sampleLength === 0 || suspicious / sampleLength < 0.05;
}

export function detectDocumentType(
  filename: string,
  buffer: Buffer,
): { ext: AllowedDocExt; mime: string } {
  if (buffer.length === 0) {
    throw new DocumentValidationError("EMPTY_FILE", "File dokumen kosong.");
  }

  if (buffer.length > MAX_DOCUMENT_BYTES) {
    throw new DocumentValidationError(
      "FILE_TOO_LARGE",
      "Ukuran file melebihi batas maksimal 20 MB.",
      413,
    );
  }

  const ext = getLowerExtension(filename);

  // Cek magic bytes PDF: "%PDF-"
  const isPdfHeader =
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d;

  if (isPdfHeader) {
    return { ext: "pdf", mime: "application/pdf" };
  }

  // Cek magic bytes ZIP/DOCX: "PK\x03\x04"
  const isZipHeader =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  if (ext === "docx") {
    if (!isZipHeader) {
      throw new DocumentValidationError(
        "INVALID_FILE_TYPE",
        "Isi file tidak sesuai format DOCX yang valid.",
      );
    }
    return {
      ext: "docx",
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  }

  if (ext === "pdf") {
    throw new DocumentValidationError(
      "INVALID_FILE_TYPE",
      "Isi file tidak sesuai format PDF yang valid.",
    );
  }

  if (ext === "txt" || ext === "md") {
    if (!isProbablyUtf8Text(buffer)) {
      throw new DocumentValidationError(
        "INVALID_FILE_TYPE",
        "File teks berisi data biner yang tidak valid.",
      );
    }
    return {
      ext,
      mime: ext === "md" ? "text/markdown" : "text/plain",
    };
  }

  throw new DocumentValidationError(
    "UNSUPPORTED_FILE_TYPE",
    "Tipe file tidak didukung. Gunakan PDF, DOCX, TXT, atau MD.",
  );
}

export function resolveSafeUploadPath(storedFilename: string): string {
  const safeBase = path.basename(storedFilename);
  const resolved = path.resolve(UPLOAD_ROOT, safeBase);
  if (!resolved.startsWith(`${UPLOAD_ROOT}${path.sep}`)) {
    throw new DocumentValidationError(
      "INVALID_PATH",
      "Jalur file tidak aman.",
      400,
    );
  }
  return resolved;
}

export async function saveUploadedBuffer(
  buffer: Buffer,
  ext: AllowedDocExt,
): Promise<string> {
  await mkdir(UPLOAD_ROOT, { recursive: true });
  const storedFilename = `${randomUUID()}.${ext}`;
  const fullPath = resolveSafeUploadPath(storedFilename);
  await writeFile(fullPath, buffer);
  return storedFilename;
}

export async function removeUploadedFile(storedFilename: string): Promise<void> {
  try {
    const fullPath = resolveSafeUploadPath(storedFilename);
    await unlink(fullPath);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code !== "ENOENT") {
      throw error;
    }
  }
}
