import { newIdGenerator } from "@informalsystems/quint/dist/src/idGenerator";
import type { QuintModule } from "@informalsystems/quint/dist/src/ir/quintIr";
import type { QuintError } from "@informalsystems/quint/dist/src/quintError";
import {
  parsePhase1fromText,
  parsePhase3importAndNameResolution,
  type SourceMap,
} from "@informalsystems/quint/dist/src/parsing/quintParserFrontend";
import { dependencies } from "./dependencies";
import { importPath, moduleGraph } from "./modules";
import { sourceRanges } from "./provenance";
import { structure } from "./spec";

type Input = { path: string; source: string };
export function parseProject(inputs: Input[]) {
  return resolveProject(inputs).project;
}

export function resolveProject(inputs: Input[], entry?: string) {
  const ids = newIdGenerator();
  const sourceMap: SourceMap = new Map();
  const modules = new Map<string, QuintModule>();
  const paths = new Map<string, string>();
  const issues: string[] = [];
  const source = inputs.map((file) => file.source).join("\n");
  let offset = 0;
  let index = 0;
  function diagnostic(error: QuintError, map: SourceMap) {
    const loc =
      error.reference === undefined ? undefined : map.get(error.reference);
    const path = inputs.length > 1 && loc ? loc.source + " · " : "";
    const at = loc
      ? `Line ${loc.start.line + 1}, column ${loc.start.col + 1} · `
      : "";
    return path + at + error.code + "  " + error.message;
  }
  if (new Set(inputs.map((file) => file.path)).size !== inputs.length)
    throw Error(
      "Duplicate file paths. Open the containing folder to preserve subdirectories.",
    );
  const files = inputs.map(({ path, source: text }) => {
    const file = {
      path,
      start: offset,
      end: offset + text.length,
      index,
      text,
    };
    offset = file.end + 1;
    index += Array.from(text).length + 1;
    return file;
  });
  const pending = new Set(
    files.filter((file) => !entry || file.path === entry),
  );
  let root: QuintModule | undefined;
  for (const { path, text, index } of pending) {
    const parsed = parsePhase1fromText(ids, text, path);
    if (parsed.errors.length)
      throw Error(diagnostic(parsed.errors[0], parsed.sourceMap));
    if (path === entry) root = parsed.modules.at(-1);
    if (entry)
      for (const module of parsed.modules) {
        for (const declaration of module.declarations) {
          if (!("fromSource" in declaration) || !declaration.fromSource)
            continue;
          const target = importPath(path, declaration.fromSource);
          const file = files.find((f) => f.path === target);
          if (file) pending.add(file);
        }
      }
    for (const module of parsed.modules) {
      if (paths.has(module.name))
        throw Error(
          `Duplicate module ${module.name} in ${paths.get(module.name)} and ${path}.`,
        );
      modules.set(module.name, module);
      paths.set(module.name, path);
    }
    for (const [id, { start, end, source }] of parsed.sourceMap) {
      sourceMap.set(id, {
        source,
        start: { ...start, index: start.index + index },
        end: end && { ...end, index: end.index + index },
      });
    }
  }
  const range = sourceRanges(source, sourceMap);
  const graph = moduleGraph([...modules.values()], range, paths, source);
  const byName = new Map(graph.map((info) => [info.name, info]));
  const available = new Map<string, boolean>();
  const sorted: QuintModule[] = [];
  function visit(name: string, ancestors: string[]): boolean {
    if (available.has(name)) return available.get(name)!;
    if (ancestors.includes(name)) {
      issues.push(
        paths.get(name) +
          " · Import cycle · " +
          [...ancestors.slice(ancestors.indexOf(name)), name].join(" → "),
      );
      return false;
    }
    const info = byName.get(name)!;
    let ok = true;
    for (const link of info.links) {
      if (!link.resolved) {
        issues.push(
          `${info.path} · Unresolved ${link.kind} ${link.name}` +
            (link.path ? " from " + link.path : ""),
        );
        ok = false;
      } else if (!visit(link.name, [...ancestors, name])) ok = false;
    }
    available.set(name, ok);
    if (ok) sorted.push(modules.get(name)!);
    return ok;
  }
  if (entry) {
    if (!root) throw Error("No module in " + entry);
    if (!visit(root.name, [])) throw Error(issues.join(" · "));
  } else {
    for (const module of graph) visit(module.name, []);
    if (inputs.length === 1 && issues.length) sorted.length = 0;
  }
  const parsed = parsePhase3importAndNameResolution({
    sourceMap,
    modules: sorted,
    errors: [],
  });
  function check([error]: QuintError[]) {
    if (error) throw Error(diagnostic(error, sourceMap));
  }
  check(parsed.errors);
  const { table } = parsed;
  const views = sorted.flatMap((module) => {
    const instances = byName.get(module.name)!.links.flatMap((link) => {
      if (!link.instanceName) return [];
      const template = modules.get(link.name)!;
      return [
        {
          ...structure(source, range, template, table),
          name: link.instanceName,
          template: template.name,
          instance: link.start,
          data: dependencies(template, sorted, table, range, link.start),
        },
      ];
    });
    return [
      ...instances,
      {
        ...structure(source, range, module, table),
        template: module.name,
        instance: undefined,
        data: dependencies(module, sorted, table, range),
      },
    ];
  });
  const project = {
    source,
    files: files.map(({ path, start, end }) => ({ path, start, end })),
    graph,
    views,
    issues,
  };
  return { project, ids, parsed, range, check };
}
