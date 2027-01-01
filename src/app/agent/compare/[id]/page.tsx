import { notFound } from "next/navigation";
import { AgentComparisonView } from "@/components/agent/AgentComparisonView";
import { AppShell } from "@/components/layout/AppShell";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getComparisonDetail } from "@/server/harness/fase-c";
import { loadShellData } from "@/server/services/shell";

export const dynamic = "force-dynamic";

interface ComparePageProps {
  params: Promise<{ id: string }>;
}

export default async function AgentComparePage({ params }: ComparePageProps) {
  const { id } = await params;
  if (!uuidParamSchema.safeParse(id).success) {
    notFound();
  }

  const [detail, shell] = await Promise.all([
    getComparisonDetail(id),
    loadShellData(),
  ]);
  if (!detail) {
    notFound();
  }

  const detailsPanel = (
    <div className="space-y-4 text-[12px]">
      <section className="space-y-1.5 border-b border-border-subtle pb-4">
        <h3 className="font-medium text-muted">Isolasi Eksperimen</h3>
        <ul className="space-y-1 text-ink">
          <li>· Dataset SHA-256: <code>{detail.datasetSha256.slice(0, 12)}</code></li>
          <li>· Seed bersama: <strong>{detail.randomSeed}</strong></li>
          <li>· Workspace A ≠ B: <strong>{detail.projectAId !== detail.projectBId ? "Ya" : "Tidak"}</strong></li>
        </ul>
      </section>
      <section className="space-y-1.5">
        <h3 className="font-medium text-muted">Catatan</h3>
        <p className="leading-relaxed text-muted">
          Setiap model memiliki file, skrip, artifact, dan endpoint prediksi sendiri.
          Jika ada aksi berisiko, buka masing-masing run untuk memutuskan izinnya.
        </p>
      </section>
    </div>
  );

  return (
    <AppShell
      title="Perbandingan LLM"
      details={detailsPanel}
      conversations={shell.conversations}
      usagePercent={shell.usage.percent}
      usageLabel={`${shell.usage.monthTokens.toLocaleString("id-ID")} token`}
    >
      <AgentComparisonView initialData={detail} />
    </AppShell>
  );
}
