import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createAgentRunSchema,
  resumeAgentRunSchema,
  updateAgentPlanSchema,
} from "@/lib/validators/agent";
import {
  applyPlanEdits,
  buildDefaultPlan,
  buildExplainabilityScript,
  buildLeakageAuditScript,
  detectPythonAnomalies,
  diagnosePythonStderr,
  getDisabledExpectedOutputs,
  getPlanStepConfig,
  OPTIONAL_STEP_KEYS,
} from "@/server/harness/intelligence";
import { loadHarnessDocuments } from "@/server/harness/loader";

describe("Fase A — Rencana Dulu (Editable Plan Checklist)", () => {
  it("menyusun rencana default 16 langkah dengan urutan Operasi 1 → Operasi 2 dan mengunci langkah wajib", async () => {
    const docs = await loadHarnessDocuments();
    const plan = buildDefaultPlan(docs, "Uji klasifikasi kanker payudara", 42);

    expect(plan.version).toBe(1);
    expect(plan.randomSeed).toBe(42);
    expect(plan.approvedAt).toBeNull();
    expect(plan.steps).toHaveLength(16);

    const keys = plan.steps.map((s) => `${s.operation}.${s.stepNumber}`);
    expect(keys.slice(0, 8)).toEqual([
      "1.1",
      "1.2",
      "1.3",
      "1.4",
      "1.5",
      "1.6",
      "1.7",
      "1.8",
    ]);
    expect(keys.slice(8)).toEqual([
      "2.1",
      "2.2",
      "2.3",
      "2.4",
      "2.5",
      "2.6",
      "2.7",
      "2.8",
    ]);

    for (const s of plan.steps) {
      const k = `${s.operation}.${s.stepNumber}`;
      expect(s.required).toBe(!OPTIONAL_STEP_KEYS.has(k));
      expect(s.enabled).toBe(true);
    }
  });

  it("menolak penonaktifan langkah inti wajib, mengizinkan toggle langkah opsional 1.6 & 2.5, dan menjaga urutan", async () => {
    const docs = await loadHarnessDocuments();
    const base = buildDefaultPlan(docs, "Uji rencana", 42);

    const edited = applyPlanEdits(base, {
      randomSeed: 2026,
      steps: [
        // Coba kirim terbalik (Op 2 duluan) & coba matikan langkah wajib 1.1 & 2.7
        { operation: 2, stepNumber: 7, enabled: false, notes: "  wajib tetap aktif  " },
        { operation: 1, stepNumber: 1, enabled: false, notes: "Catatan Op 1.1" },
        { operation: 1, stepNumber: 6, enabled: false, notes: "Lewati uji statistik" },
        { operation: 2, stepNumber: 5, enabled: false },
      ],
    });

    expect(edited.randomSeed).toBe(2026);
    expect(edited.steps[0]?.operation).toBe(1);
    expect(edited.steps[0]?.stepNumber).toBe(1);
    expect(edited.steps[0]?.enabled).toBe(true);
    expect(edited.steps[0]?.notes).toBe("Catatan Op 1.1");

    const step27 = getPlanStepConfig(edited, 2, 7);
    expect(step27?.enabled).toBe(true);
    expect(step27?.notes).toBe("wajib tetap aktif");

    const step16 = getPlanStepConfig(edited, 1, 6);
    expect(step16?.enabled).toBe(false);
    expect(step16?.notes).toBe("Lewati uji statistik");

    const skipOp1 = getDisabledExpectedOutputs(edited, 1);
    expect(skipOp1.size).toBeGreaterThan(0);
    expect(skipOp1.has("state/problem_spec.json")).toBe(false);

    const skipOp2 = getDisabledExpectedOutputs(edited, 2);
    expect(skipOp2.size).toBeGreaterThan(0);
  });

  it("memvalidasi schema Zod untuk randomSeed, requirePlanApproval, userGuidance, dan edit rencana", () => {
    const okRun = createAgentRunSchema.parse({
      projectId: "11111111-1111-4111-8111-111111111111",
      providerId: "22222222-2222-4222-8222-222222222222",
      model: "gemini-2.5-flash",
      goal: "Analisis dataset publik untuk tugas klasifikasi biner.",
    });
    expect(okRun.randomSeed).toBe(42);
    expect(okRun.requirePlanApproval).toBe(false);

    expect(() =>
      createAgentRunSchema.parse({
        projectId: "11111111-1111-4111-8111-111111111111",
        providerId: "22222222-2222-4222-8222-222222222222",
        model: "m",
        goal: "Tujuan valid lebih dari 10 karakter.",
        randomSeed: -5,
      }),
    ).toThrow();

    expect(
      resumeAgentRunSchema.parse({
        userGuidance: "Gunakan imputasi median untuk kolom numerik.",
      })?.userGuidance,
    ).toBe("Gunakan imputasi median untuk kolom numerik.");

    expect(() => updateAgentPlanSchema.parse({ steps: [] })).toThrow();
  });
});

