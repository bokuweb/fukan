import type {
  QuintEx,
  QuintModule,
} from "@informalsystems/quint/dist/src/ir/quintIr";
import type { LookupTable } from "@informalsystems/quint/dist/src/names/base";
import type { SourceMap } from "@informalsystems/quint/dist/src/parsing/quintParserFrontend";
import { sourceRanges } from "./provenance";

export type Spec = { name: string; actions: SpecNode[] };
export type SpecNode = {
  id: string;
  kind:
    | "action"
    | "any"
    | "all"
    | "if"
    | "nondet"
    | "call"
    | "guard"
    | "update"
    | "unsupported";
  label: string;
  start: number;
  end: number;
  children: SpecNode[];
  target?: string;
};

export function structure(
  source: string,
  sourceMap: SourceMap,
  module: QuintModule,
  table: LookupTable,
): Spec {
  const range = sourceRanges(source, sourceMap);
  function node(
    expr: { id: bigint },
    kind: SpecNode["kind"],
    label?: string,
    children: SpecNode[] = [],
  ): SpecNode {
    const { start, end } = range(expr);
    if (!(end > start)) throw Error("Missing source range for " + kind);
    return {
      id: String(expr.id),
      kind,
      label: label ?? source.slice(start, end),
      start,
      end,
      children,
    };
  }
  const actions = module.declarations.flatMap((d) =>
    d.kind === "def" && d.qualifier === "action" ? [d] : [],
  );
  const ids = new Set(actions.map((d) => d.id));
  function body(expr: QuintEx): SpecNode {
    const target = table.get(expr.id);
    if (target && ids.has(target.id))
      return { ...node(expr, "call"), target: String(target.id) };
    if (expr.kind === "let" && expr.opdef.qualifier === "nondet") {
      const binding = range(expr.opdef.expr);
      return node(
        expr,
        "nondet",
        source.slice(range(expr).start, binding.end),
        [body(expr.expr)],
      );
    }
    if (expr.kind === "app") {
      switch (expr.opcode) {
        case "actionAny":
          return node(expr, "any", "any", expr.args.map(body));
        case "actionAll":
          return node(expr, "all", "all", expr.args.map(body));
        case "ite":
          return node(expr, "if", "if", expr.args.map(body));
        case "assign":
          return node(expr, "update");
      }
      if (
        [
          "eq",
          "neq",
          "ilt",
          "igt",
          "ilte",
          "igte",
          "and",
          "or",
          "not",
          "in",
          "contains",
          "field",
        ].includes(expr.opcode)
      )
        return node(expr, "guard");
    }
    if (expr.kind === "bool" || expr.kind === "name")
      return node(expr, "guard");
    return node(expr, "unsupported");
  }
  const roots: SpecNode[] = [];
  for (const action of actions) {
    const expr = action.expr.kind === "lambda" ? action.expr.expr : action.expr;
    roots.push(node(action, "action", action.name, [body(expr)]));
  }
  return {
    name: module.name,
    actions: roots.sort((a, b) => a.start - b.start),
  };
}
