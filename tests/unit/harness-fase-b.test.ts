import { describe, expect, it } from "vitest";
import {
  createQaMessageSchema,
  rerunExperimentSchema,
} from "@/lib/validators/agent";
import {
  buildDataHealthScript,
  computeDataHealthScore,
  extractPythonCodeBlock,
  isSafeQaPythonCode,
  parseQaStdout,
} from "@/server/harness/fase-b";

describe("Fase B — Data Health Score (0–100)", () => {
  it("menghitung skor sempurna 100 untuk data bersih tanpa missing/duplikat/tipe buruk/outlier", () => {
    const res = computeDataHealthScore({
      missingRatio: 0,
      duplicateRatio: 0,
      badDtypeRatio: 0,
      outlierRatio: 0,
    });
    expect(res.score).toBe(100);
    expect(res.breakdown).toHaveLength(4);
    expect(res.breakdown.reduce((acc, item) => acc + item.weight, 0)).toBe(100);
  });

  it("menghitung rumus berbobot 30/25/20/25 secara presisi pada data kotor", () => {
    const res = computeDataHealthScore({
      missingRatio: 0.2, // 30 * 0.8 = 24
      duplicateRatio: 0.1, // 25 * 0.9 = 22.5
      badDtypeRatio: 0.25, // 20 * 0.75 = 15
      outlierRatio: 0.08, // 25 * 0.92 = 23
    });
    expect(res.score).toBe(84.5);
    expect(res.breakdown.find((b) => b.key === "missing")?.score).toBe(24);
    expect(res.breakdown.find((b) => b.key === "duplicates")?.score).toBe(22.5);
    expect(res.breakdown.find((b) => b.key === "dtypes")?.score).toBe(15);
    expect(res.breakdown.find((b) => b.key === "outliers")?.score).toBe(23);
  });

  it("melakukan clamp pada rasio ekstrem / NaN agar skor selalu berada di [0, 100]", () => {
    const worst = computeDataHealthScore({
      missingRatio: 2,
      duplicateRatio: Number.NaN,
      badDtypeRatio: 1.5,
      outlierRatio: 5,
    });
    expect(worst.score).toBe(0);

    const neg = computeDataHealthScore({
      missingRatio: -0.5,
      duplicateRatio: -1,
      badDtypeRatio: 0,
      outlierRatio: 0,
    });
    expect(neg.score).toBe(100);
  });

  it("skrip Python Data Health tidak membaca test.csv dan menyertakan bobot eksplisit", () => {
    const script = buildDataHealthScript("data/raw/sample.csv", "data/processed/clean_dataset.csv");
    expect(script).not.toMatch(/test\.csv/i);
    expect(script).toContain('"missing": 30');
    expect(script).toContain('"duplicates": 25');
    expect(script).toContain('"dtypes": 20');
    expect(script).toContain('"outliers": 25');
  });
});

describe("Fase B — Tanya Data Guard & Parser", () => {
  it("memblokir test.csv, tulis ke data/raw/, dan modul jaringan/subprocess", () => {
    expect(isSafeQaPythonCode("import pandas as pd\ndf=pd.read_csv('data/processed/clean_dataset.csv')\nprint(len(df))").safe).toBe(true);
    expect(isSafeQaPythonCode("import pandas as pd\ndf=pd.read_csv('data/processed/test.csv')").safe).toBe(false);
    expect(isSafeQaPythonCode("df.to_csv('data/raw/hack.csv')").safe).toBe(false);
    expect(isSafeQaPythonCode("import subprocess\nsubprocess.run(['ls'])").safe).toBe(false);
    expect(isSafeQaPythonCode("import urllib.request").safe).toBe(false);
    expect(isSafeQaPythonCode("import os; os.system('id')").safe).toBe(false);
    expect(isSafeQaPythonCode("__import__('os').popen('ls')").safe).toBe(false);
    expect(isSafeQaPythonCode("eval('1+1')").safe).toBe(false);
    expect(isSafeQaPythonCode("exec('pass')").safe).toBe(false);
    expect(isSafeQaPythonCode("import os; os.remove('data/processed/clean_dataset.csv')").safe).toBe(false);
    expect(isSafeQaPythonCode("   ").safe).toBe(false);
  });

  it("mengekstrak blok kode Python dari output LLM", () => {
    const fenced = "Berikut kode:\n```python\nimport pandas as pd\nprint(1)\n```\n";
    expect(extractPythonCodeBlock(fenced)).toBe("import pandas as pd\nprint(1)");
    expect(extractPythonCodeBlock("tidak ada kode di sini")).toBe("");
  });

  it("mem-parse baris __TABLE__ menjadi JSON array aman (maks 100 baris)", () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({ idx: i, val: i * 2 }));
    const parsed = parseQaStdout(`ringkasan baris=120\n__TABLE__:${JSON.stringify(rows)}\nselesai`);
    expect(parsed.table).toHaveLength(100);
    expect(parsed.cleanStdout).toBe("ringkasan baris=120\nselesai");

    const invalid = parseQaStdout("ok\n__TABLE__:{rusak}\nakhir");
    expect(invalid.table).toBeNull();
    expect(invalid.cleanStdout).toContain("__TABLE__:{rusak}");
  });
});

describe("Fase B — Validator Zod Q&A & Rerun Eksperimen", () => {
  it("memvalidasi panjang pertanyaan dan parameter rerun eksperimen", () => {
    expect(createQaMessageSchema.parse({ question: "Berapa rata-rata umur?" }).question).toBe(
      "Berapa rata-rata umur?",
    );
    expect(() => createQaMessageSchema.parse({ question: "a" })).toThrow();

    const rerun = rerunExperimentSchema.parse({
      randomSeed: 2027,
      paramsNote: "Gunakan C=0.5",
      requirePlanApproval: true,
    });
    expect(rerun?.randomSeed).toBe(2027);
    expect(rerun?.requirePlanApproval).toBe(true);

    expect(() => rerunExperimentSchema.parse({ randomSeed: -1 })).toThrow();
  });
});
