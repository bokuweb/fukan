import type { QuintModule } from "@informalsystems/quint/dist/src/ir/quintIr";

type Range = { start: number; end: number };
type Target = { name: string; path?: string };

export type ModuleInfo = Range & {
  name: string;
  links: (Range &
    Target & {
      kind: "import" | "instance" | "export";
      alias?: string;
      resolved: boolean;
    })[];
};

export function moduleGraph(
  modules: QuintModule[],
  range: (node: { id: bigint }) => Range,
): ModuleInfo[] {
  const local = new Set(modules.map((module) => module.name));
  return modules.map((module) => {
    const bindings = new Map<string, Target>();
    const links: ModuleInfo["links"] = [];
    for (const decl of module.declarations) {
      const { kind } = decl;
      if (kind !== "import" && kind !== "instance" && kind !== "export")
        continue;
      const { protoName, qualifiedName: alias } = decl;
      const path = kind === "export" ? undefined : decl.fromSource;
      const target =
        path !== undefined
          ? { name: protoName, path }
          : (bindings.get(protoName) ?? { name: protoName });
      if (kind !== "export") bindings.set(alias ?? protoName, target);
      links.push({
        kind,
        ...target,
        ...(alias && { alias }),
        resolved: target.path === undefined && local.has(target.name),
        ...range(decl),
      });
    }
    return { name: module.name, ...range(module), links };
  });
}
