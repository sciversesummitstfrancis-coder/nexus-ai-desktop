import { useRef, useState } from "react";
import { ArrowUp, ChevronDown, FileText, ImagePlus, Paperclip, Square, X, Zap } from "lucide-react";
import {
  Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger, Tooltip,
} from "@/components/ui";
import { api } from "@/lib/ipc";
import { cn, formatBytes } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import { CHAT_MODES, type AttachmentInput } from "@/types";

const ACCEPTED = ".png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv,.json,.xml,.yaml,.yml,.log,.js,.ts,.tsx,.jsx,.py,.rs,.go,.java,.c,.cpp,.h,.css,.html,.sql,.sh,.pdf,.docx,.xlsx";

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function Composer() {
  const { token, models, selectedModelId, setModel, mode, setMode, send, stop, streaming, network, notices, settings, setSettingValue } = useApp();
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<AttachmentInput[]>([]);
  const [dragging, setDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const current = models.find((m) => m.id === selectedModelId);
  const currentMode = CHAT_MODES.find((m) => m.id === mode) ?? CHAT_MODES[0];

  async function addFiles(files: FileList | File[]) {
    const next: AttachmentInput[] = [];
    for (const file of Array.from(files)) {
      if (file.size > 20 * 1024 * 1024) continue;
      const lower = file.name.toLowerCase();
      if (token && (lower.endsWith(".pdf") || lower.endsWith(".docx") || lower.endsWith(".xlsx"))) {
        try {
          const result = await api.processDocument(token, file.name, file.type || "application/octet-stream", toBase64(await file.arrayBuffer()));
          const encoded = toBase64(new TextEncoder().encode(result.text.slice(0, 20000)).buffer);
          next.push({ name: `${file.name} (${result.extractor})`, mime_type: "text/plain", data_base64: encoded });
          continue;
        } catch (e) { console.warn("document extraction failed", e); }
      }
      next.push({ name: file.name, mime_type: file.type || "application/octet-stream", data_base64: toBase64(await file.arrayBuffer()) });
    }
    setAttachments((prev) => [...prev, ...next].slice(-8));
  }

  function submit() {
    if (!text.trim() || streaming) return;
    const out = text, files = attachments;
    setText("");
    setAttachments([]);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    void send(out, files);
  }

  return (
    <div className="command-shell relative z-10 shrink-0 px-4 py-3 sm:px-8">
      <div className="mx-auto max-w-[900px]">
        {notices.length > 0 && (
          <div className="mb-2 space-y-1">
            {notices.map((n, i) => (
              <div key={i} className="anim-slide border-l-2 border-[var(--primary)] bg-[var(--primary-soft)] px-3 py-1.5 font-mono text-[11px] text-[var(--ink-2)]">
                {n}
              </div>
            ))}
          </div>
        )}

        <div
          className={cn("relative transition-colors", dragging && "outline outline-1 outline-[var(--primary-line)]")}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); void addFiles(e.dataTransfer.files); }}
        >
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {attachments.map((a, i) => (
                <div key={i} className="flex items-center gap-1.5 rounded-[3px] border border-[var(--line)] bg-[var(--surface)] py-1 pl-2 pr-1 text-[11px]">
                  {a.mime_type.startsWith("image/") ? <ImagePlus size={12} className="text-[var(--cyan)]" /> : <FileText size={12} className="text-[var(--muted)]" />}
                  <span className="max-w-[140px] truncate">{a.name}</span>
                  <span className="t-num t-micro">{formatBytes(a.data_base64.length * 0.75)}</span>
                  <button onClick={() => setAttachments((p) => p.filter((_, j) => j !== i))} className="rounded-[2px] p-0.5 text-[var(--faint)] hover:text-[var(--ink)]" aria-label="Remove attachment">
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-start gap-2.5">
            <span className="prompt-glyph mt-1 select-none" aria-hidden>›</span>
            <textarea
              ref={textareaRef}
              value={text}
              rows={1}
              onChange={(e) => {
                setText(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              onPaste={(e) => {
                const imgs = Array.from(e.clipboardData.items)
                  .filter((i) => i.type.startsWith("image/"))
                  .map((i) => i.getAsFile())
                  .filter(Boolean) as File[];
                if (imgs.length) {
                  e.preventDefault();
                  void addFiles(imgs);
                }
              }}
              placeholder={network?.online === false ? "Ask a local model — you're offline…" : "Enter prompt or drop files…"}
              className="max-h-[180px] min-h-[36px] w-full resize-none bg-transparent py-1 text-[14px] leading-relaxed placeholder:text-[var(--faint)]"
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[var(--line-soft)] pt-2">
            <input ref={fileRef} type="file" multiple accept={ACCEPTED} className="hidden" onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />
            <input ref={imageRef} type="file" multiple accept="image/*" className="hidden" onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex h-7 items-center gap-1.5 rounded-[3px] px-2 text-[11.5px] text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]">
                  <Paperclip size={13} /> Attach <ChevronDown size={11} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuItem onSelect={() => fileRef.current?.click()}><FileText size={13} /> Documents & code</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => imageRef.current?.click()}><ImagePlus size={13} /> Images (vision)</DropdownMenuItem>
                <DropdownMenuSeparator />
                <div className="px-2.5 py-1.5 t-micro">DRAG & DROP OR PASTE IMAGES</div>
              </DropdownMenuContent>
            </DropdownMenu>

            <span className="h-3.5 w-px bg-[var(--line)]" />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex h-7 items-center gap-1.5 rounded-[3px] px-2 text-[11.5px] text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]">
                  <span className="h-1.5 w-1.5 bg-[var(--primary)]" />
                  {currentMode.label}
                  <ChevronDown size={11} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                {CHAT_MODES.map((m) => (
                  <DropdownMenuItem key={m.id} onSelect={() => setMode(m.id)} className="flex-col items-start gap-0.5 py-2">
                    <span className="flex w-full items-center gap-2 text-[12px] font-medium">
                      {m.label}
                      {mode === m.id && <span className="ml-auto text-[var(--primary)]">✓</span>}
                    </span>
                    <span className="text-[11px] text-[var(--muted)]">{m.description}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <span className="h-3.5 w-px bg-[var(--line)]" />

            <Tooltip content="Shorter context and output for faster CPU-only inference">
              <button
                onClick={() => void setSettingValue("fast_offline", settings.fast_offline === "1" ? "0" : "1")}
                className={cn(
                  "flex h-7 items-center gap-1.5 rounded-[3px] border px-2 font-mono text-[10px] uppercase tracking-wider transition-colors",
                  settings.fast_offline === "1"
                    ? "border-[var(--primary-line)] bg-[var(--primary-soft)] text-[var(--primary)]"
                    : "border-[var(--line)] text-[var(--faint)] hover:text-[var(--muted)]",
                )}
              >
                <Zap size={11} /> Fast
              </button>
            </Tooltip>

            <span className="h-3.5 w-px bg-[var(--line)]" />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex h-7 items-center gap-1.5 rounded-[3px] px-2 text-[11.5px] text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]">
                  <span className={cn("h-1.5 w-1.5 rounded-full", current?.is_local ? "bg-[var(--green)]" : "bg-[var(--cyan)]")} />
                  <span className="max-w-[160px] truncate">{current?.display_name ?? "Choose model"}</span>
                  <ChevronDown size={11} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-60">
                {models.filter((m) => (m.is_local || m.installed) && !m.capabilities.includes("embedding")).map((m) => (
                  <DropdownMenuItem key={m.id} onSelect={() => setModel(m.id)} className="justify-between">
                    <span className="truncate">{m.display_name}</span>
                    <span className="flex items-center gap-1.5">
                      {m.capabilities.includes("vision") && <span className="font-mono text-[9px] text-[var(--cyan)]">V</span>}
                      {m.id === selectedModelId && <span className="text-[var(--primary)]">✓</span>}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="ml-auto flex items-center gap-2.5">
              <span className="t-micro hidden lg:inline">ENTER SEND · SHIFT+ENTER LINE</span>
              {network?.online === false && <span className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--amber)]">OFFLINE</span>}
              {streaming ? (
                <Button variant="danger" size="icon-sm" onClick={() => stop()} aria-label="Stop generation">
                  <Square size={12} fill="currentColor" />
                </Button>
              ) : (
                <Button variant="primary" size="icon-sm" onClick={submit} disabled={!text.trim()} aria-label="Send message">
                  <ArrowUp size={15} />
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
