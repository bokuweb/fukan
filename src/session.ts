import { maxStates, maxTransitions } from "./frontier.ts";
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
  model?: {
    files: { path: string; source: string }[];
    entry: string;
    maxSteps: number;
    initialSteps?: number;
    expansions?: number[][];
  };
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
      nodes.length <= maxStates &&
      Array.isArray(edges) &&
      edges.length <= maxTransitions &&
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

function validateModel(
  value: unknown,
  size: number,
): asserts value is Session["model"] {
  if (value === undefined) return;
  requireValid(record(value), "the saved model");
  const { files, entry, maxSteps, initialSteps, expansions } = value;
  requireValid(
    Array.isArray(files) &&
      files.every(
        (file) =>
          record(file) &&
          typeof file.path === "string" &&
          file.path.length > 0 &&
          typeof file.source === "string",
      ) &&
      new Set(files.map((file) => file.path)).size === files.length &&
      files.some((file) => file.path === entry) &&
      index(maxSteps, 101) &&
      maxSteps > 0 &&
      ((initialSteps === undefined && expansions === undefined) ||
        (index(initialSteps, maxSteps + 1) &&
          initialSteps > 0 &&
          Array.isArray(expansions) &&
          expansions.length > 0 &&
          expansions.length <= size &&
          expansions.every((batch) => ids(batch, size) && batch.length))),
    "the saved model",
  );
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
    model,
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
  validateModel(model, space.nodes.length);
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
    ...(model && { model }),
  };
}

export function resumeSession(
  saved: Session,
  space: Space,
  batch?: number[],
): Session {
  const old = saved.space;
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  const expanding = new Set(batch);
  const compatible =
    same(old.vars, space.vars) &&
    same(old.roots, space.roots) &&
    old.initialLimited === space.initialLimited &&
    old.check?.name === space.check?.name &&
    (batch || old.nodes.length === space.nodes.length) &&
    old.nodes.every(({ depth, state, limit }, id) => {
      const next = space.nodes[id];
      return (
        next &&
        (next.depth === depth || (batch && next.depth < depth)) &&
        same(next.state, state) &&
        (expanding.has(id) || next.limit === limit) &&
        old.check?.violations.includes(id) ===
          space.check?.violations.includes(id)
      );
    }) &&
    old.edges.every(({ from, to, label }, id) => {
      const next = space.edges[id];
      return next?.from === from && next.to === to && next.label === label;
    }) &&
    space.edges
      .slice(old.edges.length)
      .every(({ from }) => expanding.has(from));
  if (!compatible)
    throw Error(
      "The new exploration does not match the saved states and transitions.",
    );
  return { ...saved, space };
}
