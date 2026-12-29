import { notFound } from "next/navigation";
import { ProjectDetailClient } from "@/components/projects/ProjectDetailClient";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getProjectDetail } from "@/server/services/projects";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

interface ProjectDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectDetailPage({ params }: ProjectDetailPageProps) {
  const { id } = await params;
  if (!uuidParamSchema.safeParse(id).success) {
    notFound();
  }

  const [project, shell] = await Promise.all([
    getProjectDetail(id),
    loadShellData(),
  ]);

  if (!project) {
    notFound();
  }

  return (
    <ProjectDetailClient
      initialProject={project}
      allConversations={shell.conversations}
      availableSkills={shell.skills}
      usage={shell.usage}
    />
  );
}
