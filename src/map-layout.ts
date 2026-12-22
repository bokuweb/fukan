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
  const position = (slots: number[]) =>
    space.nodes.map(({ depth }, i) => {
      const advance = stride * (depth + 0.5);
      const cross = slots[i] * breadth;
      return vertical
        ? { x: cross, y: advance, width, height }
        : { x: advance, y: cross, width, height };
    });
  const nodes = position(slots);
  const branches = original && position(original);
  return {
    levels,
    branches,
    nodes,
    edge: routes(
      space.edges,
      nodes,
      vertical,
      stride,
      breadth,
      (vertical ? height : width) / 2,
    ),
    width: vertical ? span : length,
    height: vertical ? length : span,
  };
}

type Point = { x: number; y: number };
function routes(
  edges: Space["edges"],
  nodes: Point[],
  vertical: boolean,
  stride: number,
  breadth: number,
  half: number,
) {
  const point = (advance: number, cross: number) =>
    vertical ? { x: cross, y: advance } : { x: advance, y: cross };
  const groups = new Uint32Array(nodes.length);
  const indices = new Uint32Array(edges.length);
  edges.forEach(({ from }, i) => (indices[i] = groups[from]++));
  const center = ({ x, y }: Point) =>
    vertical ? { advance: y, cross: x } : { advance: x, cross: y };
  return (i: number) => {
    const { from, to } = edges[i];
    const a = center(nodes[from]),
      b = center(nodes[to]);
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
  };
}
