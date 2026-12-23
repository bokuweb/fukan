import { diskSearch } from "./disk-search";
import { searchProgress } from "./search-progress";
import { autoValidate } from "./auto-validation";
import { validationFrontier, type Validation } from "./validation";
import { futureSafety } from "./future";
import { findAvoidance } from "./avoidance";
import type { Route } from "./routes";
import { flattenModules } from "@informalsystems/quint/dist/src/flattening/fullFlattener";
import { parsePhase4toposort } from "@informalsystems/quint/dist/src/parsing/quintParserFrontend";
import { analyzeModules } from "@informalsystems/quint/dist/src/quintAnalyzer";
import { newRng } from "@informalsystems/quint/dist/src/rng";
import { Evaluator } from "@informalsystems/quint/dist/src/runtime/impl/evaluator";
import { newTraceRecorder } from "@informalsystems/quint/dist/src/runtime/trace";
import { toItf } from "@informalsystems/quint/dist/src/itf";

import { parseProject, resolveProject } from "./project";
import { bindingPath } from "./instances";
import type { Runtime } from "./provenance";
import type { BatchCaps } from "./frontier";
import { explore } from "./explore";
import { searchSteps, type Strategy, type Continuation } from "./strategy";

let answer: ((pause: boolean) => void) | undefined;
function report(progress: unknown) {
  return new Promise<boolean>((resolve) => {
    answer = resolve;
    self.postMessage({ progress });
  });
}

let resume: ((action: Continuation) => unknown) | undefined;

type Request =
  | Continuation
  | { files: { path: string; source: string }[]; structure: true }
  | {
      structure?: false;
      files: { path: string; source: string }[];
      entry: string;
      maxSteps: number;
      explore?: boolean;
      expansions?: number[][];
      batchCaps?: BatchCaps;
      strategy?: Strategy;
      disk?: FileSystemFileHandle;
      avoid?: Route;
      future?: Route;
      validation?: Validation;
      invariant?: string;
    };

