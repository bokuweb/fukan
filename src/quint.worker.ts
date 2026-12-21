import { newIdGenerator } from "@informalsystems/quint/dist/src/idGenerator";
import {
  parsePhase1fromText,
  parsePhase3importAndNameResolution,
  parsePhase4toposort,
} from "@informalsystems/quint/dist/src/parsing/quintParserFrontend";
import { analyzeModules } from "@informalsystems/quint/dist/src/quintAnalyzer";
import { newRng } from "@informalsystems/quint/dist/src/rng";
import { Evaluator } from "@informalsystems/quint/dist/src/runtime/impl/evaluator";
import { newTraceRecorder } from "@informalsystems/quint/dist/src/runtime/trace";
import { toItf } from "@informalsystems/quint/dist/src/itf";

import type { QuintError } from "@informalsystems/quint/dist/src/quintError";

import { dependencies } from "./dependencies";
import { moduleGraph } from "./modules";
import { sourceRanges } from "./provenance";
import { structure } from "./spec";
import { explore } from "./explore";

type Request =
  | { source: string; structure: true }
  | {
      structure?: false;
      source: string;
      maxSteps: number;
      explore?: boolean;
      invariant?: string;
    };

function run(request: Request) {
  const { source } = request;
  const ids = newIdGenerator();
  const parsed = parsePhase1fromText(ids, source, "model.qnt");
  function check([error]: QuintError[]) {
    if (!error) return;
    const start =
      error.reference == null
        ? undefined
        : parsed.sourceMap.get(error.reference)?.start;
    const location = start
      ? `Line ${start.line + 1}, column ${start.col + 1} · `
      : "";
    throw new Error(`${location}${error.code}  ${error.message}`);
  }
  check(parsed.errors);
  if (request.structure) {
    const range = sourceRanges(source, parsed.sourceMap);
    const graph = moduleGraph(parsed.modules, range);
    if (graph.some((m) => m.links.some((l) => !l.resolved)))
      return { spec: { graph, views: [] } };
    const { modules, table, errors } =
      parsePhase3importAndNameResolution(parsed);
    check(errors);
    const views = modules.map((module) => ({
      ...structure(source, parsed.sourceMap, module, table),
      data: dependencies(module, modules, table, range),
    }));
    return { spec: { graph, views } };
  }
  if (
    parsed.modules.some((m) =>
      m.declarations.some((d) => "fromSource" in d && d.fromSource),
    )
  ) {
    throw new Error("Only standalone Quint files are supported.");
  }
  const { modules, table, errors } = parsePhase4toposort(
    parsePhase3importAndNameResolution(parsed),
  );
  check(errors);
  const { maxSteps, explore: branch, invariant } = request;
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 1 || maxSteps > 100)
    throw new Error("Choose a step limit between 1 and 100.");
  const [issues] = analyzeModules(table, modules);
  check(issues);
  const declarations = modules.at(-1)?.declarations ?? [];
  function action(name: string) {
    const def = declarations.find((d) => d.kind === "def" && d.name === name);
    if (
      def?.kind !== "def" ||
      def.qualifier !== "action" ||
      def.expr.kind === "lambda"
    )
      throw new Error("Expected actions init and step in the last module.");
    return def.expr;
  }
  const rng = newRng();
  const evaluator = new Evaluator(table, newTraceRecorder(0, rng, 1), rng);
  const init = action("init");
  const step = action("step");
  if (branch) {
    const name = invariant?.trim();
    const def = declarations.find((d) => d.kind === "def" && d.name === name);
    if (
      name &&
      (def?.kind !== "def" ||
        !["val", "pureval", "invariant"].includes(def.qualifier))
    )
      throw new Error(
        `Expected a Boolean val or invariant named "${name}" in the last module.`,
      );
    const vars = declarations
      .filter((d) => d.kind === "var")
      .map((d) => d.name);
    return explore({
      source,
      sourceMap: parsed.sourceMap,
      evaluator,
      init,
      step,
      vars,
      table,
      maxSteps,
      check,
      invariant: def?.kind === "def" ? def : undefined,
    });
  }
  const outcome = evaluator.simulate(
    init,
    step,
    { id: ids.nextId(), kind: "bool", value: true },
    [],
    [],
    1,
    maxSteps,
    1,
  );
  check(outcome.errors);
  const states = outcome.bestTraces[0]?.states;
  if (!states?.length) throw new Error("init did not produce a state.");
  const trace = toItf(evaluator.varNames(), states);
  if (trace.isLeft()) throw new Error(trace.value);
  return {
    trace: {
      "#meta": { format: "ITF", status: outcome.status },
      ...trace.value,
    },
  };
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    self.postMessage(run(data));
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
