import { canExpand } from "./frontier.ts";
import type { Space } from "./space";

type Safety =
  { status: "clear" | "partial" } | { status: "risk"; distance: number };

export function safetyIndex(space: Space): Safety[] {
  const incoming = space.nodes.map(() => new Array<number>());
  for (const { from, to } of space.edges) incoming[to].push(from);
  const index = space.nodes.map<Safety>(() => ({ status: "clear" }));

  function propagate(queue: number[]) {
    for (const id of queue) {
      const safety = index[id];
      for (const from of incoming[id]) {
        if (index[from].status !== "clear") continue;
        index[from] =
          safety.status === "risk"
            ? { status: "risk", distance: safety.distance + 1 }
            : { status: "partial" };
        queue.push(from);
      }
    }
  }

  const failures = [...(space.check?.violations ?? [])];
  for (const id of failures) index[id] = { status: "risk", distance: 0 };
  propagate(failures);

  const limits: number[] = [];
  space.nodes.forEach(({ limit }, id) => {
    if (!limit || index[id].status === "risk") return;
    index[id] = { status: "partial" };
    limits.push(id);
  });
  propagate(limits);
  return index;
}

export function futureSafety(
  space: Space,
  start: number,
): {
  visited: number;
  frontier: number[];
  limited: number;
  witness?: number[];
} {
  const outgoing = space.nodes.map(() => new Array<number>());
  space.edges.forEach(({ from }, i) => outgoing[from].push(i));

  const parent = new Map<number, number | undefined>([[start, undefined]]);
  const queue = [start];
  const frontier: number[] = [];
  let limited = 0;
  for (const id of queue) {
    if (space.nodes[id].limit) limited++;
    if (canExpand(space, id)) frontier.push(id);
    for (const i of outgoing[id]) {
      const { to } = space.edges[i];
      if (parent.has(to)) continue;
      parent.set(to, i);
      queue.push(to);
    }
  }

  const result = { visited: queue.length, frontier, limited };
  const failed = new Set(space.check?.violations);
  const first = queue.find((id) => failed.has(id));
  if (first === undefined) return result;

  const witness: number[] = [];
  let edge = parent.get(first);
  while (edge !== undefined) {
    witness.push(edge);
    edge = parent.get(space.edges[edge].from);
  }
  return { ...result, witness: witness.reverse() };
}
