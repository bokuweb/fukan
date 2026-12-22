import { safetyIndex } from "./future.ts";
import { canExpand } from "./frontier.ts";
import type { Provenance } from "./provenance";
import type { Route } from "./routes";
import type { Space } from "./space";

const maxResults = 3;

export function sameAction(
  space: Space,
  data: Pick<Provenance, "byEdge"> | undefined,
  target: number,
  candidate: number,
) {
  if (space.edges[target].label !== space.edges[candidate].label) return false;
  if (!data) return true;
  const a = data.byEdge[target];
  const b = data.byEdge[candidate];
  return a?.length === 1 && b?.length === 1 && a[0] === b[0];
}

export function findAvoidance(
  space: Space,
  route: Route,
  data?: Provenance,
  selected?: Route,
) {
  const matches: Route[] = [];
  const alternatives: Route[] = [];
  const frontier: number[] = [];
  let limited = false;
  const failed = new Set(space.check?.violations);
  const last = route.edges[route.edges.length - 1];
  const target = space.edges[last];
  if (!target || failed.has(target.from) || !failed.has(target.to))
    return { matches, alternatives, frontier, limited };

  const outgoing = space.nodes.map(() => new Array<number>());
  space.edges.forEach(({ from, to }, i) => {
    if (!failed.has(to)) outgoing[from].push(i);
  });

  const candidates: { edge: number; keep: number }[] = [];
  const parent = new Map<number, number | undefined>();
  for (let keep = route.edges.length - 1; keep >= 0; keep--) {
    const start = space.edges[route.edges[keep]].from;
    if (failed.has(start)) break;
    if (!alternatives.length) {
      for (const i of outgoing[start]) {
        if (i === route.edges[keep]) continue;
        alternatives.push({
          root: route.root,
          edges: [...route.edges.slice(0, keep), i],
        });
        if (alternatives.length === maxResults) break;
      }
    }
    if (parent.has(start)) continue;
    parent.set(start, undefined);
    const queue = [start];
    for (const id of queue) {
      if (space.nodes[id].limit) limited = true;
      if (canExpand(space, id)) frontier.push(id);
      for (const i of outgoing[id]) {
        const { to } = space.edges[i];
        if (!parent.has(to)) {
          parent.set(to, i);
          queue.push(to);
        }
        if (i !== route.edges[keep] && sameAction(space, data, last, i))
          candidates.push({ edge: i, keep });
      }
    }
  }

  if (candidates.length) {
    const safety = safetyIndex(space);
    const priority = { clear: 0, partial: 1, risk: 2 };
    candidates.sort((a, b) => {
      const left = safety[space.edges[a.edge].to];
      const right = safety[space.edges[b.edge].to];
      if (left.status === "risk" && right.status === "risk")
        return right.distance - left.distance;
      return priority[left.status] - priority[right.status];
    });

    for (const [rank, { edge, keep }] of candidates.entries()) {
      if (rank >= maxResults && edge !== selected?.edges.at(-1)) continue;
      const suffix = [edge];
      let previous = parent.get(space.edges[edge].from);
      while (previous !== undefined) {
        suffix.push(previous);
        previous = parent.get(space.edges[previous].from);
      }
      const edges = route.edges.slice(0, keep).concat(suffix.reverse());
      if (
        rank < maxResults ||
        (selected?.root === route.root &&
          selected.edges.length === edges.length &&
          edges.every((e, i) => selected.edges[i] === e))
      )
        matches.push({ root: route.root, edges });
    }
  }
  return {
    matches,
    alternatives: matches.length ? [] : alternatives,
    frontier,
    limited,
  };
}
