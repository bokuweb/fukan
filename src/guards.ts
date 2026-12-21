import type { QuintEx } from "@informalsystems/quint/dist/src/ir/quintIr";
import type { LookupTable } from "@informalsystems/quint/dist/src/names/base";
import type { Guard, sourceRanges } from "./provenance";
import { record, show, type State } from "./trace";

type Bindings = Map<bigint, unknown>;

function display(value: unknown) {
  return typeof value === "bigint" ? String(value) : show(value);
}

function compare(op: string, a: unknown, b: unknown) {
  if (
    typeof a !== typeof b ||
    !["string", "boolean", "bigint"].includes(typeof a)
  )
    return;
  if (op === "eq") return [a === b, ""] as const;
  if (op === "neq") return [a !== b, "≠ "] as const;
  if (typeof a !== "bigint" || typeof b !== "bigint") return;
  switch (op) {
    case "ilt":
      return [a < b, "< "] as const;
    case "ilte":
      return [a <= b, "≤ "] as const;
    case "igt":
      return [a > b, "> "] as const;
    case "igte":
      return [a >= b, "≥ "] as const;
  }
}

function group(
  operator: NonNullable<Guard["operator"]>,
  children: Guard[],
): Guard {
  if (!children.length) return { status: "unknown" };
  const pass = children.some((g) => g.status === "passed");
  const fail = children.some((g) => g.status === "failed");
  const unknown = children.some((g) => g.status === "unknown");
  function result(): Guard["status"] {
    if (operator === "not")
      return pass ? "failed" : fail ? "passed" : "unknown";
    if (operator === "all")
      return fail ? "failed" : unknown ? "unknown" : "passed";
    return pass ? "passed" : unknown ? "unknown" : "failed";
  }
  return { operator, children, status: result() };
}

export function explainGuard(
  step: QuintEx,
  state: State,
  table: LookupTable,
  source: string,
  range: ReturnType<typeof sourceRanges>,
): Guard {
  let remaining = 512;
  function definition(expr: QuintEx, bindings: Bindings) {
    const def = table.get(expr.id);
    if (def?.kind !== "def") return;
    if (def.expr.kind !== "lambda") return { body: def.expr, bindings };
    if (expr.kind !== "app" || def.expr.params.length !== expr.args.length)
      return;
    const nested = new Map(bindings);
    def.expr.params.forEach((p, i) =>
      nested.set(p.id, read(expr.args[i], bindings)),
    );
    return { body: def.expr.expr, bindings: nested };
  }

  function read(expr: QuintEx, bindings: Bindings): unknown {
    if (--remaining < 0) return;
    if (expr.kind === "int" || expr.kind === "str" || expr.kind === "bool")
      return expr.value;
    const target = definition(expr, bindings);
    if (target) return read(target.body, target.bindings);
    if (expr.kind === "name") {
      const def = table.get(expr.id);
      if (def?.kind === "param") return bindings.get(def.id);
      if (def?.kind === "var" && Object.hasOwn(state, def.name))
        return scalar(state[def.name]);
    }
    if (expr.kind !== "app" || !expr.args.length) return;
    const [left, right] = expr.args;
    const a = read(left, bindings);
    if (
      expr.opcode === "field" &&
      record(a) &&
      right.kind === "str" &&
      Object.hasOwn(a, right.value)
    )
      return scalar(a[right.value]);
    if (typeof a !== "bigint") return;
    if (expr.opcode === "iuminus") return -a;
    if (!right) return;
    const b = read(right, bindings);
    if (typeof b !== "bigint") return;
    switch (expr.opcode) {
      case "iadd":
        return a + b;
      case "isub":
        return a - b;
      case "imul":
        return a * b;
    }
  }

  function visit(expr: QuintEx, bindings: Bindings): Guard | undefined {
    if (--remaining < 0) return { status: "unknown" };
    if (expr.kind === "app" && expr.opcode === "assign") return;
    const target = definition(expr, bindings);
    if (target) return visit(target.body, target.bindings);
    const site = range(expr);
    const leaf = { ...site, expression: source.slice(site.start, site.end) };
    if (expr.kind === "app") {
      const { opcode, args } = expr;
      if (
        opcode === "actionAll" ||
        opcode === "and" ||
        opcode === "or" ||
        opcode === "not" ||
        opcode === "actionAny"
      ) {
        const all = opcode === "actionAll" || opcode === "and";
        const children: Guard[] = [];
        for (const arg of args) {
          const guard = visit(arg, bindings);
          if (guard) children.push(guard);
          else if (!all) children.push({ status: "unknown" });
        }
        if (all && children.length <= 1) return children[0];
        return group(all ? "all" : opcode === "not" ? "not" : "any", children);
      }
      if (args.length === 2) {
        const a = read(args[0], bindings);
        const b = read(args[1], bindings);
        const result = compare(opcode, a, b);
        if (result)
          return {
            ...leaf,
            status: result[0] ? "passed" : "failed",
            actual: display(a),
            expected: result[1] + display(b),
          };
      }
    }
    const value = read(expr, bindings);
    if (typeof value === "boolean")
      return {
        ...leaf,
        status: value ? "passed" : "failed",
        actual: display(value),
        expected: "true",
      };
    return { ...leaf, status: "unknown" };
  }
  const guard = visit(step, new Map()) ?? { status: "unknown" };
  if (
    step.kind === "name" ||
    (step.kind === "app" && table.get(step.id)?.kind === "def")
  ) {
    const { start, end } = range(step);
    guard.label = source.slice(start, end);
  }
  return guard;
}

function scalar(value: unknown) {
  return record(value) && typeof value["#bigint"] === "string"
    ? BigInt(value["#bigint"])
    : value;
}
