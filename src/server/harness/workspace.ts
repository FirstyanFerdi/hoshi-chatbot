import { createHash, randomUUID } from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { DEFAULT_MAX_DATASET_BYTES } from "@/lib/dataset-url-guard";

export const WORKSPACES_ROOT = path.resolve(process.cwd(), "workspaces");

export const WORKSPACE_SUBDIRS = [
  "data/raw",
  "data/processed",
  "scripts",
  "artifacts/charts",
  "reports",
  "models/candidates",
  "models/best",
  "models/deployed",
  "state",
] as const;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATASET_EXTS = new Set([".csv", ".xlsx", ".json"]);
const BINARY_READ_EXTS = new Set([".xlsx", ".png", ".jpg", ".jpeg", ".joblib", ".pkl"]);

export class WorkspaceError extends Error {
  readonly code:
    | "INVALID_PROJECT_ID"
    | "INVALID_PATH"
    | "SYMLINK_ESCAPE"
    | "RAW_IMMUTABLE"
    | "OVERWRITE_REQUIRED"
    | "NOT_FOUND"
    | "INVALID_DATASET"
    | "EDIT_ERROR";
  readonly status: number;

  constructor(code: WorkspaceError["code"], message: string, status = 400) {
    super(message);
    this.name = "WorkspaceError";
    this.code = code;
    this.status = status;
  }
}

export function assertValidProjectId(projectId: string): string {
  const trimmed = projectId.trim();
  if (!UUID_REGEX.test(trimmed)) {
    throw new WorkspaceError(
      "INVALID_PROJECT_ID",
      "ID project tidak valid untuk workspace.",
    );
  }
  return trimmed.toLowerCase();
}

export function getWorkspaceDir(
  projectId: string,
  baseRoot: string = WORKSPACES_ROOT,
): string {
  const safeId = assertValidProjectId(projectId);
  const root = path.resolve(baseRoot);
  const ws = path.resolve(/*turbopackIgnore: true*/ root, safeId);
  if (!ws.startsWith(`${root}${path.sep}`)) {
    throw new WorkspaceError("INVALID_PATH", "Jalur workspace tidak aman.");
  }
  return ws;
}

export async function ensureWorkspace(
  projectId: string,
  baseRoot: string = WORKSPACES_ROOT,
): Promise<string> {
  const ws = getWorkspaceDir(projectId, baseRoot);
  await mkdir(ws, { recursive: true });
  for (const sub of WORKSPACE_SUBDIRS) {
    await mkdir(path.join(/*turbopackIgnore: true*/ ws, sub), { recursive: true });
  }
  return ws;
}

