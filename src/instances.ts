import type { ModuleInfo } from "./modules";

export function siteKey(ref: { start: number; instance?: string }) {
  return ref.instance === undefined
    ? String(ref.start)
    : ref.instance + ":" + ref.start;
}

export function bindingPath(graph: ModuleInfo[], instance?: string) {
  const links: ModuleInfo["links"] = [];
  if (!instance) return links;
  let [owner, ...segments] = instance.split("::");
  for (const segment of segments) {
    const link = graph
      .find((m) => m.name === owner)
      ?.links.find(
        (l) => l.kind === "instance" && (l.alias ?? l.name) === segment,
      );
    if (!link) break;
    links.push(link);
    owner = link.name;
  }
  return links;
}

export function parameters(graph: ModuleInfo[], instance?: string) {
  return bindingPath(graph, instance)
    .map((link) => link.parameters)
    .filter(Boolean)
    .join(" → ");
}

export function compactName(key: string, keys: string[]) {
  const parts = key.split("::");
  if (parts.length < 3) return key;
  const field = parts.at(-1)!;
  const siblings = keys.filter((k) => k !== key && k.endsWith("::" + field));
  for (let index = parts.length - 2; index >= 0; index--) {
    const label = parts[index] + "::" + field;
    if (
      !siblings.some((k) => k.split("::").slice(0, -1).includes(parts[index]))
    )
      return label;
  }
  return key;
}
