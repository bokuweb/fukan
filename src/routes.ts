import type { Space } from "./space";

export type Route = { root: number; edges: number[] };

export function shortest(space: Space, target: number): Route {
  const edges: number[] = [];
  let node = target;
  while (space.nodes[node].depth > 0) {
    const i = space.edges.findIndex(
      ({ from, to }) =>
        to === node && space.nodes[from].depth === space.nodes[node].depth - 1,
    );
    if (i < 0) throw Error("Unreachable state");
    edges.push(i);
    node = space.edges[i].from;
  }
  return { root: node, edges: edges.reverse() };
}

export function path(space: Space, route: Route) {
  return [route.root, ...route.edges.map((i) => space.edges[i].to)];
}

export function follow(
  space: Space,
  route: Route,
  index: number,
  edge: number,
): Route {
  const from =
    index === 0 ? route.root : space.edges[route.edges[index - 1]].to;
  if (space.edges[edge].from !== from)
    throw Error("Transition unavailable here");
  return { root: route.root, edges: [...route.edges.slice(0, index), edge] };
}

export function toTrace(space: Space, route: Route) {
  return {
    "#meta": { format: "ITF", status: "ok" },
    vars: space.vars,
    states: path(space, route).map((id, index) => ({
      ...space.nodes[id].state,
      "#meta": { index },
    })),
  };
}

export type Position = { route: Route; cursor: number };

export function traversal(a: Position, b: Position) {
  if (a.route.root !== b.route.root || Math.abs(a.cursor - b.cursor) !== 1)
    return;
  const reverse = b.cursor < a.cursor;
  const [shorter, longer] = reverse ? [b, a] : [a, b];
  if (shorter.route !== longer.route)
    for (let i = 0; i < shorter.cursor; i++)
      if (shorter.route.edges[i] !== longer.route.edges[i]) return;
  return { edge: longer.route.edges[shorter.cursor], reverse };
}
