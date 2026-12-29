import { AppShell } from "@/components/layout/AppShell";
import { ProjectsManager } from "@/components/projects/ProjectsManager";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const { conversations, usage, projects, skills } = await loadShellData();

  const detailsPanel = (
    <div className="space-y-4 text-[12px]">
      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Ringkasan</h3>
        <p className="text-[14px] font-semibold text-ink">{projects.length} project</p>
        <p className="leading-relaxed text-muted">
          Menghapus project tidak menghapus riwayat chat; chat hanya dilepas dari
          project tersebut.
        </p>
      </section>

      <section className="space-y-1.5">
        <h3 className="font-medium text-muted">Skills Tersedia</h3>
        <ul className="space-y-1 text-ink">
          {skills.map((skill) => (
            <li key={skill.id}>· {skill.name}</li>
          ))}
        </ul>
      </section>
    </div>
  );

  return (
    <AppShell
      title="Projects"
      details={detailsPanel}
      conversations={conversations}
      usagePercent={usage.percent}
      usageLabel={`${usage.monthTokens.toLocaleString("id-ID")} token`}
    >
      <ProjectsManager initialProjects={projects} availableSkills={skills} />
    </AppShell>
  );
}
