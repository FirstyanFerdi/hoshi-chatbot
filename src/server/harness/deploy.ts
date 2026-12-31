import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/client";
import { deployedModels } from "@/server/db/schema";
import { resolveWorkspacePath, WorkspaceError, WORKSPACES_ROOT } from "./workspace";

export const featureSchemaItemSchema = z.object({
  name: z.string().min(1).max(120),
  type: z.enum(["number", "integer", "string", "boolean", "category"]),
  required: z.boolean().default(true),
  description: z.string().max(240).optional(),
  categories: z.array(z.union([z.string(), z.number()])).optional(),
  example: z.union([z.string(), z.number(), z.boolean()]).optional(),
});

export type FeatureSchemaItem = z.infer<typeof featureSchemaItemSchema>;

export function validateFeaturesAgainstSchema(
  rawFeatures: unknown,
  schema: FeatureSchemaItem[],
): { ok: true; features: Record<string, unknown> } | { ok: false; error: string } {
  if (!rawFeatures || typeof rawFeatures !== "object" || Array.isArray(rawFeatures)) {
    return { ok: false, error: "Payload 'features' harus berupa objek JSON." };
  }

  const input = rawFeatures as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};

  for (const field of schema) {
    const val = input[field.name];
    if (val === undefined || val === null || val === "") {
      if (field.required) {
        return { ok: false, error: `Fitur wajib "${field.name}" belum diisi.` };
      }
      cleaned[field.name] = null;
      continue;
    }

    if (field.type === "number" || field.type === "integer") {
      const num = typeof val === "number" ? val : Number(val);
      if (!Number.isFinite(num)) {
        return { ok: false, error: `Fitur "${field.name}" harus berupa angka.` };
      }
      if (field.type === "integer" && !Number.isInteger(num)) {
        return {
          ok: false,
          error: `Fitur "${field.name}" harus berupa bilangan bulat.`,
        };
      }
      cleaned[field.name] = num;
    } else if (field.type === "boolean") {
      if (typeof val === "boolean") {
        cleaned[field.name] = val;
      } else if (val === "true" || val === "false") {
        cleaned[field.name] = val === "true";
      } else {
        return { ok: false, error: `Fitur "${field.name}" harus boolean.` };
      }
    } else if (field.type === "category") {
      const match =
        !field.categories ||
        field.categories.length === 0 ||
        field.categories.some((c) => String(c) === String(val));
      if (!match) {
        return {
          ok: false,
          error: `Fitur "${field.name}" harus salah satu dari: ${field.categories?.join(", ")}.`,
        };
      }
      cleaned[field.name] = val;
    } else {
      cleaned[field.name] = String(val);
    }
  }

  return { ok: true, features: cleaned };
}

export interface DeployModelParams {
  runId: string;
  projectId: string;
  name: string;
  problemType: "classification" | "regression";
  targetColumn: string;
  algorithm: string;
  primaryMetricName: string;
  validationMetrics: Record<string, number | string>;
  testMetrics: Record<string, number | string>;
  featureSchema: FeatureSchemaItem[];
  sourceModelRelPath?: string;
  datasetSource?: string;
  datasetLicense?: string;
  baseRoot?: string;
}

export async function deployModelArtifact(params: DeployModelParams) {
  const sourceRel = params.sourceModelRelPath || "models/best/model.joblib";
  const baseRoot = params.baseRoot ?? WORKSPACES_ROOT;

  if (!sourceRel.startsWith("models/best/") || !sourceRel.endsWith(".joblib")) {
    throw new WorkspaceError(
      "INVALID_PATH",
      "Model yang di-deploy harus file .joblib di dalam folder models/best/.",
    );
  }

  const { absPath: sourceAbs } = await resolveWorkspacePath(
    params.projectId,
    sourceRel,
    { baseRoot },
  );
  const srcInfo = await stat(sourceAbs).catch(() => null);
  if (!srcInfo || !srcInfo.isFile() || srcInfo.size === 0) {
    throw new WorkspaceError(
      "NOT_FOUND",
      `Artifact model "${sourceRel}" tidak ditemukan atau kosong.`,
      404,
    );
  }

  const deployedRel = "models/deployed/model.joblib";
  const metadataRel = "models/deployed/metadata.json";
  const { absPath: deployedAbs } = await resolveWorkspacePath(
    params.projectId,
    deployedRel,
    { baseRoot },
  );
  const { absPath: metadataAbs } = await resolveWorkspacePath(
    params.projectId,
    metadataRel,
    { baseRoot },
  );

  await mkdir(path.dirname(deployedAbs), { recursive: true });
  await copyFile(sourceAbs, deployedAbs);

  const db = getDb();
  await db
    .update(deployedModels)
    .set({ active: false, updatedAt: new Date() })
    .where(eq(deployedModels.projectId, params.projectId));

  const [created] = await db
    .insert(deployedModels)
    .values({
      runId: params.runId,
      projectId: params.projectId,
      name: params.name,
      problemType: params.problemType,
      targetColumn: params.targetColumn,
      algorithm: params.algorithm,
      primaryMetricName: params.primaryMetricName,
      validationMetrics: params.validationMetrics,
      testMetrics: params.testMetrics,
      featureSchema: params.featureSchema,
      artifactPath: deployedRel,
      datasetSource: params.datasetSource ?? null,
      datasetLicense: params.datasetLicense ?? null,
      active: true,
    })
    .returning();

  if (!created) {
    throw new Error("Gagal mendaftarkan model deployed ke database.");
  }

  const metadata = {
    modelId: created.id,
    runId: created.runId,
    projectId: created.projectId,
    name: created.name,
    problemType: created.problemType,
    targetColumn: created.targetColumn,
    algorithm: created.algorithm,
    primaryMetricName: created.primaryMetricName,
    validationMetrics: created.validationMetrics,
    testMetrics: created.testMetrics,
    featureSchema: created.featureSchema,
    datasetSource: created.datasetSource,
    datasetLicense: created.datasetLicense,
    predictEndpoint: `/api/agent/models/${created.id}/predict`,
    downloadEndpoint: `/api/agent/models/${created.id}/download`,
    deployedAt: created.createdAt.toISOString(),
  };

  await writeFile(metadataAbs, JSON.stringify(metadata, null, 2), "utf-8");
  return metadata;
}

export async function getDeployedModelById(id: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(deployedModels)
    .where(eq(deployedModels.id, id))
    .limit(1);
  return row ?? null;
}

export function toPublicModelDTO(row: typeof deployedModels.$inferSelect) {
  return {
    id: row.id,
    runId: row.runId,
    projectId: row.projectId,
    name: row.name,
    problemType: row.problemType,
    targetColumn: row.targetColumn,
    algorithm: row.algorithm,
    primaryMetricName: row.primaryMetricName,
    validationMetrics: row.validationMetrics,
    testMetrics: row.testMetrics,
    featureSchema: row.featureSchema,
    datasetSource: row.datasetSource,
    datasetLicense: row.datasetLicense,
    active: row.active,
    predictEndpoint: `/api/agent/models/${row.id}/predict`,
    downloadEndpoint: `/api/agent/models/${row.id}/download`,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
