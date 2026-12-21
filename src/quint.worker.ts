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

type Request = { source: string; maxSteps: number };

function simulate({ source, maxSteps }: Request) {
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 1 || maxSteps > 100)
    throw new Error("Choose a step limit between 1 and 100.");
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
  const [issues] = analyzeModules(table, modules);
  check(issues);
  const main = modules.at(-1);
  function action(name: string) {
    const def = main?.declarations.find(
      (d) => d.kind === "def" && d.name === name,
    );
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
  const outcome = evaluator.simulate(
    action("init"),
    action("step"),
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
  return { "#meta": { format: "ITF", status: outcome.status }, ...trace.value };
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    self.postMessage({ trace: simulate(data) });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
