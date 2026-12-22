import type { QuintEx } from "@informalsystems/quint/dist/src/ir/quintIr";
import { toItf } from "@informalsystems/quint/dist/src/itf";
import type { LookupTable } from "@informalsystems/quint/dist/src/names/base";
import type { QuintError } from "@informalsystems/quint/dist/src/quintError";
import type { Evaluator } from "@informalsystems/quint/dist/src/runtime/impl/evaluator";
import {
  rv,
  type RuntimeValue,
} from "@informalsystems/quint/dist/src/runtime/impl/runtimeValue";
import type { SourceMap } from "@informalsystems/quint/dist/src/parsing/quintParserFrontend";
import { evidence, type Assignment } from "./provenance";
import type { Space } from "./space";
import { action, show } from "./trace";
import { canExpand, maxStates } from "./frontier";

export const maxChoices = 128;
export const maxEvaluations = 8192;

// Split outer any blocks before Quint shuffles their operands.
export function alternatives(expr: QuintEx): QuintEx[] {
  return expr.kind === "app" && expr.opcode === "actionAny"
    ? expr.args.flatMap(alternatives)
    : [expr];
}

export type Model = {
  source: string;
  sourceMap: SourceMap;
  evaluator: Evaluator;
  init: QuintEx;
  invariant?: { name: string; expr: QuintEx };
  step: QuintEx;
  vars: string[];
  table: LookupTable;
  maxSteps: number;
  check: (errors: QuintError[]) => void;
};

export function evaluateChoice(
  evaluator: Evaluator,
  source: RuntimeValue,
  expr: QuintEx,
  picks: bigint[],
  check: Model["check"],
) {
  evaluator.trace.reset();
  // fromRecord resets both current and next registers and invalidates cached vals.
  evaluator.ctx.varStorage.fromRecord(source);

  let cursor = 0;
  let lastIncrementableDraw = -1;
  evaluator.ctx.rand = (bound) => {
    const i = cursor++;
    const pick = (picks[i] ??= 0n);
    if (pick + 1n < bound) lastIncrementableDraw = i;
    return pick;
  };
  const result = evaluator.evaluate(expr);
  if (result.isLeft()) check([result.value]);
  else if (result.value.kind !== "bool")
    throw Error("Expected a Boolean action.");
  else if (result.value.value) evaluator.shift();
  if (lastIncrementableDraw >= 0) {
    picks.length = lastIncrementableDraw + 1;
    picks[lastIncrementableDraw]++;
  }
  return {
    more: lastIncrementableDraw >= 0,
    enabled:
      result.isRight() && result.value.kind === "bool" && result.value.value,
  };
}

