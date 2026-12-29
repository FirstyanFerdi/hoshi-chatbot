"use client";

import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  Pencil,
  RotateCcw,
} from "lucide-react";
import { useState } from "react";
import type { MessageDTO } from "@/server/services/conversations";
import { MarkdownRenderer } from "./MarkdownRenderer";

export interface ChatMessageItem extends MessageDTO {
  reasoning?: string;
  errorMessage?: string;
}

interface MessageBubbleProps {
  message: ChatMessageItem;
  isStreaming: boolean;
  onEditSubmit?: (messageId: string, newContent: string) => void;
  onRegenerate?: (messageId: string) => void;
}

export function MessageBubble({
  message,
  isStreaming,
  onEditSubmit,
  onRegenerate,
}: MessageBubbleProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [copied, setCopied] = useState(false);
  const [reasoningOpen, setReasoningOpen] = useState(false);

  async function handleCopyMessage() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const area = document.createElement("textarea");
      area.value = message.content;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  if (message.role === "user") {
    if (editing) {
      return (
        <div className="flex justify-end">
          <div className="w-full max-w-[85%] rounded-[14px] border border-accent bg-card p-3">
            <label htmlFor={`edit-${message.id}`} className="sr-only">
              Edit pesan
            </label>
            <textarea
              id={`edit-${message.id}`}
              rows={3}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full resize-y rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft(message.content);
                  setEditing(false);
                }}
                className="rounded-[8px] border border-border bg-surface px-3 py-1 text-[12px] font-medium text-ink hover:bg-border-subtle"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!draft.trim()}
                onClick={() => {
                  setEditing(false);
                  onEditSubmit?.(message.id, draft.trim());
                }}
                className="rounded-[8px] bg-accent px-3 py-1 text-[14px] font-semibold text-card disabled:opacity-60"
              >
                Simpan &amp; Kirim
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="group flex flex-col items-end gap-1">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-[14px] rounded-br-[4px] bg-accent px-4 py-3 text-[14px] font-semibold text-card">
          {message.content}
        </div>
        {!isStreaming && onEditSubmit ? (
          <button
            type="button"
            onClick={() => {
              setDraft(message.content);
              setEditing(true);
            }}
            aria-label="Edit pesan"
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-muted transition-opacity hover:bg-card hover:text-ink"
          >
            <Pencil className="h-3 w-3" aria-hidden="true" />
            <span>Edit</span>
          </button>
        ) : null}
      </div>
    );
  }

  const totalTokens = (message.inputTokens ?? 0) + (message.outputTokens ?? 0);
  const latencyLabel =
    typeof message.latencyMs === "number" && message.latencyMs > 0
      ? `${(message.latencyMs / 1000).toFixed(1)} dtk`
      : null;

  return (
    <article className="space-y-2 rounded-[14px] border border-border-subtle bg-card p-4 md:p-5">
      {message.reasoning ? (
        <div className="rounded-[10px] border border-border-subtle bg-surface/60">
          <button
            type="button"
            onClick={() => setReasoningOpen((open) => !open)}
            className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-[12px] font-medium text-muted hover:text-ink"
          >
            {reasoningOpen ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Reasoning dari provider</span>
          </button>
          {reasoningOpen ? (
            <div className="whitespace-pre-wrap border-t border-border-subtle px-3 py-2 text-[12px] text-muted">
              {message.reasoning}
            </div>
          ) : null}
        </div>
      ) : null}

      {message.content ? (
        <MarkdownRenderer content={message.content} />
      ) : message.status === "streaming" ? (
        <div role="status" className="inline-flex items-center gap-2 text-[13px] text-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
          <span>Menerima respons…</span>
        </div>
      ) : null}

      {message.status === "streaming" && message.content ? (
        <div role="status" className="inline-flex items-center gap-1.5 text-[12px] text-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
          <span>Streaming…</span>
        </div>
      ) : null}

      {message.status === "stopped" ? (
        <p className="text-[12px] font-medium text-warning">
          Respons dihentikan oleh pengguna.
        </p>
      ) : null}

      {message.status === "error" ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {message.errorMessage ??
              "Gagal memperoleh jawaban lengkap dari provider."}
          </span>
        </div>
      ) : null}

      {message.status !== "streaming" ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2.5 text-[11px] text-muted">
          <div className="flex flex-wrap items-center gap-2">
            {message.model ? (
              <span className="rounded-md bg-surface px-2 py-0.5 text-ink">
                {message.model}
              </span>
            ) : null}
            {latencyLabel ? <span>{latencyLabel}</span> : null}
            {totalTokens > 0 ? <span>{totalTokens.toLocaleString("id-ID")} token</span> : null}
          </div>

          <div className="flex items-center gap-1.5">
            {message.content ? (
              <button
                type="button"
                onClick={handleCopyMessage}
                aria-label="Salin jawaban"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] text-ink hover:bg-border-subtle"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-success" aria-hidden="true" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>Salin</span>
                  </>
                )}
              </button>
            ) : null}
            {!isStreaming && onRegenerate ? (
              <button
                type="button"
                onClick={() => onRegenerate(message.id)}
                aria-label="Ulangi jawaban"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] text-ink hover:bg-border-subtle"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Ulangi</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}
