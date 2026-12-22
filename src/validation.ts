import { sameAction } from "./avoidance.ts";
import { canExpand } from "./frontier.ts";
import {
  termMatches,
  type Condition,
  type Group,
  type Term,
} from "./passing-condition.ts";
import type { Provenance } from "./provenance";
import { shortest, type Route } from "./routes.ts";
import type { Space } from "./space";
import { fields } from "./trace.ts";

export type Validation = { condition: Condition; edgeStart: number };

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
  { condition, edgeStart }: Validation,
) {
  const target = failed.edges.at(-1)!;
  const failures = new Set(space.check?.violations);
  let matched = 0,
    missed = 0,
    rejected = 0,
    violations = 0;
  let witness: Route | undefined;
  for (let id = edgeStart; id < space.edges.length; id++) {
    const { from, to } = space.edges[id];
    if (failures.has(from) || !sameAction(space, data, target, id)) continue;
    const inputs = fields(space.nodes[from].state);
    function matches(expr: Term | Group): boolean {
      if (!("terms" in expr)) return termMatches(expr, inputs.get(expr.field));
      return expr.join ? expr.terms.some(matches) : expr.terms.every(matches);
    }
    const accepts = matches(condition);
    if (!failures.has(to)) {
      if (accepts) matched++;
      else missed++;
    } else if (!accepts) rejected++;
    else {
      violations++;
      if (!witness) {
        witness = shortest(space, from);
        witness.edges.push(id);
      }
    }
  }
  return { matched, missed, rejected, violations, witness };
}
