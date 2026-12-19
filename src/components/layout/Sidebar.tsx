import { useState } from "react";
import {
  Activity, Archive, BookOpen, Bot, ChevronDown, FolderOpen, LayoutGrid, LogOut, MessageSquare, Wifi,
  MoreHorizontal, Pencil, Pin, Plug, Plus, Search, Settings, Shield, Trash2, UserRound, X,
} from "lucide-react";
import {
  Avatar, Button, Dialog, DialogClose, DialogContent, DropdownMenu, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, IconButton, Input,
} from "@/components/ui";
import { api } from "@/lib/ipc";
import { cn, relativeTime } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import type { View } from "@/types";

const NAV: { id: View; label: string; icon: React.ReactNode; group: string }[] = [
  { id: "chat", label: "Conversations", icon: <MessageSquare size={15} />, group: "WORKSPACE" },
  { id: "search", label: "Search history", icon: <Search size={15} />, group: "WORKSPACE" },
  { id: "projects", label: "Projects", icon: <FolderOpen size={15} />, group: "ORGANIZE" },
  { id: "memories", label: "Library", icon: <LayoutGrid size={15} />, group: "ORGANIZE" },
  { id: "models", label: "AI models", icon: <Bot size={15} />, group: "SYSTEM" },
  { id: "plugins", label: "Plugins", icon: <Plug size={15} />, group: "SYSTEM" },
  { id: "settings", label: "Settings", icon: <Settings size={15} />, group: "SYSTEM" },
  { id: "system", label: "System telemetry", icon: <Activity size={15} />, group: "SYSTEM" },
  { id: "study", label: "Study", icon: <BookOpen size={15} />, group: "ORGANIZE" },
  { id: "graph", label: "Knowledge graph", icon: <Activity size={15} />, group: "ORGANIZE" },
  { id: "messages", label: "Messages", icon: <MessageSquare size={15} />, group: "ORGANIZE" },
  { id: "mesh", label: "Mesh settings", icon: <Wifi size={15} />, group: "SYSTEM" },
];

