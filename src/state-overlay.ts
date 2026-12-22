import type { Space } from "./space";
import { show } from "./trace.ts";

export type Presence = "shared" | "added" | "removed";
type Pair = { before?: number; after?: number; presence: Presence };
export type OverlayNode = Pair & {
  state: Space["nodes"][number]["state"];
  depth: number;
};

function pair<T, U>(
  before: T[],
  after: T[],
  key: (item: T) => string,
  project: (item: T) => U,
) {
  const slots = new Map<string, number[]>();
  const merged: (Pair & U)[] = [];
  before.forEach((item, id) => {
    const k = key(item);
    if (!slots.has(k)) slots.set(k, []);
    slots.get(k)!.push(id);
    merged.push({ ...project(item), before: id, presence: "removed" });
  });
  for (const ids of slots.values()) ids.reverse();
  const right = after.map((item, after) => {
    const id = slots.get(key(item))?.pop();
    if (id === undefined)
      return merged.push({ ...project(item), after, presence: "added" }) - 1;
    Object.assign(merged[id], { after, presence: "shared" });
    return id;
  });
  return { merged, right };
}

export function stateOverlay(before: Space, after: Space) {
  const { merged: nodes, right } = pair(
    before.nodes,
    after.nodes,
    (n) => show(n.state),
    ({ state, depth }) => ({ state, depth }),
  );
  after.nodes.forEach(({ depth }, i) => {
    const n = nodes[right[i]];
    n.depth = Math.min(n.depth, depth);
  });
  const { merged: edges } = pair(
    before.edges,
    after.edges.map(({ from, to, label }) => ({
      from: right[from],
      to: right[to],
      label,
    })),
    (e) => JSON.stringify([e.from, e.to, e.label]),
    ({ from, to, label }) => ({ from, to, label }),
  );
  const adjacent = nodes.map((): number[] => []);
  const changes = new Set<number>();
  edges.forEach(({ from, to, presence }, i) => {
    adjacent[from].push(i);
    if (from !== to) adjacent[to].push(i);
    if (presence !== "shared") {
      changes.add(from);
      changes.add(to);
    }
  });
  nodes.forEach((node, i) => {
    if (node.presence !== "shared") changes.add(i);
  });
  return { nodes, edges, adjacent, changes: [...changes] };
}
