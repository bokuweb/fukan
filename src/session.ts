import type { Route } from "./routes";
import type { Space } from "./space";

export type Session = {
  format: "fukan/1";
  name: string;
  space: Space;
  route: Route;
  cursor: number;
  pinned?: Route;
  visited: number[];
  taken: number[];
  view: "guide" | "space" | "trace" | "values" | "compare";
  watched?: string;
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function requireValid(ok: unknown, part: string): asserts ok {
  if (!ok) throw Error("Invalid Fukan session. Check " + part + ".");
}

function index(value: unknown, size: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < size
  );
}

function ids(value: unknown, size: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= size &&
    value.every((id) => index(id, size)) &&
    new Set(value).size === value.length
  );
}

function validateSpace(value: unknown): asserts value is Space {
  requireValid(record(value), "the state space");
  const { nodes, edges, vars, roots, initialLimited, check } = value;
  requireValid(
    Array.isArray(nodes) &&
      nodes.length > 0 &&
      nodes.length <= 128 &&
      Array.isArray(edges) &&
      edges.length <= 256 &&
      Array.isArray(vars) &&
      vars.every((name) => typeof name === "string") &&
      typeof initialLimited === "boolean",
    "the state space",
  );
  requireValid(ids(roots, nodes.length) && roots.length, "initial states");
  if (check !== undefined)
    requireValid(
      record(check) &&
        typeof check.name === "string" &&
        ids(check.violations, nodes.length),
      "invariant results",
    );

  const reached = new Set(roots);
  for (const node of nodes) {
    requireValid(
      record(node) &&
        record(node.state) &&
        index(node.depth, 101) &&
        (node.limit === undefined ||
          ["depth", "choices", "states", "transitions"].some(
            (limit) => limit === node.limit,
          )),
      "state data",
    );
  }
  for (const edge of edges) {
    requireValid(
      record(edge) &&
        index(edge.from, nodes.length) &&
        index(edge.to, nodes.length) &&
        typeof edge.label === "string",
      "transitions",
    );
    const source = nodes[edge.from];
    const depth = nodes[edge.to].depth;
    requireValid(
      source.limit !== "depth" && depth <= source.depth + 1,
      "transition depth",
    );
    if (depth === source.depth + 1) reached.add(edge.to);
  }
  requireValid(
    reached.size === nodes.length &&
      nodes.every((n, i) => (n.depth === 0) === roots.includes(i)),
    "reachable states",
  );
}

function validateRoute(value: unknown, space: Space): asserts value is Route {
  requireValid(
    record(value) &&
      index(value.root, space.nodes.length) &&
      space.roots.includes(value.root) &&
      Array.isArray(value.edges),
    "the path",
  );
  let current = value.root;
  for (const id of value.edges) {
    requireValid(
      index(id, space.edges.length) && space.edges[id].from === current,
      "the path transitions",
    );
    current = space.edges[id].to;
  }
}

export function parseSession(data: unknown): Session {
  requireValid(record(data) && data.format === "fukan/1", "the file format");
  const {
    format,
    name,
    space,
    route,
    cursor,
    pinned,
    visited,
    taken,
    view,
    watched,
  } = data;
  requireValid(
    typeof name === "string" &&
      (watched === undefined || typeof watched === "string") &&
      (view === "space" ||
        view === "guide" ||
        view === "trace" ||
        view === "values" ||
        (view === "compare" && pinned !== undefined)),
    "the view",
  );
  validateSpace(space);
  validateRoute(route, space);
  if (pinned !== undefined) validateRoute(pinned, space);
  requireValid(index(cursor, route.edges.length + 1), "the selected step");
  requireValid(
    ids(visited, space.nodes.length) &&
      ids(taken, space.edges.length) &&
      visited.includes(route.root) &&
      route.edges.slice(0, cursor).every((id) => taken.includes(id)) &&
      taken.every(
        (id) =>
          visited.includes(space.edges[id].from) &&
          visited.includes(space.edges[id].to),
      ),
    "exploration progress",
  );
  return {
    format,
    name,
    space,
    route,
    cursor,
    pinned,
    visited,
    taken,
    view,
    watched,
  };
}
