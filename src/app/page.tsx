import { ChatWorkspace } from "@/components/chat/ChatWorkspace";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { conversations, usage, providers } = await loadShellData();

  return (
    <ChatWorkspace
      initialConversations={conversations}
      initialUsage={usage}
      providers={providers}
    />
  );
}