function normalizeRelPath(rawRelPath: string): string {
  if (!rawRelPath || rawRelPath.includes("\0")) {
    throw new WorkspaceError("INVALID_PATH", "Jalur file tidak valid.");
  }
  if (rawRelPath.includes("\\") || /^[a-zA-Z]:/.test(rawRelPath)) {
    throw new WorkspaceError(
      "INVALID_PATH",
      "Gunakan jalur relatif bergaya POSIX di dalam workspace.",
    );
  }
  if (path.isAbsolute(rawRelPath)) {
    throw new WorkspaceError(
      "INVALID_PATH",
      "Jalur absolut tidak diizinkan; gunakan jalur relatif workspace.",
    );
  }
  const normalized = path.posix.normalize(rawRelPath).replace(/^\.\//, "");
  if (
    !normalized ||
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.includes("/../")
  ) {
    throw new WorkspaceError(
      "INVALID_PATH",
      "Akses di luar folder workspace (path traversal) ditolak.",
    );
  }
  return normalized === "." ? "" : normalized;
}

export function isRawDataPath(normalizedRel: string): boolean {
  const lower = normalizedRel.toLowerCase();
  return lower === "data/raw" || lower.startsWith("data/raw/");
}

export function isRawSourcesManifest(normalizedRel: string): boolean {
  return normalizedRel.toLowerCase() === "data/raw/sources.json";
}

async function assertNoSymlinkEscape(wsRootReal: string, targetAbs: string): Promise<void> {
  // Periksa tiap segmen yang sudah ada untuk mencegah symlink keluar workspace.
  const rel = path.relative(wsRootReal, targetAbs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new WorkspaceError(
      "SYMLINK_ESCAPE",
      "Jalur berada di luar workspace project.",
    );
  }
  const parts = rel ? rel.split(path.sep) : [];
  let cursor = wsRootReal;
  for (const part of parts) {
    cursor = path.join(cursor, part);
    const lst = await lstat(cursor).catch(() => null);
    if (!lst) break;
    const real = await realpath(cursor);
    if (real !== wsRootReal && !real.startsWith(`${wsRootReal}${path.sep}`)) {
      throw new WorkspaceError(
        "SYMLINK_ESCAPE",
        "Symlink yang mengarah ke luar workspace ditolak demi keamanan.",
      );
    }
  }
}

export async function resolveWorkspacePath(
  projectId: string,
  rawRelPath: string,
  options: { baseRoot?: string; allowRoot?: boolean } = {},
): Promise<{ absPath: string; relPath: string; wsDir: string }> {
  const wsDir = await ensureWorkspace(projectId, options.baseRoot);
  const wsRootReal = await realpath(/*turbopackIgnore: true*/ wsDir);
  const normalized =
    rawRelPath.trim() === "" && options.allowRoot
      ? ""
      : normalizeRelPath(rawRelPath);

  if (!normalized && !options.allowRoot) {
    throw new WorkspaceError("INVALID_PATH", "Nama file tidak boleh kosong.");
  }

  const absPath = normalized ? path.resolve(wsRootReal, normalized) : wsRootReal;
  if (absPath !== wsRootReal && !absPath.startsWith(`${wsRootReal}${path.sep}`)) {
    throw new WorkspaceError(
      "INVALID_PATH",
      "Akses di luar folder workspace ditolak.",
    );
  }

  await assertNoSymlinkEscape(wsRootReal, absPath);
  return { absPath, relPath: normalized, wsDir: wsRootReal };
}

export interface WorkspaceFileEntry {
  path: string;
  kind: "file" | "dir";
  size: number;
  modifiedAt: string;
  readOnly: boolean;
}

export async function listWorkspaceFiles(
  projectId: string,
  subPath = "",
  baseRoot: string = WORKSPACES_ROOT,
): Promise<WorkspaceFileEntry[]> {
  const { absPath, relPath: baseRel, wsDir } = await resolveWorkspacePath(
    projectId,
    subPath,
    { baseRoot, allowRoot: true },
  );

  const info = await stat(absPath).catch(() => null);
  if (!info || !info.isDirectory()) {
    throw new WorkspaceError("NOT_FOUND", `Folder "${subPath || "."}" tidak ditemukan.`, 404);
  }

  const results: WorkspaceFileEntry[] = [];

  async function walk(currentAbs: string, currentRel: string, depth: number) {
    if (depth > 4) return;
    const entries = await readdir(currentAbs, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const childAbs = path.join(currentAbs, entry.name);
      const childRel = currentRel ? `${currentRel}/${entry.name}` : entry.name;
      const st = await stat(childAbs).catch(() => null);
      if (!st) continue;
      if (entry.isDirectory()) {
        results.push({
          path: childRel,
          kind: "dir",
          size: 0,
          modifiedAt: st.mtime.toISOString(),
          readOnly: isRawDataPath(childRel),
        });
        await walk(childAbs, childRel, depth + 1);
      } else if (entry.isFile()) {
        results.push({
          path: childRel,
          kind: "file",
          size: st.size,
          modifiedAt: st.mtime.toISOString(),
          readOnly: isRawDataPath(childRel) && !isRawSourcesManifest(childRel),
        });
      }
    }
    void wsDir;
  }

  await walk(absPath, baseRel, 0);
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

export async function readWorkspaceFile(
  projectId: string,
  rawRelPath: string,
  options: { baseRoot?: string; maxChars?: number } = {},
): Promise<{
  path: string;
  size: number;
  isBinary: boolean;
  truncated: boolean;
  content: string;
}> {
  const { maxChars = 24_000, baseRoot = WORKSPACES_ROOT } = options;
  const { absPath, relPath } = await resolveWorkspacePath(projectId, rawRelPath, {
    baseRoot,
  });

  const info = await stat(absPath).catch(() => null);
  if (!info || !info.isFile()) {
    throw new WorkspaceError("NOT_FOUND", `File "${relPath}" tidak ditemukan.`, 404);
  }

  const ext = path.extname(relPath).toLowerCase();
  if (BINARY_READ_EXTS.has(ext)) {
    return {
      path: relPath,
      size: info.size,
      isBinary: true,
      truncated: false,
      content: `[File biner ${ext || "binary"}, ukuran ${info.size} byte. Gunakan run_python untuk membaca isinya.]`,
    };
  }

  const raw = await readFile(absPath, "utf-8");
  const truncated = raw.length > maxChars;
  return {
    path: relPath,
    size: info.size,
    isBinary: false,
    truncated,
    content: truncated ? `${raw.slice(0, maxChars)}\n... [dipotong]` : raw,
  };
}

function buildCompactDiff(oldContent: string, newContent: string): string {
  const oldLines = oldContent.split(/\r?\n/);
  const newLines = newContent.split(/\r?\n/);
  const diffs: string[] = [];
  const limit = Math.max(oldLines.length, newLines.length);

  for (let i = 0; i < limit && diffs.length < 40; i++) {
    const o = oldLines[i];
    const n = newLines[i];
    if (o !== n) {
      if (o !== undefined) diffs.push(`- L${i + 1}: ${o.slice(0, 140)}`);
      if (n !== undefined) diffs.push(`+ L${i + 1}: ${n.slice(0, 140)}`);
    }
  }
  if (diffs.length === 0) return "(tidak ada perbedaan teks)";
  return diffs.join("\n");
}

export async function inspectWriteTarget(
  projectId: string,
  rawRelPath: string,
  newContent: string,
  baseRoot: string = WORKSPACES_ROOT,
): Promise<{
  relPath: string;
  exists: boolean;
  isRawProtected: boolean;
  currentSize: number;
  newSize: number;
  diffPreview: string;
}> {
  const { absPath, relPath } = await resolveWorkspacePath(projectId, rawRelPath, {
    baseRoot,
  });

  if (isRawDataPath(relPath) && !isRawSourcesManifest(relPath)) {
    return {
      relPath,
      exists: Boolean(await stat(absPath).catch(() => null)),
      isRawProtected: true,
      currentSize: 0,
      newSize: Buffer.byteLength(newContent, "utf-8"),
      diffPreview: "",
    };
  }

  const info = await stat(absPath).catch(() => null);
  const exists = Boolean(info && info.isFile());
  let diffPreview = "";
  if (exists && info && info.size <= 200_000) {
    const currentText = await readFile(absPath, "utf-8").catch(() => "");
    diffPreview = buildCompactDiff(currentText, newContent);
  }

  return {
    relPath,
    exists,
    isRawProtected: false,
    currentSize: info?.size ?? 0,
    newSize: Buffer.byteLength(newContent, "utf-8"),
    diffPreview,
  };
}

async function atomicWriteUtf8(absPath: string, content: string): Promise<void> {
  await mkdir(path.dirname(absPath), { recursive: true });
  const tmpPath = `${absPath}.${randomUUID()}.tmp`;
  await writeFile(tmpPath, content, "utf-8");
  await rename(tmpPath, absPath);
}

export async function writeWorkspaceFile(
  projectId: string,
  rawRelPath: string,
  content: string,
  options: { baseRoot?: string; allowOverwrite?: boolean } = {},
): Promise<{ path: string; bytes: number; overwritten: boolean }> {
  const { baseRoot = WORKSPACES_ROOT, allowOverwrite = false } = options;
  const { absPath, relPath } = await resolveWorkspacePath(projectId, rawRelPath, {
    baseRoot,
  });

  if (isRawDataPath(relPath) && !isRawSourcesManifest(relPath)) {
    throw new WorkspaceError(
      "RAW_IMMUTABLE",
      "Folder data/raw/ bersifat read-only. File data asli tidak boleh dibuat, diubah, atau ditimpa oleh tool penulis.",
      403,
    );
  }

  const existing = await stat(absPath).catch(() => null);
  if (existing && existing.isFile() && !allowOverwrite) {
    throw new WorkspaceError(
      "OVERWRITE_REQUIRED",
      `File "${relPath}" sudah ada dan memerlukan persetujuan pengguna sebelum ditimpa.`,
      409,
    );
  }

  await atomicWriteUtf8(absPath, content);
  return {
    path: relPath,
    bytes: Buffer.byteLength(content, "utf-8"),
    overwritten: Boolean(existing?.isFile()),
  };
}

export async function editWorkspaceFile(
  projectId: string,
  rawRelPath: string,
  target: string,
  replacement: string,
  options: {
    baseRoot?: string;
    allowOverwrite?: boolean;
    replaceAll?: boolean;
  } = {},
): Promise<{
  path: string;
  replacements: number;
  diffPreview: string;
}> {
  const {
    baseRoot = WORKSPACES_ROOT,
    allowOverwrite = false,
    replaceAll = false,
  } = options;
  const { absPath, relPath } = await resolveWorkspacePath(projectId, rawRelPath, {
    baseRoot,
  });

  if (isRawDataPath(relPath) && !isRawSourcesManifest(relPath)) {
    throw new WorkspaceError(
      "RAW_IMMUTABLE",
      "File data asli di data/raw/ tidak boleh diubah.",
      403,
    );
  }

  const existing = await stat(absPath).catch(() => null);
  if (!existing || !existing.isFile()) {
    throw new WorkspaceError("NOT_FOUND", `File "${relPath}" tidak ditemukan.`, 404);
  }

  if (!allowOverwrite) {
    throw new WorkspaceError(
      "OVERWRITE_REQUIRED",
      `Mengubah file "${relPath}" memerlukan persetujuan pengguna terlebih dahulu.`,
      409,
    );
  }

  if (!target) {
    throw new WorkspaceError("EDIT_ERROR", "Teks target edit tidak boleh kosong.");
  }

  const current = await readFile(absPath, "utf-8");
  const occurrences = current.split(target).length - 1;
  if (occurrences === 0) {
    throw new WorkspaceError(
      "EDIT_ERROR",
      `Teks target tidak ditemukan di "${relPath}".`,
    );
  }
  if (occurrences > 1 && !replaceAll) {
    throw new WorkspaceError(
      "EDIT_ERROR",
      `Teks target muncul ${occurrences} kali di "${relPath}". Sertakan konteks lebih panjang atau aktifkan replaceAll.`,
    );
  }

  const updated = replaceAll
    ? current.split(target).join(replacement)
    : current.replace(target, replacement);

  await atomicWriteUtf8(absPath, updated);
  return {
    path: relPath,
    replacements: replaceAll ? occurrences : 1,
    diffPreview: buildCompactDiff(current, updated),
  };
}

export function sanitizeDatasetFilename(rawName: string): string {
  const base = path.posix
    .basename(rawName.replace(/\\/g, "/"))
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 120);

  if (!base) {
    throw new WorkspaceError("INVALID_DATASET", "Nama file dataset tidak valid.");
  }

  if (base.toLowerCase() === "sources.json") {
    throw new WorkspaceError(
      "INVALID_DATASET",
      "Nama file SOURCES.json dicadangkan untuk catatan sumber dataset.",
    );
  }

  const ext = path.extname(base).toLowerCase();
  if (!DATASET_EXTS.has(ext)) {
    throw new WorkspaceError(
      "INVALID_DATASET",
      "Format dataset tidak didukung. Gunakan CSV, XLSX, atau JSON.",
    );
  }

  return base;
}

export function validateDatasetBuffer(filename: string, buffer: Buffer): string {
  if (buffer.length === 0) {
    throw new WorkspaceError("INVALID_DATASET", "File dataset kosong.");
  }
  if (buffer.length > DEFAULT_MAX_DATASET_BYTES) {
    throw new WorkspaceError(
      "INVALID_DATASET",
      "Ukuran dataset melebihi batas maksimal 50 MB.",
      413,
    );
  }

  const ext = path.extname(filename).toLowerCase();
  if (ext === ".xlsx") {
    const isZip =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;
    if (!isZip) {
      throw new WorkspaceError(
        "INVALID_DATASET",
        "Isi file tidak sesuai format XLSX valid (bukan arsip ZIP/OOXML).",
      );
    }
    return "xlsx";
  }

  const sampleLen = Math.min(buffer.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    if (buffer[i] === 0) {
      throw new WorkspaceError(
        "INVALID_DATASET",
        "File teks dataset mengandung byte biner yang tidak valid.",
      );
    }
  }

  if (ext === ".json") {
    try {
      const parsed = JSON.parse(buffer.toString("utf-8")) as unknown;
      if (parsed === null || typeof parsed !== "object") {
        throw new Error("bukan objek/array");
      }
    } catch {
      throw new WorkspaceError(
        "INVALID_DATASET",
        "File dataset JSON tidak valid atau rusak.",
      );
    }
    return "json";
  }

  return "csv";
}

export interface DatasetSourceEntry {
  filename: string;
  path: string;
  source: string;
  license: string;
  size: number;
  sha256: string;
  retrieved_at: string;
}

export async function saveRawDataset(params: {
  projectId: string;
  filename: string;
  buffer: Buffer;
  source: string;
  license: string;
  baseRoot?: string;
}): Promise<DatasetSourceEntry> {
  const safeName = sanitizeDatasetFilename(params.filename);
  validateDatasetBuffer(safeName, params.buffer);

  const relPath = `data/raw/${safeName}`;
  const { absPath, wsDir } = await resolveWorkspacePath(params.projectId, relPath, {
    baseRoot: params.baseRoot,
  });

  // File data asli tidak boleh ditimpa jika sudah ada.
  const existing = await stat(absPath).catch(() => null);
  if (existing) {
    throw new WorkspaceError(
      "RAW_IMMUTABLE",
      `Dataset "${safeName}" sudah ada di data/raw/. Data asli tidak boleh ditimpa — gunakan nama file berbeda.`,
      409,
    );
  }

  const tmpPath = `${absPath}.${randomUUID()}.tmp`;
  await writeFile(tmpPath, params.buffer);
  await rename(tmpPath, absPath);
  await chmod(absPath, 0o444).catch(() => undefined);

  const sha256 = createHash("sha256").update(params.buffer).digest("hex");
  const entry: DatasetSourceEntry = {
    filename: safeName,
    path: relPath,
    source: params.source.trim() || "tidak dicantumkan",
    license: params.license.trim() || "tidak ditentukan",
    size: params.buffer.length,
    sha256,
    retrieved_at: new Date().toISOString(),
  };

  const manifestAbs = path.join(wsDir, "data", "raw", "SOURCES.json");
  let existingEntries: DatasetSourceEntry[] = [];
  try {
    const rawManifest = await readFile(manifestAbs, "utf-8");
    const parsed = JSON.parse(rawManifest) as unknown;
    if (Array.isArray(parsed)) {
      existingEntries = parsed as DatasetSourceEntry[];
    }
  } catch {
    existingEntries = [];
  }

  existingEntries.push(entry);
  await atomicWriteUtf8(manifestAbs, JSON.stringify(existingEntries, null, 2));
  return entry;
}

export async function listRawDatasetSources(
  projectId: string,
  baseRoot: string = WORKSPACES_ROOT,
): Promise<DatasetSourceEntry[]> {
  const { wsDir } = await resolveWorkspacePath(projectId, "data/raw", {
    baseRoot,
    allowRoot: true,
  });
  const manifestAbs = path.join(wsDir, "data", "raw", "SOURCES.json");
  try {
    const text = await readFile(manifestAbs, "utf-8");
    const parsed = JSON.parse(text) as unknown;
    return Array.isArray(parsed) ? (parsed as DatasetSourceEntry[]) : [];
  } catch {
    return [];
  }
}

export async function removeWorkspace(
  projectId: string,
  baseRoot: string = WORKSPACES_ROOT,
): Promise<void> {
  let ws: string;
  try {
    ws = getWorkspaceDir(projectId, baseRoot);
  } catch {
    return;
  }
  const root = path.resolve(baseRoot);
  if (!ws.startsWith(`${root}${path.sep}`)) return;
  await rm(ws, { recursive: true, force: true }).catch(() => undefined);
}
