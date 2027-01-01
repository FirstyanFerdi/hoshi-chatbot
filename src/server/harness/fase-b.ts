import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import {
  harnessExperiments,
  harnessQaMessages,
  harnessRuns,
} from "@/server/db/schema";
import { getLLMAdapter } from "@/server/llm/registry";
import type { LLMAdapter, LLMProviderConfig } from "@/server/llm/types";
import { getProviderRuntimeConfig } from "@/server/services/providers";
import type {
  DataHealthBreakdownItem,
  DataHealthDTO,
  HarnessQaMessageDTO,
} from "@/lib/agent-types";
import { executePythonInSandbox } from "./python-runner";
import { ensureWorkspace, WORKSPACES_ROOT } from "./workspace";

export const DATA_HEALTH_WEIGHTS = {
  missing: 30,
  duplicates: 25,
  dtypes: 20,
  outliers: 25,
} as const;

export const DATA_HEALTH_FORMULA =
  "Skor = 30 × (1 − rasio_missing) + 25 × (1 − rasio_duplikat) + 20 × (1 − rasio_tipe_bermasalah) + 25 × (1 − rasio_outlier_IQR)";

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 1;
  return Math.min(1, Math.max(0, val));
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function computeDataHealthScore(input: {
  missingRatio: number;
  duplicateRatio: number;
  badDtypeRatio: number;
  outlierRatio: number;
}): {
  score: number;
  breakdown: DataHealthBreakdownItem[];
} {
  const mr = clamp01(input.missingRatio);
  const dr = clamp01(input.duplicateRatio);
  const br = clamp01(input.badDtypeRatio);
  const or = clamp01(input.outlierRatio);

  const ms = round2(DATA_HEALTH_WEIGHTS.missing * (1 - mr));
  const ds = round2(DATA_HEALTH_WEIGHTS.duplicates * (1 - dr));
  const bs = round2(DATA_HEALTH_WEIGHTS.dtypes * (1 - br));
  const os = round2(DATA_HEALTH_WEIGHTS.outliers * (1 - or));
  const total = Math.min(100, Math.max(0, round2(ms + ds + bs + os)));

  return {
    score: total,
    breakdown: [
      {
        key: "missing",
        label: "Nilai Hilang (Missing)",
        weight: DATA_HEALTH_WEIGHTS.missing,
        ratio: Math.round(mr * 10000) / 10000,
        score: ms,
        detail: `${(mr * 100).toFixed(2)}% sel kosong`,
      },
      {
        key: "duplicates",
        label: "Duplikat Baris",
        weight: DATA_HEALTH_WEIGHTS.duplicates,
        ratio: Math.round(dr * 10000) / 10000,
        score: ds,
        detail: `${(dr * 100).toFixed(2)}% baris duplikat`,
      },
      {
        key: "dtypes",
        label: "Konsistensi Tipe Data",
        weight: DATA_HEALTH_WEIGHTS.dtypes,
        ratio: Math.round(br * 10000) / 10000,
        score: bs,
        detail: `${(br * 100).toFixed(2)}% kolom bertipe campur/aneh`,
      },
      {
        key: "outliers",
        label: "Outlier (IQR 1.5×)",
        weight: DATA_HEALTH_WEIGHTS.outliers,
        ratio: Math.round(or * 10000) / 10000,
        score: os,
        detail: `${(or * 100).toFixed(2)}% sel numerik di luar pagar IQR`,
      },
    ],
  };
}

/**
 * Skrip Python deterministik untuk menghitung Data Health Score 0–100
 * sebelum cleaning (data/raw/*) dan sesudah cleaning (data/processed/clean_dataset.csv).
 * Tidak menyentuh test.csv.
 */
