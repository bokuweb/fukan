import { sameAction } from "./avoidance.ts";
import type { Provenance } from "./provenance";
import type { Route } from "./routes";
import type { Space } from "./space";
import { fields, record, show } from "./trace.ts";

export const maxConditionFields = 96;
export const maxConditionValues = 8;

export const maxConditionTerms = maxConditionFields;
const fullSearchTerms = 12;
type Mode = "standard" | "wide";

export type Term = { field: string; value: string; op?: "<=" | ">=" };
export type Group = { terms: (Term | Group)[]; join?: "OR" };
export type Condition = Group & {
  passing: number;
  failing: number;
};
type Scalar = string | bigint | undefined;

function scalar(value: unknown): Scalar {
  if (typeof value === "number" && Number.isInteger(value))
    return Number.isSafeInteger(value) ? BigInt(value) : undefined;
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

function termPredicate(term: Term) {
  const value = /^-?\d+$/.test(term.value) ? BigInt(term.value) : term.value;
  return predicate(value, term.op);
}

export function termMatches(term: Term, input: unknown) {
  return termPredicate(term)(scalar(input));
}

export function conditionMatches(
  expr: Term | Group,
  inputs: ReadonlyMap<string, unknown>,
): boolean {
  if ("field" in expr) return termMatches(expr, inputs.get(expr.field));
  const matches = (part: Term | Group) => conditionMatches(part, inputs);
  return expr.join ? expr.terms.some(matches) : expr.terms.every(matches);
}

export function termsOf(expr: Term | Group): Term[] {
  return "field" in expr ? [expr] : expr.terms.flatMap(termsOf);
}

function integers(values: Scalar[]) {
  return values
    .filter((v) => typeof v === "bigint")
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function fieldCandidates(
  field: string,
  passes: Scalar[],
  failures: Scalar[],
  grouped = false,
) {
  const counts = new Map<string | bigint, number>();
  for (const v of passes)
    if (v !== undefined) counts.set(v, (counts.get(v) ?? 0) + 1);
  const values = [...counts.keys()];
  const distinct = values.length;
  if (!grouped && distinct <= maxConditionValues) return { values, distinct };

  const bad = integers(failures);
  const ints = integers(values);
  const ranges = new Map<
    number,
    { low: bigint; high: bigint; count: number }
  >();
  let i = 0;
  for (const v of ints) {
    while (i < bad.length && bad[i] < v) i++;
    if (bad[i] === v) continue;
    const range = ranges.get(i) ?? { low: v, high: v, count: 0 };
    range.high = v;
    range.count += counts.get(v)!;
    ranges.set(i, range);
  }
  const ranked = [...ranges.values()].sort((a, b) => b.count - a.count);
  const selected = passes[0];
  function cover(): Condition | undefined {
    if (!grouped && (selected === undefined || failures.includes(selected)))
      return;
    if (ranked.length > maxConditionTerms) return;
    const terms: (Term | Group)[] = [];
    let passing = 0;
    let size = 0;
    for (const { low, high, count } of ranked) {
      if (low === high) terms.push({ field, value: String(low) });
      else {
        const lower: Term = { field, value: String(low), op: ">=" };
        const upper: Term = { field, value: String(high), op: "<=" };
        if (!bad.length || low < bad[0]) terms.push(upper);
        else if (high > bad[bad.length - 1]) terms.push(lower);
        else {
          terms.push({ terms: [lower, upper] });
          size++;
        }
      }
      if (++size > maxConditionTerms) return;
      passing += count;
    }
    const blocked = values.length > ints.length ? new Set(failures) : undefined;
    for (const value of values) {
      if (typeof value !== "string" || blocked?.has(value)) continue;
      if (++size > maxConditionTerms) return;
      terms.push({ field, value });
      passing += counts.get(value)!;
    }
    if (!terms.length) return;
    const group: Group =
      terms.length > 1
        ? { terms, join: "OR" }
        : "terms" in terms[0]
          ? terms[0]
          : { terms };
    return { ...group, passing, failing: failures.length };
  }
  const condition = cover();
  if (grouped) return { values, condition, distinct };

  let keep = new Set([values[0]]);
  if (ints.length) {
    keep.add(ints[0]);
    keep.add(ints[ints.length - 1]);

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

      for (const { low, high } of ranked) {
        const bounds = new Set([...keep, low, high]);
        if (bounds.size > maxConditionValues) continue;
        keep = bounds;
        if (keep.size === maxConditionValues)
          return { values: [...keep], condition, distinct };
      }
    }
  }
  for (const v of values.sort((a, b) => counts.get(b)! - counts.get(a)!)) {
    keep.add(v);
    if (keep.size === maxConditionValues) break;
  }
  return { values: [...keep], condition, distinct };
}

function* guardPositions(width: number, end: number): Generator<number[]> {
  if (!width) {
    yield [];
    return;
  }
  for (let i = width - 1; i < end; i++)
    for (const prefix of guardPositions(width - 1, i)) yield [...prefix, i];
}

const combinationWidth = 5;
const maxRankedGuards = 24;

function rankGuards(
  indices: number[],
  passing: Scalar[][],
  failing: Scalar[][],
  target: number,
) {
  const available = indices.filter((i) => i !== target);
  const ranked: number[] = [];
  if (available.length <= 1) return { keys: available, ranked };
  const sample = new Map<Scalar, Scalar[][]>();
  const sampleLimit = 256;
  const stride = Math.ceil(passing.length / sampleLimit);
  for (let i = 0; i < passing.length; i += stride) {
    const row = passing[i];
    const value = row[target];
    if (value === undefined) continue;
    const examples = sample.get(value);
    if (!examples) sample.set(value, [row]);
    else if (
      examples.length < 8 &&
      !examples.some((other) =>
        available.every((key) => row[key] === other[key]),
      )
    )
      examples.push(row);
  }
  function* pairs(): Generator<[Scalar[], Scalar[]]> {
    for (const bad of failing) {
      const examples = sample.get(bad[target]);
      if (!examples) continue;
      for (const good of examples) {
        if (
          !ranked.some(
            (key) => good[key] !== undefined && good[key] !== bad[key],
          )
        )
          yield [good, bad];
      }
    }
  }
  const remaining = pairs();
  let conflicts: [Scalar[], Scalar[]][] = [];
  while (ranked.length < maxRankedGuards) {
    while (conflicts.length < sampleLimit) {
      const pair = remaining.next();
      if (pair.done) break;
      conflicts.push(pair.value);
    }
    if (!conflicts.length) break;
    let best = -1;
    let most = 0;
    for (const key of available) {
      let count = 0;
      for (const [good, bad] of conflicts)
        if (good[key] !== undefined && good[key] !== bad[key]) count++;
      if (count > most) {
        most = count;
        best = key;
      }
    }
    if (best === -1) break;
    ranked.push(best);
    conflicts = conflicts.filter(
      ([good, bad]) => good[best] === undefined || good[best] === bad[best],
    );
  }
  return {
    keys: [...ranked, ...available.filter((key) => !ranked.includes(key))],
    ranked,
  };
}

function splitCover(
  names: string[],
  passing: Scalar[][],
  failing: Scalar[][],
  keys: number[],
  target: number,
): Condition | undefined {
  const selected = passing[0];
  if (
    failing.some(
      (row) =>
        row[target] === selected[target] &&
        keys.every((key) => row[key] === selected[key]),
    )
  )
    return;
  type Branch = {
    children: Map<string | bigint, Branch>;
    good: Scalar[];
    bad: Scalar[];
  };
  const branch = (): Branch => ({ children: new Map(), good: [], bad: [] });
  const root = branch();
  function bucket(row: Scalar[], create: boolean) {
    if (keys.some((key) => row[key] === undefined)) return;
    let node = root;
    for (const key of keys) {
      const value = row[key]!;
      let next = node.children.get(value);
      if (!next) {
        if (!create) return;
        next = branch();
        node.children.set(value, next);
      }
      node = next;
    }
    return node;
  }
  let groups = 0;
  for (const row of passing) {
    const leaf = bucket(row, true);
    if (!leaf) continue;
    if (!leaf.good.length && ++groups > maxConditionTerms) return;
    leaf.good.push(row[target]);
  }
  for (const row of failing) bucket(row, false)?.bad.push(row[target]);

  const required = bucket(selected, false);
  let covered = false;
  let count = 0;
  function alternatives(node: Branch, depth: number): Group {
    const terms: Group["terms"] = [];
    for (const [value, child] of node.children) {
      const guard = { field: names[keys[depth]], value: String(value) };
      let rest: Group;
      if (depth + 1 < keys.length) {
        const nested = alternatives(child, depth + 1);
        if (!nested.terms.length) continue;
        rest = nested;
      } else {
        const { good, bad } = child;
        if (!bad.length) {
          terms.push(guard);
          count += good.length;
          if (child === required) covered = true;
          continue;
        }
        const { condition } = fieldCandidates(names[target], good, bad, true);
        if (!condition) continue;
        rest = { terms: condition.terms, join: condition.join };
        count += condition.passing;
        if (child === required) covered = true;
      }
      terms.push({ terms: [guard, ...(rest.join ? [rest] : rest.terms)] });
    }
    if (terms.length === 1 && "terms" in terms[0]) return terms[0];
    return { terms, join: "OR" };
  }
  const result = alternatives(root, 0);
  if (!covered || termsOf(result).length > maxConditionTerms) return;
  return { ...result, passing: count, failing: failing.length };
}

export function passingCondition(
  space: Space,
  failed: Route,
  passed: Route,
  data?: Pick<Provenance, "byEdge">,
  mode: Mode = "standard",
  feedback?: Condition,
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
    if (
      mode === "standard" &&
      !feedback &&
      changed.length === maxConditionFields
    )
      break;
  }
  if (!changed.length) return;

  const seeds = new Set(feedback ? termsOf(feedback) : []);
  const names = [...changed, ...unchanged];
  if (feedback || (mode === "wide" && names.length > maxConditionFields)) {
    const counts = new Map<string, number>();
    let remaining: string[][] = [];
    const seen = new Set<number>();
    space.edges.forEach(({ from, to }, index) => {
      if (!violations.has(to) || seen.has(from) || !comparable(index)) return;
      seen.add(from);
      const values = fields(space.nodes[from].state);
      if (feedback && !conditionMatches(feedback, values)) return;
      const differences = names.filter(
        (field) => scalar(values.get(field)) !== scalar(proposed.get(field)),
      );
      remaining.push(differences);
      for (const field of differences)
        counts.set(field, (counts.get(field) ?? 0) + 1);
    });

    const priority = new Map(counts);
    const reserved = space.edges.length + 1;
    for (const { field } of seeds) priority.set(field, reserved);
    for (let i = 0; remaining.length && i < maxConditionTerms; i++) {
      let best: string | undefined;
      let most = 0;
      for (const [field, count] of counts) {
        if (count > most) {
          best = field;
          most = count;
        }
      }
      if (best === undefined) return;
      priority.set(best, reserved);
      seeds.add({ field: best, value: String(scalar(proposed.get(best))) });
      remaining = remaining.filter((differences) => {
        if (!differences.includes(best)) return true;
        for (const field of differences)
          counts.set(field, counts.get(field)! - 1);
        return false;
      });
    }
    names.sort((a, b) => (priority.get(b) ?? 0) - (priority.get(a) ?? 0));
  }
  names.splice(maxConditionFields);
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
  if (failing.some((row) => row.every((v, i) => v === passing[0][i]))) return;
  const split = Math.ceil(passing.length / 32);
  const words = split + Math.ceil(failing.length / 32);
  const leaves = new Map<number, Candidate>();
  let direct: Condition | undefined;
  const splits: { index: number; distinct: number }[] = [],
    targets: number[] = [];
  names.forEach((field, index) => {
    const passes = passing.map((row) => row[index]);
    const failures = failing.map((row) => row[index]);
    function add(term: Term, matches: (v: Scalar) => boolean) {
      const mask = new Uint32Array(words);
      function mark(values: Scalar[], offset: number) {
        let count = 0;
        for (let i = 0; i < values.length; i++)
          if (matches(values[i])) {
            mask[offset + (i >>> 5)] |= 1 << (i & 31);
            count++;
          }
        return count;
      }
      const good = mark(passes, 0),
        bad = mark(failures, split);
      const cost = Number(!!term.op);
      const key = maskKey(leaves, mask);
      if ((leaves.get(key)?.cost ?? Infinity) > cost)
        leaves.set(key, { expr: term, mask, cost, good, bad });
    }
    for (const term of seeds)
      if (term.field === field) add(term, termPredicate(term));
    const { values, condition, distinct } = fieldCandidates(
      field,
      passes,
      failures,
    );
    if (distinct > 1 && distinct <= maxConditionTerms / 2)
      splits.push({ index, distinct });
    if (distinct > maxConditionValues) targets.push(index);
    if (condition && (!direct || betterCondition(condition, direct)))
      direct = condition;
    for (const v of values) {
      const term = { field, value: String(v) };
      add(term, predicate(v));
      if (typeof v === "bigint") {
        add({ ...term, op: ">=" }, predicate(v, ">="));
        add({ ...term, op: "<=" }, predicate(v, "<="));
      }
    }
  });

  if (names.length === 1 && direct) return direct;
  const candidates = [...leaves.values()];
  const cutoff = mode === "wide" ? 0 : fullSearchTerms;
  if (failing.length > cutoff) {
    const required = requiredConjunction(
      candidates,
      passing.length,
      failing.length,
      cutoff,
    );
    if (required) return required;
  }
  const result = search(
    candidates,
    passing.length,
    failing.length,
    mode,
    seeds,
  );
  if (
    result?.passing !== passing.length &&
    direct?.passing !== passing.length
  ) {
    splits.sort((a, b) => a.distinct - b.distinct);
    const indices = splits.map((s) => s.index);
    const guards = targets.map((target) => ({
      target,
      ...rankGuards(indices, passing, failing, target),
    }));
    const count = Math.max(0, ...guards.map(({ keys }) => keys.length));
    for (let width = 1; width <= Math.min(combinationWidth, count); width++) {
      let budget = mode === "wide" ? 32 : 12;
      outer: for (const positions of guardPositions(width, count))
        for (const { target, keys } of guards) {
          if (positions[width - 1] >= keys.length) continue;
          const candidate = splitCover(
            names,
            passing,
            failing,
            positions.map((i) => keys[i]),
            target,
          );
          if (candidate && (!direct || betterCondition(candidate, direct)))
            direct = candidate;
          if (--budget === 0 || direct?.passing === passing.length) break outer;
        }
      if (direct?.passing === passing.length) break;
    }
    for (const { target, ranked } of guards) {
      if (direct?.passing === passing.length) break;
      if (ranked.length <= combinationWidth) continue;
      const groups =
        ranked.length > 12 ? [ranked.slice(0, 12), ranked] : [ranked];
      for (const keys of groups) {
        const candidate = splitCover(names, passing, failing, keys, target);
        if (candidate && (!direct || betterCondition(candidate, direct)))
          direct = candidate;
        if (direct?.passing === passing.length) break;
      }
    }
  }
  if (!result) return direct;
  if (direct && direct.passing > result.passing) return direct;
  const used = new Set(termsOf(result));
  if (used.size <= 2) return result;
  const reduced = search(
    candidates.filter(({ expr }) => !("terms" in expr) && used.has(expr)),
    passing.length,
    failing.length,
    mode,
  );
  return reduced && betterCondition(reduced, result) ? reduced : result;
}

