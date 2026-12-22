import type { AutoSummary } from "./auto-validation";
import { sameAction } from "./avoidance.ts";
import { canExpand, maxStates } from "./frontier.ts";
import { conditionMatches, type Condition } from "./passing-condition.ts";
import type { Provenance } from "./provenance";
import { shortest, type Route } from "./routes.ts";
import type { Space } from "./space";
import { fields } from "./trace.ts";

export const validationRoundSize = 32;
export const maxValidations = Math.ceil(maxStates / validationRoundSize);
export type Validation = {
  condition: Condition;
  edgeStart: number;
  automation?: "run" | AutoSummary;
  previous?: AutoSummary["steps"];
};

export type ValidationEntry = Validation & {
  failed: Route;
  selected: Route;
  edgeEnd: number;
  eligible: number[];
  witness?: Route;
};

function eligibleEdges(
  space: Space,
  failed: Route,
  data: Pick<Provenance, "byEdge"> | undefined,
  edgeStart: number,
) {
  const target = failed.edges.at(-1)!;
  const failures = new Set(space.check?.violations);
  const eligible: number[] = [];
  for (let id = edgeStart; id < space.edges.length; id++) {
    if (
      !failures.has(space.edges[id].from) &&
      sameAction(space, data, target, id)
    )
      eligible.push(id);
  }
  return eligible;
}

export function recordValidation(
  space: Space,
  failed: Route,
  selected: Route,
  data: Pick<Provenance, "byEdge"> | undefined,
  { condition, edgeStart }: Validation,
): ValidationEntry {
  const entry: ValidationEntry = {
    condition,
    edgeStart,
    failed,
    selected,
    edgeEnd: space.edges.length,
    eligible: eligibleEdges(space, failed, data, edgeStart),
  };
  entry.witness = validateCondition(space, failed, data, entry).witness;
  return entry;
}

export function validationFrontier(space: Space) {
  const failed = new Set(space.check?.violations);
  let next: number | undefined;
  space.nodes.forEach(({ depth }, id) => {
    if (
      (next === undefined || depth < space.nodes[next].depth) &&
      !failed.has(id) &&
      canExpand(space, id)
    )
      next = id;
  });
  return next;
}

export function canValidate(space: Space) {
  return validationFrontier(space) !== undefined;
}

export function counterexampleRoutes(space: Space, entry: ValidationEntry) {
  const failed = new Set(space.check?.violations);
  const outgoing = space.nodes.map(() => [] as number[]);
  for (let id = 0; id < entry.edgeEnd; id++)
    outgoing[space.edges[id].from].push(id);
  const reached = new Set(space.roots);
  const parents = new Map<number, number>();
  for (const node of reached) {
    for (const id of outgoing[node]) {
      const next = space.edges[id].to;
      if (reached.has(next)) continue;
      reached.add(next);
      parents.set(next, id);
    }
  }
  const routes: Route[] = [];
  for (const id of entry.eligible) {
    const { from, to } = space.edges[id];
    if (
      !failed.has(to) ||
      !conditionMatches(entry.condition, fields(space.nodes[from].state))
    )
      continue;
    if (entry.witness?.edges.at(-1) === id) {
      routes.push(entry.witness);
      continue;
    }
    if (!reached.has(from)) continue;
    const edges = [id];
    let root = from;
    while (parents.has(root)) {
      const incoming = parents.get(root)!;
      edges.push(incoming);
      root = space.edges[incoming].from;
    }
    routes.push({ root, edges: edges.reverse() });
  }
  return routes;
}

export function validateCondition(
  space: Space,
  failed: Route,
  data: Pick<Provenance, "byEdge"> | undefined,
  validation: Validation | ValidationEntry,
) {
  const eligible =
    "eligible" in validation
      ? validation.eligible
      : eligibleEdges(space, failed, data, validation.edgeStart);
  const failures = new Set(space.check?.violations);
  let matched = 0,
    missed = 0,
    rejected = 0,
    violations = 0;
  let witness: Route | undefined;
  for (const id of eligible) {
    const { from, to } = space.edges[id];
    const accepts = conditionMatches(
      validation.condition,
      fields(space.nodes[from].state),
    );
    if (!failures.has(to)) {
      if (accepts) matched++;
      else missed++;
    } else if (!accepts) rejected++;
    else {
      violations++;
      if (!witness) {
        if ("eligible" in validation && validation.witness?.edges.at(-1) === id)
          witness = validation.witness;
        else {
          witness = shortest(space, from);
          witness.edges.push(id);
        }
      }
    }
  }
  return { matched, missed, rejected, violations, witness };
}
