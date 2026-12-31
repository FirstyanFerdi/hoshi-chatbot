import { describe, expect, it } from "vitest";
import { validateFeaturesAgainstSchema, type FeatureSchemaItem } from "@/server/harness/deploy";
import { ALL_HARNESS_TOOLS, deployModelTool, runPythonTool } from "@/server/harness/tools";

const PROJECT_ID = "11111111-2222-4333-8444-555555555555";

describe("Fase 10: validasi skema fitur prediksi", () => {
  const schema: FeatureSchemaItem[] = [
    { name: "age", type: "number", required: true },
    { name: "sibsp", type: "integer", required: true },
    { name: "sex", type: "category", required: true, categories: ["male", "female"] },
    { name: "vip", type: "boolean", required: false },
  ];

  it("menerima input valid dan mengonversi angka/boolean dengan rapi", () => {
    const res = validateFeaturesAgainstSchema(
      { age: "28.5", sibsp: 1, sex: "female", vip: "true" },
      schema,
    );
    expect(res).toEqual({
      ok: true,
      features: { age: 28.5, sibsp: 1, sex: "female", vip: true },
    });
  });

  it("menolak fitur wajib kosong, kategori invalid, atau integer pecahan", () => {
    expect(
      validateFeaturesAgainstSchema({ sibsp: 1, sex: "female" }, schema).ok,
    ).toBe(false);
    expect(
      validateFeaturesAgainstSchema({ age: 20, sibsp: 1.5, sex: "female" }, schema).ok,
    ).toBe(false);
    expect(
      validateFeaturesAgainstSchema({ age: 20, sibsp: 1, sex: "unknown" }, schema).ok,
    ).toBe(false);
  });
});

describe("Fase 10: registry tools, approval training & deploy", () => {
  it("ALL_HARNESS_TOOLS berisi 8 tools lengkap", () => {
    expect(ALL_HARNESS_TOOLS.map((t) => t.name)).toEqual([
      "web_search",
      "download_dataset",
      "list_files",
      "read_file",
      "write_file",
      "edit_file",
      "run_python",
      "deploy_model",
    ]);
  });

  it("run_python analysis tidak minta approval, sedangkan training & deploy wajib approval", async () => {
    const ctx = {
      projectId: PROJECT_ID,
      signal: new AbortController().signal,
      approved: false,
    };

    expect(
      await runPythonTool.checkApproval(
        { scriptPath: "scripts/01_inspect.py", phase: "analysis" },
        ctx,
      ),
    ).toBeNull();

    const trainApproval = await runPythonTool.checkApproval(
      { scriptPath: "scripts/07_train.py", phase: "training" },
      ctx,
    );
    expect(trainApproval).not.toBeNull();
    expect(trainApproval?.title).toMatch(/pelatihan model/i);

    await expect(
      runPythonTool.execute(
        { scriptPath: "scripts/07_train.py", phase: "training" },
        ctx,
      ),
    ).rejects.toThrow(/persetujuan/i);

    const deployArgs = {
      name: "Model Demo",
      problemType: "classification" as const,
      targetColumn: "target",
      algorithm: "RandomForestClassifier",
      primaryMetricName: "f1_macro",
      validationMetrics: { f1_macro: 0.91 },
      testMetrics: { f1_macro: 0.89 },
      featureSchema: [{ name: "x1", type: "number" as const, required: true }],
    };

    expect(await deployModelTool.checkApproval(deployArgs, ctx)).not.toBeNull();
    await expect(deployModelTool.execute(deployArgs, ctx)).rejects.toThrow(
      /persetujuan/i,
    );
  });
});
