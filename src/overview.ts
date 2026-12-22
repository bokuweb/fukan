import type { State } from "./trace";
import type { Presence } from "./state-overlay";

export type Tone = Presence | "expanded" | "pending" | "violation";
export type OverviewGraph = {
  nodes: { depth: number; state: State; presence?: Presence; limit?: string }[];
  edges: { from: number; to: number; presence?: Presence }[];
  check?: { violations: number[] };
};
export type Cluster = { ids: number[]; tone: Tone; column: number };
type Link = { from: number; to: number; count: number; tone: Tone };

export function overview(graph: OverviewGraph, columns: number, rows: number) {
  const { nodes, edges } = graph;
  const failed = new Set(graph.check?.violations);
  const depth = nodes.reduce((max, n) => Math.max(max, n.depth), 0);
  const span = Math.ceil((depth + 1) / columns);
  const bands = Array.from(
    { length: Math.floor(depth / span) + 1 },
    () => new Map<Tone, number[]>(),
  );
  nodes.forEach((n, id) => {
    const band = bands[Math.floor(n.depth / span)];
    const tone =
      n.presence ??
      (failed.has(id) ? "violation" : n.limit ? "pending" : "expanded");
    if (!band.has(tone)) band.set(tone, []);
    band.get(tone)!.push(id);
  });
  const clusters: Cluster[] = [];
  const owner: number[] = [];
  const layers = bands.map((band, column) => {
    const layer: number[] = [];
    const groups = [...band].sort(([a], [b]) => a.localeCompare(b));
    const sizes = groups.map(() => 1);
    while (sizes.reduce((a, b) => a + b, 0) < rows) {
      let best = -1;
      let score = 1;
      groups.forEach(([, ids], i) => {
        if (ids.length / sizes[i] > score) {
          best = i;
          score = ids.length / sizes[i];
        }
      });
      if (best < 0) break;
      sizes[best]++;
    }
    groups.forEach(([tone, items], i) => {
      for (let k = 0; k < sizes[i]; k++) {
        const ids = items.slice(
          Math.floor((k * items.length) / sizes[i]),
          Math.floor(((k + 1) * items.length) / sizes[i]),
        );
        const idx = clusters.length;
        layer.push(idx);
        clusters.push({ ids, tone, column });
        for (const id of ids) owner[id] = idx;
      }
    });
    return layer;
  });
  const bundles = new Map<string, Link>();
  for (const edge of edges) {
    const from = owner[edge.from],
      to = owner[edge.to];
    const tone = edge.presence ?? clusters[to].tone;
    const key = from + "/" + to + "/" + tone;
    const link = bundles.get(key);
    if (link) link.count++;
    else bundles.set(key, { from, to, count: 1, tone });
  }
  const pairs = new Map<string, Link[]>();
  for (const link of bundles.values()) {
    const { from, to } = link;
    const key = Math.min(from, to) + "/" + Math.max(from, to);
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key)!.push(link);
  }
  const links = [...pairs.values()].flatMap((group) =>
    group.map((link, i) => ({ ...link, lane: i - (group.length - 1) / 2 })),
  );
  return { clusters, layers, owner, links, span, depth };
}
