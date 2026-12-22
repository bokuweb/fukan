import {
  rv,
  type RuntimeValue,
} from "@informalsystems/quint/dist/src/runtime/impl/runtimeValue";
import { toItf } from "@informalsystems/quint/dist/src/itf";
import {
  alternatives,
  evaluateChoice,
  maxChoices,
  maxEvaluations,
  type Model,
} from "./explore";
import { show, type State } from "./trace";
import { goalEvaluator, met, type Strategy } from "./strategy";
import { DiskQueue, type QueueFile } from "./disk-queue";

export type DiskProgress = {
  expanded: number;
  states: number;
  depth: number;
  bytes: number;
  violations: number;
};
export type DiskResult = DiskProgress & {
  reason: "match" | "budget" | "limited" | "exhausted";
  trace?: { vars: string[]; states: State[] };
};

export async function diskSearch(
  model: Model,
  strategy: Strategy,
  handle: FileSystemFileHandle,
  progress: (data: DiskProgress) => Promise<boolean>,
): Promise<DiskResult> {
  if (!("createSyncAccessHandle" in handle))
    throw Error("This browser does not support disk search.");
  const file = await (
    handle as FileSystemFileHandle & {
      createSyncAccessHandle(): Promise<QueueFile>;
    }
  ).createSyncAccessHandle();
  try {
    return await traverse(model, strategy, new DiskQueue(file), progress);
  } finally {
    file.close();
  }
}

async function traverse(
  { evaluator, init, step, invariant, check, vars }: Model,
  strategy: Strategy,
  queue: DiskQueue,
  progress: (data: DiskProgress) => Promise<boolean>,
): Promise<DiskResult> {
  const evaluate = goalEvaluator(strategy.goal, !!invariant);
  const steps = alternatives(step);
  let expanded = 0,
    states = 0,
    violations = 0,
    depth = 0,
    limited = false;
  const status = () => ({
    expanded,
    states,
    violations,
    depth,
    bytes: queue.bytes,
  });
  function stateOf(record: RuntimeValue) {
    const converted = toItf(vars, [rv.toQuintEx(record)]);
    if (converted.isLeft()) throw Error(converted.value);
    const { "#meta": _, ...state } = converted.value.states[0];
    for (const name of vars)
      if (!Object.hasOwn(state, name))
        throw Error("Missing assignment for " + name + ".");
    return state;
  }
  function decode(payload: string): [number, RuntimeValue] {
    const [level, expr] = JSON.parse(payload, (_, v) =>
      v?.$int !== undefined ? BigInt(v.$int) : v,
    );
    return [level, rv.fromQuintEx(expr)];
  }
  function expand(
    source: RuntimeValue,
    parent: number,
    branches: typeof steps,
  ) {
    let remaining = maxEvaluations;
    for (const expr of branches) {
      const picks: bigint[] = [];
      for (let n = 0; ; n++) {
        if (n === maxChoices || !remaining) {
          limited = true;
          break;
        }
        remaining--;
        const choice = evaluateChoice(evaluator, source, expr, picks, check);
        if (choice.enabled) {
          const record = evaluator.ctx.varStorage.asRecord();
          for (const name of evaluator.varNames())
            if (!vars.includes(name)) vars.push(name);
          const state = stateOf(record);
          const payload = JSON.stringify(
            [depth, rv.toQuintEx(record)],
            (_, v) => (typeof v === "bigint" ? { $int: v.toString() } : v),
          );
          const entry = queue.intern(show(state), payload, parent);
          if (entry.fresh) {
            states++;
            let failed = false;
            if (invariant) {
              evaluator.trace.reset();
              evaluator.ctx.varStorage.fromRecord(record);
              const value = evaluator.evaluate(invariant.expr);
              if (value.isLeft()) check([value.value]);
              else if (value.value.kind !== "bool")
                throw Error("Expected a Boolean invariant.");
              else failed = !value.value.value;
              if (failed) violations++;
            }
            if (met(evaluate(state, failed))) return entry.offset;
          }
        }
        if (!choice.more) break;
      }
    }
  }
  let match = expand(rv.mkRecord([]), -1, alternatives(init));
  if (!states) throw Error("No initial state within the exploration limits.");
  let nextFrame = 0;
  while (match === undefined) {
    const current = queue.shift();
    if (!current)
      return { ...status(), reason: limited ? "limited" : "exhausted" };
    const [level, source] = decode(current.payload);
    if (level >= 100) return { ...status(), reason: "limited" };
    if (expanded >= strategy.budget) return { ...status(), reason: "budget" };
    depth = level + 1;
    expanded++;
    match = expand(source, current.offset, steps);
    if (expanded % 256 === 0 && performance.now() >= nextFrame) {
      if (await progress(status())) throw Error("Disk search cancelled.");
      nextFrame = performance.now() + 120;
    }
  }
  return {
    ...status(),
    reason: "match",
    trace: {
      vars,
      states: queue.path(match).map((payload) => stateOf(decode(payload)[1])),
    },
  };
}