export function betterCondition(a: Condition, b: Condition) {
  if (a.passing !== b.passing) return a.passing > b.passing;
  function score(group: Group): [number, number] {
    let size = 0,
      cost = 0;
    for (const part of group.terms) {
      if ("terms" in part) {
        const [nested, weight] = score(part);
        size += nested;
        cost += weight + 1;
      } else {
        size++;
        cost += Number(!!part.op);
      }
    }
    return [size, cost];
  }
  const [size, cost] = score(a);
  const [otherSize, otherCost] = score(b);
  return size !== otherSize ? size < otherSize : cost < otherCost;
}

type Candidate = {
  expr: Term | Group;
  mask: Uint32Array;
  cost: number;
  good: number;
  bad: number;
};

function requiredConjunction(
  leaves: Candidate[],
  passing: number,
  failing: number,
  cutoff: number,
): Condition | undefined {
  const selected = leaves.filter(({ mask }) => mask[0] & 1);
  if (selected.length <= cutoff) return;
  const split = Math.ceil(passing / 32);
  const excludes = (leaf: Candidate, i: number) =>
    !(leaf.mask[split + (i >>> 5)] & (1 << (i & 31)));
  const required = new Set<Candidate>();
  for (let i = 0; i < failing; i++) {
    let only: Candidate | undefined;
    for (const leaf of selected) {
      if (!excludes(leaf, i)) continue;
      if (only) {
        only = undefined;
        break;
      }
      only = leaf;
    }
    if (only) {
      if (only.good !== passing) return;
      required.add(only);
    }
  }
  if (required.size <= cutoff || required.size > maxConditionTerms) return;
  const terms = [...required];
  for (let i = 0; i < failing; i++)
    if (!terms.some((leaf) => excludes(leaf, i))) return;
  return { terms: terms.map((leaf) => leaf.expr), passing, failing };
}

