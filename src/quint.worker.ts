import { parsePhase4toposort } from "@informalsystems/quint/dist/src/parsing/quintParserFrontend";
import { analyzeModules } from "@informalsystems/quint/dist/src/quintAnalyzer";
import { newRng } from "@informalsystems/quint/dist/src/rng";
import { Evaluator } from "@informalsystems/quint/dist/src/runtime/impl/evaluator";
import { newTraceRecorder } from "@informalsystems/quint/dist/src/runtime/trace";
import { toItf } from "@informalsystems/quint/dist/src/itf";

import { parseProject, resolveProject } from "./project";
import { explore } from "./explore";

type Request =
  | { files: { path: string; source: string }[]; structure: true }
  | {
      structure?: false;
      files: { path: string; source: string }[];
      entry: string;
      maxSteps: number;
      explore?: boolean;
      invariant?: string;
    };

function run(request: Request) {
  if (request.structure) return { spec: parseProject(request.files) };
  const { ids, project, parsed, range, check } = resolveProject(
    request.files,
    request.entry,
  );
  const { source } = project;
  const { entry: entryPath } = request;
  const { modules, table, errors, resolver } = parsePhase4toposort(parsed);
  check(errors);
  const { maxSteps, explore: branch, invariant } = request;
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 1 || maxSteps > 100)
    throw new Error("Choose a step limit between 1 and 100.");

  const entry = modules.at(-1)!;
  resolver.switchToModule(entry.name);
  const variables = modules.flatMap(({ name, declarations }) =>
    declarations
      .filter((d) => d.kind === "var")
      .map((variable) => ({ owner: name, variable })),
  );
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const {
    variable: { name },
  } of variables) {
    if (names.has(name)) duplicates.add(name);
    names.add(name);
  }
  const qualified = new Map<bigint, string>();
  for (const { owner, variable } of variables) {
    if (!duplicates.has(variable.name)) continue;
    variable.name = owner + "::" + variable.name;
    qualified.set(variable.id, variable.name);
  }
  for (const [id, definition] of table) {
    const name = qualified.get(definition.id);
    if (name) table.set(id, { ...definition, name });
  }
  function runtime() {
    const keys = new Set(evaluator.varNames());
    const bindings: { name: string; start: number; instance?: number }[] = [];
    for (const { variable } of variables) {
      if (keys.has(variable.name))
        bindings.push({ name: variable.name, start: range(variable).start });
    }
    for (const module of project.graph) {
      for (const link of module.links) {
        if (!link.instanceName) continue;
        for (const { owner, variable } of variables) {
          if (owner !== link.name) continue;
          const name = link.instanceName + "::" + variable.name;
          if (keys.has(name))
            bindings.push({
              name,
              start: range(variable).start,
              instance: link.start,
            });
        }
      }
    }
    return { project, entry: entry.name, bindings };
  }
  const [issues] = analyzeModules(table, modules);
  check(issues);
  function action(name: string) {
    const def = resolver.collector.getDefinition(name);
    if (
      def?.kind !== "def" ||
      def.qualifier !== "action" ||
      def.expr.kind === "lambda"
    )
      throw new Error(
        entryPath + " · Expected actions init and step in " + entry.name + ".",
      );
    return def.expr;
  }
  const rng = newRng();
  const evaluator = new Evaluator(table, newTraceRecorder(0, rng, 1), rng);
  const init = action("init");
  const step = action("step");
  if (branch) {
    let alternatives = step;
    while (alternatives.kind === "name") {
      const target = table.get(alternatives.id);
      if (
        target?.kind !== "def" ||
        target.qualifier !== "action" ||
        target.importedFrom?.kind === "instance" ||
        target.expr.kind === "lambda"
      )
        break;
      alternatives = target.expr;
    }
    const name = invariant?.trim();
    const def = name ? resolver.collector.getDefinition(name) : undefined;
    if (
      name &&
      (def?.kind !== "def" ||
        !["val", "pureval", "invariant"].includes(def.qualifier))
    )
      throw new Error(
        `Expected a Boolean val or invariant named "${name}" in ${entry.name} (${request.entry}).`,
      );
    const vars = entry.declarations
      .filter((d) => d.kind === "var")
      .map((d) => d.name);
    let predicate;
    if (def?.kind === "def" && name) {
      if (def.importedFrom?.kind === "instance") {
        const id = ids.nextId();
        table.set(id, def);
        predicate = { name, expr: { kind: "name" as const, name, id } };
      } else predicate = { name, expr: def.expr };
    }
    const result = explore({
      source,
      sourceMap: parsed.sourceMap,
      evaluator,
      init,
      step:
        alternatives.kind === "app" && alternatives.opcode === "actionAny"
          ? alternatives
          : step,
      vars,
      table,
      maxSteps,
      check,
      invariant: predicate,
    });
    return {
      ...result,
      provenance: {
        ...result.provenance,
        ...runtime(),
        checkInstance:
          def?.importedFrom?.kind === "instance"
            ? range(def.importedFrom).start
            : undefined,
        checkStart: def ? range(def).start : undefined,
      },
    };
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
    runtime: runtime(),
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
