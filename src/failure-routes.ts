import type { Route } from "./routes";
import type { Space } from "./space";

export function failureRoutes(
  space: Space,
  current: Route,
  incidents: number[],
  at: number,
  pinned?: Route,
) {
  const failed = new Set(space.check?.violations);
  const cases: { route: Route; id: number; label: string }[] = [];
  const seen = new Set<string>();
  function add(route: Route, source = "") {
    const key = route.root + "/" + route.edges.join(",");
    if (seen.has(key)) return;
    seen.add(key);
    const last = space.edges[route.edges.at(-1) ?? -1];
    const id = last?.to ?? route.root;
    const label =
      source +
      "S" +
      id +
      " · " +
      (last ? "S" + last.from + " → " + last.label : "Initial") +
      " · Step " +
      route.edges.length;
    cases.push({ route, id, label });
  }
  function prefix(route: Route, length: number, source: string) {
    add({ root: route.root, edges: route.edges.slice(0, length) }, source);
  }
  prefix(current, at, "Current · ");
  if (pinned) {
    if (failed.has(pinned.root)) prefix(pinned, 0, "Pinned · ");
    pinned.edges.forEach((index, i) => {
      const { from, to } = space.edges[index];
      if (!failed.has(from) && failed.has(to))
        prefix(pinned, i + 1, "Pinned · ");
    });
  }
  for (const i of incidents) prefix(current, i, "Path · ");

  const parents = new Map<number, number>();
  space.edges.forEach(({ from, to }, i) => {
    if (
      !parents.has(to) &&
      space.nodes[from].depth + 1 === space.nodes[to].depth
    )
      parents.set(to, i);
  });
  const start = cases.length;
  for (const root of space.roots)
    if (failed.has(root)) add({ root, edges: [] });
  space.edges.forEach(({ from, to }, i) => {
    if (failed.has(from) || !failed.has(to)) return;
    const edges = [i];
    let root = from;
    while (parents.has(root)) {
      const edge = parents.get(root)!;
      edges.push(edge);
      root = space.edges[edge].from;
    }
    add({ root, edges: edges.reverse() });
  });
  const action = (c: (typeof cases)[number]) =>
    space.edges[c.route.edges.at(-1) ?? -1]?.label;
  const similar = (c: (typeof cases)[number]) =>
    Number(action(c) === action(cases[0]));
  return cases
    .slice(0, start)
    .concat(cases.slice(start).sort((a, b) => similar(b) - similar(a)));
}
