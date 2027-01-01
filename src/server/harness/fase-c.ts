import { createHash } from "node:crypto";
import { chmod, copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import {
  deployedModels,
  harnessComparisons,
  harnessEvents,
  harnessExperiments,
  harnessRuns,
  projects,
} from "@/server/db/schema";
import type {
  ComparisonSideSummaryDTO,
  HarnessComparisonDTO,
  HarnessPlanDTO,
} from "@/lib/agent-types";
import type { CreateComparisonInput } from "@/lib/validators/agent";
import { applyPlanEdits, buildDefaultPlan } from "./intelligence";
import { loadHarnessDocuments } from "./loader";
import { executePythonInSandbox } from "./python-runner";
import { createAgentRun, startRunInBackground } from "./orchestrator";
import { ensureWorkspace, removeWorkspace, WORKSPACES_ROOT } from "./workspace";

export const NOTEBOOK_SCRIPT_ORDER = [
  { rel: "scripts/01_inspect.py", title: "1. Inspeksi Awal Dataset" },
  { rel: "scripts/02_clean.py", title: "2. Pembersihan Data (Tanpa Leakage)" },
  { rel: "scripts/compute_data_health.py", title: "3. Data Health Score (0–100)" },
  { rel: "scripts/03_eda.py", title: "4. Exploratory Data Analysis (EDA)" },
  { rel: "scripts/04_stat_tests.py", title: "5. Uji Statistik Lanjut" },
  { rel: "scripts/05_visualize.py", title: "6. Visualisasi EDA" },
  { rel: "scripts/06_split.py", title: "7. Split Train / Validation / Test" },
  { rel: "scripts/preprocessing.py", title: "8. Modul Preprocessing (Fit Train-Only)", writeFile: true },
  { rel: "scripts/07_train.py", title: "9. Pelatihan Baseline & Kandidat Model" },
  { rel: "scripts/audit_leakage_overfitting.py", title: "10. Audit Data Leakage & Overfitting" },
  { rel: "scripts/05_compare.py", title: "11. Perbandingan Model (Validation Set)" },
  { rel: "scripts/06_select.py", title: "12. Pemilihan Model Terbaik (Validation)" },
  { rel: "scripts/explain_model.py", title: "13. Penjelasan Model (SHAP / Feature Importance)" },
  { rel: "scripts/08_eval_test.py", title: "14. Evaluasi Akhir Test Set (1×)" },
] as const;

/**
 * Normalisasi karakter Unicode umum ke ASCII aman untuk font Helvetica reportlab.
 */
export function buildReportGeneratorScript(
  format: "pdf" | "docx",
  meta: {
    goal: string;
    model: string;
    randomSeed: number;
    datasetFilename: string;
    datasetSource: string;
    datasetLicense: string;
    datasetSha256: string;
  },
): string {
  const safeMeta = JSON.stringify(JSON.stringify(meta));
  const safeFormat = JSON.stringify(format);
  return `import json, os, re

META = json.loads(${safeMeta})
FORMAT = ${safeFormat}

def read_json(rel):
    if not os.path.exists(rel):
        return None
    try:
        with open(rel, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None

def read_text(rel, limit=4000):
    if not os.path.exists(rel):
        return ""
    try:
        with open(rel, "r", encoding="utf-8", errors="ignore") as f:
            return f.read().strip()[:limit]
    except Exception:
        return ""

def ascii_safe(s):
    if s is None:
        return ""
    t = str(s)
    repl = {
        "∩": " n ", "Δ": "Delta ", "ρ": "rho", "≥": ">=", "≤": "<=",
        "→": "->", "×": "x", "−": "-", "–": "-", "—": "-", "·": "*",
        "“": '"', "”": '"', "‘": "'", "’": "'", "…": "...",
    }
    for k, v in repl.items():
        t = t.replace(k, v)
    return t.encode("latin-1", errors="replace").decode("latin-1")

def strip_md(s):
    s = re.sub(r"^#{1,6}\\s*", "", s, flags=re.MULTILINE)
    s = s.replace("**", "").replace("\`", "")
    return s.strip()

data_health = read_json("state/data_health.json")
training = read_json("models/candidates/training_summary.json")
leakage = read_json("models/best/leakage_audit.json")
selection = read_json("models/best/selection.json")
test_metrics = read_json("models/best/test_metrics.json")
explain = read_json("models/best/explainability.json")

rep_inspect = read_text("reports/01_inspeksi_data.md", 2500)
rep_clean = read_text("reports/02_pembersihan.md", 2500)
rep_eda = read_text("reports/03_eda.md", 3000)
rep_stat = read_text("reports/04_uji_statistik.md", 2500)
rep_analysis = read_text("reports/laporan_analisis.md", 3000)
rep_model = read_text("reports/laporan_pemodelan.md", 3000)

charts = []
if os.path.isdir("artifacts/charts"):
    for fn in sorted(os.listdir("artifacts/charts")):
        if fn.lower().endswith(".png"):
            full = os.path.join("artifacts/charts", fn)
            if os.path.getsize(full) > 0:
                charts.append((fn, full))

sections = []
sections.append(("1. Tujuan Analisis & Konfigurasi", [
    f"Tujuan: {META['goal']}",
    f"Model LLM Agent: {META['model']}",
    f"Random Seed Reprodusibilitas: {META['randomSeed']}",
]))
sections.append(("2. Sumber Data & Lisensi", [
    f"Dataset: {META['datasetFilename']}",
    f"SHA-256: {META['datasetSha256']}",
    f"Sumber: {META['datasetSource']}",
    f"Lisensi: {META['datasetLicense']}",
    "Catatan: Folder data/raw/ bersifat read-only dan tidak pernah dimodifikasi selama pipeline.",
]))

dh_lines = []
if data_health:
    b = data_health.get("before") or {}
    a = data_health.get("after") or {}
    dh_lines.append(f"Rumus: {data_health.get('formula', '-')}")
    dh_lines.append(f"Skor Sebelum Cleaning: {b.get('score', '-')} / 100 ({b.get('rows', '-')}x{b.get('columns', '-')})")
    dh_lines.append(f"Skor Sesudah Cleaning: {a.get('score', '-')} / 100 ({a.get('rows', '-')}x{a.get('columns', '-')})")
    dh_lines.append(f"Delta Perubahan: {data_health.get('delta_score', '-')}")
if rep_inspect:
    dh_lines.append("Ringkasan Inspeksi:\\n" + strip_md(rep_inspect))
if rep_clean:
    dh_lines.append("Ringkasan Pembersihan:\\n" + strip_md(rep_clean))
if not dh_lines:
    dh_lines.append("Belum ada data pembersihan/Data Health Score di workspace ini.")
sections.append(("3. Data Health Score & Pembersihan Data", dh_lines))

eda_lines = []
if rep_eda:
    eda_lines.append(strip_md(rep_eda))
if rep_stat:
    eda_lines.append(strip_md(rep_stat))
if rep_analysis:
    eda_lines.append(strip_md(rep_analysis))
if not eda_lines:
    eda_lines.append("Ringkasan EDA dan uji statistik belum tersedia.")
sections.append(("4. EDA & Uji Statistik", eda_lines))

leak_lines = []
if leakage:
    leak_lines.append(f"Risiko keseluruhan: {str(leakage.get('overall_risk', '-')).upper()}")
    leak_lines.append(f"Overlap baris eksak train n val: {leakage.get('exact_train_val_overlap', 0)}")
    leak_lines.append(f"Korelasi ekstrem (|r| >= 0.98): {len(leakage.get('extreme_correlations', []))}")
    leak_lines.append(f"Test set disentuh: {'YA' if leakage.get('checked_test_set') else 'TIDAK'}")
    for rec in leakage.get("recommendations", []):
        leak_lines.append(f"- {rec}")
else:
    leak_lines.append("Audit data leakage & overfitting belum tersedia.")
sections.append(("5. Audit Data Leakage & Overfitting", leak_lines))

model_table_rows = None
model_lines = []
if training and isinstance(training.get("candidates"), list):
    pm = training.get("primary_metric", "f1_macro")
    model_lines.append(f"Metrik utama (validation set): {pm} | Jenis masalah: {training.get('problem_type', '-')}")
    model_table_rows = [["Algoritma", "Peran", f"Val ({pm})", "Waktu (ms)", "Gap"]]
    sel_algo = (selection or {}).get("algorithm", "")
    for c in training["candidates"]:
        role = "Terpilih" if c.get("algorithm") == sel_algo else ("Baseline" if c.get("is_baseline") else "Kandidat")
        vm = (c.get("validation_metrics") or {}).get(pm, "-")
        vm_s = f"{vm:.4f}" if isinstance(vm, (int, float)) else str(vm)
        dur = str(c.get("train_duration_ms", "-"))
        gp = c.get("overfitting_gap")
        gp_s = f"{gp:+.4f}" if isinstance(gp, (int, float)) else "-"
        model_table_rows.append([str(c.get("algorithm", "-")), role, vm_s, dur, gp_s])
if selection:
    model_lines.append(f"Model terpilih (murni dari validation): {selection.get('algorithm', '-')}")
    model_lines.append(f"Alasan: {selection.get('selection_reason', '-')}")
if not model_lines:
    model_lines.append("Belum ada hasil pelatihan kandidat model.")
sections.append(("6. Leaderboard & Pemilihan Model", model_lines))

test_lines = []
if test_metrics:
    tm = test_metrics.get("test_metrics") or test_metrics
    test_lines.append("Hasil evaluasi akhir SATU KALI pada test set:")
    for k, v in tm.items():
        if isinstance(v, (int, float, str)):
            vs = f"{v:.4f}" if isinstance(v, float) else str(v)
            test_lines.append(f"- {k}: {vs}")
else:
    test_lines.append("Evaluasi test set 1x belum dijalankan.")
sections.append(("7. Evaluasi Akhir Test Set (1x)", test_lines))

exp_lines = []
if explain:
    exp_lines.append(f"Metode: {explain.get('method_used', '-')} (SHAP aktif: {'Ya' if explain.get('shap_supported') else 'Tidak'})")
    if explain.get("fallback_reason"):
        exp_lines.append(f"Catatan fallback: {explain['fallback_reason']}")
    exp_lines.append(str(explain.get("plain_summary_id", "")))
    for i, f in enumerate(explain.get("top_features", [])[:10], 1):
        exp_lines.append(f"{i}. {f.get('feature')}: {f.get('importance')} ({f.get('direction', '-')})")
else:
    exp_lines.append("Penjelasan model (Feature Importance / SHAP) belum tersedia.")
sections.append(("8. Penjelasan Model (Feature Importance & SHAP)", exp_lines))

lim_lines = [
    "1. Seluruh angka berasal dari eksekusi kode nyata di sandbox Docker terisolasi.",
    "2. Korelasi dan nilai SHAP/importance menggambarkan asosiasi prediktif, bukan hubungan kausal.",
    "3. Hasil model sangat bergantung pada ukuran, keterwakilan, dan lisensi dataset sumber.",
]
if rep_model:
    lim_lines.append("Ringkasan Laporan Pemodelan:\\n" + strip_md(rep_model)[:1500])
sections.append(("9. Keterbatasan & Catatan Kejujuran Metodologi", lim_lines))

os.makedirs("reports", exist_ok=True)

if FORMAT == "pdf":
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib import colors
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image as RLImage

    out_path = "reports/laporan_lengkap.pdf"
    doc = SimpleDocTemplate(out_path, pagesize=A4, rightMargin=40, leftMargin=40, topMargin=40, bottomMargin=40)
    styles = getSampleStyleSheet()
    title_st = ParagraphStyle("HoshiTitle", parent=styles["Title"], textColor=colors.HexColor("#222220"), fontSize=18)
    h_st = ParagraphStyle("HoshiH2", parent=styles["Heading2"], textColor=colors.HexColor("#FF6200"), fontSize=12, spaceBefore=10, spaceAfter=4)
    p_st = ParagraphStyle("HoshiBody", parent=styles["Normal"], fontSize=9.2, leading=13, spaceAfter=3)

    story = [
        Paragraph(ascii_safe("HOSHI Data Agent - Laporan Analisis & Pemodelan"), title_st),
        Spacer(1, 8),
    ]
    for sec_title, paras in sections:
        story.append(Paragraph(ascii_safe(sec_title), h_st))
        for p in paras:
            for line in ascii_safe(p).splitlines():
                if line.strip():
                    safe_line = line.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                    story.append(Paragraph(safe_line, p_st))
        if sec_title.startswith("6.") and model_table_rows:
            tbl = Table([[ascii_safe(cell) for cell in r] for r in model_table_rows], repeatRows=1)
            tbl.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#222220")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTSIZE", (0, 0), (-1, -1), 8.2),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#D2CCC0")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#FBF8F0"), colors.white]),
            ]))
            story.append(Spacer(1, 4))
            story.append(tbl)
            story.append(Spacer(1, 4))

    if charts:
        story.append(Paragraph("10. Lampiran Grafik Hasil Eksekusi", h_st))
        for fname, fpath in charts[:8]:
            story.append(Paragraph(ascii_safe(fname), p_st))
            try:
                img = RLImage(fpath, width=460, height=250, kind="proportional")
                story.append(img)
                story.append(Spacer(1, 8))
            except Exception as exc:
                story.append(Paragraph(ascii_safe(f"Gagal memuat grafik {fname}: {exc}"), p_st))

    doc.build(story)
    print(json.dumps({"format": "pdf", "path": out_path, "bytes": os.path.getsize(out_path)}))
else:
    from docx import Document
    from docx.shared import Inches

    out_path = "reports/laporan_lengkap.docx"
    d = Document()
    d.add_heading("HOSHI Data Agent - Laporan Analisis & Pemodelan", level=0)
    for sec_title, paras in sections:
        d.add_heading(sec_title, level=1)
        for p in paras:
            for line in p.splitlines():
                if line.strip():
                    d.add_paragraph(line)
        if sec_title.startswith("6.") and model_table_rows:
            t = d.add_table(rows=len(model_table_rows), cols=len(model_table_rows[0]))
            t.style = "Light Grid Accent 1"
            for r_idx, row in enumerate(model_table_rows):
                for c_idx, val in enumerate(row):
                    t.cell(r_idx, c_idx).text = str(val)

    if charts:
        d.add_heading("10. Lampiran Grafik Hasil Eksekusi", level=1)
        for fname, fpath in charts[:8]:
            d.add_paragraph(fname)
            try:
                d.add_picture(fpath, width=Inches(5.8))
            except Exception as exc:
                d.add_paragraph(f"Gagal memuat grafik {fname}: {exc}")

    d.save(out_path)
    print(json.dumps({"format": "docx", "path": out_path, "bytes": os.path.getsize(out_path)}))
`;
}

export function buildNotebookGeneratorScript(meta: {
  goal: string;
  randomSeed: number;
  model: string;
}): string {
  const safeMeta = JSON.stringify(JSON.stringify(meta));
  const safeOrder = JSON.stringify(JSON.stringify(NOTEBOOK_SCRIPT_ORDER));
  return `import json, os
import nbformat
from nbformat.v4 import new_notebook, new_markdown_cell, new_code_cell

META = json.loads(${safeMeta})
ORDER = json.loads(${safeOrder})

nb = new_notebook(metadata={
    "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
    "language_info": {"name": "python", "version": "3.12"},
})

cells = [
    new_markdown_cell(
        f"# HOSHI Data Agent — Pipeline Reprodusibel\\n\\n"
        f"- **Tujuan**: {META['goal']}\\n"
        f"- **Model LLM**: {META['model']}\\n"
        f"- **Random Seed**: \`{META['randomSeed']}\`\\n\\n"
        f"Sel di bawah disusun otomatis dari skrip Python nyata yang dieksekusi di workspace (tanpa mengarang hasil). Jalankan berurutan dari atas ke bawah."
    )
]

included = []
for item in ORDER:
    rel = item["rel"]
    if not os.path.exists(rel):
        continue
    code = open(rel, "r", encoding="utf-8", errors="ignore").read().strip()
    if not code:
        continue
    cells.append(new_markdown_cell(f"## {item['title']}\\n\\nSumber: \`{rel}\`"))
    if item.get("writeFile"):
        os_dir = os.path.dirname(rel) or "."
        cells.append(new_code_cell(
            f"import os\\nos.makedirs({os_dir!r}, exist_ok=True)\\n"
            f"with open({rel!r}, 'w', encoding='utf-8') as _f:\\n"
            f"    _f.write({code!r})\\nprint('wrote', {rel!r})"
        ))
    else:
        cells.append(new_code_cell(code))
    included.append(rel)

if len(included) == 0:
    cells.append(new_markdown_cell("_Belum ada skrip Python yang tersedia di folder \`scripts/\` pada run ini._"))

nb["cells"] = cells
nbformat.validate(nb)

os.makedirs("artifacts/notebook", exist_ok=True)
out_path = "artifacts/notebook/hoshi_pipeline.ipynb"
with open(out_path, "w", encoding="utf-8") as f:
    nbformat.write(nb, f)

print(json.dumps({"path": out_path, "included_scripts": included, "cell_count": len(cells)}))
`;
}

export async function exportRunReport(params: {
  runId: string;
  format: "pdf" | "docx";
  baseRoot?: string;
}): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const baseRoot = params.baseRoot ?? WORKSPACES_ROOT;
  const db = getDb();
  const [run] = await db
    .select()
    .from(harnessRuns)
    .where(eq(harnessRuns.id, params.runId))
    .limit(1);
  if (!run) throw new Error("Run Data Agent tidak ditemukan.");

  const wsDir = await ensureWorkspace(run.projectId, baseRoot);
  const sourcesRaw = await readFile(path.join(wsDir, "data", "raw", "SOURCES.json"), "utf-8").catch(() => "");
  let dsMeta = {
    datasetFilename: "—",
    datasetSource: "—",
    datasetLicense: "—",
    datasetSha256: "—",
  };
  if (sourcesRaw) {
    try {
      const parsed = JSON.parse(sourcesRaw) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as { sources?: unknown[] })?.sources)
          ? (parsed as { sources: unknown[] }).sources
          : [];
      const first = list[0] as Record<string, unknown> | undefined;
      if (first) {
        dsMeta = {
          datasetFilename: String(first.filename ?? "—"),
          datasetSource: String(first.source ?? "—"),
          datasetLicense: String(first.license ?? "—"),
          datasetSha256: String(first.sha256 ?? "—"),
        };
      }
    } catch {
      // Abaikan JSON rusak.
    }
  }

  const relScript = `scripts/generate_report_${params.format}.py`;
  await mkdir(path.join(wsDir, "scripts"), { recursive: true });
  await writeFile(
    path.join(wsDir, relScript),
    buildReportGeneratorScript(params.format, {
      goal: run.goal,
      model: run.model,
      randomSeed: run.randomSeed ?? 42,
      ...dsMeta,
    }),
    "utf-8",
  );

  const execRes = await executePythonInSandbox({
    executionId: `rep-${params.format}-${Date.now()}`,
    projectId: run.projectId,
    scriptPath: relScript,
    timeoutSec: 90,
    cpus: 1,
    memoryMb: 1024,
  });
  if (execRes.exitCode !== 0) {
    throw new Error(
      `Gagal membuat laporan ${params.format.toUpperCase()}: ${(execRes.stderr || execRes.stdout || "error").slice(0, 400)}`,
    );
  }

  const relOut =
    params.format === "pdf"
      ? path.join("reports", "laporan_lengkap.pdf")
      : path.join("reports", "laporan_lengkap.docx");
  const buffer = await readFile(path.join(wsDir, relOut));
  if (buffer.byteLength === 0) {
    throw new Error("File laporan kosong.");
  }
  if (params.format === "pdf" && !buffer.subarray(0, 5).toString("ascii").startsWith("%PDF-")) {
    throw new Error("Header file PDF tidak valid.");
  }
  if (params.format === "docx" && !(buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    throw new Error("Header file DOCX (ZIP) tidak valid.");
  }

  return {
    buffer,
    filename: `hoshi-laporan-${run.id.slice(0, 8)}.${params.format}`,
    contentType:
      params.format === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
}

export async function exportRunNotebook(params: {
  runId: string;
  baseRoot?: string;
}): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const baseRoot = params.baseRoot ?? WORKSPACES_ROOT;
  const db = getDb();
  const [run] = await db
    .select()
    .from(harnessRuns)
    .where(eq(harnessRuns.id, params.runId))
    .limit(1);
  if (!run) throw new Error("Run Data Agent tidak ditemukan.");

  const wsDir = await ensureWorkspace(run.projectId, baseRoot);
  const relScript = "scripts/generate_notebook.py";
  await mkdir(path.join(wsDir, "scripts"), { recursive: true });
  await writeFile(
    path.join(wsDir, relScript),
    buildNotebookGeneratorScript({
      goal: run.goal,
      randomSeed: run.randomSeed ?? 42,
      model: run.model,
    }),
    "utf-8",
  );

  const execRes = await executePythonInSandbox({
    executionId: `nb-${Date.now()}`,
    projectId: run.projectId,
    scriptPath: relScript,
    timeoutSec: 60,
    cpus: 1,
    memoryMb: 1024,
  });
  if (execRes.exitCode !== 0) {
    throw new Error(
      `Gagal membuat notebook .ipynb: ${(execRes.stderr || execRes.stdout || "error").slice(0, 400)}`,
    );
  }

  const buffer = await readFile(
    path.join(wsDir, "artifacts", "notebook", "hoshi_pipeline.ipynb"),
  );
  const parsed = JSON.parse(buffer.toString("utf-8")) as {
    nbformat?: number;
    cells?: unknown[];
  };
  if (parsed.nbformat !== 4 || !Array.isArray(parsed.cells) || parsed.cells.length === 0) {
    throw new Error("Notebook .ipynb yang dihasilkan tidak valid.");
  }

  return {
    buffer,
    filename: `hoshi-pipeline-${run.id.slice(0, 8)}.ipynb`,
    contentType: "application/x-ipynb+json",
  };
}

