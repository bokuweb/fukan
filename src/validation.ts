import { sameAction } from "./avoidance.ts";
import { canExpand } from "./frontier.ts";
import { conditionMatches, type Condition } from "./passing-condition.ts";
import type { Provenance } from "./provenance";
import { shortest, type Route } from "./routes.ts";
import type { Space } from "./space";
import { fields } from "./trace.ts";

export const maxValidations = 50;
export type Validation = { condition: Condition; edgeStart: number };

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
