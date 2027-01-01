import { readFile, stat, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type {
  HarnessPlanDTO,
  HarnessPlanStep,
  SelfCorrectionLogItem,
} from "@/lib/agent-types";
import type { UpdateAgentPlanInput } from "@/lib/validators/agent";
import type { LoadedHarnessDocs } from "./loader";

/**
 * Langkah opsional yang boleh dinonaktifkan oleh user tanpa merusak
 * urutan Operasi 1 -> Gate -> Operasi 2 maupun artefak inti pemodelan.
 */
export const OPTIONAL_STEP_KEYS = new Set<string>([
  "1.6", // uji_statistik
  "2.5", // evaluasi_validation (laporan pembanding markdown ekstra)
]);

export function buildDefaultPlan(
  docs: LoadedHarnessDocs,
  goal: string,
  randomSeed: number,
): HarnessPlanDTO {
  const toStep = (
    spec: LoadedHarnessDocs["operation1Steps"][number],
  ): HarnessPlanStep => {
    const key = `${spec.operation}.${spec.stepNumber}`;
    return {
      operation: spec.operation,
      stepNumber: spec.stepNumber,
      stepKey: spec.stepKey,
      title: spec.title,
      tujuan: spec.tujuan,
      expectedOutputs: [...spec.expectedOutputs],
      required: !OPTIONAL_STEP_KEYS.has(key),
      enabled: true,
      notes: "",
    };
  };

  return {
    version: 1,
    goal,
    randomSeed,
    createdAt: new Date().toISOString(),
    approvedAt: null,
    steps: [
      ...docs.operation1Steps.map(toStep),
      ...docs.operation2Steps.map(toStep),
    ],
  };
}

/**
 * Menerapkan edit user ke rencana sambil menjaga:
 * 1) urutan tetap Operasi 1 (1..8) lalu Operasi 2 (1..8),
 * 2) langkah inti wajib (`required === true`) tidak boleh dinonaktifkan.
 */
export function applyPlanEdits(
  current: HarnessPlanDTO,
  edits: UpdateAgentPlanInput,
): HarnessPlanDTO {
  const editMap = new Map(
    edits.steps.map((s) => [`${s.operation}.${s.stepNumber}`, s]),
  );

  const nextSteps = current.steps.map((step) => {
    const key = `${step.operation}.${step.stepNumber}`;
    const patch = editMap.get(key);
    if (!patch) return step;

    const nextEnabled =
      step.required
        ? true
        : patch.enabled !== undefined
          ? patch.enabled
          : step.enabled;

    return {
      ...step,
      enabled: nextEnabled,
      notes: patch.notes !== undefined ? patch.notes.trim().slice(0, 600) : step.notes,
    };
  });

  // Jaga urutan deterministik: Operasi 1 terlebih dahulu, lalu Operasi 2.
  nextSteps.sort((a, b) =>
    a.operation !== b.operation ? a.operation - b.operation : a.stepNumber - b.stepNumber,
  );

  return {
    ...current,
    randomSeed: edits.randomSeed ?? current.randomSeed,
    steps: nextSteps,
  };
}

export function getDisabledExpectedOutputs(
  plan: HarnessPlanDTO | null | undefined,
  operation: 1 | 2,
): Set<string> {
  const skip = new Set<string>();
  if (!plan) return skip;
  for (const step of plan.steps) {
    if (step.operation === operation && !step.enabled && !step.required) {
      for (const out of step.expectedOutputs) {
        skip.add(out);
      }
    }
  }
  return skip;
}

export function getPlanStepConfig(
  plan: HarnessPlanDTO | null | undefined,
  operation: number,
  stepNumber: number,
): HarnessPlanStep | null {
  if (!plan) return null;
  return (
    plan.steps.find(
      (s) => s.operation === operation && s.stepNumber === stepNumber,
    ) ?? null
  );
}

export interface AnomalyCheckResult {
  hasAnomaly: boolean;
  symptom: string;
  diagnosis: string;
}

/**
 * Deteksi anomali nyata pasca `run_python` (selain exitCode !== 0 / timeout).
 */
export async function detectPythonAnomalies(params: {
  wsDir: string;
  operation: number;
  stepNumber: number;
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
}): Promise<AnomalyCheckResult> {
  if (params.timedOut) {
    return {
      hasAnomaly: true,
      symptom: `Timeout eksekusi Python setelah batas waktu.`,
      diagnosis:
        "Skrip terlalu berat atau loop tidak berhenti. Kurangi kompleksitas/iterasi atau sampling data besar (hanya train/val).",
    };
  }

  if (params.exitCode !== 0) {
    const tail = (params.stderr || params.stdout || "Exit code non-zero")
      .trim()
      .split(/\r?\n/)
      .slice(-6)
      .join(" | ")
      .slice(0, 500);
    return {
      hasAnomaly: true,
      symptom: `exitCode=${params.exitCode}: ${tail}`,
      diagnosis: diagnosePythonStderr(tail),
    };
  }

  // Anomali 1: clean_dataset.csv kosong / hanya header setelah langkah pembersihan (1.4)
  if (params.operation === 1 && params.stepNumber === 4) {
    const cleanPath = path.join(params.wsDir, "data", "processed", "clean_dataset.csv");
    const st = await stat(cleanPath).catch(() => null);
    if (st && st.isFile()) {
      const content = await readFile(cleanPath, "utf-8").catch(() => "");
      const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length <= 1) {
        return {
          hasAnomaly: true,
          symptom: `data/processed/clean_dataset.csv hanya memiliki ${lines.length} baris (0 data baris).`,
          diagnosis:
            "Aturan dropna/filter terlalu agresif sehingga menghapus seluruh baris data. Periksa kondisi filter dan kolom target.",
        };
      }
    }
  }

  // Anomali 2: metrik NaN / Infinity pada JSON hasil training (2.4) atau evaluasi test (2.7)
  const jsonTargets: string[] = [];
  if (params.operation === 2 && params.stepNumber === 4) {
    jsonTargets.push("models/candidates/training_summary.json");
  }
  if (params.operation === 2 && params.stepNumber === 7) {
    jsonTargets.push("models/best/test_metrics.json");
  }

  for (const rel of jsonTargets) {
    const abs = path.join(params.wsDir, rel);
    const raw = await readFile(abs, "utf-8").catch(() => "");
    if (!raw) continue;
    if (/\b(NaN|-?Infinity)\b/.test(raw)) {
      return {
        hasAnomaly: true,
        symptom: `File ${rel} memuat nilai NaN atau Infinity yang tidak valid.`,
        diagnosis:
          "Kemungkinan pembagian nol, nilai target/fitur non-numerik tersisa, atau satu kelas kosong pada split validation/test.",
      };
    }
  }

  return { hasAnomaly: false, symptom: "", diagnosis: "" };
}

