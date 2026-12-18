import React, { Suspense, lazy, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";

const HighlightedMarkdown = lazy(() => import("./HighlightedMarkdown"));

function extractText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function detectLanguage(node: React.ReactNode): string {
  if (React.isValidElement<{ className?: string }>(node)) {
    const cls = node.props.className ?? "";
    const match = /language-([a-z0-9_+-]+)/i.exec(cls);
    if (match) return match[1].toUpperCase();
  }
  return "CODE";
}

export function CodeBlock({ children }: { children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const lang = detectLanguage(children);
  const text = extractText(children).replace(/\n$/, "");
  return (
    <div className="code-block">
      <div className="code-head">
        <span className="t-micro text-[var(--primary)]">{lang}</span>
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(text).catch(() => undefined);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
          className="flex items-center gap-1.5 rounded-[2px] px-1.5 py-0.5 text-[10px] text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--ink)]"
        >
          {copied ? <Check size={11} className="text-[var(--green)]" /> : <Copy size={11} />}
          {copied ? "COPIED" : "COPY"}
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  );
}

export const REMARK_PLUGINS = [remarkGfm];
export const MD_COMPONENTS = {
  pre: ({ children }: { children?: React.ReactNode }) => <CodeBlock>{children}</CodeBlock>,
};

export default function MarkdownBody({ content, streaming }: { content: string; streaming: boolean }) {
  const hasCodeFence = !streaming && content.includes("```");
  const plain = (
    <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={MD_COMPONENTS}>
      {content || (streaming ? "" : "No output.")}
    </ReactMarkdown>
  );

  if (!hasCodeFence) return plain;

  return (
    <Suspense fallback={plain}>
      <HighlightedMarkdown content={content} />
    </Suspense>
  );
}
