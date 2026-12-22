import { rows, slots, type SearchProgress } from "./search-progress";

export function drawLiveGraph(svg: SVGSVGElement, frame: SearchProgress) {
  const { sizes, links, failures, latest, path } = frame.graph;
  const width = Math.max(220, svg.clientWidth);
  const height = svg.clientHeight;
  const gap = (width - 24) / Math.max(1, sizes.length - 1);
  const x = (id: number) => 12 + gap * Math.floor(id / rows);
  function y(id: number) {
    const count = sizes[Math.floor(id / rows)];
    const step = (height - 28) / count;
    return Math.round(height / 2 + ((id % rows) - (count - 1) / 2) * step);
  }
  function curve(a: number, b: number) {
    const start = "M" + x(a) + " " + y(a);
    if (a === b) return start + "c-12 -15 12 -15 0 0";
    if (x(a) === x(b)) {
      const side = x(a) + (a < b ? 14 : -14);
      return `${start}C${side} ${y(a)} ${side} ${y(b)} ${x(b)} ${y(b)}`;
    }
    const mid = (x(a) + x(b)) / 2;
    if (x(a) > x(b))
      return `${start}Q${mid} ${(y(a) + y(b)) / 2 - 19} ${x(b)} ${y(b)}`;
    return `${start}C${mid} ${y(a)} ${mid} ${y(b)} ${x(b)} ${y(b)}`;
  }
  const dot = (key: number, radius: number) =>
    `M${x(key) - radius} ${y(key)}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 -${radius * 2} 0`;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute(
    "aria-label",
    `Live graph of ${frame.states} states and ${frame.transitions} transitions. Highlighted path to S${latest}.`,
  );
  let edges = "",
    returns = "",
    nodes = "",
    route = "";
  for (const link of links) {
    const from = Math.floor(link / slots),
      to = link % slots;
    if (from > to) returns += curve(from, to);
    else edges += curve(from, to);
  }
  sizes.forEach((count, d) => {
    for (let i = 0; i < count; i++)
      nodes += dot(d * rows + i, count > 16 ? 1.6 : 2.6);
  });
  for (let i = 1; i < path.length; i++) route += curve(path[i - 1], path[i]);
  const shape = (name: string, d: string) =>
    svg.querySelector(name)!.setAttribute("d", d);
  shape(".edges", edges);
  shape(".returns", returns);
  shape(".nodes", nodes);
  shape(".route", route);
  shape(".visited", path.map((id) => dot(id, 3)).join(""));
  shape(".halo", dot(path.at(-1)!, 9));
  shape(".failed", failures.map((id) => dot(id, 4)).join(""));
}
