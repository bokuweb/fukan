import type { Session } from "./session";
import { fields, show } from "./trace.ts";

type Change<T> = { name: string; before: T; after: T };

function selected({ space, route, cursor }: Session) {
  const id = cursor ? space.edges[route.edges[cursor - 1]].to : route.root;
  return fields(space.nodes[id].state);
}

export function sessionDiff(before: Session, after: Session) {
  const a = before.space;
  const b = after.space;
  const metrics: Change<number | undefined>[] = [
    { name: "States", before: a.nodes.length, after: b.nodes.length },
    { name: "Transitions", before: a.edges.length, after: b.edges.length },
    {
      name: "Violations",
      before: a.check?.violations.length,
      after: b.check?.violations.length,
    },
    {
      name: "Validation rounds",
      before: before.validations?.length ?? 0,
      after: after.validations?.length ?? 0,
    },
  ];
  const counts = metrics.map(({ name, before, after }) => {
    const differentChecks =
      name === "Violations" && a.check?.name !== b.check?.name;
    const delta =
      differentChecks || before === undefined || after === undefined
        ? undefined
        : after - before;
    return { name, before, after, delta };
  });
  const left = selected(before);
  const right = selected(after);
  const changes: Change<string>[] = [];
  for (const name of new Set([...left.keys(), ...right.keys()])) {
    const before = show(left.get(name));
    const after = show(right.get(name));
    if (before !== after) changes.push({ name, before, after });
  }
  return { counts, changes };
}
