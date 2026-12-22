import type { Space } from "./space";

export const legacyCaps = [
  1024, 4096, 16384, 65536, 131072, 262144, 524288,
] as const;
export type BatchCaps = Partial<Record<number, (typeof legacyCaps)[number]>>;
export const maxStates = 1048576;
export const maxTransitions = 2 * maxStates;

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
