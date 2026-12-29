import { notFound } from "next/navigation";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";
import { PrintToolbar } from "@/components/chat/PrintToolbar";
import { HoshiLogo } from "@/components/layout/HoshiLogo";
import { uuidParamSchema } from "@/lib/validators/provider";
import { getConversationWithMessages } from "@/server/services/conversations";
import { getProjectDetail } from "@/server/services/projects";

export const dynamic = "force-dynamic";

interface PrintPageProps {
  params: Promise<{ id: string }>;
}

export default async function ConversationPrintPage({ params }: PrintPageProps) {
  const { id } = await params;
  if (!uuidParamSchema.safeParse(id).success) {
    notFound();
  }

  const conversation = await getConversationWithMessages(id);
  if (!conversation) {
    notFound();
  }

  const project = conversation.projectId
    ? await getProjectDetail(conversation.projectId)
    : null;

  return (
    <div className="min-h-dvh bg-white px-6 py-8 text-ink print:p-0">
      <div className="mx-auto max-w-[820px]">
        <PrintToolbar conversationId={conversation.id} />

        <header className="mb-6 border-b border-border pb-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <HoshiLogo variant="light" />
            <span className="text-[12px] text-muted">
              Ekspor Lokal · {new Date().toLocaleDateString("id-ID", { dateStyle: "medium" })}
            </span>
          </div>
          <h1 className="mt-4 text-[22px] font-semibold text-ink">
            {conversation.title}
          </h1>
          <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-muted">
            {project ? (
              <div>
                <dt className="inline font-medium text-ink">Project: </dt>
                <dd className="inline">{project.name}</dd>
              </div>
            ) : null}
            <div>
              <dt className="inline font-medium text-ink">Mode: </dt>
              <dd className="inline">{conversation.mode}</dd>
            </div>
            {conversation.model ? (
              <div>
                <dt className="inline font-medium text-ink">Model: </dt>
                <dd className="inline">{conversation.model}</dd>
              </div>
            ) : null}
          </dl>
        </header>

        <main className="space-y-5">
          {conversation.messages.length === 0 ? (
            <p className="text-[14px] text-muted">
              Belum ada pesan dalam percakapan ini.
            </p>
          ) : (
            conversation.messages.map((message) => (
              <section
                key={message.id}
                className="break-inside-avoid rounded-[10px] border border-border p-4"
              >
                <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">
                  {message.role === "user"
                    ? "Pengguna"
                    : `HOSHI${message.model ? ` · ${message.model}` : ""}`}
                  {message.status === "stopped" ? " · Dihentikan" : ""}
                </h2>
                {message.role === "user" ? (
                  <p className="whitespace-pre-wrap text-[14px] text-ink">
                    {message.content}
                  </p>
                ) : (
                  <>
                    <MarkdownRenderer content={message.content || "_(kosong)_"} />
                    {message.sources && message.sources.length > 0 ? (
                      <div className="mt-3 border-t border-border-subtle pt-2 text-[11px] text-muted">
                        <p className="font-semibold text-ink">Sumber:</p>
                        <ul className="mt-1 space-y-0.5">
                          {message.sources.map((s) => (
                            <li key={s.chunkId}>
                              [{s.index}] {s.filename}
                              {s.page ? `, hlm. ${s.page}` : ""} (skor{" "}
                              {s.score.toFixed(2)})
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </>
                )}
              </section>
            ))
          )}
        </main>
      </div>
    </div>
  );
}
