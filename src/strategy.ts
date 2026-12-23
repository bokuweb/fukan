import type { Validation } from "./validation";
import { canExpand, maxStates } from "./frontier.ts";
import type { Route } from "./routes";
import type { Space } from "./space";
import { fields, record, show } from "./trace.ts";

export type FieldGoal = {
  kind: "field";
  field: string;
  op: "=" | "!=" | "<" | ">" | "<=" | ">=";
  value: string;
};

export type Condition = FieldGoal | { kind: "violation" };

export type Goal = Condition | { kind: "all" | "any"; conditions: Goal[] };
export type Outcome = boolean | { met: boolean; children: Outcome[] };

export function met(outcome: Outcome) {
  return typeof outcome === "boolean" ? outcome : outcome.met;
}

export type Strategy = {
  order: "breadth" | "depth";
  budget: number;
  goal: Goal;
};

export type Continuation =
  | { expand: number[] }
  | { strategy: Strategy; expanded?: number }
  | { avoid: Route; future?: Route; validation?: Validation };

export type SearchResult = {
  batches: number[][];
  match?: number;
  satisfied?: Outcome[];
  reason: "match" | "budget" | "exhausted" | "limited";
};

function matchesField(actual: unknown, { op, value }: FieldGoal) {
  if (actual === undefined) return false;
  const integer = record(actual)
    ? actual["#bigint"]
    : typeof actual === "number"
      ? actual
      : undefined;
  if (
    (typeof integer !== "string" && typeof integer !== "number") ||
    !/^-?\d+$/.test(value)
  ) {
    const same = actual === value || show(actual) === value;
    return op === "=" ? same : op === "!=" && !same;
  }
  const a = BigInt(integer),
    b = BigInt(value);
  switch (op) {
    case "=":
      return a === b;
    case "!=":
      return a !== b;
    case "<":
      return a < b;
    case ">":
      return a > b;
    case "<=":
      return a <= b;
    case ">=":
      return a >= b;
  }
}

export function goalEvaluator(goal: Goal, checkedInvariant: boolean) {
  function validate(condition: Goal) {
    if ("conditions" in condition) {
      if (!condition.conditions.length)
        throw Error("Choose at least one condition.");
      condition.conditions.forEach(validate);
      return;
    }
    if (condition.kind === "violation" && !checkedInvariant)
      throw Error("Explore with an invariant before looking for a violation.");
    if (
      condition.kind === "field" &&
      condition.op !== "=" &&
      condition.op !== "!=" &&
      !/^-?\d+$/.test(condition.value)
    )
      throw Error("Use an integer for this comparison.");
  }
  validate(goal);
  return (state: Space["nodes"][number]["state"], violation: boolean) => {
    const values = goal.kind === "violation" ? undefined : fields(state);
    function visit(condition: Goal): Outcome {
      if ("conditions" in condition) {
        const children = condition.conditions.map(visit);
        return {
          met:
            condition.kind === "any" ? children.some(met) : children.every(met),
          children,
        };
      }
      return condition.kind === "violation"
        ? violation
        : matchesField(values?.get(condition.field), condition);
    }
    return visit(goal);
  };
}

export function search(
  space: Space,
  strategy: Strategy,
  expand: (ids: number[]) => boolean | void,
): SearchResult {
  const steps = searchSteps(space, strategy, expand);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

export function* searchSteps(
  space: Space,
  { order, goal, budget }: Strategy,
  expand: (ids: number[]) => boolean | void,
): Generator<number[][], SearchResult> {
  if (!Number.isInteger(budget) || budget < 1 || budget > maxStates)
    throw Error(`Choose a budget between 1 and ${maxStates} states.`);
  const evaluate = goalEvaluator(goal, !!space.check);
  const failures = new Set<number>();
  let indexed = 0;
  const batches: number[][] = [];
  const { nodes } = space;
  type Queue = { ids: number[]; head: number };
  const frontier: Queue[] = [];
  const pending = (q: Queue | undefined) => q && q.head < q.ids.length;
  let queued = 0;
  let checked = 0;
  for (;;) {
    if (space.check) {
      const { violations } = space.check;
      while (indexed < violations.length) failures.add(violations[indexed++]);
    }
    let match: number | undefined;
    let satisfied: Outcome[] | undefined;
    for (; checked < nodes.length; checked++) {
      const outcome = evaluate(nodes[checked].state, failures.has(checked));
      if (
        met(outcome) &&
        (match === undefined || nodes[checked].depth < nodes[match].depth)
      ) {
        match = checked;
        if (typeof outcome !== "boolean") satisfied = outcome.children;
      }
    }
    if (match !== undefined)
      return {
        batches,
        match,
        reason: "match",
        ...(satisfied && { satisfied }),
      };

    for (; queued < nodes.length; queued++) {
      if (canExpand(space, queued))
        (frontier[nodes[queued].depth] ??= { ids: [], head: 0 }).ids.push(
          queued,
        );
    }
    const queue =
      order === "breadth" ? frontier.find(pending) : frontier.findLast(pending);
    const next = queue?.ids[queue.head++];
    if (next === undefined || !canExpand(space, next)) {
      const incomplete =
        space.initialLimited || nodes.some((node) => node.limit);
      return { batches, reason: incomplete ? "limited" : "exhausted" };
    }
    if (batches.length === budget) return { batches, reason: "budget" };
    if (batches.length && batches.length % 16 === 0) yield batches;
    const batch = [next];
    const depthsChanged = expand(batch);
    if (depthsChanged) {
      frontier.length = 0;
      queued = 0;
    }
    batches.push(batch);
  }
}
