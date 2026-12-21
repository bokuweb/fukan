import "./map.css";
import { Graph, layout, type Point } from "@dagrejs/dagre";
import {
  createElement,
  Minus,
  Plus,
  Scan,
  CircleDot,
  Flag,
  Circle,
  CircleCheck,
  TriangleAlert,
} from "lucide";
import type { Space } from "./space";
import { show, title } from "./trace";

let observer: ResizeObserver | undefined;
type Move = { edge: number; reverse: boolean; duration: number };
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

function curve(points: Point[]) {
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i],
      q = points[i + 1];
    d += ` Q${p.x} ${p.y} ${(p.x + q.x) / 2} ${(p.y + q.y) / 2}`;
  }
  const end = points.at(-1)!;
  return d + ` L${end.x} ${end.y}`;
}

// Dagre positions loop labels but can return points outside the graph.
function loop(
  node: Point & { width: number; height: number },
  label: Point,
  vertical: boolean,
) {
  const { x, y, width, height } = node;
  if (vertical) {
    const side = x + width / 2;
    return `M${side} ${y - 19} C${label.x + 25} ${y - 32} ${label.x + 25} ${y + 32} ${side} ${y + 19}`;
  }
  const base = y + height / 2;
  return `M${x - 36} ${base} C${x - 68} ${label.y + 30} ${x + 68} ${label.y + 30} ${x + 36} ${base}`;
}

function place(element: HTMLElement, { x, y }: Point) {
  element.style.left = x + "px";
  element.style.top = y + "px";
}

function icon(shape: typeof Plus) {
  return createElement(shape, { width: 18, height: 18, "aria-hidden": "true" });
}

