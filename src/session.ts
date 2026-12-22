import type { Strategy } from "./strategy";
import type { Condition } from "./passing-condition";
import {
  type BatchCaps,
  legacyCaps,
  maxStates,
  maxTransitions,
} from "./frontier.ts";
import { conditionMatches, maxConditionTerms } from "./passing-condition.ts";
import {
  validationRoundSize,
  maxValidations,
  type ValidationEntry,
} from "./validation.ts";
import { fields } from "./trace.ts";
import type { Route } from "./routes";
import type { Space } from "./space";

export type Checkpoint =
  | { kind: "search"; strategy: Strategy; expanded: number }
  | {
      kind: "validation";
      completed: number;
      condition: Condition;
      edgeStart: number;
    };

export type Session = {
  format: "fukan/1";
  name: string;
  space: Space;
  route: Route;
  cursor: number;
  pinned?: Route;
  validations?: ValidationEntry[];
  visited: number[];
  taken: number[];
  view: "guide" | "space" | "trace" | "values" | "compare";
  watched?: string;
  model?: {
    checkpoint?: Checkpoint;
    files: { path: string; source: string }[];
    entry: string;
    maxSteps: number;
    initialSteps?: number;
    expansions?: number[][];
    batchCaps?: BatchCaps;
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

  const reached = new Uint8Array(nodes.length);
  for (const root of roots) reached[root] = 1;
  for (const [id, node] of nodes.entries()) {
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
    requireValid(
      (node.depth === 0) === Boolean(reached[id]),
      "reachable states",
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
    if (depth === source.depth + 1) reached[edge.to] = 1;
  }
  requireValid(!reached.includes(0), "reachable states");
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

function validCondition(
  value: unknown,
  edgeStart: number,
): value is ValidationEntry["condition"] {
  let count = 0;
  function expression(expr: unknown, depth: number): boolean {
    if (!record(expr) || depth > maxConditionTerms) return false;
    if ("terms" in expr)
      return (
        !("field" in expr) &&
        (expr.join === undefined || expr.join === "OR") &&
        Array.isArray(expr.terms) &&
        expr.terms.length > 0 &&
        expr.terms.length <= maxConditionTerms &&
        expr.terms.every((child) => expression(child, depth + 1))
      );
    return (
      ++count <= maxConditionTerms &&
      typeof expr.field === "string" &&
      typeof expr.value === "string" &&
      (expr.op === undefined ||
        ((expr.op === "<=" || expr.op === ">=") && /^-?\d+$/.test(expr.value)))
    );
  }
  return (
    record(value) &&
    index(value.passing, edgeStart + 1) &&
    value.passing > 0 &&
    index(value.failing, edgeStart + 1) &&
    value.failing > 0 &&
    value.passing + value.failing <= edgeStart &&
    "terms" in value &&
    expression(value, 0)
  );
}

function validateHistory(
  value: unknown,
  space: Space,
): asserts value is ValidationEntry[] | undefined {
  if (value === undefined) return;
  requireValid(
    Array.isArray(value) && value.length <= maxValidations,
    "validation history",
  );
  const violations = new Set(space.check?.violations);
  for (const entry of value) {
    requireValid(
      record(entry) && !("automation" in entry),
      "validation history",
    );
    const { edgeStart, edgeEnd, failed, selected, eligible, condition } = entry;
    requireValid(
      index(edgeEnd, space.edges.length + 1) &&
        index(edgeStart, edgeEnd + 1) &&
        validCondition(condition, edgeStart),
      "the validation batch",
    );
    validateRoute(failed, space);
    validateRoute(selected, space);
    const target = space.edges[failed.edges.at(-1)!];
    const pass = space.edges[selected.edges.at(-1)!];
    requireValid(
      target &&
        pass &&
        failed.edges.every((id) => id < edgeStart) &&
        selected.edges.every((id) => id < edgeStart) &&
        !violations.has(target.from) &&
        violations.has(target.to) &&
        !violations.has(pass.from) &&
        !violations.has(pass.to) &&
        target.label === pass.label,
      "the validation paths",
    );
    requireValid(
      ids(eligible, edgeEnd) &&
        eligible.every(
          (id, i) =>
            id >= edgeStart &&
            (i === 0 || eligible[i - 1] < id) &&
            space.edges[id].label === target.label &&
            !violations.has(space.edges[id].from),
        ),
      "the validation transitions",
    );
    const firstFailure = eligible.find((id) => {
      const { from, to } = space.edges[id];
      return (
        violations.has(to) &&
        conditionMatches(condition, fields(space.nodes[from].state))
      );
    });
    if (firstFailure !== undefined || entry.witness !== undefined) {
      validateRoute(entry.witness, space);
      requireValid(
        firstFailure !== undefined &&
          entry.witness.edges.at(-1) === firstFailure &&
          entry.witness.edges.every((id) => id < edgeEnd),
        "the validation witness",
      );
    }
  }
}

function validateCheckpoint(
  value: unknown,
  space: Space,
  history?: ValidationEntry[],
) {
  if (value === undefined) return;
  requireValid(record(value), "the checkpoint");
  if (value.kind === "validation") {
    const start = value.edgeStart;
    const last = history?.at(-1);
    requireValid(
      history &&
        index(value.completed, history.length + 1) &&
        value.completed > 0 &&
        value.completed * validationRoundSize <= space.nodes.length &&
        last &&
        last.edgeEnd === space.edges.length &&
        (start === last.edgeStart || start === last.edgeEnd) &&
        validCondition(value.condition, start),
      "the paused validation",
    );
    return;
  }
  const { strategy, expanded } = value;
  function goal(item: unknown, depth = 0): boolean {
    if (!record(item) || depth > 64) return false;
    if (item.kind === "all" || item.kind === "any")
      return (
        Array.isArray(item.conditions) &&
        item.conditions.length > 0 &&
        item.conditions.every((c) => goal(c, depth + 1))
      );
    if ("conditions" in item) return false;
    if (item.kind === "violation") return !!space.check;
    return (
      item.kind === "field" &&
      typeof item.field === "string" &&
      typeof item.value === "string" &&
      (item.op === "=" ||
        item.op === "!=" ||
        (/^-?\d+$/.test(item.value) &&
          ["<", ">", "<=", ">="].some((op) => op === item.op)))
    );
  }
  requireValid(
    value.kind === "search" &&
      record(strategy) &&
      index(expanded, space.nodes.length + 1) &&
      expanded > 0 &&
      index(strategy.budget, maxStates - expanded + 1) &&
      strategy.budget > 0 &&
      (strategy.order === "breadth" || strategy.order === "depth") &&
      goal(strategy.goal),
    "the paused search",
  );
}

function validateModel(
  value: unknown,
  size: number,
): asserts value is
  (Session["model"] & { legacyLimitBatch?: number }) | undefined {
  if (value === undefined) return;
  requireValid(record(value), "the saved model");
  const { files, entry, maxSteps, initialSteps, expansions, batchCaps } = value;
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
      (batchCaps === undefined ||
        (record(batchCaps) &&
          Array.isArray(expansions) &&
          value.legacyLimitBatch === undefined &&
          Object.entries(batchCaps).every(
            ([batch, cap]) =>
              String(Number(batch)) === batch &&
              index(Number(batch), expansions.length) &&
              legacyCaps.some((limit) => limit === cap),
          ))) &&
      (value.legacyLimitBatch === undefined ||
        (Array.isArray(expansions) &&
          index(value.legacyLimitBatch, expansions.length))) &&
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
    validations,
    visited,
    taken,
    view,
    watched,
    model: savedModel,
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
  validateHistory(validations, space);
  validateModel(savedModel, space.nodes.length);
  let model: Session["model"] = savedModel;
  if (savedModel?.expansions) {
    const { legacyLimitBatch, ...source } = savedModel;
    const batchCaps: BatchCaps = { ...savedModel.batchCaps };
    if (legacyLimitBatch !== undefined) batchCaps[legacyLimitBatch] = 1024;
    const last = savedModel.expansions.length - 1;
    for (const cap of legacyCaps) {
      if (space.nodes.length > cap || space.edges.length > 2 * cap) continue;
      if (
        savedModel.expansions[last].some((id) => {
          const { limit } = space.nodes[id];
          return (
            (limit === "states" && space.nodes.length === cap) ||
            (limit === "transitions" && space.edges.length === 2 * cap)
          );
        })
      )
        batchCaps[last] = cap;
    }
    if (Object.keys(batchCaps).length) model = { ...source, batchCaps };
  }
  validateCheckpoint(model?.checkpoint, space, validations);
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
    ...(validations && { validations }),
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
  const previousFailures = new Set(old.check?.violations);
  const failures = new Set(space.check?.violations);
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
        previousFailures.has(id) === failures.has(id)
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
