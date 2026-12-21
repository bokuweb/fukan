import type { QuintEx } from "@informalsystems/quint/dist/src/ir/quintIr";
import type { QuintType } from "@informalsystems/quint/dist/src/ir/quintTypes";
import type { LookupTable } from "@informalsystems/quint/dist/src/names/base";
import type { Assignment, sourceRanges } from "./provenance";
import { definition, fieldPath, type Bindings } from "./guards";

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

function leaf(type: QuintType, suffix: string[] = []): boolean {
  for (const key of suffix) {
    if (type.kind !== "rec" || type.fields.kind !== "row") return false;
    const field = type.fields.fields.find((field) => field.fieldName === key);
    if (!field) return false;
    type = field.fieldType;
  }
  return ["int", "str", "bool", "list", "set", "fun", "tup"].includes(
    type.kind,
  );
}

export function assignments(
  step: QuintEx,
  table: LookupTable,
  source: string,
  range: ReturnType<typeof sourceRanges>,
): Assignment[] {
  const result: Assignment[] = [];
  let remaining = 512;

  function reads(
    expr: QuintEx,
    bindings: Bindings,
    inputs: Set<string>,
    suffix: string[] = [],
  ): boolean {
    if (--remaining < 0) return false;
    const resolved = definition(table, expr, bindings);
    if (resolved)
      return reads(resolved.body, resolved.bindings, inputs, suffix);
    if (expr.kind === "name") {
      const variable = table.get(expr.id);
      if (variable?.kind !== "var" || !leaf(variable.typeAnnotation, suffix))
        return false;
      inputs.add(fieldPath([variable.name, ...suffix]));
      return true;
    }
    if (expr.kind === "app") {
      const [base, key] = expr.args;
      if (expr.opcode === "field" && key?.kind === "str")
        return reads(base, bindings, inputs, [key.value, ...suffix]);
      return (
        !suffix.length &&
        strictOperators.has(expr.opcode) &&
        expr.args.every((arg) => reads(arg, bindings, inputs))
      );
    }
    return (
      !suffix.length &&
      (expr.kind === "int" || expr.kind === "str" || expr.kind === "bool")
    );
  }

  function visit(expr: QuintEx, bindings: Bindings): void {
    if (--remaining < 0) return;
    const resolved = definition(table, expr, bindings);
    if (resolved) return visit(resolved.body, resolved.bindings);
    if (expr.kind !== "app") return;
    if (expr.opcode === "actionAll") {
      for (const arg of expr.args) visit(arg, bindings);
      return;
    }
    if (expr.opcode !== "assign") return;
    const [left, right] = expr.args;
    const variable = table.get(left.id);
    if (variable?.kind !== "var" || !leaf(variable.typeAnnotation)) return;
    const inputs = new Set<string>();
    if (!reads(right, bindings, inputs)) return;
    const { start, end } = range(expr);
    const copy =
      right.kind === "name" && table.get(right.id)?.id === variable.id;
    result.push({
      target: fieldPath([variable.name]),
      inputs: [...inputs],
      expression: source.slice(start, end),
      ...(copy && { copy }),
    });
  }

  visit(step, new Map());
  return result;
}