export function drawMap(
  space: Space,
  visit: (id: number) => void,
  take: (i: number) => void,
  preview: (edge?: number) => void,
  tried: ReadonlySet<number>,
) {
  const map = document.getElementById("map")!;
  observer?.disconnect();
  const scene = document.createElement("div");
  scene.className = "map-scene";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<defs><marker id="map-arrow" orient="auto" markerWidth="10" markerHeight="10" refX="10" refY="5" markerUnits="userSpaceOnUse"><path fill="context-stroke" d="M0 0L10 5L0 10L2 5Z"/></marker></defs>`;
  scene.append(svg);
  const links = space.edges.map(({ label, from, to }, i) => {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.append(path);
    const tag = document.createElement("button");
    tag.dataset.edge = String(i);
    tag.ariaLabel = label + " · S" + from + " → S" + to;
    tag.onclick = () => take(i);
    tag.onpointermove = (e) => {
      if (e.pointerType === "mouse" && !tag.disabled) preview(i);
    };
    tag.onfocus = () => preview(i);
    tag.onblur = tag.onpointerleave = () => {
      if (!tag.disabled) preview();
    };
    tag.textContent = tag.title = label;
    scene.append(tag);
    return { path, tag };
  });
  const outgoing = new Set(space.edges.map((e) => e.from));
  const buttons = space.nodes.map(({ state, limit }, i) => {
    const button = document.createElement("button");
    button.dataset.node = String(i);
    if (space.check?.violations.includes(i))
      button.dataset.violation = space.check.name;
    button.onclick = () => visit(i);
    function previewNode() {
      const edge = space.edges.findIndex(
        (e) => e.from === current && e.to === i,
      );
      if (edge >= 0) preview(edge);
    }
    button.onpointermove = (event) => {
      if (event.pointerType === "mouse") previewNode();
    };
    button.onfocus = () => {
      if (button.matches(":focus-visible")) {
        reveal(i);
        previewNode();
      }
    };
    button.onblur = button.onpointerleave = () => preview();
    const id = document.createElement("small");
    id.textContent = "S" + i + (limit ? " · limit" : "");
    const name = document.createElement("b");
    const text = title(state, i);
    const summary = Object.entries(state)
      .slice(0, 2)
      .map(([key, v]) => key + "=" + show(v))
      .join(", ");
    name.textContent = text === "State " + i && summary ? summary : text;
    button.title =
      "S" +
      i +
      " · " +
      name.textContent +
      (limit ? " · " + limit + " limit" : "") +
      (button.hasAttribute("data-violation")
        ? " · Violates " + space.check?.name
        : "");
    button.append(id, icon(limit || outgoing.has(i) ? Circle : Flag), name);
    scene.append(button);
    return button;
  });
  const tools = document.createElement("div");
  tools.className = "map-tools";
  map.replaceChildren(scene, tools);

  let width = 0,
    height = 0,
    scale = 1,
    x = 0,
    y = 0;
  function paint() {
    scene.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
  }
  let current: number | undefined;
  function reveal(id = current) {
    if (id === undefined || !map.clientWidth) return;
    const node = buttons[id];
    const centerX = x + node.offsetLeft * scale,
      centerY = y + node.offsetTop * scale;
    const marginX = (node.offsetWidth * scale) / 2 + 14,
      marginY = (node.offsetHeight * scale) / 2 + 16;
    const room =
      vertical && outgoing.has(id)
        ? Math.min(130 * scale, Math.max(0, map.clientHeight - 2 * marginY))
        : 0;
    const bottom =
      map.clientHeight - (!vertical && centerX - marginX < 130 ? 46 : room);
    const left = marginX + (vertical && centerY - marginY < 104 ? 40 : 0);
    x += Math.max(left, Math.min(map.clientWidth - marginX, centerX)) - centerX;
    if (centerY < marginY || centerY > bottom - marginY)
      y += Math.max(marginY, Math.min(bottom - marginY, centerY)) - centerY;
    paint();
  }
  function fit(min = 0) {
    const w = map.clientWidth - (vertical ? 40 : 0),
      h = map.clientHeight - (vertical ? 0 : 36);
    scale = Math.max(min, Math.min(1.2, (w - 32) / width, (h - 30) / height));
    x = (w - width * scale) / 2 + (vertical ? 40 : 0);
    y = (h - height * scale) / 2;
    if (min) reveal();
    paint();
  }
  function zoom(
    factor: number,
    cx = map.clientWidth / 2,
    cy = map.clientHeight / 2,
  ) {
    const next = Math.min(3, Math.max(Math.min(0.1, scale), scale * factor));
    x = cx - ((cx - x) * next) / scale;
    y = cy - ((cy - y) * next) / scale;
    scale = next;
    paint();
  }
  function control(label: string, shape: typeof Plus, click: () => void) {
    const button = document.createElement("button");
    button.ariaLabel = button.title = label;
    button.append(icon(shape));
    button.onclick = click;
    tools.append(button);
  }
  control("Zoom out", Minus, () => zoom(1 / 1.25));
  control("Zoom in", Plus, () => zoom(1.25));
  control("Fit to view", Scan, () => fit());

  let cancelMove: (() => void) | undefined;
  function travel({ edge, reverse, duration }: Move, destination: HTMLElement) {
    if (!map.clientWidth || reducedMotion.matches || duration <= 0) return;
    const { path, tag } = links[edge];
    const dot = document.createElement("i");
    dot.className = "map-pulse";
    dot.style.offsetPath = 'path("' + path.getAttribute("d") + '")';
    dot.style.offsetRotate = reverse ? "reverse" : "auto";
    scene.append(dot);
    const flight = dot.animate(
      {
        offsetDistance: reverse ? ["100%", "0%"] : ["0%", "100%"],
        opacity: [0, 1, 1, 1, 1, 0],
      },
      { duration: duration * 0.8, easing: "ease-in-out" },
    );
    const label = tag.animate(
      {
        boxShadow: ["none", "0 0 0 4px #977dff55", "none"],
        borderColor: ["var(--accent)", "var(--accent)"],
      },
      { duration: duration * 0.8 },
    );
    const ring = destination.animate(
      {
        outline: ["2px solid var(--accent)", "2px solid transparent"],
        outlineOffset: ["1px", "12px"],
      },
      { delay: duration * 0.64, duration: duration * 0.36, easing: "ease-out" },
    );
    function clear() {
      ring.onfinish = null;
      flight.cancel();
      label.cancel();
      ring.cancel();
      dot.remove();
      reducedMotion.removeEventListener("change", clear);
      cancelMove = undefined;
    }
    cancelMove = clear;
    reducedMotion.addEventListener("change", clear);
    ring.onfinish = clear;
  }
  let vertical: boolean | undefined;
  function resize() {
    cancelMove?.();
    if (!map.clientWidth || !map.clientHeight) return;
    const narrow = map.clientWidth < 620;
    if (vertical === narrow) return reveal();
    vertical = narrow;
    scene.classList.toggle("compact", vertical);
    tools.classList.toggle("compact", vertical);
    const graph = new Graph({ multigraph: true }).setGraph({
      rankdir: vertical ? "TB" : "LR",
      nodesep: vertical ? 24 : 106,
      ranksep: vertical ? 32 : 48,
      edgesep: vertical ? 20 : 54,
    });
    buttons.forEach((button, i) => {
      graph.setNode(String(i), {
        width: button.offsetWidth,
        height: button.offsetHeight,
      });
    });
    links.forEach(({ tag }, i) => {
      const { from, to } = space.edges[i];
      graph.setEdge(
        String(from),
        String(to),
        { width: tag.offsetWidth, height: tag.offsetHeight, labelpos: "c" },
        String(i),
      );
    });
    layout(graph);
    ({ width, height } = graph.graph());
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    buttons.forEach((button, i) => place(button, graph.node(String(i))));
    links.forEach(({ path, tag }, i) => {
      const { from, to } = space.edges[i];
      const edge = graph.edge(String(from), String(to), String(i));
      path.setAttribute(
        "d",
        from === to
          ? loop(graph.node(String(from)), edge, narrow)
          : curve(edge.points),
      );
      place(tag, edge);
    });
    fit(0.8);
  }
  resize();
  observer = new ResizeObserver(resize);
  observer.observe(map);
  let drag: Point | undefined;
  map.onpointerdown = (e) => {
    if (e.button || (e.target as Element).closest("button")) return;
    map.setPointerCapture(e.pointerId);
    drag = { x: e.clientX - x, y: e.clientY - y };
  };
  map.onpointermove = (e) => {
    if (!drag || !map.hasPointerCapture(e.pointerId)) return;
    x = e.clientX - drag.x;
    y = e.clientY - drag.y;
    paint();
  };
  map.onlostpointercapture = () => {
    drag = undefined;
  };
  map.onwheel = (e) => {
    e.preventDefault();
    const box = map.getBoundingClientRect();
    zoom(
      Math.exp(-e.deltaY * 0.002),
      e.clientX - box.left,
      e.clientY - box.top,
    );
  };

  function highlight(edge?: number) {
    scene
      .querySelectorAll(".highlight")
      .forEach((el) => el.classList.remove("highlight"));
    if (edge === undefined) return;
    const { path, tag } = links[edge];
    for (const el of [path, tag, buttons[space.edges[edge].to]])
      el.classList.add("highlight");
  }
  function focus(nodes: number[], edges: number[], move?: Move) {
    cancelMove?.();
    current = nodes.at(-1);
    reveal();
    const visited = new Set(nodes),
      taken = new Set(edges),
      next = new Set<number>();
    links.forEach(({ path, tag }, i) => {
      const { from, to } = space.edges[i];
      tag.disabled = from !== current;
      if (from === current) next.add(to);
      tag.className = taken.has(i)
        ? "taken"
        : from === current
          ? "possible"
          : "";
      path.setAttribute("class", tag.className);
      tag.toggleAttribute("data-tried", tried.has(i));
      path.toggleAttribute("data-tried", tried.has(i));
    });
    buttons.forEach((button, i) => {
      const active = i === current;
      button.ariaCurrent = active ? "step" : null;
      button.className = active
        ? "current"
        : visited.has(i)
          ? "visited"
          : next.has(i)
            ? "possible"
            : "";
      button
        .querySelector("svg")!
        .replaceWith(
          icon(
            button.hasAttribute("data-violation")
              ? TriangleAlert
              : active
                ? CircleDot
                : visited.has(i)
                  ? CircleCheck
                  : outgoing.has(i) || space.nodes[i].limit
                    ? Circle
                    : Flag,
          ),
        );
    });
    if (move && current !== undefined) travel(move, buttons[current]);
  }
  return { focus, highlight };
}
