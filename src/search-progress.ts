import type { Space } from "./space";

export const rows = 32;
export const slots = 101 * rows;

export function searchProgress(space: Space) {
  let indexed = 0,
    linked = 0,
    checked = 0;
  let levels: number[] = [];
  let widths: number[] = [];
  let ranks = new Uint32Array(0);
  let parents = new Uint32Array(0);
  let links = new Set<number>();
  let failures = new Map<number, number>();
  function addFailure(key: number, count = 1) {
    failures.set(key, (failures.get(key) ?? 0) + count);
  }
  function slot(id: number) {
    const depth = space.nodes[id].depth;
    return depth * rows + Math.floor(ranks[id] / widths[depth]);
  }

  function compact(previous: number[]) {
    const move = (key: number) => {
      const depth = Math.floor(key / rows);
      return (
        depth * rows +
        Math.floor(((key % rows) * previous[depth]) / widths[depth])
      );
    };
    const merged = new Set<number>();
    for (const edge of links)
      merged.add(move(Math.floor(edge / slots)) * slots + move(edge % slots));
    links = merged;
    const prior = failures;
    failures = new Map();
    for (const [key, count] of prior) addFailure(move(key), count);
  }

  return (expanded: number, depthsChanged: boolean) => {
    if (depthsChanged) {
      indexed = linked = checked = 0;
      levels = [];
      widths = [];
      links.clear();
      failures.clear();
    }
    if (space.nodes.length > ranks.length) {
      const size = 2 ** Math.ceil(Math.log2(space.nodes.length));
      const grow = (old: Uint32Array) => {
        const next = new Uint32Array(size);
        next.set(old);
        return next;
      };
      ranks = grow(ranks);
      parents = grow(parents);
    }
    while (indexed < space.nodes.length) {
      const depth = space.nodes[indexed].depth;
      ranks[indexed++] = levels[depth] ?? 0;
      levels[depth] = (levels[depth] ?? 0) + 1;
    }
    const previous = widths.slice();
    levels.forEach((count, depth) => {
      widths[depth] ??= 1;
      while (count > widths[depth] * rows) widths[depth] *= 2;
    });
    if (previous.some((width, d) => width !== widths[d])) compact(previous);
    while (linked < space.edges.length) {
      const { from, to } = space.edges[linked++];
      if (space.nodes[from].depth + 1 === space.nodes[to].depth)
        parents[to] = from;
      links.add(slot(from) * slots + slot(to));
      if (links.size > 8192 && widths.some((width, d) => width < levels[d])) {
        const old = widths;
        widths = widths.map((width) => width * 2);
        compact(old);
      }
    }
    const violations = space.check?.violations;
    if (violations)
      while (checked < violations.length)
        addFailure(slot(violations[checked++]));
    const latest = space.edges.at(-1)?.to ?? indexed - 1;
    const path: number[] = [];
    for (let id = latest; id >= 0; id = parents[id]) {
      path.push(slot(id));
      if (!space.nodes[id].depth) break;
    }
    return {
      expanded,
      levels: levels.slice(),
      states: indexed,
      transitions: linked,
      violations: violations?.length,
      graph: {
        sizes: levels.map((count, depth) => Math.ceil(count / widths[depth])),
        links: Uint32Array.from(links),
        widths: widths.slice(),
        failures: [...failures.keys()],
        failureCounts: [...failures.values()],
        latest,
        path: path.reverse(),
      },
    };
  };
}

export type SearchProgress = ReturnType<ReturnType<typeof searchProgress>>;
