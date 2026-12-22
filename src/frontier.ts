import type { Space } from "./space";

export const legacyLimits = { states: 1024, transitions: 2048 };
export const maxStates = 4096;
export const maxTransitions = 8192;

export function canExpand(space: Space, id: number) {
  const node = space.nodes[id];
  return (
    !!node &&
    node.depth < 100 &&
    (node.limit === "depth" ||
      node.limit === "states" ||
      node.limit === "transitions") &&
    space.nodes.length < maxStates &&
    space.edges.length < maxTransitions
  );
}
