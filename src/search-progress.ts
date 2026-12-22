import type { Space } from "./space";

export function searchProgress(space: Space) {
  let indexed = 0;
  let levels: number[] = [];
  return (expanded: number, depthsChanged: boolean) => {
    if (depthsChanged) {
      indexed = 0;
      levels = [];
    }
    while (indexed < space.nodes.length) {
      const depth = space.nodes[indexed++].depth;
      levels[depth] = (levels[depth] ?? 0) + 1;
    }
    return {
      expanded,
      levels: levels.slice(),
      states: indexed,
      transitions: space.edges.length,
      violations: space.check?.violations.length,
    };
  };
}

export type SearchProgress = ReturnType<ReturnType<typeof searchProgress>>;