// --- Fitur #12: Perbandingan 2 LLM dengan Workspace Terpisah ---

async function copyRawDatasetReadOnly(params: {
  srcWs: string;
  dstWs: string;
  filename: string;
  sha256: string;
  sourceMeta: Record<string, unknown> | null;
}) {
  const safeName = path.basename(params.filename);
  const srcAbs = path.join(params.srcWs, "data", "raw", safeName);
  const dstDir = path.join(params.dstWs, "data", "raw");
  await mkdir(dstDir, { recursive: true });
  const dstAbs = path.join(dstDir, safeName);
  await copyFile(srcAbs, dstAbs);
  await chmod(dstAbs, 0o444).catch(() => undefined);

  const srcEntry = {
    filename: safeName,
    source: String(params.sourceMeta?.source ?? "disalin dari project sumber untuk perbandingan LLM"),
    license: String(params.sourceMeta?.license ?? "tidak ditentukan"),
    retrieved_at: new Date().toISOString(),
    sha256: params.sha256,
    size: (await stat(dstAbs)).size,
  };
  await writeFile(
    path.join(dstDir, "SOURCES.json"),
    JSON.stringify([srcEntry], null, 2),
    "utf-8",
  );
}

export async function createLlmComparison(
  input: CreateComparisonInput,
  baseRoot: string = WORKSPACES_ROOT,
): Promise<HarnessComparisonDTO> {
  const db = getDb();
  const srcWs = await ensureWorkspace(input.sourceProjectId, baseRoot);
  const safeFile = path.basename(input.datasetFilename);
  const srcFileAbs = path.join(srcWs, "data", "raw", safeFile);
  const st = await stat(srcFileAbs).catch(() => null);
  if (!st || !st.isFile()) {
    throw new Error(`Dataset "${safeFile}" tidak ditemukan di data/raw/ project sumber.`);
  }

  const rawBuf = await readFile(srcFileAbs);
  const sha256 = createHash("sha256").update(rawBuf).digest("hex");

  let sourceMeta: Record<string, unknown> | null = null;
  const sourcesRaw = await readFile(path.join(srcWs, "data", "raw", "SOURCES.json"), "utf-8").catch(() => "");
  if (sourcesRaw) {
    try {
      const parsed = JSON.parse(sourcesRaw) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as { sources?: unknown[] })?.sources)
          ? (parsed as { sources: unknown[] }).sources
          : [];
      sourceMeta =
        (list.find(
          (x) => x && typeof x === "object" && (x as { filename?: string }).filename === safeFile,
        ) as Record<string, unknown> | undefined) ?? null;
    } catch {
      sourceMeta = null;
    }
  }

  // Buat DUA project/workspace baru yang benar-benar terpisah!
  const [projA] = await db
    .insert(projects)
    .values({
      name: `[Banding A] ${input.label}`.slice(0, 120),
      description: `Workspace terpisah Sisi A (${input.modelA}) — seed=${input.randomSeed}, SHA=${sha256.slice(0, 12)}.`,
      status: "in_progress",
    })
    .returning();
  const [projB] = await db
    .insert(projects)
    .values({
      name: `[Banding B] ${input.label}`.slice(0, 120),
      description: `Workspace terpisah Sisi B (${input.modelB}) — seed=${input.randomSeed}, SHA=${sha256.slice(0, 12)}.`,
      status: "in_progress",
    })
    .returning();

  if (!projA || !projB || projA.id === projB.id) {
    throw new Error("Gagal membuat dua workspace terpisah untuk perbandingan LLM.");
  }

  const [wsA, wsB] = await Promise.all([
    ensureWorkspace(projA.id, baseRoot),
    ensureWorkspace(projB.id, baseRoot),
  ]);
  await Promise.all([
    copyRawDatasetReadOnly({ srcWs, dstWs: wsA, filename: safeFile, sha256, sourceMeta }),
    copyRawDatasetReadOnly({ srcWs, dstWs: wsB, filename: safeFile, sha256, sourceMeta }),
  ]);

  // Satu rencana checklist identik yang disetujui untuk kedua model.
  const docs = await loadHarnessDocuments();
  let sharedPlan: HarnessPlanDTO = buildDefaultPlan(docs, input.goal, input.randomSeed);
  if (input.skipOptionalSteps.length > 0) {
    sharedPlan = applyPlanEdits(sharedPlan, {
      randomSeed: input.randomSeed,
      steps: input.skipOptionalSteps.map((key) => {
        const [op, num] = key.split(".").map(Number);
        return {
          operation: (op === 2 ? 2 : 1) as 1 | 2,
          stepNumber: num ?? 6,
          enabled: false,
        };
      }),
    });
  }
  sharedPlan.approvedAt = new Date().toISOString();

  const [comparison] = await db
    .insert(harnessComparisons)
    .values({
      projectId: input.sourceProjectId,
      label: input.label,
      datasetFilename: safeFile,
      datasetSha256: sha256,
      goal: input.goal,
      approvedPlanJson: sharedPlan as unknown as Record<string, unknown>,
      randomSeed: input.randomSeed,
      maxSteps: input.maxSteps,
      projectAId: projA.id,
      projectBId: projB.id,
      providerAId: input.providerAId,
      providerBId: input.providerBId,
      modelA: input.modelA,
      modelB: input.modelB,
      status: "running",
    })
    .returning();

  if (!comparison) throw new Error("Gagal menyimpan metadata perbandingan LLM.");

  const [runA, runB] = await Promise.all([
    createAgentRun({
      projectId: projA.id,
      providerId: input.providerAId,
      model: input.modelA,
      goal: input.goal,
      maxSteps: input.maxSteps,
      randomSeed: input.randomSeed,
      requirePlanApproval: false,
      approvedPlanOverride: sharedPlan,
      comparisonId: comparison.id,
      baseRoot,
    }),
    createAgentRun({
      projectId: projB.id,
      providerId: input.providerBId,
      model: input.modelB,
      goal: input.goal,
      maxSteps: input.maxSteps,
      randomSeed: input.randomSeed,
      requirePlanApproval: false,
      approvedPlanOverride: sharedPlan,
      comparisonId: comparison.id,
      baseRoot,
    }),
  ]);

  await db
    .update(harnessComparisons)
    .set({ runAId: runA.id, runBId: runB.id, updatedAt: new Date() })
    .where(eq(harnessComparisons.id, comparison.id));

  startRunInBackground(runA.id, { baseRoot });
  startRunInBackground(runB.id, { baseRoot });

  return (await getComparisonDetail(comparison.id))!;
}

