import { z } from "zod";
import type { LLMToolDefinition } from "@/server/llm/types";
import { getSettingValue } from "@/server/services/settings";
import { ALL_AGENT_TOOLS } from "./tools";
import type { AgentTool } from "./types";

export interface ToolStatusDTO {
  name: string;
  label: string;
  description: string;
  enabled: boolean;
  available: boolean;
  unavailableReason?: string;
}

export async function getToolsConfig(): Promise<Record<string, boolean>> {
  const saved = await getSettingValue<Record<string, boolean>>("tools");
  const config: Record<string, boolean> = {};
  for (const tool of ALL_AGENT_TOOLS) {
    config[tool.name] = typeof saved?.[tool.name] === "boolean" ? saved[tool.name]! : true;
  }
  return config;
}

export async function listToolStatuses(): Promise<ToolStatusDTO[]> {
  const config = await getToolsConfig();
  return ALL_AGENT_TOOLS.map((tool) => {
    const availability = tool.isAvailable();
    const enabled = Boolean(config[tool.name]) && availability.available;
    return {
      name: tool.name,
      label: tool.label,
      description: tool.description,
      enabled,
      available: availability.available,
      unavailableReason: availability.reason,
    };
  });
}

function cleanJsonSchemaForProviders(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema) as Record<string, unknown>;
  const cleaned: Record<string, unknown> = { ...raw };
  delete cleaned.$schema;
  delete cleaned.additionalProperties;
  return cleaned;
}

export function getToolByName(name: string): AgentTool | undefined {
  return ALL_AGENT_TOOLS.find((tool) => tool.name === name);
}

export function toLLMToolDefinitions(tools: readonly AgentTool[]): LLMToolDefinition[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: cleanJsonSchemaForProviders(tool.schema),
  }));
}

export async function getEnabledAgentTools(): Promise<AgentTool[]> {
  const config = await getToolsConfig();
  return ALL_AGENT_TOOLS.filter((tool) => {
    const avail = tool.isAvailable();
    return Boolean(config[tool.name]) && avail.available;
  });
}
