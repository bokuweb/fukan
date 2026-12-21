import { canExpand } from "./frontier.ts";
import type { Space } from "./space";
import { fields, record, show } from "./trace.ts";

export type FieldGoal = {
  kind: "field";
  field: string;
  op: "=" | "!=" | "<" | ">" | "<=" | ">=";
  value: string;
};

export type Condition = FieldGoal | { kind: "violation" };

export type Strategy = {
  order: "breadth" | "depth";
  budget: number;
  goal: Condition | { kind: "all" | "any"; conditions: Condition[] };
};

export type Continuation = { expand: number[] } | { strategy: Strategy };

export type SearchResult = {
  batches: number[][];
  match?: number;
  satisfied?: boolean[];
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

export function search(
  space: Space,
  { order, goal, budget }: Strategy,
  expand: (ids: number[]) => void,
): SearchResult {
  if (!Number.isInteger(budget) || budget < 1 || budget > 128)
    throw Error("Choose a budget between 1 and 128 states.");
  const conditions = "conditions" in goal ? goal.conditions : [goal];
  if (!conditions.length) throw Error("Choose at least one condition.");
  for (const condition of conditions) {
    if (condition.kind === "violation" && !space.check)
      throw Error("Explore with an invariant before looking for a violation.");
    if (
      condition.kind === "field" &&
      condition.op !== "=" &&
      condition.op !== "!=" &&
      !/^-?\d+$/.test(condition.value)
    )
      throw Error("Use an integer for this comparison.");
  }
  function evaluate(id: number) {
    const values =
      goal.kind === "violation" ? undefined : fields(space.nodes[id].state);
    return conditions.map((condition) =>
      condition.kind === "violation"
        ? space.check!.violations.includes(id)
        : matchesField(values?.get(condition.field), condition),
    );
  }

  const batches: number[][] = [];
  const { nodes } = space;
  let checked = 0;
  for (;;) {
    let match: number | undefined;
    for (; checked < nodes.length; checked++) {
      const node = nodes[checked];
      const results = evaluate(checked);
      const found =
        goal.kind === "any" ? results.some(Boolean) : results.every(Boolean);
      if (found && (match === undefined || node.depth < nodes[match].depth))
        match = checked;
    }
    if (match !== undefined)
      return {
        batches,
        match,
        reason: "match",
        ...("conditions" in goal && { satisfied: evaluate(match) }),
      };

    let next: number | undefined;
    for (let id = 0; id < nodes.length; id++) {
      if (!canExpand(space, id)) continue;
      if (
        next === undefined ||
        (order === "breadth"
          ? nodes[id].depth < nodes[next].depth
          : nodes[id].depth > nodes[next].depth)
      )
        next = id;
    }
    if (next === undefined) {
      const incomplete =
        space.initialLimited || nodes.some((node) => node.limit);
      return { batches, reason: incomplete ? "limited" : "exhausted" };
    }
    if (batches.length === budget) return { batches, reason: "budget" };
    const batch = [next];
    expand(batch);
    batches.push(batch);
  }
}
