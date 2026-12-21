import type { Space } from "./space";

export const maxStates = 1024;
export const maxTransitions = 2048;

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
