"use client";

import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  Clock,
  FileSearch,
  Globe,
  Loader2,
} from "lucide-react";
import { useState } from "react";
import type { ToolStatusDTO } from "@/server/agent/registry";

interface ToolsManagerProps {
  initialTools: ToolStatusDTO[];
}

function getToolIcon(name: string) {
  switch (name) {
    case "calculator":
      return Calculator;
    case "current_time":
      return Clock;
    case "search_documents":
      return FileSearch;
    case "web_search":
      return Globe;
    default:
      return Calculator;
  }
}

export function ToolsManager({ initialTools }: ToolsManagerProps) {
  const [tools, setTools] = useState<ToolStatusDTO[]>(initialTools);
  const [savingName, setSavingName] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);

  async function handleToggle(tool: ToolStatusDTO) {
    if (!tool.available) return;
    const prevTools = tools;
    const nextEnabled = !tool.enabled;
    setSavingName(tool.name);
    setFeedback(null);

    setTools((prev) =>
      prev.map((item) =>
        item.name === tool.name ? { ...item, enabled: nextEnabled } : item,
      ),
    );

    try {
      const res = await fetch("/api/tools", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tools: { [tool.name]: nextEnabled } }),
      });
      const json = (await res.json()) as {
        data?: ToolStatusDTO[];
        error?: { message?: string };
      };
      if (!res.ok) {
        setTools(prevTools);
        setFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal menyimpan perubahan tool.",
        });
        return;
      }
      if (json.data) {
        setTools(json.data);
      }
      setFeedback({
        kind: "ok",
        message: `${tool.label} ${nextEnabled ? "diaktifkan" : "dinonaktifkan"}.`,
      });
    } catch {
      setTools(prevTools);
      setFeedback({
        kind: "error",
        message: "Gagal menghubungi server untuk memperbarui tool.",
      });
    } finally {
      setSavingName(null);
    }
  }

  return (
    <div className="mx-auto max-w-[780px] space-y-5">
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <h1 className="text-[18px] font-semibold text-ink">Agent Tools</h1>
        <p className="mt-1 text-[13px] text-muted">
          Aktifkan atau nonaktifkan tool yang dapat dipanggil oleh agent loop
          (maksimal 5 langkah, timeout 20 detik per tool). Semua kejadian nyata
          tercatat pada panel Jejak Proses.
        </p>

        {feedback ? (
          <div
            role={feedback.kind === "error" ? "alert" : "status"}
            className={`mt-4 flex items-center gap-2 rounded-[10px] border px-3 py-2 text-[12px] ${
              feedback.kind === "error"
                ? "border-danger/30 bg-danger/10 text-danger"
                : "border-success/30 bg-success/10 text-ink"
            }`}
          >
            {feedback.kind === "error" ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        ) : null}
      </section>

      <ul className="space-y-3">
        {tools.map((tool) => {
          const Icon = getToolIcon(tool.name);
          const isSaving = savingName === tool.name;

          return (
            <li
              key={tool.name}
              className="rounded-[14px] border border-border-subtle bg-card p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-border bg-surface text-accent">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[15px] font-semibold text-ink">
                        {tool.label}
                      </h2>
                      <code className="rounded bg-surface px-1.5 py-0.5 text-[11px] text-muted">
                        {tool.name}
                      </code>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          !tool.available
                            ? "border-warning/30 bg-warning/10 text-ink"
                            : tool.enabled
                              ? "border-success/30 bg-success/10 text-ink"
                              : "border-border bg-surface text-muted"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            !tool.available
                              ? "bg-warning"
                              : tool.enabled
                                ? "bg-success"
                                : "bg-muted"
                          }`}
                          aria-hidden="true"
                        />
                        {!tool.available
                          ? "Perlu API key"
                          : tool.enabled
                            ? "Aktif"
                            : "Nonaktif"}
                      </span>
                    </div>
                    <p className="text-[12px] leading-relaxed text-muted">
                      {tool.description}
                    </p>
                    {!tool.available && tool.unavailableReason ? (
                      <p className="text-[11px] text-warning">
                        {tool.unavailableReason}
                      </p>
                    ) : null}
                  </div>
                </div>

                <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-[12px] font-medium text-ink">
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                  ) : null}
                  <input
                    type="checkbox"
                    role="switch"
                    aria-checked={tool.enabled}
                    aria-label={`Aktifkan tool ${tool.label}`}
                    checked={tool.enabled}
                    disabled={!tool.available || isSaving}
                    onChange={() => void handleToggle(tool)}
                    className="h-4 w-4 accent-accent disabled:cursor-not-allowed disabled:opacity-50"
                  />
                  <span>{tool.enabled ? "Aktif" : "Mati"}</span>
                </label>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
