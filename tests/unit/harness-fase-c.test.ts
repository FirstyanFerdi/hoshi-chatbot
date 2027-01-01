import { describe, expect, it } from "vitest";
import {
  createComparisonSchema,
  exportReportSchema,
} from "@/lib/validators/agent";
import {
  buildNotebookGeneratorScript,
  buildReportGeneratorScript,
  NOTEBOOK_SCRIPT_ORDER,
} from "@/server/harness/fase-c";

describe("Fase C — Ekspor Laporan PDF/Word & Notebook .ipynb", () => {
  const meta = {
    goal: "Klasifikasi kanker payudara",
    model: "gemini-2.5-flash",
    randomSeed: 42,
    datasetFilename: "breast_cancer.csv",
    datasetSource: "UCI / scikit-learn",
    datasetLicense: "CC BY 4.0",
    datasetSha256: "abc123def456",
  };

  it("generator laporan PDF & DOCX mencakup seluruh bagian wajib", () => {
    const pdfPy = buildReportGeneratorScript("pdf", meta);
    const docxPy = buildReportGeneratorScript("docx", meta);

    for (const script of [pdfPy, docxPy]) {
      expect(script).toContain("1. Tujuan Analisis");
      expect(script).toContain("2. Sumber Data & Lisensi");
      expect(script).toContain("3. Data Health Score");
      expect(script).toContain("4. EDA & Uji Statistik");
      expect(script).toContain("5. Audit Data Leakage");
      expect(script).toContain("6. Leaderboard & Pemilihan Model");
      expect(script).toContain("7. Evaluasi Akhir Test Set");
      expect(script).toContain("8. Penjelasan Model");
      expect(script).toContain("9. Keterbatasan");
    }
    expect(pdfPy).toContain("from reportlab.platypus import");
    expect(pdfPy).toContain("reports/laporan_lengkap.pdf");
    expect(docxPy).toContain("from docx import Document");
    expect(docxPy).toContain("reports/laporan_lengkap.docx");
  });

  it("generator notebook menjaga urutan pipeline dari inspeksi sampai eval test 1x dan memvalidasi nbformat", () => {
    const py = buildNotebookGeneratorScript({
      goal: "Uji pipeline",
      randomSeed: 123,
      model: "mock-model",
    });

    expect(py).toContain("nbformat.validate(nb)");
    expect(py).toContain("artifacts/notebook/hoshi_pipeline.ipynb");

    const paths = NOTEBOOK_SCRIPT_ORDER.map((x) => x.rel);
    expect(paths.indexOf("scripts/01_inspect.py")).toBeLessThan(
      paths.indexOf("scripts/02_clean.py"),
    );
    expect(paths.indexOf("scripts/02_clean.py")).toBeLessThan(
      paths.indexOf("scripts/06_split.py"),
    );
    expect(paths.indexOf("scripts/06_split.py")).toBeLessThan(
      paths.indexOf("scripts/07_train.py"),
    );
    expect(paths.indexOf("scripts/07_train.py")).toBeLessThan(
      paths.indexOf("scripts/audit_leakage_overfitting.py"),
    );
    expect(paths.indexOf("scripts/06_select.py")).toBeLessThan(
      paths.indexOf("scripts/explain_model.py"),
    );
    expect(paths.indexOf("scripts/explain_model.py")).toBeLessThan(
      paths.indexOf("scripts/08_eval_test.py"),
    );
  });
});

describe("Fase C — Validator Zod Export & Perbandingan LLM", () => {
  it("hanya mengizinkan format laporan pdf atau docx", () => {
    expect(exportReportSchema.parse({ format: "pdf" }).format).toBe("pdf");
    expect(exportReportSchema.parse({ format: "docx" }).format).toBe("docx");
    expect(() => exportReportSchema.parse({ format: "html" })).toThrow();
  });

  it("memvalidasi input perbandingan 2 LLM", () => {
    const ok = createComparisonSchema.parse({
      sourceProjectId: "11111111-1111-4111-8111-111111111111",
      datasetFilename: "data.csv",
      label: "Banding A vs B",
      goal: "Analisis dataset untuk klasifikasi biner.",
      randomSeed: 77,
      maxSteps: 35,
      providerAId: "22222222-2222-4222-8222-222222222222",
      modelA: "model-a",
      providerBId: "33333333-3333-4333-8333-333333333333",
      modelB: "model-b",
      skipOptionalSteps: ["1.6"],
    });
    expect(ok.randomSeed).toBe(77);
    expect(ok.skipOptionalSteps).toEqual(["1.6"]);

    expect(() =>
      createComparisonSchema.parse({
        sourceProjectId: "bukan-uuid",
        datasetFilename: "",
        label: "a",
        goal: "pendek",
        providerAId: "22222222-2222-4222-8222-222222222222",
        modelA: "a",
        providerBId: "33333333-3333-4333-8333-333333333333",
        modelB: "b",
      }),
    ).toThrow();
  });
});
