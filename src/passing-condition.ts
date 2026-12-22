import { sameAction } from "./avoidance.ts";
import type { Provenance } from "./provenance";
import type { Route } from "./routes";
import type { Space } from "./space";
import { fields, record, show } from "./trace.ts";

export const maxConditionFields = 32;
export const maxConditionValues = 8;

type Term = { field: string; value: string; op?: "<=" | ">=" };
type Condition = {
  terms: Term[];
  join?: "OR";
  passing: number;
  failing: number;
};
type Scalar = string | bigint | undefined;

function scalar(value: unknown): Scalar {
  if (typeof value === "number" && Number.isSafeInteger(value))
    return BigInt(value);
  if (
    record(value) &&
    typeof value["#bigint"] === "string" &&
    /^-?\d+$/.test(value["#bigint"])
  )
    return BigInt(value["#bigint"]);
  if (
    typeof value === "boolean" ||
    typeof value === "number" ||
    typeof value === "string"
  )
    return show(value);
}

function predicate(v: string | bigint, op?: Term["op"]) {
  if (typeof v === "bigint" && op === ">=")
    return (x: Scalar) => typeof x === "bigint" && x >= v;
  if (typeof v === "bigint" && op === "<=")
    return (x: Scalar) => typeof x === "bigint" && x <= v;
  return (x: Scalar) => x === v;
}

export function termMatches(term: Term, input: unknown) {
  const value = /^-?\d+$/.test(term.value) ? BigInt(term.value) : term.value;
  return predicate(value, term.op)(scalar(input));
}

function integers(values: Scalar[]) {
  return values
    .filter((v) => typeof v === "bigint")
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function thresholds(passes: Scalar[], failures: Scalar[]) {
  const counts = new Map<string | bigint, number>();
  for (const v of passes)
    if (v !== undefined) counts.set(v, (counts.get(v) ?? 0) + 1);
  const values = [...counts.keys()];
  if (values.length <= maxConditionValues) return values;

  const keep = new Set([values[0]]);
  const ints = integers(values);
  if (ints.length) {
    keep.add(ints[0]);
    keep.add(ints[ints.length - 1]);
    const bad = integers(failures);
    const selected = passes[0];
    const below = (limit: bigint) => ints.findLast((v) => v < limit);
    const above = (limit: bigint) => ints.find((v) => v > limit);
    if (bad.length) {
      const left = below(bad[0]);
      const right = above(bad[bad.length - 1]);
      if (left !== undefined) keep.add(left);
      if (right !== undefined) keep.add(right);
      if (typeof selected === "bigint") {
        const lower = bad.findLast((v) => v < selected);
        const upper = bad.find((v) => v > selected);
        if (lower !== undefined) keep.add(above(lower) ?? selected);
        if (upper !== undefined) keep.add(below(upper) ?? selected);
      }
    }
  }
  for (const v of values.sort((a, b) => counts.get(b)! - counts.get(a)!)) {
    keep.add(v);
    if (keep.size === maxConditionValues) break;
  }
  return [...keep];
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
  const changed: string[] = [];
  const unchanged: string[] = [];
  for (const field of [...proposed.keys()].sort()) {
    const value = scalar(proposed.get(field));
    const previous = scalar(before.get(field));
    if (value !== undefined && previous !== undefined)
      (value === previous ? unchanged : changed).push(field);
    if (changed.length === maxConditionFields) break;
  }
  if (!changed.length) return;

  const names = [...changed, ...unchanged].slice(0, maxConditionFields);
  const rows = new Map<number, Scalar[]>();
  const passing: Scalar[][] = [];
  const failing: Scalar[][] = [];
  space.edges.forEach(({ from, to }, index) => {
    if (!comparable(index)) return;
    let row = rows.get(from);
    if (!row) {
      const values = fields(space.nodes[from].state);
      row = names.map((field) => scalar(values.get(field)));
      rows.set(from, row);
    }
    (violations.has(to) ? failing : passing).push(row);
  });

  const selected = passing.indexOf(rows.get(alternative.from)!);
  [passing[0], passing[selected]] = [passing[selected], passing[0]];
  type Candidate = {
    term: Term;
    pass: Uint8Array;
    fail: Uint8Array;
    count: number;
    safe: boolean;
  };
  const candidates: Candidate[] = [];
  names.forEach((field, index) => {
    const passes = passing.map((row) => row[index]);
    const failures = failing.map((row) => row[index]);
    function add(term: Term, matches: (v: Scalar) => boolean) {
      const pass = Uint8Array.from(passes, (v) => Number(matches(v)));
      const fail = Uint8Array.from(failures, (v) => Number(matches(v)));
      const safe = !fail.includes(1);
      if (!safe && !pass[0]) return;
      candidates.push({
        term,
        pass,
        fail,
        safe,
        count: pass.reduce((n, b) => n + b, 0),
      });
    }
    for (const v of thresholds(passes, failures)) {
      const term = { field, value: String(v) };
      add(term, predicate(v));
      if (typeof v === "bigint") {
        add({ ...term, op: ">=" }, predicate(v, ">="));
        add({ ...term, op: "<=" }, predicate(v, "<="));
      }
    }
  });

  let best: Condition | undefined;
  let bestBounds = Infinity;
  function consider(count: number, a: Candidate, b?: Candidate, join?: "OR") {
    const terms = b ? [a.term, b.term] : [a.term];
    const bounds = terms.filter((term) => term.op).length;
    if (
      best &&
      (count < best.passing ||
        (count === best.passing &&
          (terms.length > best.terms.length || bounds >= bestBounds)))
    )
      return;
    best = { terms, passing: count, failing: failing.length };
    if (join) best.join = join;
    bestBounds = bounds;
  }
  for (const a of candidates) if (a.safe && a.pass[0]) consider(a.count, a);
  if (best?.passing === passing.length) return best;
  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    for (let j = i + 1; j < candidates.length; j++) {
      const b = candidates[j];
      if (a.safe && b.safe) {
        if (
          !(a.pass[0] || b.pass[0]) ||
          a.count + b.count < (best?.passing ?? 0)
        )
          continue;
        let count = 0;
        for (let k = 0; k < passing.length; k++) count += a.pass[k] | b.pass[k];
        if (count > Math.max(a.count, b.count)) consider(count, a, b, "OR");
      } else {
        if (
          a.safe ||
          b.safe ||
          Math.min(a.count, b.count) < (best?.passing ?? 0)
        )
          continue;
        if (a.fail.some((bit, k) => Boolean(bit && b.fail[k]))) continue;
        let count = 0;
        for (let k = 0; k < passing.length; k++) count += a.pass[k] & b.pass[k];
        consider(count, a, b);
      }
    }
  }
  return best;
}
