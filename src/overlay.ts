import type { valueOrigin } from "./origins";
import type { Route } from "./routes";

export type Kind = "value" | "decision" | "guard";
export type Value = {
  step: number;
  name: string;
  value: string;
  explanation: string[];
  origin?: ReturnType<typeof valueOrigin>;
};
export type Link = { from: Value; to: Value; kind: Kind };
type Slice = {
  nodes: Value[];
  links: Link[];
  failure: Value;
  partial: boolean;
  unknown: boolean;
  route: Route;
};
type Status = "shared" | "changed" | "exclusive";
export type Group = {
  members: { node: Value; route: Route; tag: string }[];
  status: Status;
};
type Connection = {
  from: Group;
  to: Group;
  kind: Kind;
  tags: string[];
  status: Status;
};

export function align(slices: Slice[]) {
  const groups = new Map<string, Group>();
  const links: Connection[] = [];
  let unknown = slices.some((s) => s.unknown);
  slices.forEach(({ nodes, links: edges, failure, route }, index) => {
    const tag = "ABC"[index];
    const occurrences = new Map<string, number>();
    const mapped = new Map<Value, Group>();
    function key(node: Value) {
      if (node === failure) return "failure";
      if (!node.step) return JSON.stringify([node.name]);
      const { assignment, branch } = node.origin!;
      if (branch === undefined || !assignment?.expression) {
        unknown = true;
        return JSON.stringify([tag, node.name, node.step]);
      }
      if (assignment.inputs === null) unknown = true;
      const site = JSON.stringify([
        node.name,
        branch,
        assignment.start,
        assignment.expression,
      ]);
      const ordinal = occurrences.get(site) ?? 0;
      occurrences.set(site, ordinal + 1);
      return site + ordinal;
    }
    for (const node of [...nodes].sort((a, b) => b.step - a.step)) {
      const id = key(node);
      const group: Group = groups.get(id) ?? { members: [], status: "shared" };
      group.members.push({ node, route, tag });
      groups.set(id, group);
      mapped.set(node, group);
    }
    for (const edge of edges) {
      const from = mapped.get(edge.from)!;
      const to = mapped.get(edge.to)!;
      const { kind } = edge;
      const link = links.find(
        (e) => e.from === from && e.to === to && e.kind === kind,
      );
      if (link) link.tags.push(tag);
      else links.push({ from, to, kind, tags: [tag], status: "shared" });
    }
  });
  const nodes = [...groups.values()];
  for (const group of nodes) {
    const signatures = new Set(
      group.members.map(({ node }) =>
        JSON.stringify([node.value, node.explanation]),
      ),
    );
    if (group.members.length < slices.length) group.status = "exclusive";
    else if (signatures.size > 1) group.status = "changed";
  }
  for (const link of links) {
    if (link.tags.length < slices.length) link.status = "exclusive";
    else if (link.from.status === "changed") link.status = "changed";
  }
  return {
    nodes,
    links,
    failure: groups.get("failure")!,
    partial: slices.some((s) => s.partial),
    unknown,
  };
}
