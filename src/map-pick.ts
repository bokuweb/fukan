type Marker = { x: number; y: number; width: number; height: number };

export function pickStates(
  levels: number[][],
  nodes: Marker[],
  failed: ReadonlySet<number>,
  vertical: boolean,
  sx: number,
  sy: number,
  px: number,
  py: number,
) {
  const cross = vertical ? "x" : "y",
    along = vertical ? "y" : "x";
  const scale = vertical ? sx : sy,
    stride = vertical ? sy : sx;
  const center = vertical ? px : py,
    depth = vertical ? py : px;
  const radius = Math.max(
    5,
    ((vertical ? nodes[0].width : nodes[0].height) * scale) / 2,
  );
  const band = Math.max(
    5,
    ((vertical ? nodes[0].height : nodes[0].width) * stride) / 2,
  );
  const hits: number[] = [],
    violations: number[] = [];
  let nearest = -1,
    best = Infinity;
  for (const row of levels) {
    const delta = nodes[row[0]][along] * stride - depth;
    if (Math.abs(delta) > band) continue;
    let lo = 0,
      hi = row.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (nodes[row[mid]][cross] * scale < center - radius) lo = mid + 1;
      else hi = mid;
    }
    for (let j = lo; j < row.length; j++) {
      const id = row[j],
        n = nodes[id];
      const distance = n[cross] * scale - center;
      if (distance > radius) break;
      const marked =
        failed.has(id) &&
        Math.abs(n.x * sx - px) <= Math.max(3.5, (n.width * sx) / 2) &&
        Math.abs(n.y * sy - py) <= Math.max(3.5, (n.height * sy) / 2);
      if (marked) {
        if (!violations.length) best = Infinity;
        violations.push(id);
      } else if (violations.length) continue;
      else hits.push(id);
      const d = delta * delta + distance * distance;
      if (d < best) {
        best = d;
        nearest = id;
      }
    }
  }
  return { ids: violations.length ? violations : hits, nearest };
}