async function summarizeSide(
  runId: string | null,
  fallbackProjectId: string,
  fallbackModel: string,
  fallbackProviderId: string | null,
): Promise<ComparisonSideSummaryDTO> {
  if (!runId) {
    return {
      runId: null,
      projectId: fallbackProjectId,
      model: fallbackModel,
      providerId: fallbackProviderId,
      status: "pending",
      stepsUsed: 0,
      maxSteps: 0,
      durationMs: 0,
      inputTokens: 0,
      outputTokens: 0,
      selfCorrectionCount: 0,
      selectedAlgorithm: null,
      primaryMetricName: null,
      validationScore: null,
      testScore: null,
      testEvaluatedOnce: false,
    };
  }
  const db = getDb();
  const [run] = await db
    .select()
    .from(harnessRuns)
    .where(eq(harnessRuns.id, runId))
    .limit(1);
  if (!run) {
    return {
      runId,
      projectId: fallbackProjectId,
      model: fallbackModel,
      providerId: fallbackProviderId,
      status: "missing",
      stepsUsed: 0,
      maxSteps: 0,
      durationMs: 0,
      inputTokens: 0,
      outputTokens: 0,
      selfCorrectionCount: 0,
      selectedAlgorithm: null,
      primaryMetricName: null,
      validationScore: null,
      testScore: null,
      testEvaluatedOnce: false,
    };
  }

  const [evRows, expRows, depRows] = await Promise.all([
    db
      .select({ kind: harnessEvents.kind, payload: harnessEvents.payload })
      .from(harnessEvents)
      .where(eq(harnessEvents.runId, runId)),
    db
      .select()
      .from(harnessExperiments)
      .where(eq(harnessExperiments.runId, runId)),
    db
      .select()
      .from(deployedModels)
      .where(eq(deployedModels.runId, runId)),
  ]);

  let inputTokens = 0;
  let outputTokens = 0;
  let selfCorrectionCount = 0;
  for (const e of evRows) {
    if (e.kind === "usage") {
      inputTokens += Number(e.payload?.inputTokens ?? 0) || 0;
      outputTokens += Number(e.payload?.outputTokens ?? 0) || 0;
    } else if (e.kind === "status" && e.payload?.subtype === "self_correction") {
      selfCorrectionCount += 1;
    }
  }

  const selectedExp = expRows.find((x) => x.isSelected) ?? null;
  const deployed = depRows[0] ?? null;
  const pm = selectedExp?.primaryMetricName ?? deployed?.primaryMetricName ?? null;
  const valScore =
    pm && selectedExp
      ? (selectedExp.validationMetrics?.[pm] ?? null)
      : pm && deployed
        ? (deployed.validationMetrics?.[pm] ?? null)
        : null;
  const testScore =
    pm && selectedExp?.testMetrics
      ? (selectedExp.testMetrics[pm] ?? null)
      : pm && deployed
        ? (deployed.testMetrics?.[pm] ?? null)
        : null;

  const startMs = run.startedAt?.getTime() ?? run.createdAt.getTime();
  const endMs = run.finishedAt?.getTime() ?? Date.now();

  return {
    runId: run.id,
    projectId: run.projectId,
    model: run.model,
    providerId: run.providerId,
    status: run.status,
    stepsUsed: run.stepsUsed,
    maxSteps: run.maxSteps,
    durationMs: Math.max(0, endMs - startMs),
    inputTokens,
    outputTokens,
    selfCorrectionCount,
    selectedAlgorithm: selectedExp?.algorithm ?? deployed?.algorithm ?? null,
    primaryMetricName: pm,
    validationScore: valScore,
    testScore,
    testEvaluatedOnce: run.testEvaluatedOnce,
  };
}

