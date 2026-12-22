import { pickStates } from "./map-pick";
import { compactMap } from "./compact-map";
import { layers } from "./map-layout";
import { canExpand } from "./frontier";
import { compactName } from "./instances";
import { showValue } from "./watch";
import { arrival } from "./graph";
import "./map.css";
import "./flight.css";
import "./minimap.css";
import { Graph, layout, type Point } from "@dagrejs/dagre";
import {
  createElement,
  Minus,
  Plus,
  Scan,
  Map as MapIcon,
  CircleDot,
  Flag,
  Circle,
  CircleCheck,
  TriangleAlert,
} from "lucide";
import type { Space } from "./space";
import { show, title } from "./trace";

export type MapCamera = {
  overview?: boolean;
  x: number;
  y: number;
  scale: number;
};
let disconnect: (() => void) | undefined;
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
  inspect: (ids: number[], nearest: number) => void,
  restore?: MapCamera,
) {
  const map = document.getElementById("map")!;
  disconnect?.();
  const scene = document.createElement("div");
  scene.className = "map-scene";
  const compactScale = 0.32;
  const large = space.nodes.length > 60 || space.edges.length > 100;
  const accelerated = space.nodes.length >= 1024 || space.edges.length >= 4096;
  const dense = large && space.edges.length > 8 * space.nodes.length;
  scene.classList.toggle("layered", large);
  const exits = space.nodes.map((): number[] => []);
  const parents: number[] = [];
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<defs><marker id="map-arrow" orient="auto" markerWidth="10" markerHeight="10" refX="10" refY="5" markerUnits="userSpaceOnUse"><path fill="context-stroke" d="M0 0L10 5L0 10L2 5Z"/></marker></defs>`;
  scene.append(svg);
  const links = new Map<number, ReturnType<typeof makeLink>>();
  const buttons = new Map<number, HTMLButtonElement>();
  space.edges.forEach(({ from, to }, i) => {
    exits[from].push(i);
    parents[to] ??= from;
  });
  function makeLink(i: number) {
    const { label, from, to } = space.edges[i];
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
  }

  const violations = new Set(space.check?.violations);
  function makeNode(i: number) {
    const { state, limit } = space.nodes[i];
    const button = document.createElement("button");
    button.dataset.node = String(i);
    const frontier = canExpand(space, i);
    button.toggleAttribute("data-frontier", frontier);
    if (space.check && violations.has(i))
      button.dataset.violation = space.check.name;
    button.onclick = () => visit(i);
    function previewNode() {
      if (current === undefined) return;
      const edge = exits[current].find((e) => space.edges[e].to === i);
      if (edge !== undefined) preview(edge);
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
    id.textContent = "S" + i + (frontier ? "  +" : limit ? " · limit" : "");
    const name = document.createElement("b");
    const text = title(state, i);
    const incoming = space.nodes[parents[i]];
    const changed = (key: string) =>
      incoming && show(incoming.state[key]) !== show(state[key]);
    const summary = Object.entries(state)
      .filter(([key]) => key !== "command" && key !== "action")
      .sort(([a], [b]) => Number(!!changed(b)) - Number(!!changed(a)))
      .slice(0, 2);
    name.textContent = text;
    if (text === "State " + i && summary.length) {
      name.className = "map-fields";
      name.replaceChildren(
        ...summary.map(([key, v]) => {
          const pair = document.createElement("span");
          const value = document.createElement("code");
          value.textContent = show(v);
          pair.dataset.field = key;
          const label = document.createElement("span");
          label.textContent = compactName(key, Object.keys(state));
          pair.append(label, value);
          pair.title = key + " = " + value.textContent;
          return pair;
        }),
      );
    }
    button.title =
      "S" +
      i +
      " · " +
      name.textContent +
      (limit ? " · " + limit + " limit" : "") +
      (button.hasAttribute("data-violation")
        ? " · Violates " + space.check?.name
        : "");
    button.append(
      id,
      icon(
        violations.has(i)
          ? TriangleAlert
          : limit || exits[i].length
            ? Circle
            : Flag,
      ),
      name,
    );
    scene.append(button);
    return button;
  }
  const tools = document.createElement("div");
  tools.className = "map-tools";
  const overview = document.createElement("button");
  overview.className = "map-overview";
  overview.title = overview.ariaLabel = "Pan map overview";
  const mini = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const viewport = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "rect",
  );
  viewport.setAttribute("class", "viewport");
  const dots = document.createElementNS("http://www.w3.org/2000/svg", "path");
  dots.setAttribute("class", "map-dots");
  const activePoint = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "rect",
  );
  activePoint.setAttribute("data-active", "");
  const outline = document.createElementNS("http://www.w3.org/2000/svg", "g");
  outline.classList.add("map-outline");
  svg.append(outline);
  const blocks = dots.cloneNode() as SVGPathElement;
  const lines = document.createElementNS("http://www.w3.org/2000/svg", "path");
  outline.append(lines, blocks);
  blocks.addEventListener("click", (event) => {
    if (spread) return;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      matrix.inverse(),
    );
    const id = nodes().findIndex(
      (n) =>
        Math.abs(p.x - n.x) <= n.width / 2 &&
        Math.abs(p.y - n.y) <= n.height / 2,
    );
    if (id < 0) return;
    visit(id);
    readState(id);
  });
  const route = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  route.classList.add("compact-route");
  route.style.display = "none";
  route.setAttribute("aria-hidden", "true");
  route.innerHTML = '<path/><circle r="5"/>';
  const info = document.createElement("div");
  info.className = "compact-key";
  info.hidden = true;
  const selected = document.createElement("button");
  selected.onclick = () => {
    if (current !== undefined) readState(current);
  };
  info.append(selected);
  if (violations.size) {
    const nextFailure = document.createElement("button");
    nextFailure.textContent =
      violations.size.toLocaleString("en-US") +
      " violation" +
      (violations.size === 1 ? "" : "s");
    nextFailure.title = "Go to next violation";
    nextFailure.onclick = () => {
      const ids = space.check!.violations;
      const id = ids[(ids.indexOf(current ?? -1) + 1) % ids.length];
      visit(id);
      readState(id);
    };
    info.append(nextFailure);
  }
  overview.append(mini);
  const hint = document.createElement("div");
  hint.className = "map-hint";
  hint.hidden = true;
  map.replaceChildren(scene, route, tools, overview, info, hint);
  let framing: "initial" | "manual" | "fit" = "initial";
  let showOverview = restore?.overview;

  let width = 0,
    height = 0,
    scale = 1,
    x = 0,
    y = 0;
  let gpu: ReturnType<typeof compactMap>;
  let fallback = false;
  let sx = 1,
    sy = 1;
  function available() {
    const left = vertical ? tools.offsetWidth + 6 : 0;
    const top = accelerated ? 50 : 0;
    const bottom = overview.hidden
      ? vertical
        ? 0
        : tools.offsetHeight + 14
      : overview.offsetHeight + 14;
    return {
      left,
      top,
      w: map.clientWidth - left,
      h: map.clientHeight - top - bottom,
    };
  }
  function axes() {
    sx = sy = scale;
    if (!accelerated || scale >= compactScale) return;
    const { w, h } = available();
    sx = Math.max(scale, Math.min(0.22, (w - 32) / width));
    sy = Math.max(scale, Math.min(0.22, (h - 30) / height));
  }
  function paint() {
    hint.hidden = true;
    percent.textContent = scale < 0.01 ? "<1%" : Math.round(scale * 100) + "%";
    if (!overview.hidden) {
      viewport.setAttribute("x", String(-x / sx));
      viewport.setAttribute("y", String(-y / sy));
      viewport.setAttribute("width", String(map.clientWidth / sx));
      viewport.setAttribute("height", String(map.clientHeight / sy));
    }
    if (large) syncViewport();
    scene.style.transform = `translate(${x}px,${y}px) scale(${sx},${sy})`;
  }
  let current: number | undefined;
  function reveal(id = current) {
    if (id === undefined || !map.clientWidth || !positions) return;
    const node = nodes()[id];
    if (restore && id === current) {
      framing = "manual";
      scale = restore.scale;
      axes();
      x = map.clientWidth / 2 + restore.x - node.x * sx;
      y = map.clientHeight / 2 + restore.y - node.y * sy;
      restore = undefined;
      const targets = [
        node,
        ...exits[id].map((edge) => nodes()[space.edges[edge].to]),
      ];
      function shift(
        offset: number,
        size: number,
        centers: number[],
        half: number,
        scale: number,
      ) {
        const min = half + 16 - Math.min(...centers) * scale - offset;
        const max = size - half - 16 - Math.max(...centers) * scale - offset;
        return min <= max ? Math.max(min, Math.min(0, max)) : 0;
      }
      x += shift(
        x,
        map.clientWidth,
        targets.map((b) => b.x),
        (node.width * sx) / 2,
        sx,
      );
      y += shift(
        y,
        map.clientHeight,
        targets.map((b) => b.y),
        (node.height * sy) / 2,
        sy,
      );
    }
    const centerX = x + node.x * sx,
      centerY = y + node.y * sy;
    const marginX = (node.width * sx) / 2 + 14,
      marginY = (node.height * sy) / 2 + 16;
    const room =
      vertical && exits[id].length
        ? Math.min(130 * scale, Math.max(0, map.clientHeight - 2 * marginY))
        : 0;
    const bottom =
      map.clientHeight -
      Math.max(
        room,
        !vertical && centerX - marginX < tools.offsetWidth + 24
          ? tools.offsetHeight + 14
          : 0,
        !overview.hidden && centerX + marginX > overview.offsetLeft
          ? overview.offsetHeight + 14
          : 0,
      );
    const left =
      marginX +
      (vertical && centerY - marginY < tools.offsetHeight + 10
        ? tools.offsetWidth + 6
        : 0);
    x += Math.max(left, Math.min(map.clientWidth - marginX, centerX)) - centerX;
    if (centerY < marginY || centerY > bottom - marginY) {
      const target = large && !vertical ? bottom / 2 : centerY;
      y += Math.max(marginY, Math.min(bottom - marginY, target)) - centerY;
    }
    paint();
  }
  function readState(id: number) {
    if (scale >= compactScale || !positions || !map.clientWidth) return;
    framing = "manual";
    scale = 1;
    axes();
    x = map.clientWidth / 2 - positions.nodes[id].x;
    y = map.clientHeight / 2 - positions.nodes[id].y;
    reveal(id);
  }
  function fit(min = 0) {
    const { left, top, w, h } = available();
    scale = Math.max(
      0.000001,
      min,
      Math.min(1.2, (w - 32) / width, (h - 30) / height),
    );
    axes();
    x = (w - width * sx) / 2 + left;
    y = (h - height * sy) / 2 + top;
    if (min) reveal();
    paint();
  }
  function zoom(
    factor: number,
    cx = map.clientWidth / 2,
    cy = map.clientHeight / 2,
  ) {
    framing = "manual";
    const px = (cx - x) / sx,
      py = (cy - y) / sy;
    const min = accelerated
      ? Math.max(
          0.000001,
          Math.min(
            0.1,
            (available().w - 32) / width,
            (available().h - 30) / height,
          ),
        )
      : Math.min(0.1, scale);

    scale = Math.min(3, Math.max(min, scale * factor));
    axes();
    const nextSpread = accelerated && scale < compactScale;
    if (spread !== nextSpread && current !== undefined) {
      x = map.clientWidth / 2 - nodes()[current].x * sx;
      y = map.clientHeight / 2 - nodes()[current].y * sy;
      return paint();
    }
    x = cx - px * sx;
    y = cy - py * sy;
    paint();
  }
  function control(
    label: string,
    shape: typeof Plus | null,
    click: () => void,
  ) {
    const button = document.createElement("button");
    button.ariaLabel = button.title = label;
    if (shape) button.append(icon(shape));
    button.onclick = click;
    tools.append(button);
    return button;
  }
  control("Zoom out", Minus, () => zoom(1 / 1.25));
  const percent = control("Reset zoom to 100%", null, () => zoom(1 / scale));
  percent.className = "zoom-percent";
  control("Zoom in", Plus, () => zoom(1.25));
  control("Fit to view", Scan, () => {
    framing = "fit";
    fit();
  });
  const toggle = control("Toggle overview", MapIcon, () => {
    showOverview = !!overview.hidden;
    updateOverview();
    if (framing === "fit") fit();
    else {
      axes();
      reveal();
    }
  });
  function updateOverview() {
    overview.hidden = !(
      showOverview ??
      (space.nodes.length > 10 && map.clientWidth >= 760)
    );
    toggle.ariaPressed = String(!overview.hidden);
  }
  overview.onclick = (event) => {
    const transform = mini.getScreenCTM();
    if (!transform) return;
    const center = event.detail
      ? new DOMPoint(event.clientX, event.clientY).matrixTransform(
          transform.inverse(),
        )
      : { x: width / 2, y: height / 2 };
    framing = "manual";
    x = map.clientWidth / 2 - Math.max(0, Math.min(width, center.x)) * sx;
    y = map.clientHeight / 2 - Math.max(0, Math.min(height, center.y)) * sy;
    paint();
  };

  let cancelMove: (() => void) | undefined;
  function travel({ edge, reverse, duration }: Move, destination: HTMLElement) {
    if (!map.clientWidth || reducedMotion.matches || duration <= 0) return;
    const { path, tag } = links.get(edge)!;
    const dot = document.createElement("i");
    dot.className = "map-pulse";
    dot.style.offsetPath = 'path("' + path.getAttribute("d") + '")';
    dot.style.offsetRotate = reverse ? "reverse" : "auto";
    scene.append(dot);
    const timing = { duration: duration * 0.78, easing: "ease-in-out" };
    const trail = document.createElementNS("http://www.w3.org/2000/svg", "g");
    trail.setAttribute("class", "flight-trail");
    svg.append(trail);
    const streaks = [38, 24, 12].map((length, index) => {
      const stroke = path.cloneNode() as SVGPathElement;
      stroke.setAttribute("pathLength", "100");
      stroke.setAttribute("stroke-width", String(3 + index));
      stroke.setAttribute("opacity", "0");
      stroke.setAttribute("stroke-dasharray", length + " 200");
      trail.append(stroke);
      const start = reverse ? 0 : length;
      return stroke.animate(
        {
          strokeDashoffset: [start, start - 100],
          opacity: [0, 0.3 + 0.3 * index, 0.3 + 0.3 * index, 0],
        },
        { ...timing, direction: reverse ? "reverse" : "normal" },
      );
    });
    const fan = [...links].flatMap(([i, { path, tag }]) => {
      if (tag.disabled || i === edge) return [];
      const arrival = {
        delay: duration * 0.62,
        duration: duration * 0.38,
        easing: "ease-out",
      };
      return [
        path.animate({ strokeDashoffset: [22, 0] }, arrival),
        tag.animate(
          [{}, { scale: 1.08, borderColor: "var(--accent)" }, {}],
          arrival,
        ),
      ];
    });
    const source = buttons.get(space.edges[edge][reverse ? "to" : "from"])!;
    const [ring, ...chips] = arrival(source, destination, duration);
    const animations = [
      ring,
      ...chips,
      ...streaks,
      ...fan,
      dot.animate(
        {
          offsetDistance: reverse ? ["100%", "0%"] : ["0%", "100%"],
          opacity: [0, 1, 1, 1, 1, 0],
        },
        timing,
      ),
      tag.animate(
        [
          {},
          {
            boxShadow: "0 0 0 4px var(--tint)",
            borderColor: "var(--accent)",
            translate: "-50% calc(-50% - 10px)",
          },
          {},
        ],
        timing,
      ),
    ];
    function clear() {
      ring.onfinish = null;
      for (const animation of animations) animation.cancel();
      trail.remove();
      dot.remove();
      reducedMotion.removeEventListener("change", clear);
      cancelMove = undefined;
    }
    cancelMove = clear;
    reducedMotion.addEventListener("change", clear);
    ring.onfinish = clear;
  }
  let positions: ReturnType<typeof layers>;
  function nodes() {
    return (scale < compactScale && positions.branches) || positions.nodes;
  }
  let spread = false;
  function edgeAt(i: number) {
    if (!spread) return positions.edge(i);
    const { from, to } = space.edges[i];
    const a = nodes()[from],
      b = nodes()[to];
    if (from === to) {
      const e = positions.edge(i);
      return {
        x: e.x + a.x - positions.nodes[from].x,
        y: e.y + a.y - positions.nodes[from].y,
        points: [],
      };
    }
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, points: [a, b] };
  }
  let bounds = new Float64Array();
  function measureEdges() {
    bounds = new Float64Array(space.edges.length * 4);
    for (let i = 0; i < space.edges.length; i++) {
      const { x, y, points } = positions.edge(i);
      let left = x,
        right = x,
        top = y,
        bottom = y;
      for (const point of points) {
        left = Math.min(left, point.x);
        right = Math.max(right, point.x);
        top = Math.min(top, point.y);
        bottom = Math.max(bottom, point.y);
      }
      bounds[i * 4] = left;
      bounds[i * 4 + 1] = top;
      bounds[i * 4 + 2] = right;
      bounds[i * 4 + 3] = bottom;
    }
  }
  let moving: number | undefined;
  let highlighted: number | undefined;
  let located: ReadonlySet<number> = new Set();
  let field: string | undefined;
  let currentEdges = new Set<number>();
  let visited = new Set<number>();
  let next = new Set<number>();

  function mountLink(i: number) {
    const link = makeLink(i);
    links.set(i, link);
    return link;
  }
  function mountNode(i: number) {
    const button = makeNode(i);
    buttons.set(i, button);
    if (field) showValue(button, space.nodes[i].state, field);
    return button;
  }
  function updatePoint() {
    if (current === undefined || !positions) return;
    const node = nodes()[current];
    activePoint.setAttribute("x", String(node.x - node.width / 2));
    activePoint.setAttribute("y", String(node.y - node.height / 2));
    activePoint.setAttribute("width", String(node.width));
    activePoint.setAttribute("height", String(node.height));
  }
  function syncViewport() {
    const compact = scale < compactScale;
    if (spread !== (compact && accelerated)) {
      spread = compact && accelerated;
      scene.classList.toggle("spread", spread);
      buttons.forEach((button, i) => place(button, nodes()[i]));
      links.forEach(placeLink);
      updatePoint();
      drawMini();
    }
    info.hidden = !spread || current === undefined;
    route.style.display = info.hidden ? "none" : "";
    if (spread && current !== undefined) {
      const points = nodes();
      const xy = (i: number) => [x + points[i].x * sx, y + points[i].y * sy];
      const [cx, cy] = xy(current);
      route.lastElementChild!.setAttribute("cx", String(cx));
      route.lastElementChild!.setAttribute("cy", String(cy));
      route.firstElementChild!.setAttribute(
        "d",
        Array.from(currentEdges, (i) => {
          const { from, to } = space.edges[i];
          return "M" + xy(from) + "L" + xy(to);
        }).join(""),
      );
    }
    if (!info.hidden && selected.textContent !== "S" + current) {
      selected.textContent = "S" + current;
      selected.title = "Open S" + current + " at 100%";
    }
    if (compact && accelerated && !gpu && !fallback) {
      const lost = () => {
        fallback = true;
        gpu?.dispose();
        gpu = undefined;
        paint();
      };
      gpu = compactMap(nodes(), space.edges, !!vertical, violations, lost);
      if (gpu) map.prepend(gpu.canvas);
      else fallback = true;
    }
    if (gpu) {
      gpu.canvas.hidden = !compact;
      if (compact) gpu.draw(map.clientWidth, map.clientHeight, sx, sy, x, y);
    }
    outline.style.display = compact && !gpu ? "" : "none";
    if (compact && !gpu && !lines.hasAttribute("d")) {
      lines.setAttribute(
        "d",
        space.edges
          .map((_, i) => {
            const e = edgeAt(i);
            return e.points.length
              ? curve(e.points)
              : loop(nodes()[space.edges[i].from], e, !!vertical);
          })
          .join(""),
      );

      blocks.setAttribute(
        "d",
        nodes()
          .map(
            ({ x, y, width: w, height: h }) =>
              `M${x - w / 2} ${y - h / 2}h${w}v${h}h-${w}Z`,
          )
          .join(""),
      );
    }
    const padding = 180;
    const left = -x / sx - padding,
      top = -y / sy - padding;
    const right = (map.clientWidth - x) / scale + padding,
      bottom = (map.clientHeight - y) / scale + padding;
    const pinned = new Set([current]);
    for (const edge of [moving, highlighted]) {
      if (edge === undefined) continue;
      pinned.add(space.edges[edge].from);
      pinned.add(space.edges[edge].to);
    }
    const focused = document.activeElement;
    function syncNode(i: number) {
      const n = nodes()[i];
      const button = buttons.get(i);
      if (
        pinned.has(i) ||
        focused === button ||
        (!compact && n.x >= left && n.y >= top && n.x <= right && n.y <= bottom)
      ) {
        if (!button) {
          const node = mountNode(i);
          place(node, n);
          styleNode(node, i);
        }
      } else if (button) {
        button.remove();
        buttons.delete(i);
      }
    }
    function syncEdge(i: number) {
      const offset = i * 4;
      const link = links.get(i);
      const { from, to } = space.edges[i];
      if (
        i === moving ||
        i === highlighted ||
        focused === link?.tag ||
        (compact
          ? currentEdges.has(i)
          : bounds[offset] <= right &&
            bounds[offset + 1] <= bottom &&
            bounds[offset + 2] >= left &&
            bounds[offset + 3] >= top &&
            (!dense ||
              from === current ||
              currentEdges.has(i) ||
              (buttons.has(from) && buttons.has(to))))
      ) {
        if (!link) {
          const item = mountLink(i);
          placeLink(item, i);
          styleLink(item, i);
        }
      } else if (link) {
        link.path.remove();
        link.tag.remove();
        links.delete(i);
      }
    }
    if (compact) {
      for (const id of new Set([...buttons.keys(), ...pinned]))
        if (id !== undefined) syncNode(id);
      for (const id of new Set([
        ...links.keys(),
        ...currentEdges,
        moving,
        highlighted,
      ]))
        if (id !== undefined) syncEdge(id);
    } else {
      positions.nodes.forEach((_, i) => syncNode(i));
      if (!bounds.length) measureEdges();
      space.edges.forEach((_, i) => syncEdge(i));
    }
  }
  function placeLink({ path, tag }: ReturnType<typeof makeLink>, i: number) {
    const { from, to } = space.edges[i];
    const edge = edgeAt(i);
    path.setAttribute(
      "d",
      from === to ? loop(nodes()[from], edge, !!vertical) : curve(edge.points),
    );
    place(tag, edge);
  }
  let vertical: boolean | undefined;
  let previousWidth = 0,
    previousHeight = 0;
  function drawMini() {
    const occupied = new Set<number>();
    const miniNodes = accelerated
      ? nodes().filter((n) => {
          const key =
            Math.floor((n.x * 180) / width) * 128 +
            Math.floor((n.y * 108) / height);
          if (occupied.has(key)) return false;
          occupied.add(key);
          return true;
        })
      : nodes();
    const rects = miniNodes
      .map(({ x, y, width: nw, height: nh }) => {
        const w = accelerated ? Math.max(nw, width / 180) : nw,
          h = accelerated ? Math.max(nh, height / 108) : nh;
        return `M${x - w / 2} ${y - h / 2}h${w}v${h}h-${w}Z`;
      })
      .join("");
    dots.setAttribute("d", rects);
  }
  function resize() {
    cancelMove?.();
    if (!map.clientWidth || !map.clientHeight) return;
    const narrow = map.clientWidth < 620;
    updateOverview();
    const dx = (map.clientWidth - previousWidth) / 2,
      dy = (map.clientHeight - previousHeight) / 2;
    previousWidth = map.clientWidth;
    previousHeight = map.clientHeight;
    const minScale =
      framing === "fit" ? 0 : narrow || space.nodes.length > 10 ? 0.8 : 0.6;
    if (vertical === narrow) {
      if (framing !== "manual") return fit(minScale);
      const cx = map.clientWidth / 2,
        cy = map.clientHeight / 2;
      const px = (cx - dx - x) / sx,
        py = (cy - dy - y) / sy;
      axes();
      x = cx - px * sx;
      y = cy - py * sy;
      return paint();
    }
    vertical = narrow;
    scene.classList.toggle("compact", vertical);
    tools.classList.toggle("compact", vertical);
    if (large) {
      const sample = buttons.values().next().value ?? mountNode(0);
      styleNode(sample, Number(sample.dataset.node));
      positions = layers(
        space,
        narrow,
        sample.offsetWidth,
        sample.offsetHeight,
        accelerated,
      );
      bounds = new Float64Array();
      gpu?.dispose();
      gpu = undefined;
      lines.removeAttribute("d");
    } else positions = dagreLayout(narrow);
    ({ width, height } = positions);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    buttons.forEach((button, i) => place(button, nodes()[i]));
    links.forEach(placeLink);
    mini.setAttribute("viewBox", `-32 -32 ${width + 64} ${height + 64}`);
    if (accelerated) mini.setAttribute("preserveAspectRatio", "none");
    drawMini();
    blocks.removeAttribute("d");
    updatePoint();
    mini.replaceChildren(
      ...(large ? [] : [...links.values()].map(({ path }) => path.cloneNode())),
      dots,
      activePoint,
      viewport,
    );
    if (restore && current !== undefined) reveal();
    else if (framing === "manual" && current !== undefined) {
      axes();
      x = map.clientWidth / 2 - nodes()[current].x * sx;
      y = map.clientHeight / 2 - nodes()[current].y * sy;
      reveal();
    } else fit(minScale);
  }
  function dagreLayout(vertical: boolean) {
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
    return {
      levels: [],
      branches: undefined,
      width: graph.graph().width!,
      height: graph.graph().height!,
      nodes: space.nodes.map((_, i) => graph.node(String(i))),
      edge(i: number) {
        const { from, to } = space.edges[i];
        return graph.edge(String(from), String(to), String(i));
      },
    };
  }
  if (!large) {
    space.edges.forEach((_, i) => mountLink(i));
    space.nodes.forEach((_, i) => mountNode(i));
  }
  resize();
  const theme = new MutationObserver(() => {
    if (gpu && !gpu.canvas.hidden) paint();
  });
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  const observer = new ResizeObserver(resize);
  disconnect = () => {
    observer.disconnect();
    theme.disconnect();
    gpu?.dispose();
  };
  observer.observe(map);
  let origin: Point | undefined;
  let drag: Point | undefined;
  function pick(e: PointerEvent) {
    const box = map.getBoundingClientRect();
    return pickStates(
      positions.levels,
      nodes(),
      violations,
      !!vertical,
      sx,
      sy,
      e.clientX - box.left - x,
      e.clientY - box.top - y,
    );
  }
  map.onpointerleave = () => {
    hint.hidden = true;
  };
  map.onpointerdown = (e) => {
    hint.hidden = true;
    if (
      e.button ||
      (!spread && e.target === blocks) ||
      (e.target as Element).closest("button")
    )
      return;
    map.setPointerCapture(e.pointerId);
    origin = { x: e.clientX, y: e.clientY };
    drag = { x: e.clientX - x, y: e.clientY - y };
  };
  map.onpointermove = (e) => {
    if (!drag || !map.hasPointerCapture(e.pointerId)) {
      if (
        !spread ||
        e.pointerType !== "mouse" ||
        (e.target as Element).closest("button")
      ) {
        hint.hidden = true;
        return;
      }
      const { ids, nearest } = pick(e);
      hint.hidden = !ids.length;
      if (hint.hidden) return;
      const box = map.getBoundingClientRect();
      hint.textContent =
        ids.length > 1
          ? ids.length.toLocaleString("en-US") + " states · Inspect"
          : "S" + nearest + " · Open";
      hint.style.left =
        Math.max(8, Math.min(box.width - 170, e.clientX - box.left + 14)) +
        "px";
      hint.style.top = Math.max(8, e.clientY - box.top - 40) + "px";
      return;
    }
    framing = "manual";
    x = e.clientX - drag.x;
    y = e.clientY - drag.y;
    paint();
  };
  map.onpointerup = (e) => {
    if (
      !drag ||
      !origin ||
      !spread ||
      !map.hasPointerCapture(e.pointerId) ||
      Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 4
    )
      return;
    const { ids, nearest } = pick(e);
    if (ids.length > 1) inspect(ids, nearest);
    else if (nearest >= 0) {
      visit(nearest);
      readState(nearest);
    }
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
    if (!positions || highlighted === edge) return;
    if (highlighted !== undefined) {
      const { path, tag } = links.get(highlighted)!;
      const node = buttons.get(space.edges[highlighted].to)!;
      for (const el of [path, tag, node]) el.classList.remove("highlight");
      node
        .querySelectorAll(".field-change")
        .forEach((el) => el.classList.remove("field-change"));
    }
    highlighted = edge;
    if (edge === undefined) return;
    if (large) syncViewport();
    const { from, to } = space.edges[edge];
    for (const field of buttons
      .get(to)!
      .querySelectorAll<HTMLElement>("[data-field]")) {
      const key = field.dataset.field!;
      if (
        show(space.nodes[from].state[key]) !== show(space.nodes[to].state[key])
      )
        field.classList.add("field-change");
    }
    const { path, tag } = links.get(edge)!;
    for (const el of [path, tag, buttons.get(to)!])
      el.classList.add("highlight");
  }
  function styleLink({ path, tag }: ReturnType<typeof makeLink>, i: number) {
    const { from } = space.edges[i];
    if (tag.disabled !== (from !== current)) tag.disabled = from !== current;
    const cls = currentEdges.has(i)
      ? "taken"
      : from === current
        ? "possible"
        : "";
    if (tag.className !== cls) {
      tag.className = cls;
      path.setAttribute("class", cls);
    }
    tag.toggleAttribute("data-located", located.has(i));
    path.toggleAttribute("data-located", located.has(i));
    tag.toggleAttribute("data-tried", tried.has(i));
    path.toggleAttribute("data-tried", tried.has(i));
  }
  function styleNode(button: HTMLButtonElement, i: number) {
    const active = i === current;
    const cls = active
      ? "current"
      : visited.has(i)
        ? "visited"
        : next.has(i)
          ? "possible"
          : "";
    if (button.className === cls) return;
    button.ariaCurrent = active ? "step" : null;
    button.className = cls;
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
                : exits[i].length || space.nodes[i].limit
                  ? Circle
                  : Flag,
        ),
      );
  }
  function focus(nodes: number[], edges: number[], move?: Move) {
    cancelMove?.();
    highlight();
    current = nodes.at(-1);
    visited = new Set(nodes);
    currentEdges = new Set(edges);
    next = new Set(
      current === undefined ? [] : exits[current].map((i) => space.edges[i].to),
    );
    moving = move?.edge;
    reveal();
    updatePoint();
    links.forEach(styleLink);
    buttons.forEach(styleNode);
    if (move && current !== undefined && positions)
      travel(move, buttons.get(current)!);
    moving = undefined;
  }
  function watch(key?: string) {
    if (key === field) return;
    field = key;
    buttons.forEach((button, i) =>
      showValue(button, space.nodes[i].state, key),
    );
  }
  function locate(matches: ReadonlySet<number>) {
    located = matches;
    links.forEach(({ path, tag }, i) => {
      path.toggleAttribute("data-located", matches.has(i));
      tag.toggleAttribute("data-located", matches.has(i));
    });
  }
  function camera(): MapCamera | undefined {
    if (current === undefined || !map.clientWidth || !positions) return;
    const active = nodes()[current];
    return {
      scale,
      overview: showOverview,
      x: x + active.x * sx - map.clientWidth / 2,
      y: y + active.y * sy - map.clientHeight / 2,
    };
  }
  return { focus, highlight, watch, locate, camera, readState };
}
