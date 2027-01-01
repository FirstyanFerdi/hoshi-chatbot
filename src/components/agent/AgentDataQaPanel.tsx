"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Loader2,
  MessageSquareText,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  formatDateTimeID,
  formatMetricValue,
  type HarnessQaMessageDTO,
} from "@/lib/agent-types";

interface AgentDataQaPanelProps {
  runId: string;
}

const SUGGESTIONS = [
  "Tampilkan distribusi jumlah baris pada kolom target",
  "Berapa jumlah nilai kosong dan duplikat di dataset?",
  "Tampilkan 5 fitur numerik dengan rata-rata tertinggi",
];

function QaMessageCard({
  item,
  runId,
  onZoom,
}: {
  item: HarnessQaMessageDTO;
  runId: string;
  onZoom: (src: string) => void;
}) {
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const ok = item.exitCode === 0;

  const tableCols =
    item.tableJson && item.tableJson.length > 0
      ? Object.keys(item.tableJson[0] ?? {}).slice(0, 12)
      : [];

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(item.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Abaikan jika clipboard ditolak.
    }
  }

  return (
    <article className="space-y-3 rounded-[14px] border border-border-subtle bg-card p-4">
      <div className="space-y-1">
        <p className="text-[11px] font-medium text-muted">
          Pertanyaan · {formatDateTimeID(item.createdAt)}
        </p>
        <p className="text-[14px] font-semibold text-ink">{item.question}</p>
      </div>

      <div
        className={`rounded-[10px] border p-3 text-[13px] leading-relaxed ${
          ok
            ? "border-border bg-surface/60 text-ink"
            : "border-danger/30 bg-danger/10 text-danger"
        }`}
      >
        <p className="whitespace-pre-wrap">{item.answerText}</p>
      </div>

      {item.tableJson && item.tableJson.length > 0 && tableCols.length > 0 ? (
        <div className="overflow-x-auto rounded-[10px] border border-border">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="bg-surface">
                {tableCols.map((col) => (
                  <th
                    key={col}
                    className="border-b border-border px-3 py-2 font-semibold text-ink"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {item.tableJson.map((row, idx) => (
                <tr key={idx} className="bg-card">
                  {tableCols.map((col) => (
                    <td
                      key={col}
                      className="border-b border-border-subtle px-3 py-1.5 tabular-nums text-ink"
                    >
                      {formatMetricValue(row[col])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {item.chartPaths.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {item.chartPaths.map((chartPath) => {
            const src = `/api/agent/runs/${encodeURIComponent(runId)}/files?path=${encodeURIComponent(chartPath)}`;
            return (
              <figure
                key={chartPath}
                className="overflow-hidden rounded-[10px] border border-border bg-card"
              >
                <button
                  type="button"
                  onClick={() => onZoom(src)}
                  className="block w-full cursor-zoom-in p-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={chartPath}
                    className="max-h-64 w-full object-contain"
                  />
                </button>
                <figcaption className="border-t border-border-subtle px-3 py-1 text-[10px] text-muted">
                  {chartPath} (klik untuk perbesar)
                </figcaption>
              </figure>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2 text-[11px] text-muted">
        <button
          type="button"
          onClick={() => setShowCode((v) => !v)}
          className="inline-flex items-center gap-1 font-medium text-ink hover:underline"
        >
          <Code2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          {showCode ? "Sembunyikan Kode Python" : "Lihat Kode Python"}
          {showCode ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
        <span className="tabular-nums">
          exit {item.exitCode} · {item.durationMs} ms
        </span>
      </div>

      {showCode ? (
        <div className="space-y-2">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 rounded-[6px] border border-border bg-surface px-2 py-1 text-[11px] text-ink hover:bg-card"
            >
              {copied ? (
                <Check className="h-3 w-3 text-success" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copied ? "Tersalin" : "Salin Kode"}
            </button>
          </div>
          <pre className="max-h-64 overflow-auto rounded-[8px] border border-sidebar-border bg-sidebar p-3 text-[11px] leading-relaxed text-sidebar-fg">
            {item.code || "(tidak ada kode)"}
          </pre>
          {item.stdout ? (
            <div>
              <p className="mb-1 text-[10px] uppercase tracking-[0.04em] text-muted">
                stdout
              </p>
              <pre className="max-h-40 overflow-auto rounded-[8px] border border-border bg-surface p-2 text-[11px] text-ink">
                {item.stdout}
              </pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function AgentDataQaPanel({ runId }: AgentDataQaPanelProps) {
  const [messages, setMessages] = useState<HarnessQaMessageDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/agent/runs/${encodeURIComponent(runId)}/qa`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return [];
        const json = (await res.json()) as { data?: HarnessQaMessageDTO[] };
        return Array.isArray(json.data) ? json.data : [];
      })
      .then((list) => {
        if (!controller.signal.aborted) {
          setMessages(list);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [runId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3) {
      setError("Pertanyaan minimal 3 karakter.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/agent/runs/${encodeURIComponent(runId)}/qa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const json = (await res.json()) as {
        data?: HarnessQaMessageDTO;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setError(json.error?.message ?? "Gagal menjawab pertanyaan data.");
        return;
      }
      setMessages((prev) => [...prev, json.data!]);
      setQuestion("");
    } catch {
      setError("Gagal menghubungi server saat memproses pertanyaan data.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-[14px] border border-border-subtle bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
              <MessageSquareText className="h-4 w-4 text-accent" aria-hidden="true" />
              Tanya Data dengan Bahasa Biasa
            </h2>
            <p className="mt-0.5 text-[12px] text-muted">
              Ajukan pertanyaan Bahasa Indonesia; agent menulis kode Python,
              menjalankannya di sandbox terisolasi, lalu menyajikan tabel/grafik beserta
              kodenya.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/10 px-2.5 py-0.5 text-[11px] font-medium text-ink">
            <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            test.csv diblokir
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={question}
              maxLength={1000}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Contoh: Tampilkan distribusi kelas target dalam tabel dan grafik batang"
              aria-label="Pertanyaan tentang dataset"
              className="h-10 min-w-[220px] flex-1 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-ink placeholder:text-muted"
            />
            <button
              type="submit"
              disabled={submitting || question.trim().length < 3}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-accent px-4 text-[13px] font-semibold text-ink hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              Tanya
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setQuestion(s)}
                className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] text-muted hover:text-ink"
              >
                {s}
              </button>
            ))}
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}
        </form>
      </section>

      {loading ? (
        <p className="flex items-center justify-center gap-2 py-6 text-[12px] text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Memuat riwayat tanya data…
        </p>
      ) : messages.length === 0 ? (
        <p className="rounded-[12px] border border-dashed border-border bg-card px-4 py-8 text-center text-[13px] text-muted">
          Belum ada pertanyaan. Tulis pertanyaan di atas untuk menganalisis dataset
          secara langsung dengan kode Python.
        </p>
      ) : (
        <div className="space-y-3">
          {messages.map((item) => (
            <QaMessageCard
              key={item.id}
              item={item}
              runId={runId}
              onZoom={setZoomSrc}
            />
          ))}
        </div>
      )}

      {zoomSrc ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau grafik"
          className="fixed inset-0 z-50 flex items-center justify-center bg-sidebar/80 p-4"
          onClick={() => setZoomSrc(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-auto rounded-[14px] border border-border bg-card p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomSrc(null)}
              aria-label="Tutup pratinjau"
              className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={zoomSrc} alt="Grafik diperbesar" className="max-h-[82vh] w-auto object-contain" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
