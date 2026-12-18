import { Suspense, lazy, memo, useState } from "react";
import { Check, Copy, GitBranch, Pencil, RefreshCw } from "lucide-react";
import { Button, IconButton, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { Message } from "@/types";

const MarkdownBody = lazy(() => import("./MarkdownBody"));

export const MessageBubble = memo(function MessageBubble({
  message,
  streaming = false,
  grouped = false,
  onEdit,
  onBranch,
  onRegenerate,
  modelName,
  modelIsLocal,
}: {
  message: Message;
  streaming?: boolean;
  grouped?: boolean;
  modelName?: string;
  modelIsLocal?: boolean;
  onEdit?: (id: string, content: string) => void;
  onBranch?: (id: string) => void;
  onRegenerate?: (id: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const isUser = message.role === "user";

  async function copy() {
    await navigator.clipboard.writeText(message.content).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <article className={cn("msg-row group relative flex gap-4 px-5 py-4 sm:px-8", grouped && "grouped")}>
      <div className="relative flex w-10 shrink-0 flex-col items-center pt-1">
        <span className={cn("thread-node", isUser && "user")} aria-hidden />
        {!grouped && (
          <span className="msg-stamp t-micro mt-2 text-[9px]">
            {new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        {!grouped && (
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <span className={cn("font-mono text-[10.5px] font-semibold uppercase tracking-[.1em]", isUser ? "text-[var(--ink-2)]" : "text-[var(--primary)]")}>
              {isUser ? "YOU" : "NEXUS AI"}
            </span>
            {!isUser && modelName && (
              <span className={cn("sig", modelIsLocal ? "sig-local" : "sig-cloud")}>
                {modelIsLocal ? <span className="wave"><i /><i /><i /><i /></span> : <span className="node-link"><span /></span>}
                {modelName}
              </span>
            )}
            {streaming && (
              <span className="flex items-center gap-1.5 font-mono text-[10px] tracking-wider text-[var(--primary)]">
                <span className="ping-dot h-1.5 w-1.5 rounded-full bg-[var(--primary)]" /> STREAMING
              </span>
            )}
            {message.token_count > 0 && (
              <span className="t-num t-micro ml-auto opacity-0 transition-opacity group-hover:opacity-100">
                {message.token_count} tok
              </span>
            )}
          </div>
        )}

        {editing ? (
          <div className="max-w-[74ch]">
            <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-28" />
            <div className="mt-2 flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
              <Button size="sm" variant="primary" onClick={() => { onEdit?.(message.id, draft); setEditing(false); }}>Save & regenerate</Button>
            </div>
          </div>
        ) : isUser ? (
          <p className="max-w-[72ch] whitespace-pre-wrap border-l-2 border-[var(--primary)] pl-4 text-[15px] leading-[1.7] text-[var(--ink)]">
            {message.content}
          </p>
        ) : (
          <div className="prose-nexus max-w-[72ch]">
            <Suspense fallback={<p className="whitespace-pre-wrap">{message.content || (streaming ? "" : "No output.")}</p>}>
              <MarkdownBody content={message.content} streaming={streaming} />
            </Suspense>
            {streaming && <span className="stream-caret ml-0.5 inline-block h-3.5 w-[3px] bg-[var(--primary)]" />}
          </div>
        )}

        {!streaming && !editing && (
          <div className="msg-actions mt-2.5 flex gap-0.5">
            <IconButton label={copied ? "Copied" : "Copy"} className="h-7 w-7" onClick={copy}>
              {copied ? <Check size={12} className="text-[var(--green)]" /> : <Copy size={12} />}
            </IconButton>
            {onEdit && (
              <IconButton label="Edit & regenerate" className="h-7 w-7" onClick={() => { setDraft(message.content); setEditing(true); }}>
                <Pencil size={12} />
              </IconButton>
            )}
            {onBranch && (
              <IconButton label="Branch here" className="h-7 w-7" onClick={() => onBranch(message.id)}>
                <GitBranch size={12} />
              </IconButton>
            )}
            {!isUser && onRegenerate && (
              <IconButton label="Regenerate" className="h-7 w-7" onClick={() => onRegenerate(message.id)}>
                <RefreshCw size={12} />
              </IconButton>
            )}
          </div>
        )}
      </div>
    </article>
  );
});
