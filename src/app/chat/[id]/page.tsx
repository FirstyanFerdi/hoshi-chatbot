import { notFound } from "next/navigation";
import { ChatWorkspace } from "@/components/chat/ChatWorkspace";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getConversationWithMessages } from "@/server/services/conversations";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

interface ChatPageProps {
  params: Promise<{ id: string }>;
}

export default async function ChatPage({ params }: ChatPageProps) {
  const { id } = await params;
  if (!uuidParamSchema.safeParse(id).success) {
    notFound();
  }

  const [detail, shell] = await Promise.all([
    getConversationWithMessages(id),
    loadShellData(),
  ]);

  if (!detail) {
    notFound();
  }

  const { messages, ...summary } = detail;

  return (
    <ChatWorkspace
      initialConversation={summary}
      initialMessages={messages}
      initialConversations={shell.conversations}
      initialUsage={shell.usage}
      providers={shell.providers}
      initialProjects={shell.projects}
      availableSkills={shell.skills}
    />
  );
}
