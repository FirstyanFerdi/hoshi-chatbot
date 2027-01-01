import { and, desc, eq, type SQL } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getDb } from "@/server/db/client";
import { harnessExperiments, projects } from "@/server/db/schema";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const projectId = sp.get("projectId") ?? undefined;
  const datasetSha256 = sp.get("datasetSha256") ?? undefined;
  const algorithm = sp.get("algorithm") ?? undefined;

  if (projectId && !uuidParamSchema.safeParse(projectId).success) {
    return apiError("INVALID_ID", "Parameter projectId tidak valid.", 400);
  }

  try {
    const conditions: SQL[] = [];
    if (projectId) conditions.push(eq(harnessExperiments.projectId, projectId));
    if (datasetSha256) conditions.push(eq(harnessExperiments.datasetSha256, datasetSha256));
    if (algorithm) conditions.push(eq(harnessExperiments.algorithm, algorithm));

    const db = getDb();
    const [rows, projectRows] = await Promise.all([
      conditions.length > 0
        ? db
            .select()
            .from(harnessExperiments)
            .where(and(...conditions))
            .orderBy(desc(harnessExperiments.createdAt))
            .limit(200)
        : db
            .select()
            .from(harnessExperiments)
            .orderBy(desc(harnessExperiments.createdAt))
            .limit(200),
      db.select({ id: projects.id, name: projects.name }).from(projects),
    ]);

    const projectNameMap = new Map(projectRows.map((p) => [p.id, p.name]));

    return NextResponse.json({
      data: rows.map((row) => ({
        id: row.id,
        runId: row.runId,
        projectId: row.projectId,
        projectName: projectNameMap.get(row.projectId) ?? "Project",
        datasetFilename: row.datasetFilename,
        datasetSha256: row.datasetSha256,
        problemType: row.problemType,
        targetColumn: row.targetColumn,
        modelName: row.modelName,
        algorithm: row.algorithm,
        isBaseline: row.isBaseline,
        isSelected: row.isSelected,
        params: row.params ?? {},
        randomSeed: row.randomSeed,
        primaryMetricName: row.primaryMetricName,
        validationMetrics: row.validationMetrics ?? {},
        trainMetrics: row.trainMetrics ?? {},
        testMetrics: row.testMetrics ?? null,
        overfittingGap: row.overfittingGap ?? null,
        trainDurationMs: row.trainDurationMs ?? null,
        modelArtifactPath: row.modelArtifactPath ?? null,
        parentExperimentId: row.parentExperimentId ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  } catch {
    return apiError("DB_ERROR", "Gagal memuat riwayat eksperimen.", 500);
  }
}
