import type {
  QuintEx,
  QuintModule,
} from "@informalsystems/quint/dist/src/ir/quintIr";
import type { LookupTable } from "@informalsystems/quint/dist/src/names/base";

type Site = { instance?: string; name: string; start: number; end: number };
export type Ref = Site & { via?: Site[] };
type Write = Ref & { inputs: Ref[] };
export type Dependencies = {
  variables: Ref[];
  actions: (Ref & { reads: Ref[]; writes: Write[] })[];
  checks: (Ref & { kind: "invariant" | "val"; reads: Ref[] })[];
};

function unique(refs: Ref[]) {
  const seen = new Set<string>();
  return refs.filter(({ name, instance }) => {
    const key = instance === undefined ? name : instance + ":" + name;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function dependencies(
  module: QuintModule,
  modules: QuintModule[],
  table: LookupTable,
  range: (expr: { id: bigint }) => { start: number; end: number },
  instance?: string,
): Dependencies {
  const variables = new Map<bigint, Ref>();
  const used = new Set<bigint>();
  const instances = new Map<string, Ref>();
  type Scope = { instance?: string; alias?: string };
  const localScope: Scope = instance === undefined ? {} : { instance };
  function scopeOf(expr: QuintEx, scope: Scope): Scope {
    const target = table.get(expr.id);
    const decl = target?.importedFrom;
    if (decl?.kind !== "instance") return scope;
    const segment = decl.qualifiedName ?? decl.protoName;
    const owner = scope.instance ?? target?.namespaces?.at(-1) ?? module.name;
    return {
      instance: owner + "::" + segment,
      alias: scope.alias ? scope.alias + "::" + segment : segment,
    };
  }
  for (const owner of modules) {
    const local = owner.id === module.id;
    for (const decl of owner.declarations) {
      if (decl.kind !== "var") continue;
      const name = local ? decl.name : owner.name + "::" + decl.name;
      const ref = { name, ...range(decl), ...localScope };
      variables.set(decl.id, ref);
      if (local) used.add(decl.id);
    }
  }

  function variable(expr: QuintEx, scope: Scope) {
    const target = table.get(expr.id);
    if (target?.kind !== "var") return;
    const ref = variables.get(target.id);
    if (!ref) return;
    const { instance, alias } = scopeOf(expr, scope);
    if (alias) {
      const name = alias + "::" + target.name;
      const qualified = { ...ref, name, instance };
      instances.set(instance + ":" + name, qualified);
      return qualified;
    }
    used.add(target.id);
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
    const expanded = new Map<string, Ref[]>();
    function visit(
      expr: QuintEx,
      bindings: Map<bigint, Ref[]>,
      scope: Scope,
    ): Ref[] {
      if (expr.kind === "lambda") return visit(expr.expr, bindings, scope);
      if (expr.kind === "let") {
        if (expr.opdef.qualifier !== "nondet")
          return visit(expr.expr, bindings, scope);
        const choices = visit(expr.opdef.expr, bindings, scope);
        const nested = new Map(bindings).set(expr.opdef.id, choices);
        return unique([...choices, ...visit(expr.expr, nested, scope)]);
      }
      if (expr.kind !== "app" && expr.kind !== "name") return [];
      if (expr.kind === "app" && expr.opcode === "assign") {
        const [lhs, rhs] = expr.args;
        const output = variable(lhs, scope);
        const inputs = visit(rhs, bindings, scope);
        if (output) writes.push({ ...output, ...range(expr), inputs });
        return inputs;
      }
      const ref = variable(expr, scope);
      if (ref) return [{ ...ref, ...range(expr) }];
      const args =
        expr.kind === "app"
          ? expr.args.map((arg) => visit(arg, bindings, scope))
          : [];
      const target = table.get(expr.id);
      if (!target) return unique(args.flat());
      const bound = bindings.get(target.id);
      if (bound) return bound;
      if (target.kind !== "def" || active.has(target.id))
        return unique(args.flat());
      const reusable = !bindings.size && !args.length;
      const inner = scopeOf(expr, scope);
      const key = target.id + ":" + inner.instance;
      const cached = reusable && expanded.get(key);
      if (cached) return cached;
      const nested = new Map(bindings);
      if (target.expr.kind === "lambda") {
        target.expr.params.forEach((param, i) =>
          nested.set(param.id, args[i] ?? []),
        );
      }
      active.add(target.id);
      const step = {
        ...(inner.instance === undefined ? {} : { instance: inner.instance }),
        name: inner.alias ? inner.alias + "::" + target.name : target.name,
        start: range(target).start,
        end: range(target.expr).end,
      };
      const reads = visit(target.expr, nested, inner).map((read) => ({
        ...read,
        via: [step, ...(read.via ?? [])],
      }));
      active.delete(target.id);
      if (reusable) expanded.set(key, reads);
      return unique([...args.flat(), ...reads]);
    }

    const ref = { name: decl.name, ...range(decl), ...localScope };
    const reads = visit(decl.expr, new Map(), localScope);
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
    variables: [
      ...[...variables].filter(([id]) => used.has(id)).map(([, ref]) => ref),
      ...instances.values(),
    ],
    actions,
    checks,
  };
}
