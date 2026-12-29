import type { ConversationDetail } from "@/server/services/conversations";

export function sanitizeExportFilename(title: string, extension = "md"): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const safeBase = slug || "percakapan-hoshi";
  const safeExt = extension.replace(/[^a-z0-9]/gi, "").toLowerCase() || "md";
  return `${safeBase}.${safeExt}`;
}

export function formatConversationToMarkdown(
  conversation: ConversationDetail,
  options?: { projectName?: string | null },
): string {
  const lines: string[] = [];
  lines.push(`# ${conversation.title}`);
  lines.push("");

  const created = new Date(conversation.createdAt).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const updated = new Date(conversation.updatedAt).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  if (options?.projectName) {
    lines.push(`- **Project:** ${options.projectName}`);
  }
  lines.push(`- **Mode:** ${conversation.mode}`);
  if (conversation.model) {
    lines.push(`- **Model:** ${conversation.model}`);
  }
  lines.push(`- **Dibuat:** ${created}`);
  lines.push(`- **Diperbarui:** ${updated}`);
  lines.push("");
  lines.push("---");
  lines.push("");

  if (conversation.messages.length === 0) {
    lines.push("_Belum ada pesan dalam percakapan ini._");
    return lines.join("\n");
  }

  for (const message of conversation.messages) {
    const roleLabel =
      message.role === "user"
        ? "Pengguna"
        : message.role === "assistant"
          ? `HOSHI${message.model ? ` (${message.model})` : ""}`
          : message.role;

    const statusSuffix =
      message.status === "stopped"
        ? " · _dihentikan_"
        : message.status === "error"
          ? " · _error_"
          : "";

    lines.push(`## ${roleLabel}${statusSuffix}`);
    lines.push("");
    lines.push(message.content || "_(kosong)_");
    lines.push("");

    if (message.sources && message.sources.length > 0) {
      lines.push("**Sumber:**");
      for (const source of message.sources) {
        const page = source.page ? `, hlm. ${source.page}` : "";
        lines.push(`- [${source.index}] ${source.filename}${page}`);
      }
      lines.push("");
    }
  }

  return lines.join("\n");
}
