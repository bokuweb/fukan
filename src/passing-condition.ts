import { sameAction } from "./avoidance.ts";
import type { Provenance } from "./provenance";
import type { Route } from "./routes";
import type { Space } from "./space";
import { fields, record, show } from "./trace.ts";

export const maxConditionFields = 32;
export const maxConditionValues = 8;

export const maxConditionTerms = 4;
const leafLimit = 24;
const groupLimit = 128;

export type Term = { field: string; value: string; op?: "<=" | ">=" };
export type Group = { terms: (Term | Group)[]; join?: "OR" };
type Condition = Group & {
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
  const leaves = new Map<bigint, Candidate>();
  names.forEach((field, index) => {
    const passes = passing.map((row) => row[index]);
    const failures = failing.map((row) => row[index]);
    const values = [...passes, ...failures];
    function add(term: Term, matches: (v: Scalar) => boolean) {
      const mask = truthMask(values, matches);
      const cost = Number(!!term.op);
      if ((leaves.get(mask)?.cost ?? Infinity) > cost)
        leaves.set(mask, { expr: term, mask, cost });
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

  return search([...leaves.values()], passing.length, failing.length);
}

type Candidate = { expr: Term | Group; mask: bigint; cost: number };

function truthMask(values: Scalar[], matches: (v: Scalar) => boolean) {
  const words: string[] = [];
  for (let i = 0; i < values.length; i += 32) {
    let word = 0;
    for (let j = i; j < Math.min(i + 32, values.length); j++)
      if (matches(values[j])) word |= 1 << (j - i);
    words.push((word >>> 0).toString(16).padStart(8, "0"));
  }
  return BigInt("0x" + words.reverse().join(""));
}

function countBits(mask: bigint) {
  const bits = mask.toString(2);
  let count = 0;
  for (let i = 0; i < bits.length; i++) if (bits[i] === "1") count++;
  return count;
}

function combine(a: Term | Group, b: Term | Group, join?: "OR"): Group {
  const parts = (expr: Term | Group) =>
    "terms" in expr && expr.join === join ? expr.terms : [expr];
  const terms = [...parts(a), ...parts(b)];
  return join ? { terms, join } : { terms };
}

function search(leaves: Candidate[], passing: number, failing: number) {
  const goal = (1n << BigInt(passing)) - 1n;
  let best: Condition | undefined;
  let bestSize = Infinity;
  let bestCost = Infinity;

  function consider({ mask, expr, cost }: Candidate, size: number) {
    if (!(mask & 1n) || mask > goal) return;
    const count = countBits(mask);
    if (
      best &&
      (count < best.passing ||
        (count === best.passing && (size > bestSize || cost >= bestCost)))
    )
      return;
    const group = "terms" in expr ? expr : { terms: [expr] };
    best = { ...group, passing: count, failing };
    bestSize = size;
    bestCost = cost;
  }

  for (const leaf of leaves) consider(leaf, 1);
  if (best?.passing === passing) return best;

  function rank(items: Candidate[], limit: number) {
    return items
      .map((item) => ({ item, errors: countBits(item.mask ^ goal) }))
      .sort((a, b) => a.errors - b.errors || a.item.cost - b.item.cost)
      .slice(0, limit)
      .map(({ item }) => item);
  }
  function merge(
    a: Candidate,
    b: Candidate,
    size: number,
    join?: "OR",
    next?: Map<bigint, Candidate>,
  ) {
    const mask = join ? a.mask | b.mask : a.mask & b.mask;
    if (mask === a.mask || mask === b.mask || !(mask & goal)) return;
    if (!next && (!(mask & 1n) || mask > goal)) return;
    const cost =
      a.cost +
      b.cost +
      Number("terms" in a.expr && a.expr.join !== join) +
      Number("terms" in b.expr && b.expr.join !== join);
    if ((next?.get(mask)?.cost ?? Infinity) <= cost) return;
    const candidate = { mask, cost, expr: combine(a.expr, b.expr, join) };
    next?.set(mask, candidate);
    consider(candidate, size);
  }

  const shortlist = rank(leaves, leafLimit);
  const seeds = new Set(shortlist);
  const pairs = new Map<bigint, Candidate>();
  for (let i = 0; i < leaves.length; i++) {
    const a = leaves[i];
    for (let j = i + 1; j < leaves.length; j++) {
      const b = leaves[j];
      const next = seeds.has(a) && seeds.has(b) ? pairs : undefined;
      if (next || a.mask & b.mask & 1n) merge(a, b, 2, undefined, next);
      if (next || (a.mask <= goal && b.mask <= goal))
        merge(a, b, 2, "OR", next);
    }
  }
  if (best?.passing === passing) return best;

  const levels: Candidate[][] = [
    [],
    shortlist,
    rank([...pairs.values()], groupLimit),
  ];
  for (let size = 3; size <= maxConditionTerms; size++) {
    const next =
      size < maxConditionTerms ? new Map<bigint, Candidate>() : undefined;
    for (let left = 1; left <= size / 2; left++) {
      const xs = levels[left];
      const ys = levels[size - left];
      for (let i = 0; i < xs.length; i++) {
        for (let j = xs === ys ? i + 1 : 0; j < ys.length; j++) {
          merge(xs[i], ys[j], size, undefined, next);
          merge(xs[i], ys[j], size, "OR", next);
        }
      }
    }
    if (best?.passing === passing || !next) break;
    levels[size] = rank([...next.values()], groupLimit);
  }
  return best;
}
