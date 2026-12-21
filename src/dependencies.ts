import type {
  QuintEx,
  QuintModule,
} from "@informalsystems/quint/dist/src/ir/quintIr";
import type { LookupTable } from "@informalsystems/quint/dist/src/names/base";

type Site = { name: string; start: number; end: number };
export type Ref = Site & { via?: Site[] };
type Write = Ref & { inputs: Ref[] };
export type Dependencies = {
  variables: Ref[];
  actions: (Ref & { reads: Ref[]; writes: Write[] })[];
  checks: (Ref & { kind: "invariant" | "val"; reads: Ref[] })[];
};

function unique(refs: Ref[]) {
  const seen = new Set<string>();
  return refs.filter(({ name }) => {
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
}

export function dependencies(
  module: QuintModule,
  modules: QuintModule[],
  table: LookupTable,
  range: (expr: { id: bigint }) => { start: number; end: number },
): Dependencies {
  const variables = new Map<bigint, Ref>();
  const used = new Set<bigint>();
  for (const owner of modules) {
    const local = owner.id === module.id;
    for (const decl of owner.declarations) {
      if (decl.kind !== "var") continue;
      const name = local ? decl.name : owner.name + "::" + decl.name;
      variables.set(decl.id, { name, ...range(decl) });
      if (local) used.add(decl.id);
    }
  }

  function variable(expr: QuintEx) {
    const target = table.get(expr.id);
    if (target?.kind !== "var") return;
    const ref = variables.get(target.id);
    if (ref) used.add(target.id);
    return ref;
  }

  const actions: Dependencies["actions"] = [];
  const checks: Dependencies["checks"] = [];
  for (const decl of module.declarations) {
    if (decl.kind !== "def") continue;
    const kind = decl.qualifier;
    if (
      kind !== "action" &&
      kind !== "invariant" &&
      kind !== "val" &&
      kind !== "pureval"
    )
      continue;
    const writes: Write[] = [];
    const active = new Set([decl.id]);
    const expanded = new Map<bigint, Ref[]>();
    function visit(expr: QuintEx, bindings: Map<bigint, Ref[]>): Ref[] {
      if (expr.kind === "lambda") return visit(expr.expr, bindings);
      if (expr.kind === "let") {
        if (expr.opdef.qualifier !== "nondet")
          return visit(expr.expr, bindings);
        const choices = visit(expr.opdef.expr, bindings);
        const nested = new Map(bindings).set(expr.opdef.id, choices);
        return unique([...choices, ...visit(expr.expr, nested)]);
      }
      if (expr.kind !== "app" && expr.kind !== "name") return [];
      if (expr.kind === "app" && expr.opcode === "assign") {
        const [lhs, rhs] = expr.args;
        const output = variable(lhs);
        const inputs = visit(rhs, bindings);
        if (output) writes.push({ name: output.name, ...range(expr), inputs });
        return inputs;
      }
      const ref = variable(expr);
      if (ref) return [{ name: ref.name, ...range(expr) }];
      const args =
        expr.kind === "app" ? expr.args.map((arg) => visit(arg, bindings)) : [];
      const target = table.get(expr.id);
      if (!target) return unique(args.flat());
      const bound = bindings.get(target.id);
      if (bound) return bound;
      if (target.kind !== "def" || active.has(target.id))
        return unique(args.flat());
      const reusable = !bindings.size && !args.length;
      const cached = reusable && expanded.get(target.id);
      if (cached) return cached;
      const nested = new Map(bindings);
      if (target.expr.kind === "lambda") {
        target.expr.params.forEach((param, i) =>
          nested.set(param.id, args[i] ?? []),
        );
      }
      active.add(target.id);
      const step = {
        name: target.name,
        start: range(target).start,
        end: range(target.expr).end,
      };
      const reads = visit(target.expr, nested).map((read) => ({
        ...read,
        via: [step, ...(read.via ?? [])],
      }));
      active.delete(target.id);
      if (reusable) expanded.set(target.id, reads);
      return unique([...args.flat(), ...reads]);
    }

    const ref = { name: decl.name, ...range(decl) };
    const reads = visit(decl.expr, new Map());
    if (kind === "action") actions.push({ ...ref, reads, writes });
    else
      checks.push({
        ...ref,
        end: range(decl.expr).end,
        kind: kind === "invariant" ? kind : "val",
        reads,
      });
  }
  return {
    variables: [...variables]
      .filter(([id]) => used.has(id))
      .map(([, ref]) => ref),
    actions,
    checks,
  };
}
