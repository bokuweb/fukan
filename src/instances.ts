import type { ModuleInfo } from "./modules";

export function siteKey(ref: { start: number; instance?: number }) {
  return ref.instance === undefined
    ? String(ref.start)
    : ref.instance + ":" + ref.start;
}

export function bindingAt(graph: ModuleInfo[], instance?: number) {
  if (instance === undefined) return;
  for (const module of graph) {
    const link = module.links.find(
      (l) => l.kind === "instance" && l.start === instance,
    );
    if (link) return link;
  }
}
