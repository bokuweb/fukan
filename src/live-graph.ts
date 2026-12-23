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
  let controls = views.get(svg);
  if (!controls) {
    controls = interactive(svg);
    views.set(svg, controls);
  }
  controls.update({ frame, x, y, width, height });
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

type Plot = {
  frame: SearchProgress;
  width: number;
  height: number;
  x(id: number): number;
  y(id: number): number;
};

const views = new WeakMap<SVGSVGElement, ReturnType<typeof interactive>>();

export function resetLiveGraph(svg: SVGSVGElement) {
  views.get(svg)?.reset();
}

function interactive(svg: SVGSVGElement) {
  let plot: Plot;
  let left = 0,
    top = 0,
    scale = 1;
  let selection: { depth: number; rank: number } | undefined;
  const tools = document.createElement("span");
  tools.className = "live-controls";
  const detail = document.createElement("span");
  detail.setAttribute("role", "status");
  tools.append(detail);
  svg.before(tools);
  svg.tabIndex = 0;
  svg.setAttribute(
    "aria-description",
    "Select dots with the arrow keys. Use plus or minus to zoom and zero to reset.",
  );
  const ring = document.createElementNS(svg.namespaceURI!, "circle");
  ring.setAttribute("class", "selection");
  svg.append(ring);
  function button(title: string, label: string, action: () => void) {
    const control = document.createElement("button");
    control.type = "button";
    control.title = control.ariaLabel = title;
    control.textContent = label;
    control.onclick = action;
    tools.append(control);
    return control;
  }
  const out = button("Zoom out of live graph", "−", () => zoom(0.5));
  const fit = button("Reset live graph", "", reset);
  const into = button("Zoom into live graph", "+", () => zoom(2));
  function reset() {
    selection = drag = undefined;
    left = top = 0;
    scale = 1;
    paint();
  }
  function zoom(factor: number, px?: number, py?: number) {
    const next = Math.min(8, Math.max(1, scale * factor));
    const selected = key();
    if (selected !== undefined && px === undefined) {
      left = plot.x(selected) / plot.width - 0.5 / next;
      top = plot.y(selected) / plot.height - 0.5 / next;
    } else {
      left += (px ?? 0.5) * (1 / scale - 1 / next);
      top += (py ?? 0.5) * (1 / scale - 1 / next);
    }
    scale = next;
    paint();
  }
  function key() {
    if (!selection) return;
    const { depth, rank } = selection;
    if (rank >= (plot.frame.levels[depth] ?? 0)) return;
    return depth * rows + Math.floor(rank / plot.frame.graph.widths[depth]);
  }
  function paint() {
    const { frame, width, height, x, y } = plot;
    const { widths, failures, failureCounts } = frame.graph;
    const id = key();
    let label = "Select a dot to inspect";
    if (id === undefined) {
      selection = undefined;
      ring.setAttribute("visibility", "hidden");
    } else {
      const d = Math.floor(id / rows);
      const count = Math.min(
        widths[d],
        frame.levels[d] - (id % rows) * widths[d],
      );
      const failed = failureCounts[failures.indexOf(id)] ?? 0;
      label = `Depth ${d} · ${count.toLocaleString()} state${count === 1 ? "" : "s"}`;
      if (frame.violations !== undefined)
        label += ` · ${failed.toLocaleString()} violation${failed === 1 ? "" : "s"}`;
      ring.setAttribute("visibility", "visible");
      ring.setAttribute("cx", String(x(id)));
      ring.setAttribute("cy", String(y(id)));
      ring.setAttribute("r", String(4 + 5 / scale));
    }
    if (detail.textContent !== label) detail.textContent = label;
    left = Math.max(0, Math.min(1 - 1 / scale, left));
    top = Math.max(0, Math.min(1 - 1 / scale, top));
    svg.setAttribute(
      "viewBox",
      `${left * width} ${top * height} ${width / scale} ${height / scale}`,
    );
    fit.textContent = Math.round(scale * 100) + "%";
    out.disabled = scale === 1;
    into.disabled = scale === 8;
  }
  function select(id: number) {
    const depth = Math.floor(id / rows);
    selection = { depth, rank: (id % rows) * plot.frame.graph.widths[depth] };
    paint();
  }
  svg.onkeydown = (event) => {
    const { sizes } = plot.frame.graph;
    const id = key() ?? 0;
    let d = Math.floor(id / rows),
      row = id % rows;
    switch (event.key) {
      case "+":
      case "=":
        zoom(2);
        break;
      case "-":
        zoom(0.5);
        break;
      case "0":
        reset();
        break;
      case "ArrowUp":
      case "ArrowDown":
      case "ArrowLeft":
      case "ArrowRight": {
        if (event.key === "ArrowUp") row--;
        if (event.key === "ArrowDown") row++;
        if (event.key === "ArrowLeft") d--;
        if (event.key === "ArrowRight") d++;
        d = Math.max(0, Math.min(sizes.length - 1, d));
        const next = d * rows + Math.max(0, Math.min(sizes[d] - 1, row));
        left = plot.x(next) / plot.width - 0.5 / scale;
        top = plot.y(next) / plot.height - 0.5 / scale;
        select(next);
        break;
      }
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  svg.onwheel = (event) => {
    event.preventDefault();
    const box = svg.getBoundingClientRect();
    zoom(
      event.deltaY < 0 ? 1.25 : 0.8,
      (event.clientX - box.left) / box.width,
      (event.clientY - box.top) / box.height,
    );
  };
  let drag:
    | { x: number; y: number; left: number; top: number; active: boolean }
    | undefined;
  svg.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    svg.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, left, top, active: false };
  };
  svg.onpointermove = (event) => {
    if (!drag || !event.isPrimary) return;
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.active = true;
    if (!drag.active) return;
    left = drag.left - dx / plot.width / scale;
    top = drag.top - dy / plot.height / scale;
    paint();
  };
  svg.onpointercancel = () => {
    drag = undefined;
  };
  svg.onpointerup = (event) => {
    if (!drag || !event.isPrimary) return;
    const moved = drag.active;
    drag = undefined;
    if (moved) return;
    const box = svg.getBoundingClientRect();
    const x = left * plot.width + (event.clientX - box.left) / scale;
    const y = top * plot.height + (event.clientY - box.top) / scale;
    let distance = 5 + 13 / scale,
      nearest: number | undefined;
    plot.frame.graph.sizes.forEach((count, d) => {
      for (let i = 0; i < count; i++) {
        const id = d * rows + i;
        const delta = Math.hypot(plot.x(id) - x, plot.y(id) - y);
        if (delta < distance) {
          nearest = id;
          distance = delta;
        }
      }
    });
    if (nearest === undefined) {
      selection = undefined;
      paint();
    } else select(nearest);
  };
  return {
    reset,
    update(next: Plot) {
      plot = next;
      paint();
    },
  };
}