export async function getComparisonDetail(
  id: string,
): Promise<HarnessComparisonDTO | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(harnessComparisons)
    .where(eq(harnessComparisons.id, id))
    .limit(1);
  if (!row) return null;

  const [a, b] = await Promise.all([
    summarizeSide(row.runAId, row.projectAId, row.modelA, row.providerAId),
    summarizeSide(row.runBId, row.projectBId, row.modelB, row.providerBId),
  ]);

  const idle = new Set(["completed", "failed", "stopped", "paused"]);
  const nextStatus =
    idle.has(a.status) && idle.has(b.status)
      ? a.status === "completed" && b.status === "completed"
        ? "completed"
        : a.status === "paused" || b.status === "paused"
          ? "paused"
          : "finished"
      : "running";

  const summary = {
    a,
    b,
    sameDatasetSha: Boolean(row.datasetSha256),
    separateWorkspaces: row.projectAId !== row.projectBId,
  };

  if (nextStatus !== row.status) {
    await db
      .update(harnessComparisons)
      .set({
        status: nextStatus,
        summaryJson: summary as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(harnessComparisons.id, id));
  }

  return {
    id: row.id,
    projectId: row.projectId,
    label: row.label,
    datasetFilename: row.datasetFilename,
    datasetSha256: row.datasetSha256,
    goal: row.goal,
    randomSeed: row.randomSeed,
    maxSteps: row.maxSteps,
    projectAId: row.projectAId,
    projectBId: row.projectBId,
    runAId: row.runAId,
    runBId: row.runBId,
    modelA: row.modelA,
    modelB: row.modelB,
    status: nextStatus,
    summary,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listComparisons(): Promise<HarnessComparisonDTO[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(harnessComparisons)
    .orderBy(desc(harnessComparisons.createdAt))
    .limit(50);

  return Promise.all(
    rows.map(async (r) => {
      const detail = await getComparisonDetail(r.id);
      return (
        detail ?? {
          id: r.id,
          projectId: r.projectId,
          label: r.label,
          datasetFilename: r.datasetFilename,
          datasetSha256: r.datasetSha256,
          goal: r.goal,
          randomSeed: r.randomSeed,
          maxSteps: r.maxSteps,
          projectAId: r.projectAId,
          projectBId: r.projectBId,
          runAId: r.runAId,
          runBId: r.runBId,
          modelA: r.modelA,
          modelB: r.modelB,
          status: r.status,
          summary: null,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        }
      );
    }),
  );
}

export async function deleteComparison(id: string): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(harnessComparisons)
    .where(eq(harnessComparisons.id, id))
    .limit(1);
  if (!row) return false;

  const projectIdsToDelete = [row.projectAId, row.projectBId].filter(
    (pid) => pid && pid !== row.projectId,
  );
  await db.delete(harnessComparisons).where(eq(harnessComparisons.id, id));
  if (projectIdsToDelete.length > 0) {
    await db.delete(projects).where(inArray(projects.id, projectIdsToDelete));
    await Promise.allSettled(projectIdsToDelete.map((pid) => removeWorkspace(pid)));
  }
  return true;
}
