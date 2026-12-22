import { passingCondition, termsOf } from "./passing-condition.ts";
import type { Provenance } from "./provenance";
import type { Route } from "./routes";
import type { Space } from "./space";
import {
  recordValidation,
  validationFrontier,
  validateCondition,
  type Validation,
  type ValidationEntry,
} from "./validation.ts";

export type RoundProgress = {
  round: number;
  expanded: number;
  terms: number;
  violations: number;
};
export type AutoSummary = {
  reason: "exhausted" | "limited" | "unresolved" | "untested" | "no-matches";
  steps: RoundProgress[];
};

export function autoValidate(
  space: Space,
  failed: Route,
  selected: Route,
  source: Pick<Provenance, "byEdge"> | undefined,
  initial: Validation,
  expand: (ids: number[]) => void,
  progress: (step: RoundProgress) => void,
) {
  const batches: number[][] = [];
  const rounds: ValidationEntry[] = [];
  const steps: RoundProgress[] = [];
  const finish = (reason: AutoSummary["reason"]) => ({
    batches,
    rounds,
    summary: { reason, steps },
  });
  let condition = initial.condition;
  let edgeStart = space.edges.length;
  const expanded = new Set<number>();
  for (;;) {
    const start = batches.length;
    for (let i = 0; i < 32; i++) {
      const id = validationFrontier(space);
      if (id === undefined) break;
      if (expanded.has(id))
        throw Error(
          "Exploration stopped advancing. The original map is unchanged.",
        );
      expanded.add(id);
      const batch = [id];
      expand(batch);
      batches.push(batch);
    }
    if (batches.length === start)
      throw Error("There are no new states to validate.");
    const entry = recordValidation(space, failed, selected, source, {
      condition,
      edgeStart,
    });
    rounds.push(entry);
    const { violations, matched } = validateCondition(
      space,
      failed,
      source,
      entry,
    );
    const step = {
      round: rounds.length,
      expanded: batches.length,
      terms: termsOf(condition).length,
      violations,
    };
    steps.push(step);
    progress(step);
    if (validationFrontier(space) === undefined) {
      const invalid = new Set(space.check?.violations);
      if (
        space.initialLimited ||
        space.nodes.some((node, id) => node.limit && !invalid.has(id))
      )
        return finish("limited");
      if (violations) return finish("untested");
      return finish(matched ? "exhausted" : "no-matches");
    }
    if (violations) {
      const next =
        passingCondition(
          space,
          failed,
          selected,
          source,
          "standard",
          condition,
        ) ??
        passingCondition(space, failed, selected, source, "wide", condition) ??
        passingCondition(space, failed, selected, source, "wide");
      if (!next) return finish("unresolved");
      condition = next;
      edgeStart = space.edges.length;
    }
  }
}
