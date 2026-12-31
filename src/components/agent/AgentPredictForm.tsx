"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Download, Loader2, Sparkles } from "lucide-react";
import {
  formatMetricValue,
  type DeployedModelDTO,
  type FeatureSchemaField,
} from "@/lib/agent-types";

interface AgentPredictFormProps {
  deployedModels: DeployedModelDTO[];
}

interface PredictResponse {
  modelId: string;
  modelName: string;
  algorithm: string;
  problemType: string;
  targetColumn: string;
  prediction: unknown;
  probabilities: Record<string, number> | number[] | null;
  durationMs: number;
}

function normalizeSchema(raw: Array<Record<string, unknown>>): FeatureSchemaField[] {
  return raw
    .filter((f) => typeof f.name === "string" && f.name.length > 0)
    .map((f) => ({
      name: String(f.name),
      type:
        f.type === "integer" ||
        f.type === "string" ||
        f.type === "boolean" ||
        f.type === "category"
          ? f.type
          : "number",
      required: f.required !== false,
      description: typeof f.description === "string" ? f.description : undefined,
      categories: Array.isArray(f.categories)
        ? f.categories.filter(
            (c): c is string | number =>
              typeof c === "string" || typeof c === "number",
          )
        : undefined,
      example:
        typeof f.example === "string" ||
        typeof f.example === "number" ||
        typeof f.example === "boolean"
          ? f.example
          : undefined,
    }));
}

