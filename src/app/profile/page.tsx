import { AppShell } from "@/components/layout/AppShell";
import { ProfileManager } from "@/components/profile/ProfileManager";
import {
  getProfileSettings,
  getUsageLimitsSettings,
} from "@/server/services/settings";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const [shell, profile, usageLimits] = await Promise.all([
    loadShellData(),
    getProfileSettings(),
    getUsageLimitsSettings(),
  ]);

  const detailsPanel = (
    <div className="space-y-4 text-[12px]">
      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Penyimpanan Lokal</h3>
        <p className="leading-relaxed text-muted">
          Seluruh pengaturan profile dan batas kuota disimpan pada tabel{" "}
          <code className="rounded bg-card px-1 py-0.5 text-ink">settings</code>{" "}
          di PostgreSQL lokal.
        </p>
      </section>
      <section className="space-y-1.5">
        <h3 className="font-medium text-muted">Tips Parameter</h3>
        <ul className="space-y-1 text-ink">
          <li>· Coding &amp; analisis: temperature 0.2 – 0.4</li>
          <li>· Diskusi umum: temperature 0.6 – 0.8</li>
          <li>· Brainstorming: temperature 0.9 – 1.2</li>
        </ul>
      </section>
    </div>
  );

  return (
    <AppShell
      title="Profile"
      details={detailsPanel}
      conversations={shell.conversations}
      usagePercent={shell.usage.percent}
      usageLabel={`${shell.usage.monthTokens.toLocaleString("id-ID")} token`}
    >
      <ProfileManager
        initialProfile={profile}
        initialUsageLimits={usageLimits}
      />
    </AppShell>
  );
}
