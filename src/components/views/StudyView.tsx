import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, Download, Equal, Layers3, Network, Pencil, Plus, RotateCcw, Sparkles, Trash2, Upload } from "lucide-react";
import { Badge, Button, EmptyState, Input, PageHeader, SectionHeader, Select, Tabs, Textarea } from "@/components/ui";
import { api } from "@/lib/ipc";
import { cn, relativeTime } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import type { CalendarEvent, Flashcard, Mindmap, Note, Quiz, StudyPackResult } from "@/types";

export default function StudyView() {
  const { token, conversations, projects, showToast } = useApp();
  const [tab, setTab] = useState("generate");
  const [notes, setNotes] = useState<Note[]>([]);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [maps, setMaps] = useState<Mindmap[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [sourceType, setSourceType] = useState("note");
  const [sourceId, setSourceId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [result, setResult] = useState<StudyPackResult | null>(null);
  const [generating, setGenerating] = useState(false);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [eventTitle, setEventTitle] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [cmpA, setCmpA] = useState("");
  const [cmpB, setCmpB] = useState("");
  const [cmpResult, setCmpResult] = useState("");
  const [cmpBusy, setCmpBusy] = useState(false);
  const [sketches, setSketches] = useState<{ id: string; name: string; data: string; updated_at: string }[]>([]);
  const [trashed, setTrashed] = useState<Note[]>([]);
  const [nodes, setNodes] = useState<{ id: string; note_id: string; x: number; y: number }[]>([]);
  const importRef = useRef<HTMLInputElement>(null);

  async function load() {
    if (!token) return;
    const [n, c, q, m, e, sk, tr, nd] = await Promise.all([
      api.listNotes(token).catch(() => [] as Note[]),
      api.listFlashcards(token, false).catch(() => [] as Flashcard[]),
      api.listQuizzes(token).catch(() => [] as Quiz[]),
      api.listMindmaps(token).catch(() => [] as Mindmap[]),
      api.listCalendarEvents(token).catch(() => [] as CalendarEvent[]),
      api.listSketches(token).catch(() => [] as { id: string; name: string; data: string; updated_at: string }[]),
      api.listTrashedNotes(token).catch(() => [] as Note[]),
      api.listCanvasNodes(token).catch(() => [] as { id: string; note_id: string; x: number; y: number }[]),
    ]);
    setNotes(n); setCards(c); setQuizzes(q); setMaps(m); setEvents(e); setSketches(sk); setTrashed(tr); setNodes(nd);
  }
  useEffect(() => { void load(); }, [token]);

  async function generate() {
    if (!sourceId) { showToast("Choose a source first", "error"); return; }
    setGenerating(true); setResult(null);
    try {
      const r = await api.generateStudyPack(token!, sourceType, sourceId, projectId || undefined);
      setResult(r); await load(); showToast(`Generated ${r.cards} cards and ${r.questions} questions`, "success");
    } catch (e) { showToast(String(e), "error"); } finally { setGenerating(false); }
  }

  const sourceOptions = sourceType === "note" ? notes.map((n) => ({ id: n.id, label: n.title }))
    : sourceType === "conversation" ? conversations.map((c) => ({ id: c.id, label: c.title }))
    : conversations.map((c) => ({ id: c.id, label: `${c.title} (attachments)` }));

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-9">
      <div className="mx-auto max-w-[1060px]">
        <PageHeader eyebrow="Workstation / Study" title="Study" description="Turn your notes and conversations into flashcards, quizzes, outlines and deadlines using a local NEXUS model."
          actions={<><input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { await api.importWorkspace(token!, await f.text()); await load(); showToast("Workspace imported", "success"); } catch (err) { showToast(String(err), "error"); } e.target.value = ""; }} />
            <Button size="sm" variant="ghost" onClick={() => importRef.current?.click()}><Upload size={12} /> Import</Button>
            <Button size="sm" onClick={async () => { try { const json = await api.exportWorkspace(token!); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([json], { type: "application/json" })); a.download = "nexus-workspace.json"; a.click(); URL.revokeObjectURL(a.href); showToast("Workspace exported", "success"); } catch (e) { showToast(String(e), "error"); } }}><Download size={12} /> Export</Button>
            <Badge tone="primary"><Sparkles size={10} /> LOCAL GENERATION</Badge></>} />
        <div className="mb-7"><Tabs value={tab} onChange={setTab} items={[
          { id: "generate", label: "Generate", icon: <Sparkles size={14} /> },
          { id: "notes", label: "Notes", icon: <BookOpen size={14} /> },
          { id: "cards", label: `Cards (${cards.length})`, icon: <Layers3 size={14} /> },
          { id: "maps", label: "Maps", icon: <Network size={14} /> },
          { id: "calendar", label: "Calendar", icon: <CalendarDays size={14} /> },
          { id: "sketch", label: "Sketch", icon: <Pencil size={14} /> },
          { id: "canvas", label: "Spatial canvas", icon: <Network size={14} /> },
          { id: "trash", label: "Trash", icon: <Trash2 size={14} /> },
          { id: "compare", label: "Compare", icon: <Equal size={14} /> },
        ]} /></div>

        {tab === "generate" && (
          <div className="space-y-6">
            <section className="border-y border-[var(--line)] py-6">
              <SectionHeader eyebrow="FROM YOUR MATERIAL" title="Generate a study pack" />
              <div className="flex flex-wrap gap-2.5">
                <Select value={sourceType} onChange={(e) => { setSourceType(e.target.value); setSourceId(""); }}>
                  <option value="note">Note</option><option value="conversation">Conversation</option><option value="document">Document attachments</option>
                </Select>
                <Select value={sourceId} onChange={(e) => setSourceId(e.target.value)} className="max-w-[280px]">
                  <option value="">Choose source…</option>
                  {sourceOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </Select>
                <Select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="max-w-[200px]">
                  <option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
                <Button variant="primary" onClick={generate} disabled={generating || !sourceId}>{generating ? "Generating…" : "Generate"}</Button>
              </div>
              {result && <div className="mt-5 flex flex-wrap gap-6 border-t border-[var(--line)] pt-4">
                {[["CARDS", result.cards], ["QUESTIONS", result.questions], ["DEADLINES", result.deadlines]].map(([k, v]) => <div key={String(k)}><p className="t-micro">{k}</p><p className="t-num mt-1 text-[22px]">{v}</p></div>)}
              </div>}
            </section>
            {quizzes.length > 0 && <section><SectionHeader eyebrow="GENERATED" title="Quizzes" />
              <div className="space-y-2">{quizzes.map((q) => {
                const qs: { q: string; options: string[]; answer: string }[] = JSON.parse(q.questions_json || "[]");
                return <details key={q.id} className="ledger-row py-3"><summary className="cursor-pointer text-[13px]">{q.title} <span className="t-micro ml-2">{qs.length} questions</span></summary>
                  <div className="mt-3 space-y-3">{qs.map((item, i) => <div key={i} className="border-l border-[var(--primary-line)] pl-3"><p className="text-[12.5px]">{item.q}</p><p className="t-caption">{item.options.join(" · ")}</p><p className="mt-1 text-[11.5px] text-[var(--green)]">Answer: {item.answer}</p></div>)}</div>
                </details>;
              })}</div>
            </section>}
          </div>
        )}

        {tab === "notes" && (
          <div className="space-y-6">
            <form onSubmit={async (e) => { e.preventDefault(); if (!noteTitle.trim()) return; try { await api.saveNote(token!, editingNote, noteTitle.trim(), noteBody, projectId || undefined); setNoteTitle(""); setNoteBody(""); setEditingNote(null); await load(); showToast("Note saved", "success"); } catch (err) { showToast(String(err), "error"); } }} className="border-y border-[var(--line)] py-6">
              <SectionHeader eyebrow={editingNote ? "EDIT" : "NEW"} title={editingNote ? "Edit note" : "Write a note"} />
              <div className="grid gap-2.5 sm:grid-cols-[240px_1fr]"><Input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Note title" /><Input value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="Project id (optional)" /></div>
              <Textarea value={noteBody} onChange={(e) => setNoteBody(e.target.value)} placeholder="Write anything you want NEXUS to study…" className="mt-2.5 min-h-32" />
              <div className="mt-2 flex flex-wrap gap-1.5">{[["H", "## "], ["TODO", "- [ ] "], ["QUOTE", "> "], ["CODE", "```\n\n```"], ["LINK", "[[Note title]]"]].map(([label, text]) => <Button key={label} size="sm" variant="ghost" onClick={() => setNoteBody((b) => `${b}${b && !b.endsWith("\n") ? "\n" : ""}${text}`)}>{label}</Button>)}</div>
              <div className="mt-3 flex gap-2"><Button variant="primary" type="submit">{editingNote ? "Update" : "Save note"}</Button>{editingNote && <Button variant="ghost" type="button" onClick={() => { setEditingNote(null); setNoteTitle(""); setNoteBody(""); }}>Cancel</Button>}</div>
            </form>
            {notes.length === 0 ? <EmptyState icon={<BookOpen />} title="No notes yet" description="Write a note, then generate a study pack from it." /> : (
              <div className="divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">{notes.map((n) => <div key={n.id} className="flex items-start gap-4 py-4">
                <div className="min-w-0 flex-1"><p className="text-[13px] font-medium">{n.title}</p><p className="t-micro mt-1">{relativeTime(n.updated_at)}</p><p className="t-caption mt-2 line-clamp-2">{n.content}</p></div>
                <Button size="sm" variant="ghost" title="Export Markdown" onClick={() => { const blob = new Blob([`# ${n.title}\n\n${n.content}`], { type: "text/markdown" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${n.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.md`; a.click(); URL.revokeObjectURL(a.href); }}><Download size={12} /></Button>
                <Button size="sm" variant="ghost" onClick={() => { setEditingNote(n.id); setNoteTitle(n.title); setNoteBody(n.content); setProjectId(n.project_id ?? ""); }}>Edit</Button>
                <Button size="sm" variant="danger" onClick={async () => { await api.deleteNote(token!, n.id); await load(); }}><Trash2 size={12} /></Button>
              </div>)}</div>
            )}
          </div>
        )}

        {tab === "cards" && (cards.length === 0 ? <EmptyState icon={<Layers3 />} title="No flashcards yet" description="Generate a study pack to create cards." /> : (
          <div className="divide-y divide-[var(--line-soft)] border-y border-[var(--line)]">{cards.map((c) => <div key={c.id} className="py-4">
            <p className="text-[13.5px] font-medium">{c.front}</p>
            {revealed === c.id ? <><p className="mt-2 border-l border-[var(--primary-line)] pl-3 text-[12.5px] text-[var(--ink-2)]">{c.back}</p>
              <div className="mt-3 flex gap-1.5">{[0, 3, 5].map((q) => <Button key={q} size="sm" variant={q === 5 ? "primary" : "ghost"} onClick={async () => { await api.reviewFlashcard(token!, c.id, q); setRevealed(null); await load(); }}>{q === 0 ? "Again" : q === 3 ? "Good" : "Easy"}</Button>)}</div></>
              : <button onClick={() => setRevealed(c.id)} className="t-micro mt-2 text-[var(--primary)]">REVEAL ANSWER</button>}
            <p className="t-micro mt-2">EASE {c.ease.toFixed(2)} · REPS {c.reps}</p>
          </div>)}</div>
        ))}

        {tab === "maps" && (maps.length === 0 ? <EmptyState icon={<Network />} title="No mind maps yet" description="Generate a study pack to create an outline and map." /> : (
          <div className="space-y-5">{maps.map((m) => <section key={m.id} className="border-b border-[var(--line)] pb-5">
            <div className="flex items-baseline justify-between"><h3 className="t-h3">{m.title}</h3><span className="t-micro">{relativeTime(m.updated_at)}</span></div>
            <MindMap source={m.mermaid} />
            <p className="t-caption mt-3 whitespace-pre-wrap">{m.outline}</p>
          </section>)}</div>
        ))}

        {tab === "sketch" && (
          <SketchPad token={token!} sketches={sketches} showToast={showToast} onChanged={load} />
        )}

        {tab === "canvas" && (
          <SpatialCanvas token={token!} notes={notes} nodes={nodes} showToast={showToast} onSaved={load} />
        )}

        {tab === "trash" && (trashed.length === 0 ? <EmptyState icon={<Trash2 />} title="Trash is empty" description="Deleted notes can be restored here." /> : (
          <div className="divide-y divide-[var(--line-soft)] border-y border-[var(--line)]">{trashed.map((n) => <div key={n.id} className="flex items-center gap-4 py-3"><span className="flex-1 text-[12.5px]">{n.title}</span><Button size="sm" onClick={async () => { await api.restoreNote(token!, n.id); await load(); showToast("Note restored", "success"); }}><RotateCcw size={12} /> Restore</Button></div>)}</div>
        ))}

        {tab === "compare" && (
          <div className="space-y-6">
            <section className="border-y border-[var(--line)] py-5">
              <SectionHeader eyebrow="DOCUMENT ANALYSIS" title="Compare two documents" />
              <p className="t-caption mb-4">Runs on your selected local NEXUS model. Shared points, differences, contradictions and unique claims — with source titles.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><Input value={cmpA.slice(0,60)} onChange={(e) => setCmpA(e.target.value)} placeholder="Document A title" className="mb-2" /><Textarea value={cmpA} onChange={(e) => setCmpA(e.target.value)} placeholder="Paste document A text…" className="min-h-40" /></div>
                <div><Input value={cmpB.slice(0,60)} onChange={(e) => setCmpB(e.target.value)} placeholder="Document B title" className="mb-2" /><Textarea value={cmpB} onChange={(e) => setCmpB(e.target.value)} placeholder="Paste document B text…" className="min-h-40" /></div>
              </div>
              <Button variant="primary" className="mt-3" disabled={cmpBusy || !cmpA.trim() || !cmpB.trim()} onClick={async () => {
                setCmpBusy(true);
                try { setCmpResult(await api.compareDocuments(token!, "Document A", cmpA, "Document B", cmpB)); showToast("Comparison ready", "success"); }
                catch (e) { showToast(String(e), "error"); } finally { setCmpBusy(false); }
              }}>{cmpBusy ? "Comparing…" : "Compare locally"}</Button>
            </section>
            {cmpResult && <section><SectionHeader eyebrow="RESULT" title="Comparison" /><div className="prose-nexus whitespace-pre-wrap border-l border-[var(--primary)] pl-4 text-[12.5px]">{cmpResult}</div></section>}
          </div>
        )}

        {tab === "calendar" && (
          <div className="space-y-6">
            <form onSubmit={async (e) => { e.preventDefault(); if (!eventTitle.trim() || !eventDate) return; try { await api.addCalendarEvent(token!, eventTitle.trim(), eventDate); setEventTitle(""); setEventDate(""); await load(); showToast("Deadline added", "success"); } catch (err) { showToast(String(err), "error"); } }} className="flex flex-wrap gap-2 border-y border-[var(--line)] py-5">
              <Input value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} placeholder="Deadline title" className="max-w-xs" />
              <Input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="max-w-[180px]" />
              <Button variant="primary" type="submit"><Plus size={13} /> Add</Button>
            </form>
            <CalendarGrid events={events} />
            {events.length === 0 ? <EmptyState icon={<CalendarDays />} title="No deadlines" description="Add one above, or generate a study pack that detects dates." /> : (
              <div className="divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">{events.map((ev) => <div key={ev.id} className="flex items-center gap-4 py-3">
                <span className="t-num text-[11px] text-[var(--primary)]">{new Date(ev.due_at).toLocaleDateString()}</span>
                <span className={cn("flex-1 text-[12.5px]")}>{ev.title}</span><Badge>{ev.source}</Badge>
                <Button size="sm" variant="ghost" onClick={async () => { await api.deleteCalendarEvent(token!, ev.id); await load(); }}><Trash2 size={12} /></Button>
              </div>)}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}


function CalendarGrid({ events }: { events: { title: string; due_at: string }[] }) {
  const now = new Date();
  const year = now.getFullYear(), month = now.getMonth();
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const byDay = new Map<number, string[]>();
  for (const e of events) {
    const d = new Date(e.due_at);
    if (d.getFullYear() === year && d.getMonth() === month) byDay.set(d.getDate(), [...(byDay.get(d.getDate()) ?? []), e.title]);
  }
  return <div className="border-y border-[var(--line)] py-5">
    <p className="t-micro mb-3">{now.toLocaleString("default", { month: "long", year: "numeric" })}</p>
    <div className="grid grid-cols-7 gap-px bg-[var(--line-soft)]">
      {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i} className="bg-[var(--bg)] p-1.5 text-center font-mono text-[10px] text-[var(--faint)]">{d}</div>)}
      {cells.map((day, i) => <div key={i} className="min-h-16 bg-[var(--bg)] p-1.5">
        {day && <><span className="t-num text-[10px] text-[var(--muted)]">{day}</span>{byDay.get(day)?.map((t, j) => <p key={j} className="mt-1 truncate border-l border-[var(--primary)] pl-1 text-[9px] text-[var(--primary)]" title={t}>{t}</p>)}</>}
      </div>)}
    </div>
  </div>;
}

function MindMap({ source }: { source: string }) {
  const lines = source.split("\n").map((l) => l.trim()).filter(Boolean);
  const labels = new Map<string, string>();
  const edges: [string, string][] = [];
  for (const line of lines) {
    const node = line.match(/^([A-Za-z0-9_]+)\["(.+)"\]$/);
    if (node) { labels.set(node[1], node[2]); continue; }
    const edge = line.match(/^([A-Za-z0-9_]+)\s*-->\s*([A-Za-z0-9_]+)$/);
    if (edge) edges.push([edge[1], edge[2]]);
  }
  const children = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const [a, b] of edges) { children.set(a, [...(children.get(a) ?? []), b]); hasParent.add(b); }
  const roots = [...labels.keys()].filter((id) => !hasParent.has(id));
  const positions = new Map<string, { x: number; y: number }>();
  function place(id: string, depth: number, slot: number) {
    if (positions.has(id)) return;
    positions.set(id, { x: 40 + slot * 180, y: 30 + depth * 70 });
    (children.get(id) ?? []).forEach((c, i) => place(c, depth + 1, slot + i));
  }
  roots.forEach((r, i) => place(r, 0, i * 2));
  const maxX = Math.max(500, ...[...positions.values()].map((p) => p.x + 150));
  const maxY = Math.max(140, ...[...positions.values()].map((p) => p.y + 50));
  return <div className="mt-3 overflow-auto border-l border-[var(--primary-line)] bg-[var(--surface)] p-3">
    <svg viewBox={`0 0 ${maxX} ${maxY}`} className="h-auto w-full" style={{ minWidth: 420 }}>
      {edges.map(([a, b], i) => { const p = positions.get(a), q = positions.get(b); if (!p || !q) return null; return <line key={i} x1={p.x + 60} y1={p.y} x2={q.x + 60} y2={q.y} stroke="var(--line-strong)" strokeWidth="1" />; })}
      {[...labels.entries()].map(([id, label]) => { const p = positions.get(id); if (!p) return null; return <g key={id}><rect x={p.x} y={p.y - 14} width="120" height="28" rx="2" fill="var(--surface-2)" stroke="var(--line)" /><text x={p.x + 8} y={p.y + 4} fill="var(--ink)" fontSize="11">{label.slice(0, 18)}</text></g>; })}
    </svg>
    <details className="mt-2"><summary className="t-micro cursor-pointer">MERMAID SOURCE</summary><pre className="mt-2 font-mono text-[10px] leading-relaxed text-[var(--muted)]">{source}</pre></details>
  </div>;
}

function SketchPad({ token, sketches, showToast, onChanged }: { token: string; sketches: { id: string; name: string; data: string; updated_at: string }[]; showToast: (m: string, t?: "info" | "error" | "success") => void; onChanged: () => Promise<void> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [name, setName] = useState("Untitled sketch");
  const [editing, setEditing] = useState<string | null>(null);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (e.currentTarget.width / r.width), y: (e.clientY - r.top) * (e.currentTarget.height / r.height) };
  };
  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = ref.current; if (!c) return;
    drawing.current = true; c.setPointerCapture(e.pointerId);
    const ctx = c.getContext("2d")!; const p = pos(e);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.strokeStyle = "var(--primary)";
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !ref.current) return;
    const ctx = ref.current.getContext("2d")!; const p = pos(e);
    ctx.lineTo(p.x, p.y); ctx.stroke();
  }
  function up() { drawing.current = false; }
  function clear() { const c = ref.current; if (c) c.getContext("2d")!.clearRect(0, 0, c.width, c.height); }
  async function save() {
    if (!ref.current) return;
    try { const r = await api.saveSketch(token, editing, name.trim() || "Untitled sketch", ref.current.toDataURL("image/png")); setEditing(r.id); await onChanged(); showToast("Sketch saved", "success"); }
    catch (e) { showToast(String(e), "error"); }
  }
  return <div className="space-y-5">
    <section className="border-y border-[var(--line)] py-5">
      <div className="mb-3 flex flex-wrap gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} className="max-w-[240px]" placeholder="Sketch name" /><Button size="sm" variant="primary" onClick={save}>Save</Button><Button size="sm" variant="ghost" onClick={clear}>Clear</Button></div>
      <canvas ref={ref} width={900} height={380} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} className="w-full cursor-crosshair border border-[var(--line)] bg-[var(--surface)]" />
      <p className="t-caption mt-2">Draw diagrams and doodles locally. Sketches are stored as PNG data in this workspace.</p>
    </section>
    {sketches.length > 0 && <div className="flex flex-wrap gap-3">{sketches.map((sk) => <div key={sk.id} className="w-44 border border-[var(--line)] p-2"><img src={sk.data} alt={sk.name} className="aspect-video w-full object-contain" /><p className="mt-1 truncate text-[11px]">{sk.name}</p><div className="mt-1 flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => { const img = new Image(); img.onload = () => { const c = ref.current; if (c) { const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height); } }; img.src = sk.data; setEditing(sk.id); setName(sk.name); }}>Open</Button><Button size="sm" variant="ghost" onClick={async () => { await api.deleteSketch(token, sk.id); await onChanged(); }}><Trash2 size={11} /></Button></div></div>)}</div>}
  </div>;
}


function SpatialCanvas({ token, notes, nodes, showToast, onSaved }: { token: string; notes: Note[]; nodes: { note_id: string; x: number; y: number }[]; showToast: (m: string, t?: "info" | "error" | "success") => void; onSaved: () => Promise<void> }) {
  const initial = () => { const m = new Map(nodes.map((n) => [n.note_id, { x: n.x, y: n.y }])); return notes.map((n, i) => ({ id: n.id, title: n.title, x: m.get(n.id)?.x ?? 40 + (i % 3) * 230, y: m.get(n.id)?.y ?? 40 + Math.floor(i / 3) * 120 })); };
  const [cards, setCards] = useState(initial);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  useEffect(() => { setCards(initial()); }, [notes.length, nodes.length]);
  return <div>
    <p className="t-caption mb-4">Drag note cards to arrange your spatial canvas. Positions are saved locally.</p>
    <div className="relative h-[520px] overflow-auto border border-[var(--line)] bg-[var(--surface)] dot-field">
      {cards.map((c) => <div key={c.id}
        onPointerDown={(e) => { const r = e.currentTarget.parentElement!.getBoundingClientRect(); drag.current = { id: c.id, dx: e.clientX - r.left - c.x, dy: e.clientY - r.top - c.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (drag.current?.id !== c.id) return; const r = e.currentTarget.parentElement!.getBoundingClientRect(); const x = Math.max(0, e.clientX - r.left - drag.current.dx); const y = Math.max(0, e.clientY - r.top - drag.current.dy); setCards((all) => all.map((k) => k.id === c.id ? { ...k, x, y } : k)); }}
        onPointerUp={async () => { if (drag.current?.id !== c.id) return; drag.current = null; const card = cards.find((k) => k.id === c.id); if (card) { try { await api.saveCanvasNode(token, card.id, card.x, card.y); await onSaved(); } catch (e) { showToast(String(e), "error"); } } }}
        className="absolute w-48 cursor-grab border-l-2 border-[var(--primary)] bg-[var(--surface-2)] p-3 text-[11.5px] shadow-sm active:cursor-grabbing" style={{ left: c.x, top: c.y }}>
        <p className="truncate font-medium">{c.title}</p><p className="t-micro mt-1">NOTE</p>
      </div>)}
      {cards.length === 0 && <p className="p-6 text-[12px] text-[var(--muted)]">Create notes in the Notes tab, then arrange them here.</p>}
    </div>
  </div>;
}
