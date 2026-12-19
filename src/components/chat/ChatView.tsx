import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, GitBranch, Menu, MoreHorizontal, Pencil, Pin, ScanEye, Search } from "lucide-react";
import {
  Button, Dialog, DialogClose, DialogContent, DropdownMenu, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, IconButton, Input, Tooltip,
} from "@/components/ui";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { Composer } from "@/components/chat/Composer";
import { api } from "@/lib/ipc";
import { cn, relativeTime } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import type { InferenceStat, Message, PromptTrace } from "@/types";

const SUGGESTIONS = [
  { title: "Explain a concept", text: "Explain how transform memory works in plain language, with an analogy." },
  { title: "Write some code", text: "Write a small Rust function that safely parses a config file and handles errors." },
  { title: "Analyze a document", text: "Attach a document and ask me to summarize key points and risks." },
  { title: "Work offline", text: "Check which local models are installed and recommend one for this machine." },
];

export function ChatView({ onOpenMobile }: { onOpenMobile: () => void }) {
  const {
    messages, streamText, streaming, currentId, conversations, selectedModelId,
    models, projects, setView, showToast, notices, network, hasMoreMessages,
    loadEarlierMessages, lowSpec, resources, refreshResources,
  } = useApp();
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [exportContent, setExportContent] = useState<string | null>(null);
  const [stats, setStats] = useState<InferenceStat[]>([]);
  const [trace, setTrace] = useState<PromptTrace | null>(null);
  const [traceOpen, setTraceOpen] = useState(false);

  useEffect(() => {
    const token = useApp.getState().token;
    if (!currentId || !token) return;
    void api.inferenceStats(token, currentId, 1).then(setStats).catch(() => setStats([]));
    void refreshResources();
    const assistant = [...messages].reverse().find((m) => m.role === "assistant");
    if (assistant) void api.getPromptTrace(token, assistant.id).then(setTrace).catch(() => setTrace(null));
  }, [messages.length, currentId, refreshResources]);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");

  const conv = conversations.find((c) => c.id === currentId);
  const model = models.find((m) => m.id === selectedModelId);
  const project = conv?.project_id ? projects.find((p) => p.id === conv.project_id) : undefined;
  const modelMap = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 180;
    if (!streaming || nearBottom) {
      bottomRef.current?.scrollIntoView({ behavior: streaming || lowSpec ? "auto" : "smooth", block: "end" });
    }
  }, [messages.length, streamText, streaming, lowSpec]);

  const streamingMessage: Message | null = streaming ? {
    id: "streaming",
    conversation_id: currentId ?? "",
    role: "assistant",
    content: streamText,
    model_id: selectedModelId,
    parent_id: null,
    branch: "main",
    token_count: 0,
    created_at: new Date().toISOString(),
  } : null;

  const editMessage = useCallback(async (id: string, content: string) => {
    const cid = useApp.getState().currentId;
    const tok = useApp.getState().token;
    if (!cid || !tok) return;
    try {
      await api.editMessage(tok, id, content);
      await useApp.getState().openConversation(cid);
      await useApp.getState().send(content);
    } catch (e) {
      useApp.getState().showToast(String(e), "error");
    }
  }, []);

  const branch = useCallback(async (id: string) => {
    const cid = useApp.getState().currentId;
    const tok = useApp.getState().token;
    if (!cid || !tok) return;
    try {
      const c = await api.branchConversation(tok, cid, id);
      await useApp.getState().loadConversations();
      await useApp.getState().openConversation(c.id);
      useApp.getState().showToast("Conversation branched — original preserved", "success");
    } catch (e) {
      useApp.getState().showToast(String(e), "error");
    }
  }, []);

  const regenerate = useCallback(async (id: string) => {
    const state = useApp.getState();
    if (!state.currentId || !state.token) return;
    const idx = state.messages.findIndex((m) => m.id === id);
    const prev = [...state.messages.slice(0, idx)].reverse().find((m) => m.role === "user");
    if (!prev) {
      state.showToast("No earlier user message to regenerate from", "error");
      return;
    }
    try {
      await api.editMessage(state.token, prev.id, prev.content);
      await state.openConversation(state.currentId);
      await state.send(prev.content);
    } catch (e) {
      state.showToast(String(e), "error");
    }
  }, []);

  async function exportConv() {
    if (!currentId) return;
    try {
      setExportContent(await api.exportConversation(useApp.getState().token!, currentId));
    } catch (e) {
      showToast(String(e), "error");
    }
  }

  async function submitRename(e: React.FormEvent) {
    e.preventDefault();
    if (!currentId || !renameDraft.trim()) return;
    try {
      await api.renameConversation(useApp.getState().token!, currentId, renameDraft.trim());
      await useApp.getState().loadConversations();
      setRenameOpen(false);
    } catch (err) {
      showToast(String(err), "error");
    }
  }

  const visibleMessages = lowSpec ? messages.slice(-60) : messages;

  return (
    <div className="relative z-10 flex min-h-0 flex-1 flex-col">
      {/* Conversation title bar */}
      <div className="flex h-11 shrink-0 items-center gap-2.5 border-b border-[var(--line-soft)] px-4 sm:px-8">
        <IconButton label="Open menu" className="md:hidden" onClick={onOpenMobile}><Menu size={16} /></IconButton>
        <h2 className="min-w-0 flex-1 truncate text-[13px] font-semibold">{conv?.title ?? "New conversation"}</h2>
        {project && <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">{project.name}</span>}
        {conv?.pinned && <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--primary)]"><Pin size={10} /> PINNED</span>}
        {currentId && (
          <>
            {trace && <Tooltip content="Inspect this response">
              <IconButton label="Inspect response" onClick={() => setTraceOpen(true)}><ScanEye size={14} /></IconButton>
            </Tooltip>}
            <Tooltip content="Branch from latest">
              <IconButton label="Branch" onClick={() => messages.length && void branch(messages[messages.length - 1].id)}>
                <GitBranch size={14} />
              </IconButton>
            </Tooltip>
            <Tooltip content="Export Markdown">
              <IconButton label="Export" onClick={exportConv}><Download size={14} /></IconButton>
            </Tooltip>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><IconButton label="Conversation options"><MoreHorizontal size={15} /></IconButton></DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => { setRenameDraft(conv?.title ?? ""); setRenameOpen(true); }}><Pencil size={13} /> Rename</DropdownMenuItem>
                <DropdownMenuItem onSelect={exportConv}><Download size={13} /> Export Markdown</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setView("search")}><Search size={13} /> Search history</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>

      {/* Slim execution strip */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 border-b border-[var(--line-soft)] bg-[var(--rail)] px-5 py-1.5 sm:px-8">
        <span className={cn("sig", model?.is_local ? "sig-local" : "sig-cloud")}>
          {model?.is_local ? <span className="wave"><i /><i /><i /><i /></span> : <span className="node-link"><span /></span>}
          {model?.is_local ? "LOCAL / CPU" : "REMOTE / PROVIDER"}
        </span>
        <span className="t-micro">{model ? `${model.display_name} · ${(model.context_window / 1024).toFixed(0)}K · ${model.quant || "GGUF"}` : "NO MODEL SELECTED"}</span>
        <span className="t-micro">STATE <span className={streaming ? "text-[var(--primary)]" : "text-[var(--muted)]"}>{streaming ? "STREAMING" : "IDLE"}</span></span>
        {stats[0] && <span className="t-micro">{stats[0].completion_tokens} OUT · {stats[0].elapsed_ms} MS · TTFT {stats[0].ttft_ms} MS · {stats[0].elapsed_ms > 0 ? ((stats[0].completion_tokens / (stats[0].elapsed_ms / 1000))).toFixed(1) : "0"} TOK/S · {stats[0].prompt_tokens} IN</span>}
        {trace && <span className="t-micro">{trace.context_tokens} CTX · {trace.provider_path.toUpperCase()} PATH</span>}
        {resources?.model_memory[0] && <span className="t-micro">MODEL MEM {resources.model_memory[0].size_gb.toFixed(2)} GB</span>}
        {conv?.parent_conversation_id && <button onClick={() => useApp.getState().openConversation(conv.parent_conversation_id!)} className="t-micro text-[var(--primary)]">↳ BRANCHED</button>}
        <span className={cn("t-micro ml-auto", network?.online === false ? "text-[var(--amber)]" : "text-[var(--faint)]")}>
          {network?.online === false ? "OFFLINE CAPABLE" : "CONNECTED"}
        </span>
      </div>

      {/* Transcript or editorial empty state */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        {messages.length === 0 && !streaming ? (
          <div className="anim-up mx-auto w-full max-w-[860px] px-6 py-12 sm:px-10 sm:py-16">
            <div className="mb-5 flex items-center gap-2">
              <span className="h-1.5 w-1.5 rotate-45 bg-[var(--primary)]" />
              <p className="t-micro">NEW CONVERSATION / READY</p>
            </div>
            <h1 className="t-display">Think better,<br /><span className="text-[var(--primary)]">locally.</span></h1>
            <p className="t-lead mt-5 max-w-lg">
              {selectedModelId
                ? `${model?.display_name ?? "Your local model"} is ready on this device. Your transcript stays on disk.`
                : "Install a local model in AI Models to begin working offline."}
            </p>
            {network && !network.online && (
              <div className="anim-slide mt-5 flex max-w-lg items-center gap-2.5 border-l-2 border-[var(--amber)] pl-3.5 py-1">
                <p className="t-caption">Offline mode active — local models and saved history remain fully available.</p>
              </div>
            )}

            <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-5 border-t border-[var(--line)] pt-6 sm:grid-cols-2">
              {SUGGESTIONS.map((s, i) => (
                <button
                  key={s.title}
                  onClick={() => { if (!selectedModelId) { setView("models"); return; } void useApp.getState().send(s.text); }}
                  className="group border-b border-[var(--line-soft)] pb-4 text-left transition-colors hover:border-[var(--primary-line)]"
                >
                  <div className="flex items-center justify-between">
                    <span className="t-micro text-[var(--faint)] group-hover:text-[var(--primary)]">{String(i + 1).padStart(2, "0")} / PROMPT</span>
                    <span className="font-mono text-[11px] text-[var(--primary)] opacity-0 transition-opacity group-hover:opacity-100">→</span>
                  </div>
                  <p className="t-h3 mt-2 group-hover:text-[var(--primary)]">{s.title}</p>
                  <p className="t-caption mt-1 line-clamp-2">{s.text}</p>
                </button>
              ))}
            </div>

            {conversations.length > 0 && (
              <div className="mt-10">
                <p className="t-micro mb-3">RECENT TRANSCRIPTS</p>
                <div className="divide-y divide-[var(--line-soft)] border-y border-[var(--line)]">
                  {conversations.slice(0, 4).map((c, i) => (
                    <button
                      key={c.id}
                      onClick={() => void useApp.getState().openConversation(c.id)}
                      className="ledger-row flex w-full items-center gap-3 px-1 py-2.5 text-left"
                    >
                      <span className="t-micro text-[var(--faint)]">{String(i + 1).padStart(2, "0")}</span>
                      <span className="min-w-0 flex-1 truncate text-[12.5px]">{c.title}</span>
                      <span className="t-num t-micro">{c.message_count} msg</span>
                      <span className="t-micro">{relativeTime(c.updated_at)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="thread mx-auto w-full max-w-[960px] py-5">
            {hasMoreMessages && (
              <div className="mb-4 flex justify-center pl-10">
                <Button size="sm" variant="secondary" onClick={() => void loadEarlierMessages()}>Load earlier messages</Button>
              </div>
            )}
            {lowSpec && messages.length > 60 && (
              <p className="mb-3 pl-16 font-mono text-[10px] uppercase tracking-wider text-[var(--faint)] sm:pl-22">
                LOW-SPEC CAP · SHOWING LAST 60 OF {messages.length} ENTRIES
              </p>
            )}
            {visibleMessages.map((m, i, arr) => {
              const msgModel = m.model_id ? modelMap.get(m.model_id) : undefined;
              return (
                <MessageBubble
                  key={m.id}
                  message={m}
                  grouped={i > 0 && arr[i - 1].role === m.role}
                  onEdit={editMessage}
                  onBranch={branch}
                  onRegenerate={regenerate}
                  modelName={m.role === "assistant" ? msgModel?.display_name : undefined}
                  modelIsLocal={msgModel?.is_local}
                />
              );
            })}
            {streamingMessage && (
              <MessageBubble
                message={streamingMessage}
                streaming
                modelName={model?.display_name}
                modelIsLocal={model?.is_local}
              />
            )}
            {notices.length > 0 && !streaming && (
              <div className="mx-8 mb-3 flex flex-wrap gap-3 pl-10">
                {notices.map((n, i) => (
                  <span key={i} className="font-mono text-[10.5px] text-[var(--primary)]">· {n}</span>
                ))}
              </div>
            )}
            <div ref={bottomRef} className="h-3" />
          </div>
        )}
      </div>

      <Composer />

      {/* Rename dialog (replaces window.prompt for WebKitGTK reliability) */}
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent title="Rename conversation">
          <form onSubmit={submitRename} className="space-y-4">
            <Input autoFocus value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)} placeholder="Conversation title" />
            <div className="flex justify-end gap-2">
              <DialogClose asChild><Button type="button" variant="ghost">Cancel</Button></DialogClose>
              <Button type="submit" variant="primary" disabled={!renameDraft.trim()}>Save title</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Markdown export dialog (zero blur) */}
      <Dialog open={exportContent !== null} onOpenChange={(v) => { if (!v) setExportContent(null); }}>
        <DialogContent title="Markdown export" description="Plain transcript ready to copy offline." className="w-[min(680px,92vw)]">
          <pre className="max-h-[55vh] overflow-auto border border-[var(--line)] bg-[var(--bg)] p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
            {exportContent ?? ""}
          </pre>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { if (exportContent) { void navigator.clipboard.writeText(exportContent); showToast("Copied to clipboard", "success"); } }}>
              Copy Markdown
            </Button>
            <DialogClose asChild><Button variant="primary">Done</Button></DialogClose>
          </div>
        </DialogContent>
      </Dialog>

      {/* Inspectable inference trace */}
      <Dialog open={traceOpen} onOpenChange={setTraceOpen}>
        <DialogContent title="Inspect this response" description="Exact prompt assembly, timing and token accounting from the Rust backend." className="w-[min(760px,94vw)]">
          {trace && <>
            <div className="mb-5 grid grid-cols-2 gap-3 border-y border-[var(--line)] py-4 sm:grid-cols-4">
              {[
                ["TTFT", `${trace.ttft_ms} ms`], ["TOTAL", `${trace.elapsed_ms} ms`],
                ["PROMPT", `${trace.prompt_tokens} tok`], ["OUTPUT", `${trace.completion_tokens} tok`],
              ].map(([k, v]) => <div key={k}><p className="t-micro">{k}</p><p className="t-num mt-1 text-[15px]">{v}</p></div>)}
            </div>
            <div className="mb-4 flex flex-wrap gap-4 text-[11px] text-[var(--muted)]">
              <span>{trace.provider_path.toUpperCase()} PATH · {trace.provider}</span>
              <span>{trace.context_tokens} CONTEXT TOKENS</span>
              <span>{new Date(trace.created_at).toLocaleString()}</span>
            </div>
            <p className="t-label mb-2">System prompt</p>
            <pre className="max-h-40 overflow-auto border border-[var(--line)] bg-[var(--bg)] p-3 font-mono text-[10.5px] whitespace-pre-wrap">{trace.system_prompt}</pre>
            <p className="t-label mb-2 mt-4">Prompt messages</p>
            <div className="max-h-56 space-y-2 overflow-auto">
              {(() => {
                try {
                  const parsed: { role: string; content: string }[] = JSON.parse(trace.prompt_messages_json);
                  return parsed.map((m, i) => <div key={i} className="border-l border-[var(--primary)] pl-3"><p className="t-micro">{String(i + 1).padStart(2, "0")} / {m.role}</p><p className="mt-1 text-[11.5px] text-[var(--ink-2)] whitespace-pre-wrap">{m.content.length > 1200 ? `${m.content.slice(0, 1200)}…` : m.content}</p></div>);
                } catch { return <p className="t-caption">Trace payload unavailable.</p>; }
              })()}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={async () => { if (!currentId) return; try { const json = await api.exportTrace(useApp.getState().token!, currentId); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([json], { type: "application/json" })); a.download = `nexus-trace-${currentId.slice(0, 8)}.json`; a.click(); URL.revokeObjectURL(a.href); showToast("Trace exported", "success"); } catch (e) { showToast(String(e), "error"); } }}>Export trace JSON</Button>
              <DialogClose asChild><Button variant="primary">Done</Button></DialogClose>
            </div>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
