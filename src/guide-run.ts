import type { Space } from "./space";

export type RunPlan = {
  edges: number[];
  reason: "fork" | "terminal" | "cycle" | "limit" | "violation";
};

export function planRun(
  space: Space,
  start: number,
  outgoing: readonly (readonly number[])[],
): RunPlan {
  const edges: number[] = [];
  const seen = new Set<number>();
  let id = start;
  while (!seen.has(id)) {
    if (space.check?.violations.includes(id))
      return { edges, reason: "violation" };
    if (space.nodes[id].limit) return { edges, reason: "limit" };
    const choices = outgoing[id];
    if (!choices.length) return { edges, reason: "terminal" };
    if (choices.length > 1) return { edges, reason: "fork" };
    seen.add(id);
    const [edge] = choices;
    edges.push(edge);
    id = space.edges[edge].to;
  }
  return { edges, reason: "cycle" };
}