function maskKey(items: Map<number, Candidate>, mask: Uint32Array) {
  let key = 0;
  for (let i = 0; i < mask.length; i++)
    key = Math.imul(key ^ mask[i], 16777619);
  for (; ; key++) {
    const existing = items.get(key);
    if (!existing || existing.mask.every((word, i) => word === mask[i]))
      return key;
  }
}

function countBits(n: number) {
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function combine(a: Term | Group, b: Term | Group, join?: "OR"): Group {
  const parts = (expr: Term | Group) =>
    "terms" in expr && expr.join === join ? expr.terms : [expr];
  const terms = [...parts(a), ...parts(b)];
  return join ? { terms, join } : { terms };
}

function search(
  leaves: Candidate[],
  passing: number,
  failing: number,
  mode: Mode,
  preferred?: Set<Term>,
) {
  const leafLimit = mode === "wide" ? 96 : 48;
  const groupLimit = Math.min(
    mode === "wide" ? 384 : 160,
    Math.max(mode === "wide" ? 160 : 64, leaves.length * 8),
  );
  const split = Math.ceil(passing / 32);
  const mask = new Uint32Array(split + Math.ceil(failing / 32));
  let best: Condition | undefined;
  let bestSize = Infinity;
  let bestCost = Infinity;

  function improves(count: number, size: number, cost: number) {
    return (
      !best ||
      count > best.passing ||
      (count === best.passing &&
        (size < bestSize || (size === bestSize && cost < bestCost)))
    );
  }
  function accept(
    expr: Term | Group,
    count: number,
    size: number,
    cost: number,
  ) {
    const group = "terms" in expr ? expr : { terms: [expr] };
    best = { ...group, passing: count, failing };
    bestSize = size;
    bestCost = cost;
  }

  for (const leaf of leaves)
    if (!leaf.bad && leaf.mask[0] & 1 && improves(leaf.good, 1, leaf.cost))
      accept(leaf.expr, leaf.good, 1, leaf.cost);
  if (best?.passing === passing) return best;

  function rank(items: Candidate[], limit: number) {
    const raw = (x: Candidate) => x.bad - x.good;
    const balanced = (x: Candidate) => x.bad * passing - x.good * failing;
    const by = (score: typeof raw) => (a: Candidate, b: Candidate) =>
      score(a) - score(b) || a.cost - b.cost;
    const selected = new Set(items.sort(by(raw)).slice(0, limit / 2));
    items.sort(by(balanced));
    if (items.length > limit) {
      const addPasses = passing <= failing;
      const start = addPasses ? 0 : split;
      const end = addPasses ? split : mask.length;
      const covered = new Uint32Array(end - start);
      if (!addPasses && failing % 32)
        covered[covered.length - 1] = ~0 << (failing % 32);
      for (const item of items) {
        let adds = false;
        for (let i = start; i < end; i++) {
          const bits = addPasses ? item.mask[i] : ~item.mask[i];
          if (bits & ~covered[i - start]) adds = true;
          covered[i - start] |= bits;
        }
        if (adds) selected.add(item);
        if (selected.size >= limit * 0.75) break;
      }
    }
    for (const item of items) {
      selected.add(item);
      if (selected.size >= limit) break;
    }
    return [...selected];
  }
  const seeds = new Set<Candidate>();
  if (preferred?.size)
    for (const leaf of leaves)
      if ("field" in leaf.expr && preferred.has(leaf.expr)) seeds.add(leaf);
  for (const leaf of rank([...leaves], leafLimit)) {
    seeds.add(leaf);
    if (seeds.size >= leafLimit) break;
  }
  const levels: Candidate[][] = [[], [...seeds]];
  let mistakes = Infinity;
  let lastImprovement = 1;
  for (let size = 2; size <= maxConditionTerms; size++) {
    const next = new Map<number, Candidate>();
    let rawLimit = -Infinity,
      balancedLimit = -Infinity;
    function merge(
      a: Candidate,
      b: Candidate,
      join: "OR" | undefined,
      retain: boolean,
    ) {
      const x = a.mask,
        y = b.mask;
      const selected = (join ? x[0] | y[0] : x[0] & y[0]) & 1;
      if (!retain) {
        if (!selected) return;
        const bound = join ? a.good + b.good : Math.min(a.good, b.good);
        if (!improves(bound, size, 0)) return;
        if (join ? a.bad || b.bad : a.bad + b.bad > failing) return;
      }
      let bad = 0;
      for (let i = split; i < mask.length; i++) {
        const word = join ? x[i] | y[i] : x[i] & y[i];
        if (!retain && word) return;
        mask[i] = word;
        bad += countBits(word);
      }
      let good = 0;
      for (let i = 0; i < split; i++) {
        const word = join ? x[i] | y[i] : x[i] & y[i];
        mask[i] = word;
        good += countBits(word);
      }
      if (
        !good ||
        (good === a.good && bad === a.bad) ||
        (good === b.good && bad === b.bad)
      )
        return;
      const cost =
        a.cost +
        b.cost +
        Number("terms" in a.expr && a.expr.join !== join) +
        Number("terms" in b.expr && b.expr.join !== join);
      const win = selected && !bad && improves(good, size, cost);
      if (
        good - bad < rawLimit &&
        good * failing - bad * passing < balancedLimit
      )
        retain = false;
      if (!retain && !win) return;
      const key = retain ? maskKey(next, mask) : 0;
      if (retain && (next.get(key)?.cost ?? Infinity) <= cost) return;
      const expr = combine(a.expr, b.expr, join);
      if (win) accept(expr, good, size, cost);
      if (retain) {
        next.set(key, { mask: mask.slice(), good, bad, cost, expr });
        if (next.size >= groupLimit * 4) {
          const top = rank([...next.values()], groupLimit);
          rawLimit = Math.min(...top.map((item) => item.good - item.bad));
          balancedLimit = Math.min(
            ...top.map((item) => item.good * failing - item.bad * passing),
          );
          next.clear();
          for (const item of top) next.set(maskKey(next, item.mask), item);
        }
      }
    }
    const maxLeft = size <= fullSearchTerms ? size / 2 : 2;
    for (let left = 1; left <= maxLeft; left++) {
      const xs = size === 2 ? leaves : levels[left];
      const ys = size === 2 ? leaves : levels[size - left];
      for (let i = 0; i < xs.length; i++) {
        const a = xs[i];
        const keep = size < maxConditionTerms && (size !== 2 || seeds.has(a));
        for (let j = xs === ys ? i + 1 : 0; j < ys.length; j++) {
          const b = ys[j];
          const retain =
            keep && best?.passing !== passing && (size !== 2 || seeds.has(b));
          if (retain || a.mask[0] & b.mask[0] & 1)
            merge(a, b, undefined, retain);
          if (retain || (!a.bad && !b.bad)) merge(a, b, "OR", retain);
        }
      }
    }
    if (best?.passing === passing) break;
    if (size >= fullSearchTerms) levels[size - 2] = [];
    if (bestSize === size) lastImprovement = size;
    levels[size] = rank(
      [...next.values()],
      size <= fullSearchTerms ? groupLimit : leafLimit,
    );
    for (const item of levels[size]) {
      if (!(item.mask[0] & 1)) continue;
      const errors = passing - item.good + item.bad;
      if (errors < mistakes) {
        mistakes = errors;
        lastImprovement = size;
      }
    }
    if (size >= fullSearchTerms && size - lastImprovement >= 2) break;
  }
  return best;
}
