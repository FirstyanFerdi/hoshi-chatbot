import { readFile } from "node:fs/promises";
import path from "node:path";
import { chunkExtractedPages } from "../src/server/rag/chunking";
import { embedPassages, embedQuery } from "../src/server/rag/embeddings";
import { cosineSimilarity } from "../src/server/rag/retrieval";

interface EvalItem {
  question: string;
  expectedPage: number;
}

interface ConfigResult {
  label: string;
  chunkCount: number;
  hitAt5: number;
  mrr: number;
  avgTopScore: number;
  minHitScore: number;
  maxHitScore: number;
  byThreshold: Record<string, { hitAt5: number; mrr: number }>;
}

async function evaluateConfig(
  pages: Array<{ page: number; text: string }>,
  evalSet: EvalItem[],
  queryVectors: number[][],
  chunkTokens: number,
  overlapTokens: number,
): Promise<ConfigResult> {
  const chunkList = chunkExtractedPages(pages, { chunkTokens, overlapTokens });
  const passageVectors = await embedPassages(chunkList.map((c) => c.content));

  let hits = 0;
  let rrSum = 0;
  const topScores: number[] = [];
  const hitScores: number[] = [];
  const perQueryRanked: Array<Array<{ page: number; score: number }>> = [];

  for (let i = 0; i < evalSet.length; i++) {
    const item = evalSet[i]!;
    const qVec = queryVectors[i]!;

    const ranked = chunkList
      .map((chunk, idx) => ({
        page: chunk.page,
        score: cosineSimilarity(qVec, passageVectors[idx]!),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    perQueryRanked.push(ranked);
    topScores.push(ranked[0]?.score ?? 0);

    const hitIdx = ranked.findIndex((r) => r.page === item.expectedPage);
    if (hitIdx !== -1) {
      hits += 1;
      rrSum += 1 / (hitIdx + 1);
      hitScores.push(ranked[hitIdx]!.score);
    }
  }

  const thresholds = [0.7, 0.72, 0.75, 0.78, 0.8];
  const byThreshold: Record<string, { hitAt5: number; mrr: number }> = {};
  for (const t of thresholds) {
    let tHits = 0;
    let tRr = 0;
    for (let i = 0; i < evalSet.length; i++) {
      const expected = evalSet[i]!.expectedPage;
      const filtered = perQueryRanked[i]!.filter((r) => r.score >= t);
      const idx = filtered.findIndex((r) => r.page === expected);
      if (idx !== -1) {
        tHits += 1;
        tRr += 1 / (idx + 1);
      }
    }
    byThreshold[t.toFixed(2)] = {
      hitAt5: Number((tHits / evalSet.length).toFixed(4)),
      mrr: Number((tRr / evalSet.length).toFixed(4)),
    };
  }

  return {
    label: `${chunkTokens} token / overlap ${overlapTokens}`,
    chunkCount: chunkList.length,
    hitAt5: Number((hits / evalSet.length).toFixed(4)),
    mrr: Number((rrSum / evalSet.length).toFixed(4)),
    avgTopScore: Number(
      (topScores.reduce((a, b) => a + b, 0) / topScores.length).toFixed(4),
    ),
    minHitScore: Number(Math.min(...hitScores).toFixed(4)),
    maxHitScore: Number(Math.max(...hitScores).toFixed(4)),
    byThreshold,
  };
}

async function main() {
  const fixturePath = path.resolve(
    process.cwd(),
    "tests/fixtures/materi-sistem-cerdas.md",
  );
  const evalPath = path.resolve(process.cwd(), "tests/rag-eval.json");

  const rawDoc = await readFile(fixturePath, "utf8");
  const pages = rawDoc
    .split("\f")
    .map((text, idx) => ({ page: idx + 1, text: text.trim() }))
    .filter((p) => p.text.length > 0);

  const evalSet = JSON.parse(await readFile(evalPath, "utf8")) as EvalItem[];
  console.log(
    `Evaluasi RAG: ${pages.length} halaman, ${evalSet.length} pertanyaan (model Xenova/multilingual-e5-small)`,
  );

  const queryVectors: number[][] = [];
  for (const item of evalSet) {
    queryVectors.push(await embedQuery(item.question));
  }

  const configA = await evaluateConfig(pages, evalSet, queryVectors, 350, 50);
  const configB = await evaluateConfig(pages, evalSet, queryVectors, 140, 25);

  console.log(JSON.stringify({ configA, configB }, null, 2));
}

main().catch((error: unknown) => {
  console.error("Evaluasi RAG gagal:", error);
  process.exit(1);
});
