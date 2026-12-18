import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Plus, Search, Trash2 } from "lucide-react";
import {
  Button, EmptyState, IconButton, Input, PageHeader, Select, Switch, Textarea,
} from "@/components/ui";
import { api } from "@/lib/ipc";
import { cn, relativeTime } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import type { MemoryHit, PluginInfo } from "@/types";

export function ProjectsView() {
  const { token, projects, refreshProjects, showToast, conversations, openConversation, newConversation } = useApp();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.createProject(token!, name.trim(), description.trim(), instructions.trim());
      setName("");
      setDescription("");
      setInstructions("");
      await refreshProjects();
      showToast("Project created", "success");
    } catch (err) {
      showToast(String(err), "error");
    }
  }

  return (
    <div className="h-full overflow-y-auto p-6 sm:p-9">
      <div className="mx-auto max-w-[1000px]">
        <PageHeader
          eyebrow="Workstation / Scope"
          title="Projects"
          description="Keep conversations, system instructions and memories scoped to distinct bodies of work."
        />

        <form onSubmit={create} className="mb-8 border-y border-[var(--line)] py-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="t-h2">New project</h2>
            <span className="t-micro">LOCAL SCOPED CONTEXT</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[220px_1fr]">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Project name" />
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description (optional)" />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            <Input
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Default project instructions (optional)"
              className="min-w-[240px] flex-1"
            />
            <Button variant="primary" type="submit" disabled={!name.trim()}>
              <Plus size={14} /> Create project
            </Button>
          </div>
        </form>

        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="t-h2">Project index</h2>
          <span className="t-num t-micro">{projects.length} PROJECTS</span>
        </div>

        {projects.length === 0 ? (
          <EmptyState title="No projects yet" description="Create one above to organize related conversations and project memories." />
        ) : (
          <div className="divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">
            {projects.map((p, idx) => {
              const convs = conversations.filter((c) => c.project_id === p.id);
              return (
                <div key={p.id} className="ledger-row group px-2 py-4">
                  <div className="flex flex-wrap items-start gap-4">
                    <span className="t-num t-micro mt-1 text-[var(--primary)]">{String(idx + 1).padStart(2, "0")}</span>
                    <div className="min-w-[200px] flex-1">
                      <div className="flex flex-wrap items-baseline gap-3">
                        <h3 className="t-h3">{p.name}</h3>
                        <span className="t-num t-micro">{convs.length} conversations · {relativeTime(p.updated_at)}</span>
                      </div>
                      <p className="t-caption mt-1">{p.description || "No description provided."}</p>
                      {p.instructions && (
                        <p className="mt-2 border-l border-[var(--primary-line)] pl-2.5 font-mono text-[11px] text-[var(--muted)] line-clamp-2">
                          {p.instructions}
                        </p>
                      )}
                      <FolderTools projectId={p.id} token={token!} showToast={showToast} />
                      {convs.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
                          {convs.slice(0, 4).map((c) => (
                            <button
                              key={c.id}
                              onClick={() => void openConversation(c.id)}
                              className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--muted)] hover:text-[var(--primary)]"
                            >
                              <span>→</span>
                              <span className="max-w-[180px] truncate">{c.title}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => void newConversation(p.id)}>
                        New chat <ArrowRight size={12} />
                      </Button>
                      <IconButton
                        label="Delete project"
                        className="opacity-45 group-hover:opacity-100 hover:text-[var(--red)]"
                        onClick={async () => { await api.deleteProject(token!, p.id); await refreshProjects(); }}
                      >
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function MemoriesView() {
  const { token, memories, refreshMemories, showToast } = useApp();
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("fact");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<MemoryHit[]>([]);
  const [filter, setFilter] = useState<"all" | "fact" | "preference" | "project">("all");

  useEffect(() => {
    if (token) void refreshMemories();
  }, [token, refreshMemories]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!content.trim()) return;
    try {
      const memory = await api.addMemory(token!, content.trim(), category);
      const indexed = await api.indexMemory(token!, memory.id, memory.content).catch(() => false);
      setContent("");
      await refreshMemories();
      showToast(indexed ? "Memory saved and indexed for semantic recall" : "Memory saved — embedding model unavailable", indexed ? "success" : "info");
    } catch (err) {
      showToast(String(err), "error");
    }
  }

  const visible = useMemo(
    () => (filter === "all" ? memories : memories.filter((m) => m.category === filter)),
    [memories, filter],
  );

  return (
    <div className="h-full overflow-y-auto p-6 sm:p-9">
      <div className="mx-auto max-w-[960px]">
        <PageHeader
          eyebrow="Workstation / Library"
          title="Memory"
          description="User-approved facts injected into prompts when enabled. Nothing is recorded silently."
        />

        <form onSubmit={add} className="mb-8 border-y border-[var(--line)] py-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="t-h2">Add entry</h2>
            <span className="t-micro">EXPLICIT PERSISTENCE</span>
          </div>
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="e.g. Prefer minimal Rust examples with explicit error handling"
            className="min-h-20"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="fact">Fact</option>
              <option value="preference">Preference</option>
              <option value="project">Project</option>
            </Select>
            <Button variant="primary" type="submit" disabled={!content.trim()}>
              <Plus size={14} /> Save memory
            </Button>
          </div>
        </form>

        <form onSubmit={async (e) => { e.preventDefault(); if (!query.trim()) return; try { setHits(await api.searchMemoriesSemantic(token!, query.trim(), 6)); } catch (err) { showToast(String(err), "error"); } }} className="mb-8 border-y border-[var(--line)] py-5">
          <div className="mb-3 flex items-baseline justify-between"><h2 className="t-h2">Semantic recall</h2><span className="t-micro">LOCAL EMBEDDINGS</span></div>
          <div className="flex flex-wrap gap-2"><Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ask your memory something…" className="max-w-sm" /><Button type="submit" disabled={!query.trim()}><Search size={13} /> Search</Button></div>
          {hits.length > 0 && <div className="mt-4 divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">{hits.map((h) => <div key={h.memory.id} className="flex items-center gap-3 py-2.5"><span className="t-num text-[11px] text-[var(--primary)]">{h.score.toFixed(2)}</span><span className="flex-1 text-[12.5px]">{h.memory.content}</span></div>)}</div>}
        </form>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 border-b border-[var(--line)]">
            {(["all", "fact", "preference", "project"] as const).map((cat) => (
              <button
                key={cat}
                onClick={() => setFilter(cat)}
                className={cn(
                  "relative px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-wider transition-colors",
                  filter === cat ? "text-[var(--primary)]" : "text-[var(--muted)] hover:text-[var(--ink)]",
                )}
              >
                {cat}
                {filter === cat && <span className="absolute inset-x-1 -bottom-px h-0.5 bg-[var(--primary)]" />}
              </button>
            ))}
          </div>
          <span className="t-num t-micro">{visible.length} OF {memories.length} ENTRIES</span>
        </div>

        {visible.length === 0 ? (
          <EmptyState
            title="No memories in this view"
            description="Saved entries appear here and can be inspected or deleted at any time."
          />
        ) : (
          <div className="divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">
            {visible.map((m) => (
              <div key={m.id} className="ledger-row group flex items-start gap-4 px-2 py-3.5">
                <span className={cn(
                  "mt-0.5 w-[84px] shrink-0 font-mono text-[10px] uppercase tracking-wider",
                  m.category === "preference" ? "text-[var(--cyan)]" : m.category === "project" ? "text-[var(--amber)]" : "text-[var(--primary)]",
                )}>
                  {m.category}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] leading-relaxed text-[var(--ink)]">{m.content}</p>
                  <p className="t-micro mt-1">
                    SOURCE {m.source.toUpperCase()} · {m.verified ? "APPROVED" : "UNVERIFIED"} · {relativeTime(m.updated_at)}
                  </p>
                </div>
                <IconButton
                  label="Delete memory"
                  className="opacity-45 group-hover:opacity-100 hover:text-[var(--red)]"
                  onClick={async () => { await api.deleteMemory(token!, m.id); await refreshMemories(); }}
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function SearchView() {
  const { token, openConversation } = useApp();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ id: string; conversation_id: string; role: string; content: string; created_at: string }[]>([]);
  const [searched, setSearched] = useState(false);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearched(true);
    try {
      setResults(await api.searchMessages(token!, query.trim(), 100));
    } catch {
      setResults([]);
    }
  }

  return (
    <div className="h-full overflow-y-auto p-6 sm:p-9">
      <div className="mx-auto max-w-[920px]">
        <PageHeader
          eyebrow="Workstation / Index"
          title="Search history"
          description="Full-text search across every local conversation stored in SQLite."
        />

        <form onSubmit={search} className="flex items-center gap-2 border-y border-[var(--line)] py-3">
          <span className="prompt-glyph select-none" aria-hidden>›</span>
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search messages or conversation titles…"
            className="border-0 bg-transparent px-1 text-[14px] focus:bg-transparent"
          />
          <Button variant="primary" type="submit" disabled={!query.trim()}>
            <Search size={13} /> Search
          </Button>
        </form>

        <div className="mt-6">
          {searched && (
            <div className="mb-3 flex items-baseline justify-between">
              <span className="t-micro">RESULTS</span>
              <span className="t-num t-micro">{results.length} MATCHES</span>
            </div>
          )}
          {searched && results.length === 0 && (
            <EmptyState title="No matches" description="Try a different keyword or shorter phrase." />
          )}
          {results.length > 0 && (
            <div className="divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">
              {results.map((r) => (
                <button
                  key={r.id}
                  onClick={() => void openConversation(r.conversation_id)}
                  className="ledger-row flex w-full items-start gap-4 px-2 py-3.5 text-left"
                >
                  <span className={cn("mt-0.5 w-[72px] shrink-0 font-mono text-[10px] uppercase tracking-wider", r.role === "user" ? "text-[var(--muted)]" : "text-[var(--primary)]")}>
                    {r.role === "user" ? "YOU" : "NEXUS"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[13px] leading-relaxed text-[var(--ink-2)]">{r.content}</p>
                    <p className="t-micro mt-1">{relativeTime(r.created_at)}</p>
                  </div>
                  <ArrowRight size={13} className="mt-1 shrink-0 text-[var(--faint)]" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PluginsView() {
  const { token, showToast } = useApp();
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [manifest, setManifest] = useState("");

  async function load() {
    if (!token) return;
    try {
      setPlugins(await api.listPlugins(token));
    } catch (e) {
      showToast(String(e), "error");
    }
  }
  useEffect(() => { void load(); }, [token]);

  async function install(e: React.FormEvent) {
    e.preventDefault();
    if (!manifest.trim()) return;
    try {
      await api.installPlugin(token!, manifest.trim());
      setManifest("");
      await load();
      showToast("Plugin installed — disabled by default", "success");
    } catch (err) {
      showToast(String(err), "error");
    }
  }

  return (
    <div className="h-full overflow-y-auto p-6 sm:p-9">
      <div className="mx-auto max-w-[960px]">
        <PageHeader
          eyebrow="Workstation / Extensions"
          title="Plugins"
          description="Declarative JSON manifests with explicit permission scopes. Plugins install disabled and execute no code."
        />

        <form onSubmit={install} className="mb-8 border-y border-[var(--line)] py-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="t-h2">Install manifest</h2>
            <span className="t-micro">ALLOWLIST VALIDATED</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={manifest}
              onChange={(e) => setManifest(e.target.value)}
              placeholder="/absolute/path/plugin.json"
              className="max-w-md font-mono text-[12.5px]"
            />
            <Button variant="primary" type="submit" disabled={!manifest.trim()}>
              <Plus size={14} /> Install
            </Button>
          </div>
          <p className="t-caption mt-2.5">
            Schema: <code className="font-mono text-[var(--cyan)]">{"{ id, name, version, description, permissions[] }"}</code>
          </p>
        </form>

        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="t-h2">Registered manifests</h2>
          <span className="t-num t-micro">{plugins.length} INSTALLED</span>
        </div>

        {plugins.length === 0 ? (
          <EmptyState title="No plugins installed" description="Install a declarative manifest above to register an extension point." />
        ) : (
          <div className="divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">
            {plugins.map((p) => (
              <div key={p.id} className="ledger-row flex flex-wrap items-center gap-4 px-2 py-4">
                <div className="w-[84px] shrink-0 font-mono text-[10px] uppercase tracking-wider">
                  <span className={p.enabled ? "text-[var(--green)]" : "text-[var(--faint)]"}>
                    {p.enabled ? "● ACTIVE" : "○ IDLE"}
                  </span>
                </div>
                <div className="min-w-[200px] flex-1">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-[14px] font-medium">{p.name}</span>
                    <span className="t-num t-micro">v{p.version}</span>
                  </div>
                  <p className="t-caption mt-0.5">{p.description || "No description provided."}</p>
                  <p className="t-micro mt-1 text-[var(--amber)]">
                    PERMISSIONS: {p.permissions.length > 0 ? p.permissions.join(" · ") : "NONE"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Switch
                    checked={p.enabled}
                    onCheckedChange={async (v) => {
                      await api.setPluginEnabled(token!, p.id, v);
                      await load();
                    }}
                    label={`Enable ${p.name}`}
                  />
                  <IconButton
                    label="Remove plugin"
                    className="hover:text-[var(--red)]"
                    onClick={async () => {
                      await api.removePlugin(token!, p.id);
                      await load();
                    }}
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FolderTools({ projectId, token, showToast }: { projectId: string; token: string; showToast: (m: string, t?: "info" | "error" | "success") => void }) {
  const [path, setPath] = useState("");
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState<{ name: string; source_path: string }[]>([]);
  return (
    <div className="mt-3 border-t border-[var(--line-soft)] pt-3">
      <div className="flex flex-wrap gap-2">
        <Input value={path} onChange={(e) => setPath(e.target.value)} placeholder="/absolute/folder/path" className="h-8 max-w-[300px] text-[11px]" />
        <Button size="sm" variant="ghost" disabled={!path.trim()} onClick={async () => {
          try { const n = await api.importProjectFolder(token, projectId, path.trim(), 150); showToast(`${n} files indexed`, "success"); setFiles(await api.listProjectFiles(token, projectId)); }
          catch (e) { showToast(String(e), "error"); }
        }}>Import folder</Button>
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search project files…" className="h-8 max-w-[220px] text-[11px]" />
        <Button size="sm" variant="ghost" disabled={!query.trim()} onClick={async () => {
          try { setFiles(await api.searchProjectFiles(token, projectId, query.trim(), 30)); } catch (e) { showToast(String(e), "error"); }
        }}><Search size={12} /> Files</Button>
      </div>
      {files.length > 0 && <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{files.slice(0, 8).map((f) => <span key={f.source_path} className="font-mono text-[10.5px] text-[var(--muted)]">{f.name}</span>)}</div>}
    </div>
  );
}
