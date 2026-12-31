import { NextRequest, NextResponse } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import {
  featureSchemaItemSchema,
  getDeployedModelById,
  validateFeaturesAgainstSchema,
} from "@/server/harness/deploy";
import { predictWithSandbox } from "@/server/harness/python-runner";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID model tidak valid.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const model = await getDeployedModelById(id);
  if (!model) {
    return apiError("NOT_FOUND", "Model tidak ditemukan.", 404);
  }

  const rawFeatures =
    body && typeof body === "object" && "features" in body
      ? (body as { features: unknown }).features
      : body;

  const parsedSchema = featureSchemaItemSchema.array().safeParse(model.featureSchema);
  const featureSchema = parsedSchema.success ? parsedSchema.data : [];

  const validated =
    featureSchema.length > 0
      ? validateFeaturesAgainstSchema(rawFeatures, featureSchema)
      : rawFeatures && typeof rawFeatures === "object" && !Array.isArray(rawFeatures)
        ? { ok: true as const, features: rawFeatures as Record<string, unknown> }
        : { ok: false as const, error: "Payload 'features' harus berupa objek JSON." };

  if (!validated.ok) {
    return apiError("VALIDATION_ERROR", validated.error, 400);
  }

  try {
    const result = await predictWithSandbox({
      projectId: model.projectId,
      artifactRelPath: model.artifactPath,
      features: validated.features,
    });
    return NextResponse.json({
      data: {
        modelId: model.id,
        modelName: model.name,
        algorithm: model.algorithm,
        problemType: model.problemType,
        targetColumn: model.targetColumn,
        prediction: result.prediction,
        probabilities: result.probabilities ?? null,
        durationMs: result.durationMs,
      },
    });
  } catch (error) {
    return apiError(
      "PREDICT_ERROR",
      error instanceof Error ? error.message : "Gagal menjalankan prediksi model.",
      500,
    );
  }
}
