import { sameAction } from "./avoidance.ts";
import type { Provenance } from "./provenance";
import type { Route } from "./routes";
import type { Space } from "./space";
import { fields, record, show } from "./trace.ts";

export const maxConditionFields = 32;

type Term = { field: string; value: string };
type Condition = { terms: Term[]; passing: number; failing: number };

function scalar(value: unknown) {
  return typeof value === "boolean" ||
    typeof value === "number" ||
    typeof value === "string" ||
    (record(value) && typeof value["#bigint"] === "string")
    ? show(value)
    : undefined;
}

export function passingCondition(
  space: Space,
  failed: Route,
  passed: Route,
  data?: Provenance,
): Condition | undefined {
  const i = failed.edges.at(-1);
  const j = passed.edges.at(-1);
  if (i === undefined || j === undefined) return;
  const target = space.edges[i];
  const alternative = space.edges[j];
  const violations = new Set(space.check?.violations);
  const comparable = (index: number) => {
    return (
      !violations.has(space.edges[index].from) &&
      sameAction(space, data, i, index)
    );
  };
  if (
    !comparable(i) ||
    !comparable(j) ||
    !violations.has(target.to) ||
    violations.has(alternative.to)
  )
    return;

  const before = fields(space.nodes[target.from].state);
  const proposed = fields(space.nodes[alternative.from].state);
  const terms: Term[] = [];
  for (const field of [...proposed.keys()].sort()) {
    const value = scalar(proposed.get(field));
    const previous = scalar(before.get(field));
    if (value !== undefined && previous !== undefined && value !== previous)
      terms.push({ field, value });
    if (terms.length === maxConditionFields) break;
  }
  if (!terms.length) return;

  const passing: number[] = [];
  const failing: number[] = [];
  const masks = new Map<number, number>();
  space.edges.forEach(({ from, to }, index) => {
    if (!comparable(index)) return;
    let mask = masks.get(from);
    if (mask === undefined) {
      const values = fields(space.nodes[from].state);
      mask = terms.reduce(
        (bits, { field, value }, k) =>
          scalar(values.get(field)) === value ? bits | (1 << k) : bits,
        0,
      );
      masks.set(from, mask);
    }
    (violations.has(to) ? failing : passing).push(mask);
  });

  let best: Condition | undefined;
  function consider(mask: number, selected: Term[]) {
    if (failing.some((bits) => (bits & mask) === mask)) return;
    const count = passing.filter((bits) => (bits & mask) === mask).length;
    if (!best || count > best.passing)
      best = { terms: selected, passing: count, failing: failing.length };
  }
  terms.forEach((term, k) => consider(1 << k, [term]));
  if (best) return best;
  for (let a = 0; a < terms.length; a++)
    for (let b = a + 1; b < terms.length; b++)
      consider((1 << a) | (1 << b), [terms[a], terms[b]]);
  return best;
}
