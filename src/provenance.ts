import type { QuintEx } from "@informalsystems/quint/dist/src/ir/quintIr";
import type { SourceMap } from "@informalsystems/quint/dist/src/parsing/quintParserFrontend";
import { record, show, type State } from "./trace";

export type Guard = {
  status: "passed" | "failed" | "unevaluated" | "unknown";
  expression?: string;
  actual?: string;
  expected?: string;
};

export type Provenance = {
  source: string;
  branches: { start: number; end: number }[];
  byEdge: number[][];
  byState: Guard[][];
};

function read(expr: QuintEx, state: State): unknown {
  if (expr.kind === "name" && Object.hasOwn(state, expr.name))
    return state[expr.name];
  if (expr.kind === "app" && expr.opcode === "field") {
    const [base, key] = expr.args;
    const value = read(base, state);
    if (record(value) && key.kind === "str" && Object.hasOwn(value, key.value))
      return value[key.value];
  }
}

function explain(expr: QuintEx, state: State, expression: string): Guard {
  if (expr.kind !== "app" || !["eq", "neq"].includes(expr.opcode))
    return { status: "unknown" };
  const [left, right] = expr.args;
  if (right.kind !== "bool" && right.kind !== "str" && right.kind !== "int")
    return { status: "unknown", expression };
  const value = read(left, state);
  if (value === undefined) return { status: "unknown", expression };
  const actual = show(value);
  const expected =
    right.kind === "int" ? String(right.value) : show(right.value);
  const passed =
    expr.opcode === "eq" ? actual === expected : actual !== expected;
  return {
    status: passed ? "passed" : "failed",
    expression,
    actual,
    expected: expr.opcode === "neq" ? "≠ " + expected : expected,
  };
}

export function sourceRanges(source: string, sourceMap: SourceMap) {
  const offsets: number[] = [];
  let offset = 0;
  for (const char of source) {
    offsets.push(offset);
    offset += char.length;
  }
  offsets.push(offset);
  return ({ id }: { id: bigint }) => {
    const loc = sourceMap.get(id);
    if (!loc?.end) return { start: 0, end: 0 };
    return { start: offsets[loc.start.index], end: offsets[loc.end.index + 1] };
  };
}

export function evidence(
  source: string,
  sourceMap: SourceMap,
  steps: QuintEx[],
) {
  const range = sourceRanges(source, sourceMap);
  const guards = steps.map((step) => {
    const expr =
      step.kind === "app" && step.opcode === "actionAll" ? step.args[0] : step;
    if (!expr) return () => ({ status: "unknown" }) as const;
    const { start, end } = range(expr);
    const expression = source.slice(start, end);
    return (state: State) => explain(expr, state, expression);
  });
  const data: Provenance = {
    source,
    branches: steps.map(range),
    byEdge: [],
    byState: [],
  };
  return { data, guards };
}