export function buildDataHealthScript(
  rawRelPath: string,
  afterRelPath: string | null,
): string {
  const safeRaw = JSON.stringify(rawRelPath);
  const safeAfter = JSON.stringify(afterRelPath);
  return `import datetime, json, os
import numpy as np
import pandas as pd

WEIGHTS = {"missing": 30, "duplicates": 25, "dtypes": 20, "outliers": 25}
FORMULA = ${JSON.stringify(DATA_HEALTH_FORMULA)}

def load_df(rel_path):
    ext = os.path.splitext(rel_path)[1].lower()
    if ext == ".csv":
        return pd.read_csv(rel_path)
    if ext == ".xlsx":
        return pd.read_excel(rel_path)
    if ext == ".json":
        return pd.read_json(rel_path)
    raise ValueError(f"Format tidak didukung: {ext}")

def evaluate_snapshot(rel_path):
    df = load_df(rel_path)
    rows, cols = int(df.shape[0]), int(df.shape[1])
    total_cells = max(rows * cols, 1)

    missing_cells = int(df.isna().sum().sum())
    missing_ratio = min(1.0, max(0.0, missing_cells / total_cells))

    dup_rows = int(df.duplicated().sum()) if rows > 0 else 0
    dup_ratio = min(1.0, max(0.0, dup_rows / max(rows, 1)))

    bad_dtype_cols = 0
    for c in df.columns:
        s = df[c].dropna()
        if len(s) == 0:
            continue
        if df[c].dtype == object:
            # Cek tipe Python campuran atau teks yang sebenarnya mayoritas numerik.
            type_cnt = int(s.map(lambda x: type(x).__name__).nunique())
            as_num = pd.to_numeric(s, errors="coerce")
            num_frac = float(as_num.notna().mean()) if len(s) > 0 else 0.0
            if type_cnt > 1 or num_frac >= 0.5:
                bad_dtype_cols += 1
    bad_dtype_ratio = min(1.0, max(0.0, bad_dtype_cols / max(cols, 1)))

    outlier_cells = 0
    numeric_cells = 0
    num_cols = [c for c in df.select_dtypes(include=["number"]).columns if df[c].dtype != bool]
    for c in num_cols:
        s = df[c].dropna()
        if len(s) == 0 or s.nunique() <= 5:
            continue
        numeric_cells += int(len(s))
        q1 = float(s.quantile(0.25))
        q3 = float(s.quantile(0.75))
        iqr = q3 - q1
        if iqr > 0:
            lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
            outlier_cells += int(((s < lo) | (s > hi)).sum())
    outlier_ratio = min(1.0, max(0.0, outlier_cells / max(numeric_cells, 1))) if numeric_cells > 0 else 0.0

    ms = round(WEIGHTS["missing"] * (1.0 - missing_ratio), 2)
    ds = round(WEIGHTS["duplicates"] * (1.0 - dup_ratio), 2)
    bs = round(WEIGHTS["dtypes"] * (1.0 - bad_dtype_ratio), 2)
    os_score = round(WEIGHTS["outliers"] * (1.0 - outlier_ratio), 2)
    score = round(min(100.0, max(0.0, ms + ds + bs + os_score)), 2)

    return {
        "file": rel_path,
        "rows": rows,
        "columns": cols,
        "total_cells": rows * cols,
        "missing_cells": missing_cells,
        "missing_ratio": round(missing_ratio, 4),
        "duplicate_rows": dup_rows,
        "duplicate_ratio": round(dup_ratio, 4),
        "bad_dtype_columns": bad_dtype_cols,
        "bad_dtype_ratio": round(bad_dtype_ratio, 4),
        "outlier_cells": outlier_cells,
        "outlier_ratio": round(outlier_ratio, 4),
        "score": score,
        "breakdown": [
            {"key": "missing", "label": "Nilai Hilang (Missing)", "weight": 30, "ratio": round(missing_ratio, 4), "score": ms, "detail": f"{missing_cells} dari {rows * cols} sel kosong"},
            {"key": "duplicates", "label": "Duplikat Baris", "weight": 25, "ratio": round(dup_ratio, 4), "score": ds, "detail": f"{dup_rows} dari {rows} baris duplikat"},
            {"key": "dtypes", "label": "Konsistensi Tipe Data", "weight": 20, "ratio": round(bad_dtype_ratio, 4), "score": bs, "detail": f"{bad_dtype_cols} dari {cols} kolom campur/numerik-sebagai-teks"},
            {"key": "outliers", "label": "Outlier (IQR 1.5×)", "weight": 25, "ratio": round(outlier_ratio, 4), "score": os_score, "detail": f"{outlier_cells} dari {numeric_cells} sel numerik di luar pagar IQR"},
        ],
    }

before_path = ${safeRaw}
after_path = ${safeAfter}
before = evaluate_snapshot(before_path) if before_path and os.path.exists(before_path) else None
after = evaluate_snapshot(after_path) if after_path and os.path.exists(after_path) else None
delta = round(after["score"] - before["score"], 2) if (before and after) else None

out = {
    "formula": FORMULA,
    "weights": WEIGHTS,
    "before": before,
    "after": after,
    "delta_score": delta,
    "computed_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
}
os.makedirs("state", exist_ok=True)
with open("state/data_health.json", "w", encoding="utf-8") as f:
    json.dump(out, f, indent=2)
print(json.dumps({"before": before["score"] if before else None, "after": after["score"] if after else None, "delta": delta}))
`;
}

