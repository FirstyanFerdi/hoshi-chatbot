"use client";

import { useState } from "react";
import {
  AlertCircle,
  Download,
  Eye,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Loader2,
  X,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";
import {
  formatBytes,
  type DeployedModelDTO,
  type WorkspaceFileDTO,
} from "@/lib/agent-types";

interface AgentArtifactsGalleryProps {
  runId: string;
  files: WorkspaceFileDTO[];
  deployedModels: DeployedModelDTO[];
}

export function AgentArtifactsGallery({
  runId,
  files,
  deployedModels,
}: AgentArtifactsGalleryProps) {
  const [previewFile, setPreviewFile] = useState<{
    path: string;
    content: string;
    truncated: boolean;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [lightboxPath, setLightboxPath] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<"pdf" | "docx" | "ipynb" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  async function handleExportReport(format: "pdf" | "docx") {
    setExportBusy(format);
    setExportError(null);
    try {
      const res = await fetch(`/api/agent/runs/${encodeURIComponent(runId)}/export/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setExportError(json?.error?.message ?? `Gagal membuat laporan ${format.toUpperCase()}.`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `hoshi-laporan-${runId.slice(0, 8)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(`Gagal terhubung ke server saat ekspor ${format.toUpperCase()}.`);
    } finally {
      setExportBusy(null);
    }
  }

  async function handleExportNotebook() {
    setExportBusy("ipynb");
    setExportError(null);
    try {
      const res = await fetch(`/api/agent/runs/${encodeURIComponent(runId)}/export/notebook`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setExportError(json?.error?.message ?? "Gagal membuat notebook .ipynb.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `hoshi-pipeline-${runId.slice(0, 8)}.ipynb`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError("Gagal terhubung ke server saat ekspor .ipynb.");
    } finally {
      setExportBusy(null);
    }
  }

  const onlyFiles = files.filter((f) => f.kind === "file");
  const charts = onlyFiles.filter((f) =>
    /\.(png|jpg|jpeg)$/i.test(f.path),
  );
  const reports = onlyFiles.filter((f) => f.path.startsWith("reports/"));
  const quickDownloads = [
    { label: "Laporan Analisis", path: "reports/laporan_analisis.md" },
    { label: "Laporan Pemodelan", path: "reports/laporan_pemodelan.md" },
    { label: "Perbandingan Model", path: "reports/05_perbandingan_model.md" },
    { label: "Evaluasi Test Set", path: "reports/06_evaluasi_test.md" },
    { label: "Metadata Model", path: "models/deployed/metadata.json" },
  ].filter((item) => onlyFiles.some((f) => f.path === item.path));

  const activeModel = deployedModels.find((m) => m.active) ?? deployedModels[0] ?? null;

  async function openPreview(relPath: string) {
    setLoadingPreview(true);
    try {
      const res = await fetch(
        `/api/agent/runs/${encodeURIComponent(runId)}/files?path=${encodeURIComponent(relPath)}`,
        { cache: "no-store" },
      );
      if (!res.ok) return;
      const json = (await res.json()) as {
        data?: { path: string; content: string; truncated: boolean };
      };
      if (json.data) setPreviewFile(json.data);
    } finally {
      setLoadingPreview(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Unduh cepat */}
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
          <Download className="h-4 w-4 text-accent" aria-hidden="true" />
          Unduh Laporan, Notebook &amp; Model
        </h2>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() => void handleExportReport("pdf")}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink hover:bg-card disabled:opacity-50"
          >
            {exportBusy === "pdf" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            )}
            Unduh PDF
          </button>
          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() => void handleExportReport("docx")}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink hover:bg-card disabled:opacity-50"
          >
            {exportBusy === "docx" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            )}
            Unduh Word (.docx)
          </button>
          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() => void handleExportNotebook()}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink hover:bg-card disabled:opacity-50"
          >
            {exportBusy === "ipynb" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
            ) : (
              <FileCode2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            )}
            Unduh .ipynb
          </button>
        </div>

        {exportError ? (
          <p
            role="alert"
            className="mt-2 flex items-center gap-1.5 rounded-[8px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {exportError}
          </p>
        ) : null}

        {quickDownloads.length === 0 && !activeModel ? (
          <p className="mt-3 text-[13px] text-muted">
            Belum ada laporan Markdown akhir atau artifact model yang selesai dibuat.
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {quickDownloads.map((item) => (
              <a
                key={item.path}
                href={`/api/agent/runs/${encodeURIComponent(runId)}/files?path=${encodeURIComponent(item.path)}&download=1`}
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-card"
              >
                <Download className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                {item.label}
              </a>
            ))}
            {activeModel ? (
              <a
                href={activeModel.downloadEndpoint}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-accent px-3 py-1.5 text-[13px] font-semibold text-ink hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Unduh model.joblib
              </a>
            ) : null}
          </div>
        )}
      </section>

      {/* Galeri Grafik */}
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
          <ImageIcon className="h-4 w-4 text-accent" aria-hidden="true" />
          Galeri Grafik ({charts.length})
        </h2>

        {charts.length === 0 ? (
          <p className="mt-3 rounded-[10px] border border-dashed border-border bg-surface/50 px-4 py-5 text-center text-[13px] text-muted">
            Belum ada grafik PNG di <code>artifacts/charts/</code>.
          </p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {charts.map((chart) => {
              const src = `/api/agent/runs/${encodeURIComponent(runId)}/files?path=${encodeURIComponent(chart.path)}`;
              const fileName = chart.path.split("/").pop() ?? chart.path;
              return (
                <figure
                  key={chart.path}
                  className="overflow-hidden rounded-[12px] border border-border bg-surface/50"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxPath(chart.path)}
                    className="block w-full bg-card focus-visible:outline-accent"
                    aria-label={`Perbesar grafik ${fileName}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={fileName}
                      className="h-48 w-full object-contain p-2"
                    />
                  </button>
                  <figcaption className="flex items-center justify-between gap-2 border-t border-border-subtle px-3 py-2 text-[11px]">
                    <span className="truncate font-medium text-ink" title={chart.path}>
                      {fileName}
                    </span>
                    <a
                      href={`${src}&download=1`}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-card px-2 py-0.5 text-ink hover:bg-surface"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      PNG
                    </a>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        )}
      </section>

      {/* Daftar Laporan & File Workspace */}
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            <FileText className="h-4 w-4 text-accent" aria-hidden="true" />
            Laporan &amp; File Workspace ({onlyFiles.length})
          </h2>
          {loadingPreview ? (
            <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
          ) : null}
        </div>

        {reports.length === 0 && onlyFiles.length === 0 ? (
          <p className="mt-3 text-[13px] text-muted">Workspace belum memiliki file.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border-subtle rounded-[10px] border border-border">
            {onlyFiles.map((file) => {
              const isImage = /\.(png|jpg|jpeg)$/i.test(file.path);
              const isBinary = /\.(joblib|xlsx)$/i.test(file.path);
              return (
                <li
                  key={file.path}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[12px]"
                >
                  <div className="min-w-0 flex-1">
                    <code className="break-all text-ink">{file.path}</code>
                    <span className="ml-2 text-[11px] text-muted">
                      {formatBytes(file.size)}
                      {file.readOnly ? " · read-only" : ""}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {!isBinary ? (
                      <button
                        type="button"
                        onClick={() =>
                          isImage ? setLightboxPath(file.path) : void openPreview(file.path)
                        }
                        className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-[11px] font-medium text-ink hover:bg-card"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        Lihat
                      </button>
                    ) : null}
                    <a
                      href={`/api/agent/runs/${encodeURIComponent(runId)}/files?path=${encodeURIComponent(file.path)}&download=1`}
                      className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-1 text-[11px] font-medium text-ink hover:bg-surface"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      Unduh
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Modal Preview File */}
      {previewFile ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau ${previewFile.path}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--scrim)] p-4"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="flex max-h-[85dvh] w-full max-w-[820px] flex-col overflow-hidden rounded-[14px] border border-border bg-card shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
              <code className="truncate text-[13px] font-semibold text-ink">
                {previewFile.path}
              </code>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                aria-label="Tutup pratinjau"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-border bg-surface text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {previewFile.path.toLowerCase().endsWith(".md") ? (
                <MarkdownRenderer content={previewFile.content} />
              ) : (
                <pre className="overflow-x-auto rounded-[10px] border border-sidebar-border bg-sidebar p-3 text-[12px] leading-relaxed text-sidebar-fg">
                  {previewFile.content}
                </pre>
              )}
              {previewFile.truncated ? (
                <p className="mt-2 text-[11px] text-muted">
                  Pratinjau dipotong agar ringan. Unduh file untuk membaca seluruh isi.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Lightbox Grafik */}
      {lightboxPath ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Grafik ${lightboxPath}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--scrim)] p-4"
          onClick={() => setLightboxPath(null)}
        >
          <div
            className="flex max-h-[90dvh] w-full max-w-[960px] flex-col overflow-hidden rounded-[14px] border border-border bg-card shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-2.5">
              <code className="truncate text-[12px] font-semibold text-ink">
                {lightboxPath}
              </code>
              <button
                type="button"
                onClick={() => setLightboxPath(null)}
                aria-label="Tutup grafik"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-border bg-surface text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-card p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/agent/runs/${encodeURIComponent(runId)}/files?path=${encodeURIComponent(lightboxPath)}`}
                alt={lightboxPath}
                className="max-h-[75dvh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
