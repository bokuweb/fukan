import type { QuintModule } from "@informalsystems/quint/dist/src/ir/quintIr";

type Range = { start: number; end: number };
type Target = { name: string; path?: string };

export type ModuleInfo = Range & {
  name: string;
  path: string;
  links: (Range &
    Target & {
      kind: "import" | "instance" | "export";
      alias?: string;
      instanceName?: string;
      parameters?: string;
      resolved: boolean;
    })[];
};

export function importPath(file: string, from: string) {
  if (!from || from.startsWith("/")) return;
  const parts = file.split("/").slice(0, -1);
  for (const segment of from.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (!parts.pop()) return;
    } else parts.push(segment);
  }
  const path = parts.join("/");
  return path.endsWith(".qnt") ? path : path + ".qnt";
}

export function moduleGraph(
  modules: QuintModule[],
  range: (node: { id: bigint }) => Range,
  paths: Map<string, string>,
  source: string,
): ModuleInfo[] {
  return modules.map((module) => {
    const path = paths.get(module.name)!;
    const bindings = new Map<string, Target>();
    const links: ModuleInfo["links"] = [];
    for (const decl of module.declarations) {
      const { kind } = decl;
      if (kind !== "import" && kind !== "instance" && kind !== "export")
        continue;
      const { protoName, qualifiedName: alias } = decl;
      const from = kind === "export" ? undefined : decl.fromSource;
      const target =
        from !== undefined
          ? { name: protoName, path: from }
          : (bindings.get(protoName) ?? { name: protoName });
      if (kind !== "export") bindings.set(alias ?? protoName, target);
      const expected =
        target.path === undefined ? path : importPath(path, target.path);
      const resolved =
        expected !== undefined && paths.get(target.name) === expected;
      links.push({
        kind,
        name: target.name,
        path: resolved ? expected : target.path,
        ...(alias && { alias }),
        ...(kind === "instance" &&
          alias && {
            instanceName: module.name + "::" + alias,
            parameters: decl.overrides
              .map(([param, expr]) => {
                const { start, end } = range(expr);
                return param.name + " = " + source.slice(start, end);
              })
              .join(", "),
          }),
        resolved,
        ...range(decl),
      });
    }
    return { name: module.name, path, ...range(module), links };
  });
}