export async function findPrimaryRawDataset(
  wsDir: string,
): Promise<{ relPath: string; filename: string; sha256: string } | null> {
  const rawDir = path.join(wsDir, "data", "raw");
  const entries = await readdir(rawDir, { withFileTypes: true }).catch(() => []);
  const datasetEntry = entries.find(
    (e) =>
      e.isFile() &&
      e.name.toUpperCase() !== "SOURCES.JSON" &&
      [".csv", ".xlsx", ".json"].includes(path.extname(e.name).toLowerCase()),
  );
  if (!datasetEntry) return null;

  let sha = "";
  const sourcesRaw = await readFile(path.join(rawDir, "SOURCES.json"), "utf-8").catch(
    () => "",
  );
  if (sourcesRaw) {
    try {
      const parsed = JSON.parse(sourcesRaw) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as { sources?: unknown[] })?.sources)
          ? (parsed as { sources: unknown[] }).sources
          : [];
      const match = list.find(
        (item) =>
          item &&
          typeof item === "object" &&
          (item as { filename?: string }).filename === datasetEntry.name,
      ) as { sha256?: string } | undefined;
      if (match?.sha256) sha = match.sha256;
    } catch {
      sha = "";
    }
  }
  if (!sha) {
    const buf = await readFile(path.join(rawDir, datasetEntry.name)).catch(() => null);
    if (buf) {
      sha = createHash("sha256").update(buf).digest("hex");
    }
  }
  return {
    relPath: `data/raw/${datasetEntry.name}`,
    filename: datasetEntry.name,
    sha256: sha || "unknown",
  };
}