export function Sidebar({ mobileOpen, onCloseMobile }: { mobileOpen: boolean; onCloseMobile: () => void }) {
  const { conversations, currentId, user, view, token, models, setView, openConversation, newConversation, loadConversations, logout } = useApp();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const admin = user?.role === "ADMIN" || user?.role === "OWNER";
  const installedCount = models.filter((m) => m.installed).length;

  async function rename(id: string) {
    if (!token || !renameValue.trim()) return;
    await api.renameConversation(token, id, renameValue.trim());
    setRenaming(null);
    await loadConversations();
  }
  function go(v: View) { setView(v); onCloseMobile(); }
  let lastGroup = "";

  return (
    <>
      {mobileOpen && <div className="anim-fade fixed inset-0 z-30 bg-black/60 md:hidden" onClick={onCloseMobile} />}
      <aside className={cn(
        "relative z-40 flex h-full w-[248px] shrink-0 flex-col border-r border-[var(--line)] bg-[var(--sidebar)]",
        "max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:w-[280px]",
        mobileOpen ? "max-md:translate-x-0" : "max-md:-translate-x-full",
      )}>
        {/* Workspace header */}
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] px-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="h-2 w-2 rotate-45 border border-[var(--primary)] bg-[var(--primary-soft)]" aria-hidden />
            <div className="min-w-0">
              <p className="truncate font-mono text-[10.5px] uppercase tracking-[.12em] text-[var(--ink)]">NEXUS / LOCAL</p>
            </div>
          </div>
          <IconButton label="Close menu" className="md:hidden" onClick={onCloseMobile}><X size={16} /></IconButton>
        </div>

        <div className="space-y-2 p-3">
          <Button variant="primary" className="w-full justify-start gap-2.5" onClick={() => { void newConversation(); onCloseMobile(); }}>
            <Plus size={15} /> New conversation
            <span className="ml-auto font-mono text-[10px] opacity-70">⌘N</span>
          </Button>
          <button onClick={() => go("search")} className="flex h-9 w-full items-center gap-2 rounded-[3px] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[12px] text-[var(--faint)] transition-colors hover:border-[var(--line-strong)] hover:text-[var(--muted)]">
            <Search size={13} /><span className="flex-1 text-left">Search history</span><span className="font-mono text-[9.5px]">⌘K</span>
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {NAV.map((item, idx) => {
            const showGroup = item.group !== lastGroup;
            lastGroup = item.group;
            return (
              <div key={item.id}>
                {showGroup && <p className="t-micro mb-1.5 mt-4 px-2 first:mt-0">{item.group}</p>}
                <button onClick={() => go(item.id)} className={cn("sidebar-item flex h-8 w-full items-center gap-2 rounded-[3px] px-2 text-left text-[12.5px]",
                  view === item.id ? "bg-[var(--surface-2)] text-[var(--ink)]" : "text-[var(--muted)] hover:text-[var(--ink)]")}>
                  <span className="font-mono text-[9.5px] text-[var(--faint)]">{String(idx + 1).padStart(2, "0")}</span>
                  <span className={cn(view === item.id && "text-[var(--primary)]")}>{item.icon}</span>
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.id === "models" && installedCount > 0 && <span className="font-mono text-[10px] text-[var(--faint)]">{installedCount}</span>}
                </button>
              </div>
            );
          })}
          {admin && (
            <div>
              <p className="t-micro mb-1.5 mt-4 px-2">CONTROL</p>
              <button onClick={() => go("admin")} className={cn("sidebar-item flex h-8 w-full items-center gap-2 rounded-[3px] px-2 text-left text-[12.5px]", view === "admin" ? "bg-[var(--surface-2)] text-[var(--ink)]" : "text-[var(--muted)] hover:text-[var(--ink)]")}>
                <span className="font-mono text-[9.5px] text-[var(--faint)]">09</span>
                <Shield size={15} className={cn(view === "admin" && "text-[var(--primary)]")} /> Administration
              </button>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between border-t border-[var(--line)] px-2 pt-4">
            <p className="t-micro">Recent</p><span className="t-micro">{String(conversations.length).padStart(2, "0")}</span>
          </div>
          <div className="mt-2 space-y-0.5">
            {conversations.length === 0 && <p className="px-2 py-5 text-[11.5px] text-[var(--faint)]">No conversations yet. Start one above.</p>}
            {conversations.map((c, i) => (
              <div key={c.id} className="group relative">
                {renaming === c.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); rename(c.id); }} className="px-1.5 py-1">
                    <Input autoFocus value={renameValue} onChange={(e) => setRenameValue(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setRenaming(null); }} className="h-7 text-xs" />
                  </form>
                ) : (
                  <button onClick={() => { openConversation(c.id); onCloseMobile(); }} className={cn("flex w-full items-start gap-2 rounded-[3px] px-2 py-1.5 pr-7 text-left transition-colors",
                    currentId === c.id && view === "chat" ? "border-l-2 border-[var(--primary)] bg-[var(--surface-2)] pl-1.5 text-[var(--ink)]" : "text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]")}>
                    <span className="t-micro mt-0.5 text-[var(--faint)]">{String(i + 1).padStart(2, "0")}</span>
                    <span className="min-w-0 flex-1 truncate text-[12.5px]">{c.title}</span>
                    {c.pinned && <Pin size={10} className="mt-1 shrink-0 text-[var(--primary)]" />}
                  </button>
                )}
                <div className="absolute right-1 top-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><button className="rounded-[2px] p-1 text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--ink)]" aria-label="Conversation options"><MoreHorizontal size={13} /></button></DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem onSelect={() => { setRenaming(c.id); setRenameValue(c.title); }}><Pencil size={13} /> Rename</DropdownMenuItem>
                      <DropdownMenuItem onSelect={async () => { await api.setConversationFlags(token!, c.id, !c.pinned); await loadConversations(); }}><Pin size={13} /> {c.pinned ? "Unpin" : "Pin"}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={async () => { await api.setConversationFlags(token!, c.id, undefined, !c.archived); await loadConversations(); }}><Archive size={13} /> {c.archived ? "Unarchive" : "Archive"}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-[var(--red)]" onSelect={async () => { await api.deleteConversation(token!, c.id); if (currentId === c.id) useApp.setState({ currentId: null, messages: [] }); await loadConversations(); }}><Trash2 size={13} /> Delete</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <p className="t-micro pb-1 pl-[28px] text-[9px] text-[var(--faint)]">{relativeTime(c.updated_at)}</p>
              </div>
            ))}
          </div>
        </nav>

        <div className="shrink-0 border-t border-[var(--line)] p-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="sidebar-item flex w-full items-center gap-2.5 rounded-[3px] p-2 text-left">
                {user && <Avatar name={user.display_name} size={28} />}
                <div className="min-w-0 flex-1"><p className="truncate text-[12.5px] font-medium">{user?.display_name}</p><p className="t-micro truncate text-[9px]">{user?.role} · @{user?.username}</p></div>
                <ChevronDown size={13} className="text-[var(--faint)]" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              <DropdownMenuItem onSelect={() => setView("profile")}><UserRound size={13} /> Profile & device sync</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-[var(--red)]" onSelect={() => logout()}><LogOut size={13} /> Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </>
  );
}

export function ExportDialog({ open, onOpenChange, content }: { open: boolean; onOpenChange: (v: boolean) => void; content: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Export conversation" description="Markdown transcript — copy it or save it anywhere offline.">
        <textarea readOnly value={content} className="h-64 w-full resize-none rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3 font-mono text-[11px]" />
        <div className="mt-3 flex justify-end gap-2">
          <Button onClick={() => navigator.clipboard.writeText(content)}>Copy to clipboard</Button>
          <DialogClose asChild><Button variant="primary">Done</Button></DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
