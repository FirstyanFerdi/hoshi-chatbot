import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { HarnessStepSpec } from "./loader";

export interface GateCheckResult {
  passed: boolean;
  checkedFiles: string[];
  missing: string[];
  invalid: string[];
  rawDataFiles: string[];
  chartFiles: string[];
  summary: string;
}

const DATASET_EXTENSIONS = new Set([".csv", ".xlsx", ".json"]);

function resolveInsideWorkspace(workspaceDir: string, relPath: string): string {
  const root = path.resolve(workspaceDir);
  const resolved = path.resolve(root, relPath);
  if (!resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error(`Jalur output tidak aman di luar workspace: "${relPath}"`);
  }
  return resolved;
}

async function listMatchingFiles(
  dirPath: string,
  predicate: (name: string) => boolean,
): Promise<string[]> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    const found: string[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || !predicate(entry.name)) continue;
      const st = await stat(path.join(dirPath, entry.name)).catch(() => null);
      if (st && st.size > 0) {
        found.push(entry.name);
      }
    }
    return found.sort();
  } catch {
    return [];
  }
}

export async function checkOperation1Gate(
  workspaceDir: string,
  operation1Steps: readonly HarnessStepSpec[],
  skipOutputs: ReadonlySet<string> = new Set(),
): Promise<GateCheckResult> {
  const checkedSet = new Set<string>();
  const missing: string[] = [];
  const invalid: string[] = [];

  for (const step of operation1Steps) {
    for (const relPath of step.expectedOutputs) {
      if (skipOutputs.has(relPath)) continue;
      if (checkedSet.has(relPath)) continue;
      checkedSet.add(relPath);

      let absPath: string;
      try {
        absPath = resolveInsideWorkspace(workspaceDir, relPath);
      } catch {
        invalid.push(`${relPath} (jalur tidak aman)`);
        continue;
      }

      const info = await stat(absPath).catch(() => null);
      if (!info || !info.isFile()) {
        missing.push(relPath);
        continue;
      }

      if (info.size === 0) {
        invalid.push(`${relPath} (file kosong)`);
        continue;
      }

      if (relPath.toLowerCase().endsWith(".json")) {
        try {
          const text = await readFile(absPath, "utf-8");
          const parsed = JSON.parse(text) as unknown;
          if (parsed === null || typeof parsed !== "object") {
            invalid.push(`${relPath} (bukan objek/array JSON valid)`);
          }
        } catch {
          invalid.push(`${relPath} (sintaks JSON rusak)`);
        }
      }
    }
  }

  // Pastikan ada minimal 1 file dataset nyata di data/raw/ (selain SOURCES.json).
  const rawDir = path.join(path.resolve(workspaceDir), "data", "raw");
  const rawDataFiles = await listMatchingFiles(rawDir, (name) => {
    if (name.toUpperCase() === "SOURCES.JSON") return false;
    return DATASET_EXTENSIONS.has(path.extname(name).toLowerCase());
  });
  if (rawDataFiles.length === 0) {
    missing.push("data/raw/*.{csv,xlsx,json} (dataset asli selain SOURCES.json)");
  }

  // Pastikan minimal 1 grafik PNG non-empty tersedia di artifacts/charts/.
  const chartsDir = path.join(path.resolve(workspaceDir), "artifacts", "charts");
  const chartFiles = await listMatchingFiles(chartsDir, (name) =>
    name.toLowerCase().endsWith(".png"),
  );
  if (chartFiles.length === 0) {
    missing.push("artifacts/charts/*.png (minimal 1 grafik visualisasi)");
  }

  const passed = missing.length === 0 && invalid.length === 0;
  const checkedFiles = Array.from(checkedSet).sort();
  const summary = passed
    ? `Gate Operasi 1 LULUS: ${checkedFiles.length} file wajib valid, ${rawDataFiles.length} dataset asli, ${chartFiles.length} grafik PNG.`
    : `Gate Operasi 1 GAGAL: ${missing.length} output belum ada, ${invalid.length} output tidak valid.`;

  return {
    passed,
    checkedFiles,
    missing,
    invalid,
    rawDataFiles,
    chartFiles,
    summary,
  };
}
