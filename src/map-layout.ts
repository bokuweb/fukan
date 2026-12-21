import type { Space } from "./space";

export function layers(
  space: Space,
  vertical: boolean,
  width: number,
  height: number,
) {
  const rows = new Map<number, number>();
  const slots = space.nodes.map(({ depth }) => {
    const index = rows.get(depth) ?? 0;
    rows.set(depth, index + 1);
    return index;
  });
  const breadth = (vertical ? width : height) + 44;
  const stride = vertical ? height + 84 : width + 158;
  const span = Math.max(...rows.values()) * breadth;
  const length = (Math.max(...rows.keys()) + 1) * stride;
  const point = (advance: number, cross: number) =>
    vertical ? { x: cross, y: advance } : { x: advance, y: cross };
  const centers = space.nodes.map(({ depth }, i) => ({
    advance: stride * (depth + 0.5),
    cross: span / 2 + (slots[i] - (rows.get(depth)! - 1) / 2) * breadth,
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
    const tag = point(mid, a.cross + delta);
    return {
      ...tag,
      points: [
        point(a.advance + half, a.cross),
        point(mid - 16, a.cross + delta),
        point(mid + 16, a.cross + delta),
        point(b.advance - half, b.cross),
      ],
    };
  });
  return {
    nodes,
    edges,
    width: vertical ? span : length,
    height: vertical ? length : span,
  };
}