export async function runDataHealthCheck(params: {
  runId: string;
  projectId: string;
  wsDir: string;
  signal?: AbortSignal;
}): Promise<DataHealthDTO | null> {
  const rawDs = await findPrimaryRawDataset(params.wsDir);
  if (!rawDs) return null;

  const cleanAbs = path.join(params.wsDir, "data", "processed", "clean_dataset.csv");
  const cleanInfo = await stat(cleanAbs).catch(() => null);
  const afterRel =
    cleanInfo && cleanInfo.isFile() && cleanInfo.size > 0
      ? "data/processed/clean_dataset.csv"
      : null;

  const relScript = "scripts/compute_data_health.py";
  await mkdir(path.join(params.wsDir, "scripts"), { recursive: true });
  await writeFile(
    path.join(params.wsDir, relScript),
    buildDataHealthScript(rawDs.relPath, afterRel),
    "utf-8",
  );

  const execId = `dh-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const res = await executePythonInSandbox({
    executionId: execId,
    projectId: params.projectId,
    scriptPath: relScript,
    timeoutSec: 60,
    cpus: 1,
    memoryMb: 1024,
    signal: params.signal,
  }).catch(() => null);

  if (!res || res.exitCode !== 0) return null;
  const rawJson = await readFile(
    path.join(params.wsDir, "state", "data_health.json"),
    "utf-8",
  ).catch(() => "");
  if (!rawJson) return null;

  try {
    const parsed = JSON.parse(rawJson) as DataHealthDTO;
    const db = getDb();
    await db
      .update(harnessRuns)
      .set({
        dataHealthJson: parsed as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(harnessRuns.id, params.runId));
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Mencatat kandidat model dari training_summary.json (+ selection, leakage gap,
 * dan test_metrics HANYA untuk model terpilih) ke tabel harness_experiments.
 */
export async function recordRunExperiments(params: {
  runId: string;
  projectId: string;
  randomSeed: number;
  wsDir: string;
  parentExperimentId?: string | null;
}): Promise<number> {
  const sumRaw = await readFile(
    path.join(params.wsDir, "models", "candidates", "training_summary.json"),
    "utf-8",
  ).catch(() => "");
  if (!sumRaw) return 0;

  let summary: {
    problem_type?: string;
    target_column?: string;
    primary_metric?: string;
    candidates?: Array<Record<string, unknown>>;
  };
  try {
    summary = JSON.parse(sumRaw) as typeof summary;
  } catch {
    return 0;
  }

  const candidates = Array.isArray(summary.candidates) ? summary.candidates : [];
  if (candidates.length === 0) return 0;

  const selRaw = await readFile(
    path.join(params.wsDir, "models", "best", "selection.json"),
    "utf-8",
  ).catch(() => "");
  const selection = selRaw
    ? (JSON.parse(selRaw) as Record<string, unknown>)
    : null;

  const leakRaw = await readFile(
    path.join(params.wsDir, "models", "best", "leakage_audit.json"),
    "utf-8",
  ).catch(() => "");
  const leakAudit = leakRaw
    ? (JSON.parse(leakRaw) as {
        candidates?: Array<{
          name?: string;
          algorithm?: string;
          train_metric?: number | null;
          gap?: number | null;
        }>;
      })
    : null;

  const testRaw = await readFile(
    path.join(params.wsDir, "models", "best", "test_metrics.json"),
    "utf-8",
  ).catch(() => "");
  const testObj = testRaw
    ? (JSON.parse(testRaw) as {
        test_metrics?: Record<string, number | string>;
        metrics?: Record<string, number | string>;
      })
    : null;

  const rawDs = await findPrimaryRawDataset(params.wsDir);
  const problemType = String(summary.problem_type ?? "classification");
  const primaryMetric = String(
    summary.primary_metric ?? (problemType === "regression" ? "rmse" : "f1_macro"),
  );
  const targetColumn = String(summary.target_column ?? "target");
  const selectedName = String(selection?.selected_model ?? "").toLowerCase();
  const selectedAlgo = String(selection?.algorithm ?? "").toLowerCase();

  const db = getDb();
  await db
    .delete(harnessExperiments)
    .where(eq(harnessExperiments.runId, params.runId));

  const rows = candidates.map((cand) => {
    const modelName = String(cand.name ?? cand.algorithm ?? "model");
    const algorithm = String(cand.algorithm ?? modelName);
    const isBaseline =
      Boolean(cand.is_baseline ?? cand.isBaseline) ||
      /dummy|baseline/i.test(`${modelName} ${algorithm}`);
    const isSelected =
      Boolean(selectedName || selectedAlgo) &&
      (modelName.toLowerCase() === selectedName ||
        algorithm.toLowerCase() === selectedAlgo);

    const leakCand = leakAudit?.candidates?.find(
      (c) =>
        (c.name ?? "").toLowerCase() === modelName.toLowerCase() ||
        (c.algorithm ?? "").toLowerCase() === algorithm.toLowerCase(),
    );

    const valMetrics =
      ((cand.validation_metrics ?? cand.validationMetrics ?? {}) as Record<
        string,
        number | string
      >);
    const trainMetricsRaw =
      ((cand.train_metrics ?? cand.trainMetrics ?? {}) as Record<
        string,
        number | string
      >);
    const trainMetrics =
      Object.keys(trainMetricsRaw).length > 0
        ? trainMetricsRaw
        : leakCand?.train_metric !== null && leakCand?.train_metric !== undefined
          ? { [primaryMetric]: leakCand.train_metric }
          : {};

    const rawGap = cand.overfitting_gap ?? cand.overfittingGap ?? leakCand?.gap;
    const overfittingGap =
      typeof rawGap === "number" && Number.isFinite(rawGap) ? rawGap : null;

    const rawDur = cand.train_duration_ms ?? cand.trainDurationMs;
    const trainDurationMs =
      typeof rawDur === "number" && Number.isFinite(rawDur) && rawDur >= 0
        ? Math.round(rawDur)
        : null;

    const rawSeed = cand.random_seed ?? cand.randomSeed;
    const seed =
      typeof rawSeed === "number" && Number.isInteger(rawSeed)
        ? rawSeed
        : params.randomSeed;

    const testMetricsForRow = isSelected
      ? (testObj?.test_metrics ?? testObj?.metrics ?? null)
      : null;

    return {
      runId: params.runId,
      projectId: params.projectId,
      datasetFilename: rawDs?.filename ?? "unknown",
      datasetSha256: rawDs?.sha256 ?? "unknown",
      problemType,
      targetColumn,
      modelName,
      algorithm,
      isBaseline,
      isSelected,
      params:
        cand.params && typeof cand.params === "object"
          ? (cand.params as Record<string, unknown>)
          : {},
      randomSeed: seed,
      primaryMetricName: primaryMetric,
      validationMetrics: valMetrics,
      trainMetrics,
      testMetrics: testMetricsForRow,
      overfittingGap,
      trainDurationMs,
      modelArtifactPath:
        typeof cand.artifact === "string"
          ? cand.artifact
          : isSelected
            ? "models/best/model.joblib"
            : null,
      parentExperimentId: params.parentExperimentId ?? null,
    };
  });

  await db.insert(harnessExperiments).values(rows);
  return rows.length;
}

// --- Fitur #9: Tanya Data dengan Bahasa Biasa ---

export function isSafeQaPythonCode(code: string): {
  safe: boolean;
  reason?: string;
} {
  if (!code.trim()) {
    return { safe: false, reason: "Kode Python kosong." };
  }
  if (/test\.csv/i.test(code)) {
    return {
      safe: false,
      reason:
        "Akses ke test.csv dilarang pada fitur Tanya Data agar evaluasi akhir tetap jujur dan tidak bocor.",
    };
  }
  if (/data\/raw\/.*['"]\s*,\s*['"]w/i.test(code) || /to_csv\s*\(\s*['"]data\/raw/i.test(code)) {
    return {
      safe: false,
      reason: "Menulis ke folder data/raw/ dilarang karena data asli bersifat read-only.",
    };
  }
  if (
    /\b(subprocess|socket|urllib|requests|http\.client|ctypes|__import__|eval|exec)\s*\(|\b(subprocess|socket|urllib|requests|http\.client|ctypes|shutil\.rmtree|os\.system|os\.popen|os\.remove|os\.unlink)\b|\.unlink\s*\(/i.test(
      code,
    )
  ) {
    return {
      safe: false,
      reason:
        "Modul jaringan, eksekusi dinamis, atau operasi hapus/proses eksternal tidak diizinkan pada Tanya Data.",
    };
  }
  return { safe: true };
}

export function extractPythonCodeBlock(text: string): string {
  const match = /```(?:python|py)?\s*\r?\n([\s\S]*?)```/i.exec(text);
  if (match?.[1]) return match[1].trim();
  if (/^\s*(import |from |df\s*=)/m.test(text)) return text.trim();
  return "";
}

export function parseQaStdout(stdout: string): {
  cleanStdout: string;
  table: Array<Record<string, unknown>> | null;
} {
  const lines = stdout.split(/\r?\n/);
  let table: Array<Record<string, unknown>> | null = null;
  const kept: string[] = [];

  for (const line of lines) {
    if (line.startsWith("__TABLE__:")) {
      const jsonPart = line.slice("__TABLE__:".length).trim();
      try {
        const parsed = JSON.parse(jsonPart) as unknown;
        if (Array.isArray(parsed)) {
          table = parsed
            .filter((row): row is Record<string, unknown> =>
              Boolean(row && typeof row === "object" && !Array.isArray(row)),
            )
            .slice(0, 100);
        }
      } catch {
        kept.push(line);
      }
      continue;
    }
    kept.push(line);
  }

  return { cleanStdout: kept.join("\n").trim(), table };
}

export interface QaDeps {
  baseRoot?: string;
  getAdapter?: (type: LLMProviderConfig["type"]) => LLMAdapter;
  getProviderCfg?: (providerId: string) => Promise<LLMProviderConfig | null>;
}

async function listQaCharts(wsDir: string): Promise<Map<string, number>> {
  const dir = path.join(wsDir, "artifacts", "charts");
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const map = new Map<string, number>();
  for (const e of entries) {
    if (!e.isFile()) continue;
    if (!/^qa_.*\.(png|jpg|jpeg)$/i.test(e.name)) continue;
    const st = await stat(path.join(dir, e.name)).catch(() => null);
    if (st) map.set(`artifacts/charts/${e.name}`, st.mtimeMs);
  }
  return map;
}

export async function answerDataQuestion(
  params: { runId: string; question: string },
  deps: QaDeps = {},
): Promise<HarnessQaMessageDTO> {
  const baseRoot = deps.baseRoot ?? WORKSPACES_ROOT;
  const db = getDb();
  const [run] = await db
    .select()
    .from(harnessRuns)
    .where(eq(harnessRuns.id, params.runId))
    .limit(1);
  if (!run) {
    throw new Error("Run Data Agent tidak ditemukan.");
  }
  if (!run.providerId) {
    throw new Error("Provider LLM untuk run ini tidak tersedia.");
  }

  const providerCfg = await (deps.getProviderCfg ?? getProviderRuntimeConfig)(
    run.providerId,
  );
  if (!providerCfg) {
    throw new Error("Konfigurasi provider LLM tidak dapat dimuat.");
  }
  const adapter = (deps.getAdapter ?? getLLMAdapter)(providerCfg.type);
  const wsDir = await ensureWorkspace(run.projectId, baseRoot);

  const cleanExists = Boolean(
    await stat(path.join(wsDir, "data", "processed", "clean_dataset.csv")).catch(
      () => null,
    ),
  );
  const rawDs = await findPrimaryRawDataset(wsDir);
  const datasetHint = cleanExists
    ? "data/processed/clean_dataset.csv"
    : rawDs?.relPath ?? "";

  if (!datasetHint) {
    throw new Error(
      "Belum ada dataset di workspace. Unggah atau jalankan langkah dataset terlebih dahulu.",
    );
  }

  // Ambil header kolom dataset agar kode LLM langsung akurat (tanpa menebak nama kolom).
  let headerSample = "";
  if (datasetHint.toLowerCase().endsWith(".csv")) {
    const rawCsv = await readFile(path.join(wsDir, datasetHint), "utf-8").catch(() => "");
    headerSample = rawCsv.split(/\r?\n/).slice(0, 4).join("\n").slice(0, 1200);
  }

  const codeGenPrompt = [
    "Kamu adalah asisten Python data analyst. Jawab pertanyaan pengguna dengan menulis SATU blok kode ```python``` yang membaca dataset.",
    `Dataset utama tersedia di: ${datasetHint}`,
    headerSample ? `Cuplikan 4 baris pertama:\n${headerSample}` : "",
    "ATURAN WAJIB:",
    "1. DILARANG membaca atau menyebut data/processed/test.csv.",
    "2. DILARANG menulis ke data/raw/.",
    "3. Gunakan pandas/numpy/matplotlib (Agg backend) yang sudah terpasang di sandbox.",
    "4. Jika jawaban berbentuk tabel, cetak SATU baris JSON array diawali persis `__TABLE__:` (maks 50 baris, gunakan .to_dict(orient='records') dan default=str).",
    "5. Jika pertanyaan meminta grafik atau visualisasi sangat membantu, simpan ke `artifacts/charts/qa_<nama_singkat>.png`.",
    "6. Cetak angka penting secara jelas ke stdout agar bisa diringkas.",
    "7. Balas HANYA satu blok ```python ... ``` tanpa narasi tambahan.",
  ]
    .filter(Boolean)
    .join("\n");

  let llmCodeResp = "";
  for await (const ev of adapter.stream(
    { ...providerCfg, timeoutMs: 60_000 },
    {
      model: run.model,
      systemPrompt: codeGenPrompt,
      messages: [{ role: "user", content: params.question }],
      temperature: 0.1,
      maxTokens: 1200,
    },
  )) {
    if (ev.type === "delta") llmCodeResp += ev.text;
    else if (ev.type === "error") throw new Error(`Error LLM: ${ev.message}`);
  }

  const code = extractPythonCodeBlock(llmCodeResp);
  const safety = isSafeQaPythonCode(code);
  if (!safety.safe) {
    const [saved] = await db
      .insert(harnessQaMessages)
      .values({
        runId: run.id,
        projectId: run.projectId,
        question: params.question,
        answerText: `Permintaan diblokir oleh guard keamanan: ${safety.reason}`,
        code,
        stdout: "",
        tableJson: null,
        chartPaths: [],
        exitCode: -1,
        durationMs: 0,
      })
      .returning();
    return toQaDTO(saved!);
  }

  const beforeCharts = await listQaCharts(wsDir);
  const relScript = `scripts/qa_${Date.now()}.py`;
  await mkdir(path.join(wsDir, "scripts"), { recursive: true });
  await writeFile(path.join(wsDir, relScript), code, "utf-8");

  const execId = `qa-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const execRes = await executePythonInSandbox({
    executionId: execId,
    projectId: run.projectId,
    scriptPath: relScript,
    timeoutSec: 60,
    cpus: 1,
    memoryMb: 1024,
  });

  const afterCharts = await listQaCharts(wsDir);
  const newCharts: string[] = [];
  for (const [p, mtime] of afterCharts.entries()) {
    const prev = beforeCharts.get(p);
    if (prev === undefined || mtime > prev) {
      newCharts.push(p);
    }
  }

  const parsedOut = parseQaStdout(execRes.stdout ?? "");
  let answerText = "";
  if (execRes.exitCode !== 0 || execRes.timedOut) {
    answerText = `Eksekusi kode di sandbox gagal (${execRes.timedOut ? "timeout 60 dtk" : `exit ${execRes.exitCode}`}): ${(execRes.stderr || parsedOut.cleanStdout || "Error tidak diketahui").slice(0, 600)}`;
  } else {
    let summaryResp = "";
    const sumPrompt =
      "Kamu merangkum hasil eksekusi Python untuk pengguna dalam Bahasa Indonesia singkat & jelas. HANYA kutip angka yang benar-benar ada di stdout/tabel berikut; JANGAN mengarang angka baru.";
    const userContent = [
      `Pertanyaan: ${params.question}`,
      `stdout:\n${parsedOut.cleanStdout.slice(0, 3000) || "(kosong)"}`,
      parsedOut.table
        ? `Tabel JSON (${parsedOut.table.length} baris):\n${JSON.stringify(parsedOut.table.slice(0, 10))}`
        : "",
      newCharts.length > 0 ? `Grafik dibuat: ${newCharts.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    try {
      for await (const ev of adapter.stream(
        { ...providerCfg, timeoutMs: 45_000 },
        {
          model: run.model,
          systemPrompt: sumPrompt,
          messages: [{ role: "user", content: userContent }],
          temperature: 0.2,
          maxTokens: 500,
        },
      )) {
        if (ev.type === "delta") summaryResp += ev.text;
        else if (ev.type === "error") break;
      }
    } catch {
      summaryResp = "";
    }

    answerText =
      summaryResp.trim() ||
      (parsedOut.cleanStdout
        ? `Hasil eksekusi:\n${parsedOut.cleanStdout.slice(0, 1200)}`
        : parsedOut.table
          ? `Berhasil menghasilkan tabel dengan ${parsedOut.table.length} baris.`
          : "Kode selesai dieksekusi tanpa output teks.");
  }

  const [saved] = await db
    .insert(harnessQaMessages)
    .values({
      runId: run.id,
      projectId: run.projectId,
      question: params.question,
      answerText,
      code,
      stdout: parsedOut.cleanStdout.slice(0, 8000),
      tableJson: parsedOut.table,
      chartPaths: newCharts,
      exitCode: execRes.timedOut ? 124 : execRes.exitCode,
      durationMs: Math.round(execRes.durationMs ?? 0),
    })
    .returning();

  return toQaDTO(saved!);
}

export function toQaDTO(row: typeof harnessQaMessages.$inferSelect): HarnessQaMessageDTO {
  return {
    id: row.id,
    runId: row.runId,
    projectId: row.projectId,
    question: row.question,
    answerText: row.answerText,
    code: row.code,
    stdout: row.stdout,
    tableJson: row.tableJson ?? null,
    chartPaths: row.chartPaths ?? [],
    exitCode: row.exitCode,
    durationMs: row.durationMs,
    createdAt: row.createdAt.toISOString(),
  };
}
