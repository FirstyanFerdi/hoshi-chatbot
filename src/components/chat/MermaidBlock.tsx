"use client";

import { AlertCircle, Check, Code2, Copy } from "lucide-react";
import { useEffect, useId, useState } from "react";

interface MermaidBlockProps {
  code: string;
}

export function MermaidBlock({ code }: MermaidBlockProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function renderDiagram() {
      setError(null);
      setSvg(null);
      try {
        const mermaidModule = await import("mermaid");
        const mermaid = mermaidModule.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "neutral",
          fontFamily: "var(--font-chivo-mono), monospace",
        });

        const renderId = `hoshi-mermaid-${reactId}-${Date.now()}`;
        await mermaid.parse(code);
        const result = await mermaid.render(renderId, code);
        if (!cancelled) {
          setSvg(result.svg);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message.split("\n")[0] || "Sintaks diagram Mermaid tidak valid."
              : "Sintaks diagram Mermaid tidak valid.",
          );
        }
      }
    }

    void renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [code, reactId]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const area = document.createElement("textarea");
      area.value = code;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div
      data-testid="mermaid-block"
      className="my-3 overflow-hidden rounded-[10px] border border-border bg-surface/50"
    >
      <div className="flex items-center justify-between border-b border-border-subtle bg-card px-3 py-1.5 text-[11px] text-muted">
        <span className="font-medium uppercase tracking-[0.06em] text-ink">
          Mermaid Diagram
        </span>
        <div className="flex items-center gap-1.5">
          {!error ? (
            <button
              type="button"
              onClick={() => setShowSource((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] text-ink hover:bg-border-subtle"
            >
              <Code2 className="h-3 w-3" aria-hidden="true" />
              <span>{showSource ? "Lihat Diagram" : "Lihat Kode"}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label="Salin kode Mermaid"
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
        </div>
      </div>

      {error ? (
        <div className="space-y-2 p-3">
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[8px] border border-warning/40 bg-warning/10 px-3 py-2 text-[12px] text-ink"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <p className="font-medium">
                Diagram Mermaid tidak dapat dirender (sintaks tidak valid).
              </p>
              <p className="mt-0.5 text-[11px] text-muted">{error}</p>
            </div>
          </div>
          <pre className="overflow-x-auto rounded-[8px] bg-sidebar p-3 text-[12px] text-sidebar-fg">
            <code>{code}</code>
          </pre>
        </div>
      ) : showSource ? (
        <pre className="overflow-x-auto bg-sidebar p-3 text-[12px] text-sidebar-fg">
          <code>{code}</code>
        </pre>
      ) : svg ? (
        <div
          className="overflow-x-auto bg-card p-4 [&_svg]:mx-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <p className="p-4 text-[12px] text-muted">Merender diagram Mermaid…</p>
      )}
    </div>
  );
}
