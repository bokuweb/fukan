import type { Space } from "./space";

export function layers(
  space: Space,
  vertical: boolean,
  width: number,
  height: number,
  spread = false,
) {
  const children = space.nodes.map((): number[] => []);
  const placed = new Set(space.roots);
  for (const { from, to } of space.edges) {
    if (
      !placed.has(to) &&
      space.nodes[to].depth === space.nodes[from].depth + 1
    ) {
      children[from].push(to);
      placed.add(to);
    }
  }
  const slots: number[] = [];
  let leaves = 0;
  function place(id: number) {
    const row = children[id];
    if (!row.length) {
      slots[id] = leaves + 0.5;
      leaves++;
      return;
    }
    for (const child of row) place(child);
    slots[id] = (slots[row[0]] + slots[row[row.length - 1]]) / 2;
  }
  space.roots.forEach(place);
  const original = spread ? slots.slice() : undefined;
  const levels: number[][] = [];
  space.nodes.forEach(({ depth }, id) => (levels[depth] ??= []).push(id));
  for (const row of levels) {
    row.sort((a, b) => slots[a] - slots[b]);
    let previous = slots[row[0]],
      position = 0;
    for (const id of row) {
      const slot = slots[id];
      position += Math.min(slot - previous, 2);
      previous = slot;
      slots[id] = position;
    }
    for (const id of row) slots[id] += (leaves - position) / 2;
  }
  const breadth = (vertical ? width : height) + 44;
  const stride = vertical ? height + 84 : width + 158;
  const span = leaves * breadth;
  const length = levels.length * stride;
  const point = (advance: number, cross: number) =>
    vertical ? { x: cross, y: advance } : { x: advance, y: cross };
  const centers = space.nodes.map(({ depth }, i) => ({
    advance: stride * (depth + 0.5),
    cross: slots[i] * breadth,
  }));
  const nodes = centers.map(({ advance, cross }) => ({
    ...point(advance, cross),
    width,
    height,
  }));
  const groups = centers.map(() => 0);
  const indices = space.edges.map(({ from }) => groups[from]++);
  const half = (vertical ? height : width) / 2;
  const edges = space.edges.map(({ from, to }, i) => {
    const a = centers[from],
      b = centers[to];
    const delta = (indices[i] - (groups[from] - 1) / 2) * (vertical ? 108 : 34);
    if (from === to)
      return { ...point(a.advance, a.cross + breadth / 2 + 18), points: [] };
    if (b.advance <= a.advance) {
      const via = a.advance + stride / 2;
      const lane = a.cross + breadth / 2;
      const end = b.advance + stride / 2;
      return {
        ...point(via, a.cross + delta),
        points: [
          point(a.advance + half, a.cross),
          point(via, a.cross),
          point(via, lane),
          point(end, lane),
          point(end, b.cross),
          point(b.advance + half, b.cross),
        ],
      };
    }
    const mid = (a.advance + b.advance) / 2;
    const gap = b.cross - a.cross;
    const offset =
      Math.abs(gap) < breadth / 2
        ? delta
        : Math.sign(gap) * Math.min(breadth / 2, Math.abs(gap) / 2);
    const tag = point(mid, a.cross + offset);
    return {
      ...tag,
      points: [
        point(a.advance + half, a.cross),
        point(mid, a.cross),
        tag,
        point(mid, b.cross),
        point(b.advance - half, b.cross),
      ],
    };
  });
  const branches =
    original &&
    nodes.map((node, i) => ({
      ...node,
      ...point(centers[i].advance, original[i] * breadth),
    }));
  return {
    levels,
    branches,
    nodes,
    edges,
    width: vertical ? span : length,
    height: vertical ? length : span,
  };
}
