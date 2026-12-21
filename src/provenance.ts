import type { LookupTable } from "@informalsystems/quint/dist/src/names/base";
import type { QuintEx } from "@informalsystems/quint/dist/src/ir/quintIr";
import type { SourceMap } from "@informalsystems/quint/dist/src/parsing/quintParserFrontend";
import type { State } from "./trace";
import { explainGuard } from "./guards";
import { assignments } from "./assignments";

export type Assignment = {
  target: string;
  start: number;
  inputs: string[] | null;
  expression: string;
  copy?: boolean;
  decisions?: Guard[];
};

export type Guard = {
  unguarded?: true;
  status: "passed" | "failed" | "unevaluated" | "unknown";
  label?: string;
  start?: number;
  end?: number;
  operator?: "all" | "any" | "not";
  children?: Guard[];
  expression?: string;
  fields?: string[];
  actual?: string;
  expected?: string;
};

export type Runtime = {
  project: ReturnType<typeof import("./project").parseProject>;
  entry: string;
  bindings: { name: string; start: number; instance?: string }[];
  checkInstance?: string;
  checkStart?: number;
};
export type Provenance = Runtime & Evidence;
type Evidence = {
  branches: { start: number; end: number }[];
  assignments?: Assignment[][];
  byEdge: number[][];
  byState: Guard[][];
  byCheck?: Guard[];
};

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
  table: LookupTable,
  predicate?: QuintEx,
) {
  const range = sourceRanges(source, sourceMap);
  const guards = steps.map(
    (step) => (state: State) => explainGuard(step, state, table, source, range),
  );
  const data: Evidence = {
    branches: steps.map(range),
    assignments: predicate ? [] : undefined,
    byEdge: [],
    byState: [],
  };
  function explainCheck(state: State, passed: boolean) {
    if (!predicate) return;
    const detail = explainGuard(predicate, state, table, source, range);
    const checks = (data.byCheck ??= []);
    checks.push(
      detail.status === (passed ? "passed" : "failed")
        ? detail
        : { status: "unknown" },
    );
  }
  function writes(index: number, state: State) {
    return assignments(steps[index], state, table, source, range);
  }
  return { data, guards, explainCheck, writes };
}