function run(request: Request) {
  if (!("files" in request)) {
    if (!resume) throw Error("Run Explore before expanding a state.");
    return resume(request);
  }
  resume = undefined;
  if (request.structure) return { spec: parseProject(request.files) };
  const { ids, project, parsed, range, check } = resolveProject(
    request.files,
    request.entry,
  );
  const { source } = project;
  const { entry: entryPath } = request;
  const {
    modules,
    table: original,
    errors,
    resolver,
  } = parsePhase4toposort(parsed);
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
  const sites = new Map<bigint, Runtime["bindings"][number]>();
  for (const { owner, variable } of variables) {
    const name = duplicates.has(variable.name)
      ? owner + "::" + variable.name
      : variable.name;
    sites.set(variable.id, { name, start: range(variable).start });
  }
  function qualify(table: typeof original) {
    for (const [id, definition] of table) {
      const name = sites.get(definition.id)?.name;
      if (name && definition.name !== name)
        table.set(id, { ...definition, name });
    }
  }
  const qualified = duplicates.size ? new Map(original) : original;
  qualify(qualified);
  const analysisModules = duplicates.size
    ? modules.map((module) => ({
        ...module,
        declarations: module.declarations.map((d) =>
          d.kind === "var" ? { ...d, name: sites.get(d.id)!.name } : d,
        ),
      }))
    : modules;
  const [issues, analysis] = analyzeModules(qualified, analysisModules);
  check(issues);

  const instances = new Map<string, string>();
  for (const { instance } of project.views) {
    if (!instance) continue;
    const links = bindingPath(project.graph, instance);
    const parts = [instance.split("::")[0]];
    for (const [index, link] of links.entries()) {
      if (index) parts.push(links[index - 1].name);
      parts.push(link.alias ?? link.name);
    }
    instances.set(parts.join("::"), instance);
  }
  const flat = instances.size
    ? flattenModules(modules, original, ids, parsed.sourceMap, analysis)
    : undefined;
  const table = flat?.flattenedTable ?? qualified;
  const declarations = flat?.flattenedModules.flatMap((m) => m.declarations);
  function resolve(name: string) {
    const def = resolver.collector.getDefinition(name);
    const instance =
      def?.importedFrom?.kind === "instance"
        ? def.namespaces?.toReversed().join("::")
        : undefined;
    if (!declarations || !def) return { def, instance };
    const match = declarations.find((d) =>
      instance ? d.name === instance + "::" + def.name : d.id === def.id,
    );
    return { def: match, instance };
  }

  for (const variable of declarations ?? []) {
    if (variable.kind !== "var" || sites.has(variable.id)) continue;
    const split = variable.name.lastIndexOf("::");
    const instance = instances.get(variable.name.slice(0, split));
    if (!instance) continue;
    const name = instance + variable.name.slice(split);
    sites.set(variable.id, { name, start: range(variable).start, instance });
  }
  if (flat) qualify(table);
  function runtime() {
    const keys = new Set(evaluator.varNames());
    const bindings = [...sites.values()].filter((site) => keys.has(site.name));
    return { project, entry: entry.name, bindings };
  }
  function action(name: string) {
    const { def } = resolve(name);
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
    const { def, instance } = name ? resolve(name) : {};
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
      .map((d) => sites.get(d.id)!.name);
    const predicate =
      def?.kind === "def" && name ? { name, expr: def.expr } : undefined;
    const model = {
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
    };
    if (request.disk && request.strategy)
      return diskSearch(model, request.strategy, request.disk, report);
    const { space, provenance, expandFrontier } = explore(model);
    const snapshot = () => ({
      space,
      provenance: {
        ...provenance,
        ...runtime(),
        checkInstance: instance,
        checkStart: def ? range(def).start : undefined,
      },
    });
    for (const [i, ids] of (request.expansions ?? []).entries())
      expandFrontier(ids, request.batchCaps?.[i]);
    resume = async (action) => {
      if ("strategy" in action) {
        const { strategy } = action;
        const progress = searchProgress(space);
        let redraw = false;
        let nextFrame = 0;
        const steps = searchSteps(space, strategy, (ids) => {
          const changed = expandFrontier(ids);
          if (changed) redraw = true;
          return changed;
        });
        for (;;) {
          const next = steps.next();
          if (next.done) return { ...snapshot(), search: next.value };
          const batches = next.value;
          if (performance.now() < nextFrame) continue;
          const frame = progress(batches.length, redraw);
          redraw = false;
          nextFrame = performance.now() + 75;
          if (await report(frame)) {
            return {
              ...snapshot(),
              batches,
              checkpoint: {
                kind: "search",
                strategy: {
                  ...strategy,
                  budget: strategy.budget - batches.length,
                },
                expanded: batches.length,
              },
            };
          }
        }
      }
      if ("avoid" in action) {
        const batches: number[][] = [];
        const { provenance: sourceData } = snapshot();
        if (action.validation?.automation === "run" && action.future) {
          const result = await autoValidate(
            space,
            action.avoid,
            action.future,
            sourceData,
            action.validation,
            expandFrontier,
            report,
          );
          return { ...snapshot(), ...result };
        }
        const nextState = () => {
          if (action.validation) return validationFrontier(space);
          if (action.future) {
            const start = space.edges[action.future.edges.at(-1)!].to;
            const result = futureSafety(space, start);
            return result.witness ? undefined : result.frontier[0];
          }
          const result = findAvoidance(space, action.avoid, sourceData);
          return result.matches.length ? undefined : result.frontier[0];
        };
        for (let i = 0; i < 32; i++) {
          const id = nextState();
          if (id === undefined) break;
          const batch = [id];
          expandFrontier(batch);
          batches.push(batch);
        }
        return { ...snapshot(), batches };
      }
      expandFrontier(action.expand);
      return snapshot();
    };
    if (request.avoid)
      return resume({
        avoid: request.avoid,
        future: request.future,
        validation: request.validation,
      });
    return request.strategy
      ? resume({ strategy: request.strategy })
      : snapshot();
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

self.onmessage = async ({
  data,
}: MessageEvent<Request | { pause: boolean }>) => {
  if ("pause" in data) {
    const resolve = answer;
    answer = undefined;
    resolve?.(data.pause);
    return;
  }
  try {
    self.postMessage(await run(data));
  } catch (error) {
    resume = undefined;
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
