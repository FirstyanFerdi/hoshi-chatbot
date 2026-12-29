"use client";

import { Check, Copy } from "lucide-react";
import {
  isValidElement,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { MermaidBlock } from "./MermaidBlock";

interface MarkdownRendererProps {
  content: string;
}

function safeUrlTransform(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (
    trimmed.startsWith("#") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("./") ||
    trimmed.startsWith("../")
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === "http:" ||
      parsed.protocol === "https:" ||
      parsed.protocol === "mailto:"
    ) {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join("");
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function CodeBlock({ children }: ComponentPropsWithoutRef<"pre">) {
  const [copied, setCopied] = useState(false);

  let language = "teks";
  if (isValidElement<{ className?: string }>(children)) {
    const cls = children.props.className ?? "";
    const match = /language-([a-zA-Z0-9_-]+)/.exec(cls);
    if (match?.[1]) {
      language = match[1];
    }
  }

  if (language.toLowerCase() === "mermaid") {
    const rawCode = extractText(children).replace(/\n$/, "");
    return <MermaidBlock code={rawCode} />;
  }

  async function handleCopy() {
    const raw = extractText(children).replace(/\n$/, "");
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback bila clipboard API diblokir di konteks non-HTTPS lokal.
      const area = document.createElement("textarea");
      area.value = raw;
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

  return (
    <div className="my-3 overflow-hidden rounded-[10px] border border-sidebar-border bg-sidebar text-sidebar-fg">
      <div className="flex items-center justify-between border-b border-sidebar-border px-3 py-1.5 text-[11px] text-sidebar-muted">
        <span className="uppercase tracking-[0.06em]">{language}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Salin kode"
          className="inline-flex items-center gap-1 rounded-md border border-sidebar-border px-2 py-0.5 text-[11px] text-sidebar-fg transition-colors hover:bg-sidebar-border"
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
      <div className="overflow-x-auto p-3">
        <pre className="!m-0 !bg-transparent !p-0 text-[13px] leading-relaxed">
          {children}
        </pre>
      </div>
    </div>
  );
}

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  return (
    <div className="hoshi-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [rehypeKatex, { trust: false, strict: "ignore" }],
          [rehypeHighlight, { detect: false, ignoreMissing: true }],
        ]}
        urlTransform={safeUrlTransform}
        components={{
          pre: CodeBlock,
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto">
              <table>{children}</table>
            </div>
          ),
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
