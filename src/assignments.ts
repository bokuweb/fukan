import type { QuintEx } from "@informalsystems/quint/dist/src/ir/quintIr";
import { record, type State } from "./trace";
import type { LookupTable } from "@informalsystems/quint/dist/src/names/base";
import type { Assignment, Guard, sourceRanges } from "./provenance";
import { definition, explainGuard, fieldPath, type Bindings } from "./guards";

const strictOperators = new Set([
  "iadd",
  "isub",
  "imul",
  "idiv",
  "imod",
  "ipow",
  "iuminus",
  "ilt",
  "ilte",
  "igt",
  "igte",
  "eq",
  "neq",
  "not",
]);

function isRecord(value: unknown): value is State {
  return (
    record(value) && !Object.keys(value).some((key) => key.startsWith("#"))
  );
}

export function assignments(
  step: QuintEx,
  state: State,
  table: LookupTable,
  source: string,
  range: ReturnType<typeof sourceRanges>,
): Assignment[] {
  const result: Assignment[] = [];
  let remaining = 512;

  function select(args: QuintEx[], bindings: Bindings, decisions: Guard[]) {
    const guard = explainGuard(args[0], state, table, source, range, bindings);
    if (guard.status !== "passed" && guard.status !== "failed") return;
    decisions.push(guard);
    return args[guard.status === "passed" ? 1 : 2];
  }

  function write(
    name: string,
    right: QuintEx,
    bindings: Bindings,
    site: { start: number; end: number },
    conditions: Guard[],
    suffix: string[] = [],
    current: unknown = state[name],
  ) {
    if (--remaining < 0) return;
    if (isRecord(current)) {
      for (const key of Object.keys(current))
        write(
          name,
          right,
          bindings,
          site,
          conditions,
          [...suffix, key],
          current[key],
        );
      return;
    }
    const target = fieldPath([name, ...suffix]);
    const decisions = [...conditions];
    const inputs = new Set<string>();
    let copy = true;

    function reads(expr: QuintEx, scope: Bindings, path: string[]): boolean {
      if (--remaining < 0) return false;
      const resolved = definition(table, expr, scope);
      if (resolved) return reads(resolved.body, resolved.bindings, path);
      if (expr.kind === "name") {
        const variable = table.get(expr.id);
        if (variable?.kind !== "var") return false;
        let value = state[variable.name];
        for (const key of path) {
          if (!isRecord(value) || !Object.hasOwn(value, key)) return false;
          value = value[key];
        }
        if (value === undefined || isRecord(value)) return false;
        const input = fieldPath([variable.name, ...path]);
        inputs.add(input);
        if (input !== target) copy = false;
        return true;
      }
      if (expr.kind === "app") {
        const { args, opcode } = expr;
        const [base, key, replacement] = args;
        if (opcode === "ite") {
          const arm = select(args, scope, decisions);
          return !!arm && reads(arm, scope, path);
        }
        if (opcode === "field" && key?.kind === "str")
          return reads(base, scope, [key.value, ...path]);
        if (opcode === "with" && key?.kind === "str" && path.length)
          return key.value === path[0]
            ? reads(replacement, scope, path.slice(1))
            : reads(base, scope, path);
        if (opcode === "Rec" && path.length) {
          for (let i = 0; i < args.length; i += 2) {
            const field = args[i];
            if (field.kind === "str" && field.value === path[0])
              return reads(args[i + 1], scope, path.slice(1));
          }
          return false;
        }
        copy = false;
        return (
          !path.length &&
          strictOperators.has(opcode) &&
          args.every((arg) => reads(arg, scope, []))
        );
      }
      copy = false;
      return (
        !path.length &&
        (expr.kind === "int" || expr.kind === "str" || expr.kind === "bool")
      );
    }

    const known = reads(right, bindings, suffix);
    if (!known && !decisions.length) return;
    result.push({
      target,
      inputs: known ? [...inputs] : null,
      start: site.start,
      expression: source.slice(site.start, site.end),
      ...(decisions.length ? { decisions } : copy && { copy }),
    });
  }

  function visit(expr: QuintEx, bindings: Bindings, decisions: Guard[]): void {
    if (--remaining < 0) return;
    const resolved = definition(table, expr, bindings);
    if (resolved) return visit(resolved.body, resolved.bindings, decisions);
    if (expr.kind !== "app") return;
    if (expr.opcode === "actionAll") {
      for (const arg of expr.args) visit(arg, bindings, decisions);
      return;
    }
    if (expr.opcode === "ite") {
      const nested = [...decisions];
      const arm = select(expr.args, bindings, nested);
      if (arm) visit(arm, bindings, nested);
      return;
    }
    if (expr.opcode !== "assign") return;
    const [left, right] = expr.args;
    const variable = table.get(left.id);
    if (variable?.kind !== "var" || !Object.hasOwn(state, variable.name))
      return;
    write(variable.name, right, bindings, range(expr), decisions);
  }

  visit(step, new Map(), []);
  return result;
}
