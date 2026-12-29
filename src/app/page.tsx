import { ChatWorkspace } from "@/components/chat/ChatWorkspace";
import { uuidParamSchema } from "@/lib/validators/provider";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{ projectId?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const [{ projectId }, shell] = await Promise.all([
    searchParams,
    loadShellData(),
  ]);

  const validProjectId =
    projectId && uuidParamSchema.safeParse(projectId).success ? projectId : null;

  return (
    <ChatWorkspace
      initialConversations={shell.conversations}
      initialUsage={shell.usage}
      providers={shell.providers}
      initialProjects={shell.projects}
      availableSkills={shell.skills}
      initialProjectId={validProjectId}
    />
  );
}