export function diagnosePythonStderr(text: string): string {
  if (/ModuleNotFoundError|ImportError/i.test(text)) {
    return "Modul Python tidak tersedia atau salah import. Gunakan library bawaan sandbox (pandas, numpy, scipy, statsmodels, matplotlib, seaborn, scikit-learn, openpyxl, joblib, shap).";
  }
  if (/KeyError/i.test(text)) {
    return "Nama kolom tidak ditemukan. Periksa daftar kolom persis dari df.columns sebelum mengaksesnya.";
  }
  if (/FileNotFoundError/i.test(text)) {
    return "File input tidak ditemukan. Cek path relatif dengan list_files sebelum menjalankan skrip.";
  }
  if (/ValueError.*NaN|contains NaN|could not convert string to float/i.test(text)) {
    return "Data mengandung NaN atau string pada kolom numerik. Pastikan imputasi/encoding ada di Pipeline/ColumnTransformer.";
  }
  if (/SyntaxError|IndentationError/i.test(text)) {
    return "Kesalahan sintaks atau indentasi Python. Periksa tanda kutip, kurung, dan indentasi 4 spasi.";
  }
  if (/MemoryError|Killed|137/i.test(text)) {
    return "Eksekusi melebihi batas memori (1 GB RAM) atau waktu. Kurangi jumlah estimator/grid atau gunakan sampling pada EDA/SHAP.";
  }
  if (/EROFS|Read-only file system/i.test(text)) {
    return "Skrip mencoba menulis ke data/raw/ yang bersifat read-only. Simpan seluruh output ke data/processed/, reports/, artifacts/, atau models/.";
  }
  return "Terjadi kesalahan runtime Python. Baca baris traceback terakhir, perbaiki satu penyebab utama, lalu jalankan ulang.";
}