export function explore({
  source,
  sourceMap,
  evaluator,
  init,
  invariant,
  step,
  vars,
  table,
  maxSteps,
  check,
}: Model) {
  const steps = alternatives(step);
  const {
    data: provenance,
    guards,
    writes,
    explainCheck,
  } = evidence(source, sourceMap, steps, table, invariant?.expr);
  const space: Space = {
    vars,
    nodes: [],
    edges: [],
    roots: [],
    initialLimited: false,
  };
  const unevaluated = Object.freeze({ status: "unevaluated" as const });
  const unchecked = steps.map(() => unevaluated);
  const singleBranch = steps.map((_, index) => [index]);
  const queue: (RuntimeValue | undefined)[] = [];
  const outgoing: number[][] = [];
  const seen = new Map<string, number>();
  let remaining = maxEvaluations;
  let stateLimit = 128;
  let transitionLimit = 256;
  const partial = new Map<number, Map<string, number>>();

  function intern(record: RuntimeValue, depth: number) {
    for (const name of evaluator.varNames())
      if (!vars.includes(name)) vars.push(name);
    const converted = toItf(vars, [rv.toQuintEx(record)]);
    if (converted.isLeft()) throw Error(converted.value);
    const { "#meta": _, ...state } = converted.value.states[0];
    const missing = vars.filter((name) => !Object.hasOwn(state, name));
    if (missing.length)
      throw Error(`Missing assignment for ${missing.join(", ")}.`);

    const canonicalStateKey = show(state);
    const existing = seen.get(canonicalStateKey);
    if (existing !== undefined) return existing;
    if (queue.length >= stateLimit) return;
    const id = queue.length;
    seen.set(canonicalStateKey, id);
    queue.push(record);
    space.nodes.push({ state, depth, limit: "depth" });
    provenance.byState.push(unchecked);
    if (!depth) space.roots.push(id);
    return id;
  }

  function expand(branches: QuintEx[], from?: number) {
    const depth = from === undefined ? 0 : space.nodes[from].depth + 1;
    const source = from === undefined ? rv.mkRecord([]) : queue[from]!;
    const edges =
      (from === undefined ? undefined : partial.get(from)) ??
      new Map<string, number>();
    if (from !== undefined) partial.set(from, edges);
    let limited: Space["nodes"][number]["limit"];
    for (const [index, expr] of branches.entries()) {
      const fallback = branches.length === 1 ? "step" : `step ${index + 1}`;
      const name = table.get(expr.id)?.name ?? fallback;
      let branchWrites: Assignment[] | undefined;
      const picks: bigint[] = [];
      for (let attempt = 0; ; attempt++) {
        if (space.edges.length >= transitionLimit) return "transitions";
        if (!remaining) return "choices";
        if (attempt === maxChoices) {
          limited ??= "choices";
          break;
        }
        remaining--;
        const choice = evaluateChoice(evaluator, source, expr, picks, check);
        if (attempt === 0 && from !== undefined)
          provenance.byState[from][index] = guards[index](
            space.nodes[from].state,
          );
        if (choice.enabled) {
          const to = intern(evaluator.ctx.varStorage.asRecord(), depth);
          if (to === undefined) limited = "states";
          else if (from !== undefined) {
            const { state } = space.nodes[to];
            const label =
              state.command != null || state.action != null
                ? action(state, depth)
                : name;
            const edge = `${to}:${label}`;
            const existing = edges.get(edge);
            if (existing === undefined) {
              edges.set(edge, space.edges.length);
              (outgoing[from] ??= []).push(to);
              space.edges.push({ from, to, label });
              provenance.byEdge.push(singleBranch[index]);
              provenance.assignments?.push(
                (branchWrites ??= writes(index, space.nodes[from].state)),
              );
            } else if (!provenance.byEdge[existing].includes(index)) {
              provenance.byEdge[existing] = [
                ...provenance.byEdge[existing],
                index,
              ];
              if (provenance.assignments) provenance.assignments[existing] = [];
            }
          }
        }
        if (!choice.more) break;
      }
    }
    return limited;
  }

  space.initialLimited = !!expand(alternatives(init));
  if (!queue.length)
    throw Error(
      space.initialLimited
        ? "No initial state within the exploration limits."
        : "init did not produce a state.",
    );
  function expandState(id: number) {
    const node = space.nodes[id];
    if (provenance.byState[id] === unchecked)
      provenance.byState[id] = unchecked.slice();
    const limit = expand(steps, id);
    if (limit !== "states" && limit !== "transitions") partial.delete(id);
    if (limit) node.limit = limit;
    else delete node.limit;
  }

  for (const [id, node] of space.nodes.entries()) {
    if (!remaining) break;
    if (node.depth < maxSteps) expandState(id);
  }

  if (invariant) space.check = { name: invariant.name, violations: [] };
  function checkNewStates(start: number) {
    if (!invariant || !space.check) return;
    for (let id = start; id < queue.length; id++) {
      const record = queue[id]!;
      evaluator.trace.reset();
      evaluator.ctx.varStorage.fromRecord(record);
      const result = evaluator.evaluate(invariant.expr);
      if (result.isLeft()) check([result.value]);
      else if (result.value.kind !== "bool")
        throw Error(`Invariant "${invariant.name}" must return a Boolean.`);
      else {
        if (!result.value.value) space.check.violations.push(id);
        explainCheck(space.nodes[id].state, result.value.value);
      }
    }
  }
  checkNewStates(0);

  function expandFrontier(ids: number[], cap = maxStates) {
    if (
      !ids.length ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !Number.isInteger(id) || !canExpand(space, id))
    )
      throw Error("Choose unexpanded states within the exploration limits.");
    stateLimit = cap;
    transitionLimit = 2 * cap;
    remaining = maxEvaluations;
    const start = queue.length;
    for (const id of ids) {
      if (!remaining) break;
      expandState(id);
      if (!partial.has(id)) queue[id] = undefined;
    }
    const pending = ids.slice();
    for (const from of pending) {
      const depth = space.nodes[from].depth + 1;
      for (const to of outgoing[from] ?? []) {
        if (space.nodes[to].depth <= depth) continue;
        space.nodes[to].depth = depth;
        pending.push(to);
      }
    }
    checkNewStates(start);
    return pending.length > ids.length;
  }
  return { space, provenance, expandFrontier };
}