export function AgentPredictForm({ deployedModels }: AgentPredictFormProps) {
  const [selectedId, setSelectedId] = useState(
    () => deployedModels.find((m) => m.active)?.id ?? deployedModels[0]?.id ?? "",
  );
  const model =
    deployedModels.find((m) => m.id === selectedId) ?? deployedModels[0] ?? null;

  const schema = model ? normalizeSchema(model.featureSchema) : [];

  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of schema) {
      if (f.example !== undefined) init[f.name] = String(f.example);
      else if (f.categories?.[0] !== undefined) init[f.name] = String(f.categories[0]);
      else init[f.name] = "";
    }
    return init;
  });
  const [rawJson, setRawJson] = useState("{}");
  const [predicting, setPredicting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PredictResponse | null>(null);

  if (!model) {
    return (
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
          <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
          Uji Prediksi Model Lokal
        </h2>
        <p className="mt-2 text-[13px] text-muted">
          Belum ada model yang di-deploy pada run ini. Form uji prediksi otomatis
          muncul setelah Operasi 2 Langkah 8 disetujui dan selesai.
        </p>
      </section>
    );
  }

  function handleModelChange(nextId: string) {
    setSelectedId(nextId);
    setResult(null);
    setError(null);
    const nextModel = deployedModels.find((m) => m.id === nextId);
    const nextSchema = nextModel ? normalizeSchema(nextModel.featureSchema) : [];
    const init: Record<string, string> = {};
    for (const f of nextSchema) {
      init[f.name] =
        f.example !== undefined
          ? String(f.example)
          : f.categories?.[0] !== undefined
            ? String(f.categories[0])
            : "";
    }
    setValues(init);
  }

  async function handlePredict(e: FormEvent) {
    e.preventDefault();
    if (!model) return;
    setPredicting(true);
    setError(null);
    setResult(null);

    try {
      let features: Record<string, unknown> = {};
      if (schema.length > 0) {
        for (const f of schema) {
          const raw = values[f.name] ?? "";
          if (raw === "") {
            if (f.required) {
              setError(`Fitur wajib "${f.name}" belum diisi.`);
              setPredicting(false);
              return;
            }
            continue;
          }
          if (f.type === "number" || f.type === "integer") {
            const num = Number(raw);
            if (!Number.isFinite(num)) {
              setError(`Fitur "${f.name}" harus berupa angka valid.`);
              setPredicting(false);
              return;
            }
            features[f.name] = num;
          } else if (f.type === "boolean") {
            features[f.name] = raw === "true";
          } else {
            features[f.name] = raw;
          }
        }
      } else {
        features = JSON.parse(rawJson) as Record<string, unknown>;
      }

      const res = await fetch(model.predictEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ features }),
      });
      const json = (await res.json()) as {
        data?: PredictResponse;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setError(json.error?.message ?? "Gagal menjalankan prediksi model.");
        return;
      }
      setResult(json.data);
    } catch {
      setError("Input tidak valid atau gagal menghubungi endpoint prediksi.");
    } finally {
      setPredicting(false);
    }
  }

  return (
    <section className="space-y-4 rounded-[14px] border border-border-subtle bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
            Uji Prediksi Model Lokal
          </h2>
          <p className="mt-1 text-[12px] text-muted">
            Endpoint: <code>POST {model.predictEndpoint}</code> · Inferensi di sandbox
            Python terisolasi.
          </p>
        </div>

        <a
          href={model.downloadEndpoint}
          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-border bg-surface px-3 text-[12px] font-medium text-ink hover:bg-card"
        >
          <Download className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Unduh model.joblib
        </a>
      </div>

      {deployedModels.length > 1 ? (
        <select
          aria-label="Pilih model deployed"
          value={model.id}
          onChange={(e) => handleModelChange(e.target.value)}
          className="h-9 rounded-[8px] border border-border bg-surface px-3 text-[12px] text-ink"
        >
          {deployedModels.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.algorithm}) {m.active ? "· Aktif" : ""}
            </option>
          ))}
        </select>
      ) : null}

      <dl className="grid gap-2 rounded-[10px] border border-border bg-surface/60 p-3 text-[12px] sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-[11px] text-muted">Algoritma</dt>
          <dd className="font-semibold text-ink">{model.algorithm}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Jenis · Target</dt>
          <dd className="text-ink">
            {model.problemType} · <code>{model.targetColumn}</code>
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Val ({model.primaryMetricName})</dt>
          <dd className="font-semibold tabular-nums text-ink">
            {formatMetricValue(model.validationMetrics[model.primaryMetricName])}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Test ({model.primaryMetricName})</dt>
          <dd className="font-semibold tabular-nums text-ink">
            {formatMetricValue(model.testMetrics[model.primaryMetricName])}
          </dd>
        </div>
      </dl>

      <form onSubmit={handlePredict} className="space-y-4">
        {schema.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {schema.map((field) => {
              const id = `pred-field-${field.name}`;
              return (
                <div key={field.name} className="space-y-1">
                  <label htmlFor={id} className="block text-[12px] font-medium text-ink">
                    {field.name}
                    {field.required ? <span className="text-danger"> *</span> : null}
                    <span className="ml-1 text-[10px] font-normal text-muted">
                      ({field.type})
                    </span>
                  </label>
                  {field.type === "boolean" ? (
                    <select
                      id={id}
                      value={values[field.name] ?? "false"}
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                      }
                      className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-[12px] text-ink"
                    >
                      <option value="false">false</option>
                      <option value="true">true</option>
                    </select>
                  ) : field.type === "category" &&
                    field.categories &&
                    field.categories.length > 0 ? (
                    <select
                      id={id}
                      value={values[field.name] ?? ""}
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                      }
                      className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-[12px] text-ink"
                    >
                      {field.categories.map((cat) => (
                        <option key={String(cat)} value={String(cat)}>
                          {String(cat)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={id}
                      type={
                        field.type === "number" || field.type === "integer"
                          ? "number"
                          : "text"
                      }
                      step={field.type === "integer" ? 1 : "any"}
                      value={values[field.name] ?? ""}
                      placeholder={
                        field.example !== undefined
                          ? `contoh: ${String(field.example)}`
                          : field.description ?? ""
                      }
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                      }
                      className="h-9 w-full rounded-[8px] border border-border bg-surface px-2.5 text-[12px] text-ink placeholder:text-muted"
                    />
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-1">
            <label htmlFor="pred-raw-json" className="block text-[12px] font-medium text-ink">
              Payload JSON Fitur
            </label>
            <textarea
              id="pred-raw-json"
              rows={4}
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              className="w-full rounded-[8px] border border-border bg-surface p-2.5 text-[12px] text-ink"
            />
          </div>
        )}

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={predicting}
          className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-accent px-5 text-[14px] font-semibold text-ink hover:opacity-90 disabled:opacity-50"
        >
          {predicting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          )}
          Uji Prediksi
        </button>
      </form>

      {result ? (
        <div
          role="status"
          className="space-y-2 rounded-[12px] border border-success/40 bg-success/10 p-4 text-[13px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-ink">
              Hasil Prediksi ({result.targetColumn}):{" "}
              <span className="rounded bg-card px-2 py-0.5 text-[15px] text-ink">
                {formatMetricValue(result.prediction)}
              </span>
            </p>
            <span className="text-[11px] text-muted">{result.durationMs} ms</span>
          </div>

          {result.probabilities && typeof result.probabilities === "object" ? (
            <div className="space-y-1 pt-1">
              <p className="text-[11px] font-medium text-muted">Probabilitas Kelas</p>
              <div className="space-y-1">
                {Object.entries(
                  Array.isArray(result.probabilities)
                    ? Object.fromEntries(
                        result.probabilities.map((p, i) => [`kelas_${i}`, p]),
                      )
                    : result.probabilities,
                ).map(([cls, prob]) => {
                  const pct = Math.max(0, Math.min(100, Number(prob) * 100));
                  return (
                    <div key={cls} className="flex items-center gap-2 text-[11px]">
                      <span className="w-24 truncate font-medium text-ink">{cls}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-card">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-12 text-right tabular-nums text-ink">
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