export async function appendSelfCorrectionLog(
  wsDir: string,
  entry: SelfCorrectionLogItem,
): Promise<SelfCorrectionLogItem[]> {
  const logPath = path.join(wsDir, "state", "self_correction_log.json");
  await mkdir(path.dirname(logPath), { recursive: true });
  let existing: SelfCorrectionLogItem[] = [];
  try {
    const raw = await readFile(logPath, "utf-8");
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      existing = parsed as SelfCorrectionLogItem[];
    }
  } catch {
    existing = [];
  }
  const next = [...existing, entry].slice(-60);
  await writeFile(logPath, JSON.stringify(next, null, 2), "utf-8");
  return next;
}

/**
 * Skrip deterministik Python (Fitur #3): Audit Data Leakage & Overfitting
 * Dijalankan SETELAH 07_train.py dan SEBELUM pilih_model_terbaik.
 * DILARANG keras membaca data/processed/test.csv!
 */
export function buildLeakageAuditScript(): string {
  return `import hashlib, json, os, re, joblib
import numpy as np
import pandas as pd
from sklearn.metrics import f1_score, mean_squared_error

# Hanya membaca train & val (DILARANG menyentuh test.csv).
train_df = pd.read_csv("data/processed/train.csv")
val_df = pd.read_csv("data/processed/val.csv")
with open("models/candidates/training_summary.json", "r", encoding="utf-8") as f:
    summary = json.load(f)

problem_type = summary.get("problem_type", "classification")
primary_metric = summary.get("primary_metric", "f1_macro" if problem_type == "classification" else "rmse")

# 1. Exact row overlap train vs val
def row_hashes(df):
    cols = sorted(df.columns)
    return set(df[cols].astype(str).agg("||".join, axis=1).map(lambda s: hashlib.sha256(s.encode("utf-8")).hexdigest()))

overlap_count = len(row_hashes(train_df).intersection(row_hashes(val_df)))

# 2. Extreme feature correlation with target (potensi proxy/target leakage)
target_col = "target" if "target" in train_df.columns else train_df.columns[-1]
extreme_corrs = []
num_feats = [c for c in train_df.select_dtypes(include=["number", "bool"]).columns if c != target_col]
if num_feats and pd.api.types.is_numeric_dtype(train_df[target_col]):
    corrs = train_df[num_feats].corrwith(train_df[target_col], method="spearman").abs()
    for feat, val in corrs.items():
        if pd.notna(val) and float(val) >= 0.98:
            extreme_corrs.append({"feature": str(feat), "abs_corr": round(float(val), 4)})
extreme_corrs.sort(key=lambda x: x["abs_corr"], reverse=True)

# 3. Static scan skrip cleaning/preprocessing
static_warnings = []
for rel in ["scripts/02_clean.py", "scripts/preprocessing.py"]:
    if os.path.exists(rel):
        txt = open(rel, "r", encoding="utf-8", errors="ignore").read()
        if re.search(r"\\.(fit|fit_transform)\\s*\\(\\s*(df|raw|full|all_data|val_df|X_val)", txt):
            static_warnings.append(f"{rel}: terdeteksi pola pemanggilan .fit()/.fit_transform() pada data penuh atau validation.")
        if re.search(r"StandardScaler|SimpleImputer|MinMaxScaler|OneHotEncoder", txt) and rel.endswith("02_clean.py"):
            static_warnings.append(f"{rel}: terdeteksi scaler/imputer/encoder di tahap cleaning sebelum split.")

# 4. Train vs Validation overfitting gap per kandidat
X_train, y_train = train_df.drop(columns=[target_col]), train_df[target_col]
X_val, y_val = val_df.drop(columns=[target_col]), val_df[target_col]

candidates_out = []
max_risk = "low"
rank_map = {"low": 0, "moderate": 1, "high": 2}

for cand in summary.get("candidates", []):
    art = cand.get("artifact", "")
    name = str(cand.get("name", ""))
    algo = str(cand.get("algorithm", name))
    is_base = bool(cand.get("is_baseline", False))
    val_metrics = cand.get("validation_metrics", {})
    val_score = val_metrics.get(primary_metric)
    train_score = None
    gap = None
    risk = "unknown"

    if art and os.path.exists(art):
        try:
            pipe = joblib.load(art)
            tr_pred = pipe.predict(X_train)
            if problem_type == "classification":
                train_score = float(f1_score(y_train, tr_pred, average="macro"))
                if val_score is not None:
                    gap = round(train_score - float(val_score), 6)
                    if not is_base:
                        if gap > 0.10:
                            risk = "high"
                        elif gap > 0.05:
                            risk = "moderate"
                        else:
                            risk = "low"
                    else:
                        risk = "low"
            else:
                train_score = float(np.sqrt(mean_squared_error(y_train, tr_pred)))
                if val_score is not None:
                    gap = round(float(val_score) - train_score, 6)
                    ratio = float(val_score) / max(train_score, 1e-6)
                    if not is_base:
                        if ratio > 1.35:
                            risk = "high"
                        elif ratio > 1.15:
                            risk = "moderate"
                        else:
                            risk = "low"
                    else:
                        risk = "low"
            train_score = round(train_score, 6)
        except Exception as exc:
            static_warnings.append(f"Gagal hitung metrik train untuk {name}: {exc}")

    if risk in rank_map and rank_map[risk] > rank_map[max_risk]:
        max_risk = risk

    candidates_out.append({
        "name": name,
        "algorithm": algo,
        "is_baseline": is_base,
        "train_metric": train_score,
        "val_metric": round(float(val_score), 6) if val_score is not None else None,
        "gap": gap,
        "overfit_risk": risk,
    })

if overlap_count > 0 or len(extreme_corrs) > 0 or any("02_clean.py" in w for w in static_warnings):
    max_risk = "high"

recommendations = []
if overlap_count > 0:
    recommendations.append(f"Ditemukan {overlap_count} baris identik antara train dan validation; hapus duplikat sebelum split atau gunakan GroupKFold.")
if extreme_corrs:
    names = ", ".join(x["feature"] for x in extreme_corrs[:3])
    recommendations.append(f"Periksa fitur dengan korelasi ekstrem terhadap target (|r| >= 0.98): {names}. Pastikan bukan turunan target.")
if static_warnings:
    recommendations.append("Pindahkan seluruh imputasi/scaling/encoding ke Pipeline yang di-fit hanya pada X_train.")
if any(c["overfit_risk"] == "high" for c in candidates_out):
    recommendations.append("Terdapat model dengan indikasi overfitting tinggi; pertimbangkan regularisasi lebih kuat, pembatasan kedalaman pohon, atau model yang lebih sederhana.")
if not recommendations:
    recommendations.append("Tidak terdeteksi leakage maupun overfitting berat pada pemeriksaan train vs validation.")

result = {
    "primary_metric": primary_metric,
    "problem_type": problem_type,
    "overall_risk": max_risk,
    "exact_train_val_overlap": overlap_count,
    "extreme_correlations": extreme_corrs,
    "static_warnings": static_warnings,
    "candidates": candidates_out,
    "recommendations": recommendations,
    "checked_test_set": False,
}

os.makedirs("models/best", exist_ok=True)
with open("models/best/leakage_audit.json", "w", encoding="utf-8") as f:
    json.dump(result, f, indent=2)

lines = [
    "# Audit Data Leakage & Overfitting",
    "",
    f"- Risiko keseluruhan: **{max_risk.upper()}**",
    f"- Metrik pembanding: \`{primary_metric}\` ({problem_type})",
    f"- Overlap baris eksak train ∩ val: **{overlap_count}**",
    f"- Fitur korelasi ekstrem (|ρ| ≥ 0.98): **{len(extreme_corrs)}**",
    f"- Peringatan kode statis: **{len(static_warnings)}**",
    "- Test set disentuh: **TIDAK**",
    "",
    "## Gap Train vs Validation per Kandidat",
    "",
    "| Model | Peran | Train | Validation | Gap | Risiko Overfitting |",
    "|---|---|---:|---:|---:|---|",
]
for c in candidates_out:
    role = "Baseline" if c["is_baseline"] else "Kandidat"
    tr = f"{c['train_metric']:.4f}" if c["train_metric"] is not None else "-"
    va = f"{c['val_metric']:.4f}" if c["val_metric"] is not None else "-"
    gp = f"{c['gap']:+.4f}" if c["gap"] is not None else "-"
    lines.append(f"| {c['algorithm']} | {role} | {tr} | {va} | {gp} | {c['overfit_risk']} |")

lines += ["", "## Saran Perbaikan"]
for rec in recommendations:
    lines.append(f"- {rec}")

os.makedirs("reports", exist_ok=True)
with open("reports/audit_leakage_overfitting.md", "w", encoding="utf-8") as f:
    f.write("\\n".join(lines) + "\\n")

print(json.dumps({"overall_risk": max_risk, "overlap": overlap_count, "extreme_corrs": len(extreme_corrs)}))
`;
}

