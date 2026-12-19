import { useEffect, useMemo, useState } from "react";
import { GitBranch } from "lucide-react";
import { Badge, Button, EmptyState, PageHeader, SectionHeader } from "@/components/ui";
import { api } from "@/lib/ipc";
import { useApp } from "@/store/appStore";
import type { GraphEdge, GraphNode } from "@/types";

export default function GraphView() {
  const { token, showToast, openConversation, setView } = useApp();
  const [graph, setGraph] = useState<{ nodes: GraphNode[]; edges: GraphEdge[] }>({ nodes: [], edges: [] });
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => { if (token) void api.knowledgeGraph(token).then(setGraph).catch((e) => showToast(String(e), "error")); }, [token, showToast]);

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const kinds = [...new Set(graph.nodes.map((n) => n.kind))];
    kinds.forEach((kind, ki) => {
      const group = graph.nodes.filter((n) => n.kind === kind);
      group.forEach((n, i) => {
        const angle = (i / Math.max(group.length, 1)) * Math.PI * 2;
        const radius = 130 + ki * 70;
        map.set(n.id, { x: 360 + Math.cos(angle) * radius, y: 240 + Math.sin(angle) * radius });
      });
    });
    return map;
  }, [graph.nodes]);

  const node = graph.nodes.find((n) => n.id === selected);
  const links = graph.edges.filter((e) => positions.has(e.source) && positions.has(e.target));

  function open(n: GraphNode) {
    if (n.kind === "conversation") void openConversation(n.ref_id);
    else if (n.kind === "note") { setView("study"); showToast("Open the note in Study", "info"); }
    else if (n.kind === "project") setView("projects");
    else if (n.kind === "file") setView("projects");
    else setView("memories");
  }

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-9">
      <div className="mx-auto max-w-[1060px]">
        <PageHeader eyebrow="Workstation / Knowledge" title="Knowledge Graph" description="Real relationships from your notes, conversations, memories and project files — computed locally, no embeddings required."
          actions={<Badge tone="primary">{graph.nodes.length} NODES · {graph.edges.length} LINKS</Badge>} />
        {graph.nodes.length === 0 ? <EmptyState icon={<GitBranch />} title="No knowledge yet" description="Create notes and conversations to build the graph." /> : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
            <section className="overflow-auto border border-[var(--line)] bg-[var(--surface)]">
              <svg viewBox="0 0 720 480" className="h-[500px] w-full min-w-[640px]">
                {links.map((e, i) => {
                  const a = positions.get(e.source)!, b = positions.get(e.target)!;
                  return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={e.kind === "backlink" ? "var(--primary)" : "var(--line-strong)"} strokeWidth={e.kind === "backlink" ? 1.5 : 1} opacity={0.7} />;
                })}
                {graph.nodes.map((n) => {
                  const p = positions.get(n.id)!;
                  return <g key={n.id} onClick={() => { setSelected(n.id); open(n); }} style={{ cursor: "pointer" }}>
                    <rect x={p.x - 62} y={p.y - 13} width={124} height={26} rx={2} fill={selected === n.id ? "var(--primary-soft)" : "var(--surface-2)"} stroke={selected === n.id ? "var(--primary)" : "var(--line)"} />
                    <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize="10" fill="var(--ink)">{n.label.slice(0, 18)}</text>
                  </g>;
                })}
              </svg>
            </section>
            <aside>
              <SectionHeader eyebrow="INSPECTOR" title="Node details" />
              {!node ? <p className="text-[12px] text-[var(--muted)]">Select a node to inspect its type and links.</p> : <>
                <p className="text-[13px] font-medium">{node.label}</p>
                <p className="t-micro mt-1">{node.kind} · {node.ref_id.slice(0, 12)}</p>
                <div className="mt-4 space-y-1.5 border-t border-[var(--line)] pt-4">
                  {graph.edges.filter((e) => e.source === node.id || e.target === node.id).map((e, i) => <p key={i} className="text-[11px] text-[var(--muted)]">{e.kind} → {e.source === node.id ? e.target : e.source}</p>)}
                </div>
                <Button size="sm" className="mt-4" onClick={() => open(node)}>Open source</Button>
              </>}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
