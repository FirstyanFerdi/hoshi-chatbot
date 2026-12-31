import { describe, expect, it } from "vitest";
import {
  approveAgentActionSchema,
  createAgentRunSchema,
} from "@/lib/validators/agent";
import {
  isTrainingScriptHeuristic,
  MAX_PYTHON_RETRIES,
  referencesTestSet,
} from "@/server/harness/orchestrator";

const UUID = "11111111-1111-4111-8111-111111111111";

describe("Fase 11: validator dan pengaman heuristik orchestrator", () => {
  it("createAgentRunSchema memakai default 30 langkah dan membatasi rentang 5–100", () => {
    const ok = createAgentRunSchema.parse({
      projectId: UUID,
      providerId: UUID,
      model: "mock-model",
      goal: "Analisis dataset mahasiswa dan latih model prediksi.",
    });
    expect(ok.maxSteps).toBe(30);
    expect(ok.autoStart).toBe(true);

    expect(
      createAgentRunSchema.safeParse({
        projectId: UUID,
        providerId: UUID,
        model: "mock",
        goal: "Tujuan valid lebih dari sepuluh karakter",
        maxSteps: 2,
      }).success,
    ).toBe(false);

    expect(
      createAgentRunSchema.safeParse({
        projectId: UUID,
        providerId: UUID,
        model: "mock",
        goal: "Tujuan valid lebih dari sepuluh karakter",
        maxSteps: 150,
      }).success,
    ).toBe(false);

    expect(
      approveAgentActionSchema.safeParse({
        approvalId: UUID,
        decision: "approved",
        note: "Silakan lanjut.",
      }).success,
    ).toBe(true);
    expect(
      approveAgentActionSchema.safeParse({
        approvalId: "bukan-uuid",
        decision: "maybe",
      }).success,
    ).toBe(false);
  });

  it("isTrainingScriptHeuristic memaksa approval training pada Op 2 Langkah 4 dan skrip training", () => {
    expect(MAX_PYTHON_RETRIES).toBe(3);
    expect(isTrainingScriptHeuristic(1, 3, { phase: "analysis" })).toBe(false);
    expect(isTrainingScriptHeuristic(2, 4, { phase: "analysis" })).toBe(true);
    expect(isTrainingScriptHeuristic(2, 2, { scriptPath: "scripts/07_train.py" })).toBe(true);
    expect(
      isTrainingScriptHeuristic(1, 5, {
        code: "model.fit(X, y)\njoblib.dump(model, 'models/candidates/rf.joblib')",
      }),
    ).toBe(true);
  });

  it("referencesTestSet mendeteksi test.csv pada path, kode, atau isi file", () => {
    expect(referencesTestSet("scripts/01_inspect.py", "print(1)")).toBe(false);
    expect(referencesTestSet("scripts/08_eval_test.py", "df = pd.read_csv('data/processed/test.csv')")).toBe(true);
    expect(referencesTestSet("scripts/recheck.py", "", "open('test.csv')")).toBe(true);
  });
});
