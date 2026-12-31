import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

export const harnessStepSpecSchema = z.object({
  operation: z.union([z.literal(1), z.literal(2)]),
  stepNumber: z.number().int().min(1),
  stepKey: z.string().regex(/^[a-z0-9_]+$/),
  title: z.string().min(1),
  tujuan: z.string().min(1),
  input: z.string().min(1),
  tools: z.array(z.string().min(1)).min(1),
  expectedOutputs: z.array(z.string().min(1)).min(1),
  kriteriaSelesai: z.string().min(1),
  prompt: z.string().min(1),
});

export type HarnessStepSpec = z.infer<typeof harnessStepSpecSchema>;

export interface LoadedHarnessDocs {
  masterPrompt: string;
  operation1Raw: string;
  operation2Raw: string;
  operation1Steps: HarnessStepSpec[];
  operation2Steps: HarnessStepSpec[];
}

export const DEFAULT_HARNESS_DIR = path.resolve(process.cwd(), "harness");

function extractBacktickItems(rawLine: string): string[] {
  const items: string[] = [];
  const regex = /`([^`]+)`/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(rawLine)) !== null) {
    const val = match[1]?.trim();
    if (val) items.push(val);
  }
  return items;
}

export function parseOperationMarkdown(
  markdown: string,
  operation: 1 | 2,
): HarnessStepSpec[] {
  const sections = markdown.split(/^##\s+Langkah\s+/m).slice(1);
  if (sections.length === 0) {
    throw new Error(
      `Dokumen OPERASI_${operation}.md tidak memiliki bagian "## Langkah N: ...".`,
    );
  }

  const parsed: HarnessStepSpec[] = [];

  for (const section of sections) {
    const lines = section.split(/\r?\n/);
    const heading = lines[0]?.trim() ?? "";
    const headMatch = /^(\d+):\s*([a-z0-9_]+)\s*[—-]\s*(.+)$/.exec(heading);
    if (!headMatch) {
      throw new Error(
        `Format judul langkah tidak valid di OPERASI_${operation}.md: "${heading}".`,
      );
    }

    const stepNumber = Number(headMatch[1]);
    const stepKey = headMatch[2]!;
    const title = headMatch[3]!.trim();

    let tujuan = "";
    let input = "";
    let tools: string[] = [];
    let expectedOutputs: string[] = [];
    let kriteriaSelesai = "";
    const promptLines: string[] = [];
    let inPrompt = false;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i] ?? "";
      if (inPrompt) {
        if (/^-\s+\*\*/.test(line)) {
          inPrompt = false;
        } else {
          promptLines.push(line.replace(/^\s{2}/, ""));
          continue;
        }
      }

      const fieldMatch = /^-\s+\*\*([^*]+)\*\*:\s*(.*)$/.exec(line.trim());
      if (!fieldMatch) continue;

      const label = fieldMatch[1]!.trim().toLowerCase();
      const value = fieldMatch[2]!.trim();

      if (label === "tujuan") {
        tujuan = value;
      } else if (label === "input") {
        input = value;
      } else if (label === "tools") {
        tools = extractBacktickItems(value);
      } else if (label === "file output") {
        expectedOutputs = extractBacktickItems(value);
      } else if (label === "kriteria selesai") {
        kriteriaSelesai = value;
      } else if (label === "prompt") {
        inPrompt = true;
        if (value) promptLines.push(value);
      }
    }

    const step = harnessStepSpecSchema.safeParse({
      operation,
      stepNumber,
      stepKey,
      title,
      tujuan,
      input,
      tools,
      expectedOutputs,
      kriteriaSelesai,
      prompt: promptLines.join("\n").trim(),
    });

    if (!step.success) {
      const firstIssue = step.error.issues[0];
      throw new Error(
        `Langkah ${stepNumber} (${stepKey}) pada OPERASI_${operation}.md tidak lengkap: ${firstIssue?.path.join(".")} — ${firstIssue?.message}`,
      );
    }

    parsed.push(step.data);
  }

  return parsed.sort((a, b) => a.stepNumber - b.stepNumber);
}

export async function loadHarnessDocuments(
  harnessDir: string = DEFAULT_HARNESS_DIR,
): Promise<LoadedHarnessDocs> {
  const [masterPrompt, operation1Raw, operation2Raw] = await Promise.all([
    readFile(path.join(harnessDir, "MASTER_PROMPT.md"), "utf-8"),
    readFile(path.join(harnessDir, "OPERASI_1.md"), "utf-8"),
    readFile(path.join(harnessDir, "OPERASI_2.md"), "utf-8"),
  ]);

  if (!masterPrompt.trim()) {
    throw new Error("harness/MASTER_PROMPT.md kosong.");
  }

  const operation1Steps = parseOperationMarkdown(operation1Raw, 1);
  const operation2Steps = parseOperationMarkdown(operation2Raw, 2);

  return {
    masterPrompt: masterPrompt.trim(),
    operation1Raw: operation1Raw.trim(),
    operation2Raw: operation2Raw.trim(),
    operation1Steps,
    operation2Steps,
  };
}
