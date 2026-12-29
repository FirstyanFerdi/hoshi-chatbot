import { AppShell } from "@/components/layout/AppShell";
import { ProvidersManager } from "@/components/settings/ProvidersManager";
import { SkillsManager } from "@/components/settings/SkillsManager";
import { listAllSkills } from "@/server/services/skills";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [{ conversations, usage }, skills] = await Promise.all([
    loadShellData(),
    listAllSkills(),
  ]);

  const detailsPanel = (
    <div className="space-y-5 text-[14px]">
      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="text-[12px] font-medium text-muted">Keamanan Key</h3>
        <p className="text-[12px] leading-relaxed text-ink">
          Semua API key dienkripsi dengan AES-256-GCM menggunakan{" "}
          <code className="rounded bg-card px-1 py-0.5 text-[11px]">
            APP_ENCRYPTION_KEY
          </code>{" "}
          sebelum disimpan ke PostgreSQL.
        </p>
        <p className="text-[12px] leading-relaxed text-muted">
          Jangan mengganti key tersebut setelah provider disimpan. API hanya
          mengembalikan 4 karakter terakhir.
        </p>
      </section>

      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="text-[12px] font-medium text-muted">Tipe Adapter</h3>
        <ul className="space-y-1.5 text-[12px] text-ink">
          <li>· OpenAI-compatible (OpenAI, OpenRouter, Groq, DeepSeek, Ollama, LM Studio)</li>
          <li>· Anthropic Messages API</li>
          <li>· Google Gemini API</li>
        </ul>
      </section>

      <section className="space-y-1.5">
        <h3 className="text-[12px] font-medium text-muted">Ollama di Docker</h3>
        <p className="text-[12px] leading-relaxed text-muted">
          Bila aplikasi berjalan di Docker, gunakan Base URL{" "}
          <code className="rounded bg-card px-1 py-0.5 text-[11px] text-ink">
            http://host.docker.internal:11434/v1
          </code>
          .
        </p>
      </section>
    </div>
  );

  return (
    <AppShell
      title="Settings"
      details={detailsPanel}
      usagePercent={usage.percent}
      usageLabel={`${usage.monthTokens.toLocaleString("id-ID")} token`}
      conversations={conversations}
    >
      <ProvidersManager />
      <SkillsManager initialSkills={skills} />
    </AppShell>
  );
}
