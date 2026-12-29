"use client";

import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import type { DocumentDTO } from "@/server/services/documents";

interface DocumentPanelProps {
  projectId?: string | null;
  conversationId?: string | null;
  compact?: boolean;
  onCountChange?: (count: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DocumentPanel({
  projectId = null,
  conversationId = null,
  compact = false,
  onCountChange,
}: DocumentPanelProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasScope = Boolean(projectId || conversationId);

  const [documents, setDocuments] = useState<DocumentDTO[]>([]);
  const [loading, setLoading] = useState(hasScope);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!hasScope) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams();
    if (projectId) params.set("projectId", projectId);
    if (conversationId) params.set("conversationId", conversationId);

    async function fetchDocs() {
      try {
        const res = await fetch(`/api/documents?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as { data?: DocumentDTO[] };
        if (!controller.signal.aborted) {
          const list = json.data ?? [];
          setDocuments(list);
          onCountChange?.(list.length);
        }
      } catch {
        // Abaikan jika dibatalkan.
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchDocs();
    return () => controller.abort();
  }, [hasScope, projectId, conversationId, onCountChange]);

  async function refreshList() {
    if (!hasScope) return;
    const params = new URLSearchParams();
    if (projectId) params.set("projectId", projectId);
    if (conversationId) params.set("conversationId", conversationId);
    const res = await fetch(`/api/documents?${params.toString()}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const json = (await res.json()) as { data?: DocumentDTO[] };
      const list = json.data ?? [];
      setDocuments(list);
      onCountChange?.(list.length);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !hasScope) return;

    setUploading(true);
    setFeedback(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      if (projectId) formData.append("projectId", projectId);
      if (conversationId && !projectId) {
        formData.append("conversationId", conversationId);
      }

      const res = await fetch("/api/documents", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        data?: DocumentDTO;
        error?: { message?: string };
      };

      await refreshList();

      if (!res.ok) {
        setFeedback({
          kind: "error",
          message:
            json.data?.error ??
            json.error?.message ??
            "Gagal memproses dokumen yang diunggah.",
        });
        return;
      }

      setFeedback({
        kind: "ok",
        message: `"${json.data?.filename ?? file.name}" siap dipakai (${json.data?.chunkCount ?? 0} chunk).`,
      });
    } catch {
      setFeedback({
        kind: "error",
        message: "Gagal mengunggah dokumen ke server.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    setFeedback(null);
    try {
      const res = await fetch(`/api/documents/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json()) as { error?: { message?: string } };
        setFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal menghapus dokumen.",
        });
        return;
      }
      setConfirmDeleteId(null);
      await refreshList();
    } catch {
      setFeedback({ kind: "error", message: "Gagal menghubungi server." });
    }
  }

  if (!hasScope) {
    return (
      <p className="text-[12px] leading-relaxed text-muted">
        Kaitkan chat ke sebuah project atau kirim pesan pertama untuk mengunggah
        dokumen RAG (PDF, DOCX, TXT, MD; maks 20 MB).
      </p>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,application/pdf,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={(e) => void handleFileChange(e)}
          className="sr-only"
          aria-label="Pilih file dokumen untuk diunggah"
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className={`inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-card px-2.5 py-1.5 text-[12px] font-medium text-ink transition-colors hover:border-accent disabled:opacity-60 ${
            compact ? "w-full justify-center" : ""
          }`}
        >
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
          ) : (
            <Upload className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          )}
          <span>{uploading ? "Memproses…" : "Unggah Dokumen"}</span>
        </button>
        {!compact ? (
          <span className="text-[12px] text-muted">PDF, DOCX, TXT, MD · maks 20 MB</span>
        ) : null}
      </div>

      {uploading ? (
        <p role="status" className="text-[11px] leading-snug text-muted">
          Mengekstrak teks dan membuat embedding lokal (unduhan model pertama butuh internet).
        </p>
      ) : null}

      {feedback ? (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-[11px] ${
            feedback.kind === "error"
              ? "border-danger/30 bg-danger/10 text-danger"
              : "border-success/30 bg-success/10 text-ink"
          }`}
        >
          {feedback.kind === "error" ? (
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
          )}
          <span className="break-words">{feedback.message}</span>
        </div>
      ) : null}

      {loading ? (
        <p className="flex items-center gap-1.5 text-[12px] text-muted">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          <span>Memuat dokumen…</span>
        </p>
      ) : documents.length === 0 ? (
        <p className="text-[12px] text-muted">
          Belum ada dokumen. Unggah PDF, DOCX, TXT, atau MD (maks 20 MB).
        </p>
      ) : (
        <ul className="space-y-1.5">
          {documents.map((doc) => (
            <li
              key={doc.id}
              className="rounded-[8px] border border-border-subtle bg-card p-2 text-[12px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-medium text-ink">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                    <span className="truncate" title={doc.filename}>
                      {doc.filename}
                    </span>
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    <span
                      className={`inline-block h-1.5 w-1.5 rounded-full ${
                        doc.status === "ready"
                          ? "bg-success"
                          : doc.status === "failed"
                            ? "bg-danger"
                            : "bg-warning"
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      {doc.status === "ready"
                        ? `Siap · ${doc.pageCount ?? 1} hlm · ${doc.chunkCount} chunk`
                        : doc.status === "failed"
                          ? "Gagal"
                          : "Memproses"}
                    </span>
                    <span>· {formatBytes(doc.size)}</span>
                  </p>
                  {doc.status === "failed" && doc.error ? (
                    <p className="mt-1 text-[11px] text-danger">{doc.error}</p>
                  ) : null}
                </div>

                {confirmDeleteId === doc.id ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleDelete(doc.id)}
                      aria-label={`Konfirmasi hapus ${doc.filename}`}
                      className="rounded bg-danger px-1.5 py-0.5 text-[10px] font-semibold text-card"
                    >
                      Ya
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] text-ink"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(doc.id)}
                    aria-label={`Hapus ${doc.filename}`}
                    className="shrink-0 rounded p-1 text-muted hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
