import { Graph, layout, type Point } from "@dagrejs/dagre";
import { ArrowUpRight, Maximize, RotateCcw, createElement } from "lucide";
import { valueOrigin } from "./origins";
import type { Guard, Provenance } from "./provenance";
import type { Route } from "./routes";
import type { Space } from "./space";
import { fields, show } from "./trace";
import "./value-graph.css";

type Kind = "value" | "decision" | "guard";
type Value = {
  step: number;
  name: string;
  value: string;
  explanation: string[];
  origin?: ReturnType<typeof valueOrigin>;
};
type Link = { from: Value; to: Value; kind: Kind };

function dependencies(
  space: Space,
  route: Route,
  ids: number[],
  at: number,
  data: Provenance,
  inputs: string[],
) {
  const failure: Value = {
    step: at,
    name: space.check!.name,
    value: "Failed",
    explanation: [],
  };
  const nodes = [failure];
  const links: Link[] = [];
  const states = new Map<number, ReturnType<typeof fields>>();
  let partial = false;
  function add(to: Value, key: string, kind: Kind) {
    if (nodes.length >= 40 || links.length >= 80) {
      partial = true;
      return;
    }
    const origin = valueOrigin(
      data,
      route,
      key,
      to === failure ? at : to.step - 1,
    );
    const { step } = origin;
    let from = nodes.find((n) => n.origin && n.name === key && n.step === step);
    if (!from) {
      if (!states.has(step))
        states.set(step, fields(space.nodes[ids[step]].state));
      from = {
        step,
        name: key,
        value: show(states.get(step)!.get(key)),
        origin,
        explanation: [],
      };
      nodes.push(from);
    }
    if (!links.some((e) => e.from === from && e.to === to && e.kind === kind))
      links.push({ from, to, kind });
  }
  function condition(node: Value, test: Guard, kind: Kind) {
    if (test.status === "unevaluated") return;
    test.fields?.forEach((key) => add(node, key, kind));
    test.children?.forEach((child) => condition(node, child, kind));
  }
  function explain(node: Value, test: Guard, kind: Kind) {
    function expression(test: Guard): string {
      const children = test.children?.map(expression) ?? [];
      if (test.operator === "not") return "not(" + children.join(", ") + ")";
      if (test.operator)
        return (
          "(" + children.join(test.operator === "all" ? " and " : " or ") + ")"
        );
      return test.expression ?? "Unknown";
    }
    const role =
      kind === "guard"
        ? "Guard"
        : test.status === "passed"
          ? "Then branch"
          : test.status === "failed"
            ? "Else branch"
            : "Decision";
    node.explanation.push(
      role + " · " + expression(test) + " (" + test.status + ")",
    );
    condition(node, test, kind);
  }
  inputs.forEach((key) => add(failure, key, "value"));
  failure.explanation.push(
    inputs.length ? "Checked " + inputs.join(", ") : "No known inputs",
  );
  for (const node of nodes) {
    if (!node.origin) continue;
    const { assignment, branch, step } = node.origin;
    if (!step) {
      node.explanation.push("Initial state");
      continue;
    }
    node.explanation.push(
      assignment?.expression ?? "No unambiguous assignment for this step.",
    );
    if (assignment?.inputs === null)
      node.explanation.push("Value inputs unknown");
    assignment?.inputs?.forEach((key) => add(node, key, "value"));
    assignment?.decisions?.forEach((test) => explain(node, test, "decision"));
    if (branch !== undefined) {
      const test = data.byState[ids[step - 1]][branch];
      if (!test.unguarded) explain(node, test, "guard");
    }
  }
  return { nodes, links, partial, failure };
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text = "",
) {
  const item = document.createElement(tag);
  item.className = cls;
  item.textContent = text;
  return item;
}

