"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

type HealthState =
  | { status: "loading" }
  | { status: "ok"; pgvector: boolean; timestamp: string }
  | { status: "error"; message: string };

export function HealthBadge() {
  const [state, setState] = useState<HealthState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const res = await fetch("/api/health", {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await res.json()) as {
          status?: string;
          pgvector?: boolean;
          timestamp?: string;
          error?: { message?: string };
        };

        if (!res.ok || data.status !== "ok") {
          setState({
            status: "error",
            message: data.error?.message ?? "Database belum terhubung.",
          });
          return;
        }

        setState({
          status: "ok",
          pgvector: Boolean(data.pgvector),
          timestamp: data.timestamp ?? "",
        });
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          message:
            error instanceof Error
              ? "Tidak dapat menghubungi endpoint kesehatan server."
              : "Pemeriksaan kesehatan gagal.",
        });
      }
    }

    void checkHealth();
    return () => controller.abort();
  }, []);

  if (state.status === "loading") {
    return (
      <div
        role="status"
        className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-[12px] text-muted"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        <span>Memeriksa database…</span>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div
        role="alert"
        className="inline-flex items-center gap-2 rounded-full border border-danger/30 bg-danger/10 px-3 py-1 text-[12px] text-danger"
      >
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{state.message}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="inline-flex items-center gap-2 rounded-full border border-success/30 bg-card px-3 py-1 text-[12px] text-ink"
    >
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
      <span>
        PostgreSQL aktif{state.pgvector ? " · pgvector siap" : " · pgvector belum aktif"}
      </span>
    </div>
  );
}
