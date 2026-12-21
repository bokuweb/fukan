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
import { evidence } from "./provenance";
import type { Space } from "./space";
import { action, show } from "./trace";

const maxStates = 128;
const maxTransitions = 256;
const maxChoices = 128;
const maxEvaluations = 8192;

// Split outer any blocks before Quint shuffles their operands.
function alternatives(expr: QuintEx): QuintEx[] {
  return expr.kind === "app" && expr.opcode === "actionAny"
    ? expr.args.flatMap(alternatives)
    : [expr];
}

type Model = {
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
  const { data: provenance, guards } = evidence(
    source,
    sourceMap,
    steps,
    table,
  );
  const space: Space = {
    vars,
    nodes: [],
    edges: [],
    roots: [],
    initialLimited: false,
  };
  const queue: RuntimeValue[] = [];
  const seen = new Map<string, number>();
  let remaining = maxEvaluations;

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
    if (queue.length === maxStates) return;
    const id = queue.length;
    seen.set(canonicalStateKey, id);
    queue.push(record);
    space.nodes.push({ state, depth });
    if (!depth) space.roots.push(id);
    return id;
  }

  function expand(branches: QuintEx[], from?: number) {
    const depth = from === undefined ? 0 : space.nodes[from].depth + 1;
    const source = from === undefined ? rv.mkRecord([]) : queue[from];
    const edges = new Map<string, number[]>();
    let limited: Space["nodes"][number]["limit"];
    for (const [index, expr] of branches.entries()) {
      const fallback = branches.length === 1 ? "step" : `step ${index + 1}`;
      const name = table.get(expr.id)?.name ?? fallback;
      const picks: bigint[] = [];
      for (let attempt = 0; ; attempt++) {
        if (space.edges.length >= maxTransitions) return "transitions";
        if (!remaining) return "choices";
        if (attempt === maxChoices) {
          limited ??= "choices";
          break;
        }
        remaining--;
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
        if (attempt === 0 && from !== undefined)
          provenance.byState[from][index] = guards[index](
            space.nodes[from].state,
          );
        if (result.isLeft()) check([result.value]);
        else if (result.value.kind !== "bool")
          throw Error("Expected a Boolean action.");
        else if (result.value.value) {
          evaluator.shift();
          const to = intern(evaluator.ctx.varStorage.asRecord(), depth);
          if (to === undefined) limited = "states";
          else if (from !== undefined) {
            const { state } = space.nodes[to];
            const label =
              state.command != null || state.action != null
                ? action(state, depth)
                : name;
            const edge = `${to}:${label}`;
            let origins = edges.get(edge);
            if (!origins) {
              origins = [];
              edges.set(edge, origins);
              space.edges.push({ from, to, label });
              provenance.byEdge.push(origins);
            }
            if (origins.at(-1) !== index) origins.push(index);
          }
        }
        if (lastIncrementableDraw < 0) break;
        picks.length = lastIncrementableDraw + 1;
        picks[lastIncrementableDraw]++;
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
  for (const [from, node] of space.nodes.entries()) {
    provenance.byState.push(steps.map(() => ({ status: "unevaluated" })));
    const limit = node.depth === maxSteps ? "depth" : expand(steps, from);
    if (limit) node.limit = limit;
  }
  if (invariant) {
    const violations: number[] = [];
    for (const [id, record] of queue.entries()) {
      evaluator.trace.reset();
      evaluator.ctx.varStorage.fromRecord(record);
      const result = evaluator.evaluate(invariant.expr);
      if (result.isLeft()) check([result.value]);
      else if (result.value.kind !== "bool")
        throw Error(`Invariant "${invariant.name}" must return a Boolean.`);
      else if (!result.value.value) violations.push(id);
    }
    space.check = { name: invariant.name, violations };
  }
  return { space, provenance };
}