export function valueGraph(
  space: Space,
  route: Route,
  ids: number[],
  at: number,
  data: Provenance,
  inputs: string[],
  seek: (step: number) => void,
): HTMLElement {
  const { nodes, links, partial, failure } = dependencies(
    space,
    route,
    ids,
    at,
    data,
    inputs,
  );
  const root = el("div", "value-graph");
  const bar = el("div", "vg-bar");
  const replay = el("button", "vg-replay", "Replay");
  replay.prepend(createElement(RotateCcw, { width: 14, height: 14 }));
  for (const kind of ["value", "decision", "guard"]) {
    const label = el("span", "vg-key", kind);
    label.dataset.kind = kind;
    bar.append(label);
  }
  const fit = el("button", "vg-fit");
  fit.ariaLabel = "Fit graph";
  fit.title = "Fit graph";
  fit.ariaPressed = "false";
  fit.append(createElement(Maximize, { width: 14, height: 14 }));
  bar.append(fit, replay);
  const viewport = el("div", "vg-viewport");
  const canvas = el("div", "vg-canvas");
  viewport.append(canvas);
  const detail = el("div", "vg-detail");
  detail.ariaLive = "polite";
  root.append(bar, viewport, detail);
  if (partial)
    bar.after(
      el(
        "small",
        "vg-warning",
        "Partial graph · Some dependencies omitted for size.",
      ),
    );
  const graph = new Graph({ multigraph: true }).setGraph({
    rankdir: "TB",
    ranksep: 36,
    nodesep: 14,
    marginx: 14,
    marginy: 14,
  });
  const id = (node: Value) => String(nodes.indexOf(node));
  const width = 136,
    height = 60;
  nodes.forEach((node) => graph.setNode(id(node), { width, height }));
  links.forEach(({ from, to, kind }) =>
    graph.setEdge(id(from), id(to), {}, kind),
  );
  layout(graph);
  canvas.style.width = graph.graph().width + "px";
  canvas.style.height = graph.graph().height + "px";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  canvas.append(svg);
  const marker = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "marker",
  );
  marker.id = "vg-arrow";
  marker.setAttribute("markerWidth", "6");
  marker.setAttribute("markerHeight", "6");
  marker.setAttribute("refX", "5");
  marker.setAttribute("refY", "3");
  marker.setAttribute("orient", "auto");
  const tip = document.createElementNS("http://www.w3.org/2000/svg", "path");
  tip.setAttribute("d", "M0 0 L5 3 L0 6 Z");
  tip.setAttribute("fill", "context-stroke");
  marker.append(tip);
  svg.append(marker);
  const levels = [...new Set(nodes.map((n) => graph.node(id(n)).y))].sort(
    (a, b) => a - b,
  );
  function delay(node: Value) {
    return (
      levels.indexOf(graph.node(id(node)).y) *
      Math.min(470, 3500 / levels.length)
    );
  }
  const paths = links.map(({ from, to, kind }) => {
    const { points } = graph.edge(id(from), id(to), kind);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.classList.add("vg-edge");
    path.dataset.kind = kind;
    path.setAttribute(
      "d",
      "M" + points.map(({ x, y }: Point) => x + "," + y).join(" L"),
    );
    path.setAttribute("pathLength", "1");
    path.style.animationDelay = delay(from) + "ms";
    path.style.animationDuration = delay(to) - delay(from) + "ms";
    svg.append(path);
    return path;
  });
  const buttons = nodes.map((node) => {
    const button = el("button", "vg-node");
    const { x, y } = graph.node(id(node));
    Object.assign(button.style, {
      left: x - width / 2 + "px",
      top: y - height / 2 + "px",
      width: width + "px",
      height: height + "px",
      animationDelay: delay(node) + "ms",
    });
    button.append(
      el("small", "", "Step " + node.step),
      el("code", "", node.name),
      el("strong", "", node.value),
    );
    button.title = node.name + " = " + node.value;
    if (node === failure) button.classList.add("vg-failure");
    button.onclick = () => select(node);
    canvas.append(button);
    return button;
  });
  function select(node: Value) {
    const related = new Set([node]);
    for (const direction of ["from", "to"] as const) {
      const seen = new Set([node]);
      for (const current of seen)
        for (const link of links)
          if (link[direction] === current) {
            const next = direction === "from" ? link.to : link.from;
            seen.add(next);
            related.add(next);
          }
    }
    buttons.forEach((button, i) => {
      button.ariaPressed = String(nodes[i] === node);
      button.classList.toggle("vg-muted", !related.has(nodes[i]));
    });
    paths.forEach((path, i) =>
      path.classList.toggle(
        "vg-muted",
        !related.has(links[i].from) || !related.has(links[i].to),
      ),
    );
    const jump = el(
      "button",
      "vg-jump",
      node.step
        ? "Step " +
            node.step +
            " · " +
            space.edges[route.edges[node.step - 1]].label
        : "Initial state",
    );
    jump.append(createElement(ArrowUpRight, { width: 14, height: 14 }));
    jump.onclick = () => seek(node.step);
    const copy = el("div", "vg-copy");
    copy.append(el("code", "", node.name + " = " + node.value));
    node.explanation.forEach((line) => copy.append(el("span", "", line)));
    detail.replaceChildren(copy, jump);
  }
  select(failure);
  function center() {
    const scale = Number(canvas.style.zoom) || 1;
    viewport.scrollLeft = graph.node("0").x * scale - viewport.clientWidth / 2;
    viewport.scrollTop = viewport.scrollHeight;
  }
  function scaleGraph() {
    canvas.style.zoom =
      fit.ariaPressed === "true"
        ? String(
            Math.min(
              1,
              viewport.clientWidth / graph.graph().width!,
              (window.innerHeight * 0.53) / graph.graph().height!,
            ),
          )
        : "";
  }
  fit.onclick = () => {
    fit.ariaPressed = String(fit.ariaPressed === "false");
    scaleGraph();
    center();
  };
  function play() {
    canvas.classList.remove("vg-playing");
    void canvas.offsetWidth;
    canvas.classList.add("vg-playing");
  }
  replay.onclick = () => {
    select(failure);
    center();
    play();
  };
  function resize() {
    fit.disabled =
      fit.ariaPressed !== "true" &&
      viewport.scrollWidth <= viewport.clientWidth &&
      viewport.scrollHeight <= viewport.clientHeight;
    if (fit.ariaPressed === "true") scaleGraph();
  }
  requestAnimationFrame(() => {
    if (!root.isConnected) return;
    resize();
    const observer = new ResizeObserver(() => {
      if (!root.isConnected) observer.disconnect();
      else resize();
    });
    observer.observe(root);
    center();
    play();
  });
  return root;
}
