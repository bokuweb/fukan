import { valueOrigin } from "./origins.ts";
import type { Guard, Provenance } from "./provenance";
import { path, type Route } from "./routes.ts";
import type { Space } from "./space";
import { fields, show } from "./trace.ts";

type Fact = {
  kind: "clause" | "assignment" | "decision" | "guard";
  key: string;
  label: string;
  occurrences: Map<string, Map<string, string> | undefined>;
};

function expression(test: Guard, sites: unknown[]): string {
  sites.push([test.start, test.end, test.fields]);
  if (!test.operator) return test.expression ?? "?";
  const parts = (test.children ?? []).map((child) => expression(child, sites));
  return test.operator === "not"
    ? "NOT (" + parts[0] + ")"
    : "(" + parts.join(test.operator === "all" ? " AND " : " OR ") + ")";
}

export function failureEvidence(space: Space, route: Route, data?: Provenance) {
  const ids = path(space, route);
  const end = route.edges.length;
  const last = fields(space.nodes[ids[end]].state);
  const values = new Map<string, string>();
  const facts: Fact[] = [];
  const check = data?.byCheck?.[ids[end]];
  if (!data || check?.status !== "failed") {
    for (const [field, value] of last) values.set(field, show(value));
    return { facts, values, partial: true };
  }

  const sites = new Map<string, Fact>();
  let partial = false;
  function add(
    kind: Fact["kind"],
    site: unknown[],
    label: string,
    detail: string,
    reads?: Map<string, string>,
  ) {
    const key = JSON.stringify([kind, ...site, label]);
    let fact = sites.get(key);
    if (!fact) {
      fact = { kind, key, label, occurrences: new Map() };
      sites.set(key, fact);
      facts.push(fact);
    }
    fact.occurrences.set(detail, reads);
  }

  function witnesses(
    test: Guard,
    visit: (leaf: Guard, negated: boolean) => void,
    negated = false,
  ) {
    if (test.children) {
      const invert = test.operator === "not";
      for (const child of test.children) {
        if (child.status === "unknown" || child.status === "unevaluated")
          partial = true;
        else if ((child.status === test.status) !== invert)
          witnesses(child, visit, invert ? !negated : negated);
      }
    } else if (test.expression) visit(test, negated);
    else partial = true;
  }

  function describe(state: Map<string, unknown>, names: string[]) {
    return names.map((name) => name + " = " + show(state.get(name))).join(", ");
  }
  witnesses(check, (leaf, negated) => {
    const inputs = leaf.fields ?? [];
    for (const input of inputs) values.set(input, show(last.get(input)));
    add(
      "clause",
      [
        data.checkInstance,
        data.checkStart,
        leaf.start,
        leaf.end,
        inputs,
        negated,
      ],
      negated ? "NOT (" + leaf.expression + ")" : leaf.expression!,
      describe(last, inputs),
    );
  });

  const pending = new Map<string, [string, number]>();
  function enqueue(field: string, step: number) {
    if (!step) return;
    const key = step + ":" + field;
    if (pending.has(key)) return;
    if (pending.size >= 256) partial = true;
    else pending.set(key, [field, step]);
  }
  for (const field of values.keys()) enqueue(field, end);
  for (const [field, at] of pending.values()) {
    const { step, assignment, branch } = valueOrigin(data, route, field, at);
    if (!step) continue;
    if (branch === undefined) {
      partial = true;
      continue;
    }
    const edge = space.edges[route.edges[step - 1]];
    const before = fields(space.nodes[edge.from].state);
    const after = fields(space.nodes[edge.to].state);
    const location = "Step " + step + " · " + edge.label;
    const source = [branch, data.branches[branch].start];
    const site = [...source, field, assignment?.start, assignment?.expression];
    if (assignment) {
      add(
        "assignment",
        site,
        assignment.expression,
        location + " · " + describe(after, [field]),
        new Map(
          assignment.inputs?.map((name) => [name, show(before.get(name))]),
        ),
      );
      if (!assignment.inputs) partial = true;
      for (const input of assignment.inputs ?? []) enqueue(input, step - 1);
    } else partial = true;
    function condition(test: Guard, kind: "guard" | "decision", index: number) {
      if (test.status !== "passed" && test.status !== "failed") {
        partial = true;
        return;
      }
      const inputs = new Set<string>();
      const sites: unknown[] = [];
      witnesses(test, (leaf) => {
        for (const name of leaf.fields ?? []) inputs.add(name);
      });
      const arm =
        kind === "guard"
          ? ""
          : test.status === "passed"
            ? "Then · "
            : "Else · ";
      const label = arm + expression(test, sites);
      add(
        kind,
        [kind === "guard" ? source : site, index, sites],
        label,
        [location, describe(before, [...inputs])].filter(Boolean).join(" · "),
      );
      for (const input of inputs) enqueue(input, step - 1);
    }
    assignment?.decisions?.forEach((test, i) => condition(test, "decision", i));
    const guard = data.byState[edge.from][branch];
    if (guard.status === "passed") condition(guard, "guard", 0);
    else if (!guard.unguarded) partial = true;
  }
  return { facts, values, partial };
}