/**
 * Skrip deterministik Python (Fitur #4): Penjelasan Model (Feature Importance & SHAP)
 * Dijalankan SETELAH models/best/model.joblib dipilih dari validation set.
 * DILARANG keras membaca data/processed/test.csv!
 */
export function buildExplainabilityScript(randomSeed = 42): string {
  return `import json, os, joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.inspection import permutation_importance

train_df = pd.read_csv("data/processed/train.csv")
val_df = pd.read_csv("data/processed/val.csv")
with open("models/best/selection.json", "r", encoding="utf-8") as f:
    sel = json.load(f)
with open("models/candidates/training_summary.json", "r", encoding="utf-8") as f:
    summary = json.load(f)

problem_type = summary.get("problem_type", "classification")
algo = str(sel.get("algorithm", "Model"))
target_col = "target" if "target" in train_df.columns else train_df.columns[-1]

X_train = train_df.drop(columns=[target_col])
X_val = val_df.drop(columns=[target_col])
y_val = val_df[target_col]

pipe = joblib.load("models/best/model.joblib")
pre = pipe.named_steps.get("pre")
est = pipe.named_steps.get("model")

sample_val = X_val.sample(n=min(150, len(X_val)), random_state=${Math.round(randomSeed)})
sample_bg = X_train.sample(n=min(100, len(X_train)), random_state=${Math.round(randomSeed)})

X_val_t = pre.transform(sample_val) if pre is not None else sample_val.values
X_bg_t = pre.transform(sample_bg) if pre is not None else sample_bg.values
if hasattr(X_val_t, "toarray"):
    X_val_t = X_val_t.toarray()
if hasattr(X_bg_t, "toarray"):
    X_bg_t = X_bg_t.toarray()

try:
    raw_names = pre.get_feature_names_out() if pre is not None else list(X_val.columns)
    feat_names = [str(n).replace("num__", "").replace("cat__", "") for n in raw_names]
except Exception:
    feat_names = [str(c) for c in X_val.columns]

shap_supported = False
method_used = "permutation_importance"
fallback_reason = None
charts = []
top_features = []

try:
    import shap
    est_name = est.__class__.__name__.lower() if est is not None else ""
    sv = None
    if any(k in est_name for k in ["forest", "tree", "boost", "xgb", "lgbm", "catboost"]):
        explainer = shap.TreeExplainer(est)
        sv = explainer.shap_values(X_val_t)
        method_used = "shap_tree"
        shap_supported = True
    elif any(k in est_name for k in ["logistic", "ridge", "lasso", "linear", "sgd"]):
        explainer = shap.LinearExplainer(est, X_bg_t)
        sv = explainer.shap_values(X_val_t)
        method_used = "shap_linear"
        shap_supported = True
    else:
        fallback_reason = f"Algoritma {algo} tidak menggunakan TreeExplainer/LinearExplainer cepat; beralih ke permutation importance."

    if shap_supported and sv is not None:
        arr = np.array(sv)
        if arr.ndim == 3:
            # Binary/multiclass shape: ambil kelas positif terakhir atau rata-rata absolut
            arr_2d = arr[:, :, 1] if arr.shape[2] == 2 else arr.mean(axis=2)
        elif isinstance(sv, list):
            arr_2d = np.array(sv[1] if len(sv) == 2 else sv[0])
        else:
            arr_2d = arr

        mean_abs = np.abs(arr_2d).mean(axis=0)
        signed_mean = arr_2d.mean(axis=0)
        order = np.argsort(mean_abs)[::-1][:10]
        for idx in order:
            fname = feat_names[idx] if idx < len(feat_names) else f"f{idx}"
            sm = float(signed_mean[idx])
            direction = "positif" if sm > 0.001 else ("negatif" if sm < -0.001 else "campuran")
            top_features.append({
                "feature": fname,
                "importance": round(float(mean_abs[idx]), 6),
                "direction": direction,
                "signed_mean": round(sm, 6),
            })

        os.makedirs("artifacts/charts", exist_ok=True)
        fig = plt.figure(figsize=(8.6, 5.0))
        shap.summary_plot(arr_2d, X_val_t, feature_names=feat_names, max_display=10, show=False)
        plt.title(f"SHAP Summary — {algo}")
        plt.tight_layout()
        plt.savefig("artifacts/charts/shap_summary.png", dpi=140, bbox_inches="tight")
        plt.close(fig)
        charts.append("artifacts/charts/shap_summary.png")
except Exception as exc:
    shap_supported = False
    fallback_reason = f"SHAP tidak tersedia/tidak cocok untuk {algo}: {exc}"

if not top_features:
    method_used = "permutation_importance"
    scoring = "f1_macro" if problem_type == "classification" else "neg_root_mean_squared_error"
    perm = permutation_importance(pipe, X_val, y_val, n_repeats=5, random_state=${Math.round(randomSeed)}, scoring=scoring)
    vals = np.maximum(perm.importances_mean, 0.0)
    cols = list(X_val.columns)
    order = np.argsort(vals)[::-1][:10]
    for idx in order:
        top_features.append({
            "feature": str(cols[idx]),
            "importance": round(float(vals[idx]), 6),
            "direction": "campuran",
            "signed_mean": None,
        })

# Grafik batang horizontal Feature Importance
os.makedirs("artifacts/charts", exist_ok=True)
fig2, ax = plt.subplots(figsize=(8.5, 4.6))
plot_items = list(reversed(top_features[:10]))
ax.barh([it["feature"] for it in plot_items], [it["importance"] for it in plot_items], color="#FF6200", edgecolor="#222220")
ax.set_title(f"Top {len(plot_items)} Fitur Berpengaruh — {algo} ({method_used})")
ax.set_xlabel("Nilai Kepentingan (mean |SHAP| / Permutation)")
plt.tight_layout()
fig2.savefig("artifacts/charts/feature_importance.png", dpi=140)
plt.close(fig2)
charts.append("artifacts/charts/feature_importance.png")

if top_features:
    top3 = ", ".join(f"{x['feature']} ({x['importance']:.4f})" for x in top_features[:3])
    plain_summary = (
        f"Berdasarkan analisis {method_used} pada {len(sample_val)} sampel validation "
        f"(tanpa menyentuh test set), 3 fitur yang paling memengaruhi prediksi {algo} adalah: {top3}. "
        f"Angka kepentingan di atas menunjukkan besar pengaruh relatif terhadap perubahan output model, "
        f"bukan hubungan sebab-akibat kausal."
    )
else:
    plain_summary = "Tidak cukup fitur untuk menampilkan penjelasan model."

out = {
    "algorithm": algo,
    "problem_type": problem_type,
    "method_used": method_used,
    "shap_supported": shap_supported,
    "fallback_reason": fallback_reason,
    "sample_size": int(len(sample_val)),
    "top_features": top_features,
    "plain_summary_id": plain_summary,
    "charts": charts,
    "checked_test_set": False,
}

os.makedirs("models/best", exist_ok=True)
with open("models/best/explainability.json", "w", encoding="utf-8") as f:
    json.dump(out, f, indent=2)

lines = [
    "# Penjelasan Model (Feature Importance & SHAP)",
    "",
    f"- Model: **{algo}** ({problem_type})",
    f"- Metode: \`{method_used}\` (SHAP aktif: **{'Ya' if shap_supported else 'Tidak'}**)",
    f"- Sampel validation yang dianalisis: **{len(sample_val)}** (test set **tidak** disentuh)",
]
if fallback_reason:
    lines.append(f"- Catatan fallback: {fallback_reason}")
lines += [
    "",
    "## Ringkasan Bahasa Sederhana",
    "",
    plain_summary,
    "",
    "## Peringkat Top 10 Fitur",
    "",
    "| Peringkat | Fitur | Nilai Kepentingan | Arah |",
    "|---:|---|---:|---|",
]
for i, item in enumerate(top_features, start=1):
    lines.append(f"| {i} | \`{item['feature']}\` | {item['importance']:.6f} | {item.get('direction', '-')} |")

os.makedirs("reports", exist_ok=True)
with open("reports/penjelasan_model.md", "w", encoding="utf-8") as f:
    f.write("\\n".join(lines) + "\\n")

print(json.dumps({"method_used": method_used, "shap_supported": shap_supported, "top1": top_features[0]["feature"] if top_features else None}))
`;
}
