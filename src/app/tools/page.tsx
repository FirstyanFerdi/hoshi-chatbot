import { AppShell } from "@/components/layout/AppShell";
import { ToolsManager } from "@/components/tools/ToolsManager";
import { listToolStatuses } from "@/server/agent/registry";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

export default async function ToolsPage() {
  const [tools, shell] = await Promise.all([
    listToolStatuses(),
    loadShellData(),
  ]);

  const detailsPanel = (
    <div className="space-y-4 text-[12px]">
      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Batas Keamanan</h3>
        <ul className="space-y-1 text-ink">
          <li>· Maksimal 5 langkah per giliran</li>
          <li>· Timeout 20 detik per tool</li>
          <li>· Hasil dipotong sesuai anggaran token</li>
          <li>· Error tool dikembalikan ke model</li>
        </ul>
      </section>

      <section className="space-y-1.5">
        <h3 className="font-medium text-muted">Catatan Web Search</h3>
        <p className="leading-relaxed text-muted">
          Tool <code className="rounded bg-card px-1 py-0.5 text-ink">web_search</code>{" "}
          memakai Tavily API dan otomatis nonaktif jika{" "}
          <code className="rounded bg-card px-1 py-0.5 text-ink">TAVILY_API_KEY</code>{" "}
          kosong di <code className="rounded bg-card px-1 py-0.5 text-ink">.env</code>.
        </p>
      </section>
    </div>
  );

  return (
    <AppShell
      title="Tools"
      details={detailsPanel}
      conversations={shell.conversations}
      usagePercent={shell.usage.percent}
      usageLabel={`${shell.usage.monthTokens.toLocaleString("id-ID")} token`}
    >
      <ToolsManager initialTools={tools} />
    </AppShell>
  );
}
