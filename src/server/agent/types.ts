import type { z } from "zod";
import type { MessageSource } from "@/server/db/schema";

export interface ToolContext {
  projectId?: string | null;
  conversationId?: string | null;
  timezone?: string;
  signal: AbortSignal;
  onSourcesRetrieved?: (sources: MessageSource[]) => void;
}

export interface ToolExecutionResult {
  summary: string;
  data: Record<string, unknown>;
}

export interface AgentTool<TSchema extends z.ZodType = z.ZodType> {
  name: string;
  label: string;
  description: string;
  schema: TSchema;
  isAvailable: () => { available: boolean; reason?: string };
  execute: (
    args: z.infer<TSchema>,
    ctx: ToolContext,
  ) => Promise<ToolExecutionResult>;
}