describe("Fase A — Self-Correction & Deteksi Anomali", () => {
  it("mendiagnosis jenis error Python umum secara tepat", () => {
    expect(diagnosePythonStderr("ModuleNotFoundError: No module named 'xgboost'")).toMatch(
      /Modul Python/i,
    );
    expect(diagnosePythonStderr("KeyError: 'target_x'")).toMatch(/Nama kolom/i);
    expect(diagnosePythonStderr("FileNotFoundError: data.csv")).toMatch(/File input/i);
    expect(diagnosePythonStderr("ValueError: Input X contains NaN")).toMatch(/NaN/i);
    expect(diagnosePythonStderr("SyntaxError: invalid syntax")).toMatch(/sintaks/i);
    expect(diagnosePythonStderr("OSError: [Errno 30] Read-only file system")).toMatch(
      /data\/raw/i,
    );
  });

  it("mendeteksi timeout, exitCode!=0, clean_dataset.csv kosong, serta metrik NaN/Infinity", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hoshi-fase-a-"));
    try {
      const cleanDir = path.join(tmp, "data", "processed");
      const candDir = path.join(tmp, "models", "candidates");
      const bestDir = path.join(tmp, "models", "best");
      await mkdir(cleanDir, { recursive: true });
      await mkdir(candDir, { recursive: true });
      await mkdir(bestDir, { recursive: true });

      const tRes = await detectPythonAnomalies({
        wsDir: tmp,
        operation: 1,
        stepNumber: 3,
        stdout: "",
        stderr: "",
        exitCode: 0,
        timedOut: true,
      });
      expect(tRes.hasAnomaly).toBe(true);
      expect(tRes.symptom).toMatch(/Timeout/i);

      const errRes = await detectPythonAnomalies({
        wsDir: tmp,
        operation: 1,
        stepNumber: 3,
        stdout: "",
        stderr: "KeyError: 'diagnosis'",
        exitCode: 1,
        timedOut: false,
      });
      expect(errRes.hasAnomaly).toBe(true);
      expect(errRes.diagnosis).toMatch(/Nama kolom/i);

      // clean_dataset.csv hanya berisi header -> anomali!
      await writeFile(path.join(cleanDir, "clean_dataset.csv"), "a,b,target\n", "utf-8");
      const emptyRes = await detectPythonAnomalies({
        wsDir: tmp,
        operation: 1,
        stepNumber: 4,
        stdout: "done",
        stderr: "",
        exitCode: 0,
        timedOut: false,
      });
      expect(emptyRes.hasAnomaly).toBe(true);
      expect(emptyRes.symptom).toMatch(/clean_dataset\.csv/);

      // training_summary.json mengandung NaN -> anomali!
      await writeFile(
        path.join(candDir, "training_summary.json"),
        '{"candidates":[{"val": NaN}]}',
        "utf-8",
      );
      const nanRes = await detectPythonAnomalies({
        wsDir: tmp,
        operation: 2,
        stepNumber: 4,
        stdout: "ok",
        stderr: "",
        exitCode: 0,
        timedOut: false,
      });
      expect(nanRes.hasAnomaly).toBe(true);
      expect(nanRes.symptom).toMatch(/NaN/);

      // test_metrics.json bersih -> lulus!
      await writeFile(
        path.join(bestDir, "test_metrics.json"),
        '{"f1_macro": 0.98}',
        "utf-8",
      );
      const okRes = await detectPythonAnomalies({
        wsDir: tmp,
        operation: 2,
        stepNumber: 7,
        stdout: "ok",
        stderr: "",
        exitCode: 0,
        timedOut: false,
      });
      expect(okRes.hasAnomaly).toBe(false);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

describe("Fase A — Isolasi Test Set pada Skrip Leakage & Explainability", () => {
  it("skrip audit leakage & SHAP tidak pernah membaca data/processed/test.csv", () => {
    const leak = buildLeakageAuditScript();
    const expl = buildExplainabilityScript(123);

    expect(leak).not.toMatch(/read_csv\([^)]*test\.csv/i);
    expect(expl).not.toMatch(/read_csv\([^)]*test\.csv/i);
    expect(leak).toContain('"checked_test_set": False');
    expect(expl).toContain('"checked_test_set": False');
    expect(expl).toContain("random_state=123");
    expect(expl).toContain("permutation_importance");
  });
});
