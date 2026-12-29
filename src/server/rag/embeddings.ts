import path from "node:path";

export const EMBEDDING_MODEL_ID = "Xenova/multilingual-e5-small";
export const EMBEDDING_DIMENSION = 384;

export interface EmbedderBackend {
  embed(texts: string[]): Promise<number[][]>;
}

let cachedPipelinePromise: Promise<unknown> | null = null;
let testOverride: EmbedderBackend | null = null;

export function setEmbedderOverride(override: EmbedderBackend | null): void {
  testOverride = override;
}

async function getExtractor() {
  if (!cachedPipelinePromise) {
    cachedPipelinePromise = (async () => {
      const transformers = await import("@huggingface/transformers");
      transformers.env.cacheDir = path.resolve(
        process.cwd(),
        ".cache",
        "huggingface",
      );
      transformers.env.allowLocalModels = true;
      return transformers.pipeline("feature-extraction", EMBEDDING_MODEL_ID, {
        dtype: "q8",
      });
    })();
  }
  return cachedPipelinePromise;
}

async function runEmbeddingBatch(prefixedTexts: string[]): Promise<number[][]> {
  if (prefixedTexts.length === 0) return [];

  if (testOverride) {
    return testOverride.embed(prefixedTexts);
  }

  const extractor = (await getExtractor()) as (
    inputs: string | string[],
    options: { pooling: "mean"; normalize: boolean },
  ) => Promise<{ tolist: () => number[][] }>;

  const batchSize = 16;
  const vectors: number[][] = [];

  for (let i = 0; i < prefixedTexts.length; i += batchSize) {
    const slice = prefixedTexts.slice(i, i + batchSize);
    const output = await extractor(slice, {
      pooling: "mean",
      normalize: true,
    });
    const list = output.tolist();
    for (const vec of list) {
      if (vec.length !== EMBEDDING_DIMENSION) {
        throw new Error(
          `Dimensi embedding tidak sesuai: diterima ${vec.length}, diharapkan ${EMBEDDING_DIMENSION}.`,
        );
      }
      vectors.push(vec);
    }
  }

  return vectors;
}

export async function embedPassages(texts: string[]): Promise<number[][]> {
  // Model multilingual-e5-small mensyaratkan awalan "passage: " untuk dokumen.
  const prefixed = texts.map((text) => `passage: ${text}`);
  return runEmbeddingBatch(prefixed);
}

export async function embedQuery(query: string): Promise<number[]> {
  // Model multilingual-e5-small mensyaratkan awalan "query: " untuk pertanyaan.
  const [vector] = await runEmbeddingBatch([`query: ${query}`]);
  if (!vector) {
    throw new Error("Gagal menghasilkan embedding untuk pertanyaan.");
  }
  return vector;
}
