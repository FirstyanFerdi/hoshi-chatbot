import { listConversations, type ConversationSummary } from "./conversations";
import { listProviders, type ProviderPublic } from "./providers";
import { getUsageSummary, type UsageSummary } from "./usage";

export interface ShellData {
  conversations: ConversationSummary[];
  usage: UsageSummary;
  providers: ProviderPublic[];
}

export async function loadShellData(): Promise<ShellData> {
  const [conversations, usage, providers] = await Promise.all([
    listConversations(),
    getUsageSummary(),
    listProviders(),
  ]);
  return { conversations, usage, providers };
}
