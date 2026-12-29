import { listConversations, type ConversationSummary } from "./conversations";
import {
  listAvailableSkills,
  listProjects,
  type ProjectSummary,
  type SkillSummary,
} from "./projects";
import { listProviders, type ProviderPublic } from "./providers";
import { getUsageSummary, type UsageSummary } from "./usage";

export interface ShellData {
  conversations: ConversationSummary[];
  usage: UsageSummary;
  providers: ProviderPublic[];
  projects: ProjectSummary[];
  skills: SkillSummary[];
}

export async function loadShellData(): Promise<ShellData> {
  const [conversations, usage, providers, projects, skills] = await Promise.all([
    listConversations(),
    getUsageSummary(),
    listProviders(),
    listProjects(),
    listAvailableSkills(),
  ]);
  return { conversations, usage, providers, projects, skills };
}
