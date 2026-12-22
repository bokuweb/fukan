import { Graph, layout, type Point } from "@dagrejs/dagre";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Maximize,
  RotateCcw,
  createElement,
} from "lucide";
import { valueOrigin } from "./origins";
import type { Guard, Provenance } from "./provenance";
import { path, type Route } from "./routes";
import type { Space } from "./space";
import { fields, show } from "./trace";
import { align, type Group, type Value, type Kind, type Link } from "./overlay";
import "./value-graph.css";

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
  let unknown = !inputs.length;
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
    if (test.status === "unknown") unknown = true;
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
  return { nodes, links, partial, failure, unknown };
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
  const slice = dependencies(space, route, ids, at, data, inputs);
  return renderGraph(space, align([{ ...slice, route }]), false, (_, step) =>
    seek(step),
  );
}

export function overlayGraph(
  space: Space,
  paths: { route: Route; inputs: string[] }[],
  data: Provenance,
  seek: (route: Route, step: number) => void,
): HTMLElement {
  const slices = paths.map(({ route, inputs }) => ({
    ...dependencies(
      space,
      route,
      path(space, route),
      route.edges.length,
      data,
      inputs,
    ),
    route,
  }));
  return renderGraph(space, align(slices), true, seek);
}

const labels = { shared: "Shared", changed: "Changed", exclusive: "Path only" };

function renderGraph(
  space: Space,
  { nodes, links, partial, failure, unknown }: ReturnType<typeof align>,
  overlay: boolean,
  seek: (route: Route, step: number) => void,
) {
  const root = el("div", "value-graph");
  if (overlay) root.classList.add("vg-overlay");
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
  let selected = failure;
  const changes = [
    ...nodes.filter((n) => n.status === "changed"),
    ...nodes.filter((n) => n.status === "exclusive"),
  ];
  const differences = el("button", "vg-differences", "Differences");
  const position = el("span", "vg-position");
  const variable = el("code", "vg-variable");
  function setDifferences(enabled: boolean) {
    differences.ariaPressed = String(enabled);
    root.classList.toggle("vg-dim", enabled);
  }
  if (overlay) {
    setDifferences(false);
    differences.title = "Step through changed and path-only values";
    differences.onclick = () => {
      const enabled = differences.ariaPressed === "false";
      setDifferences(enabled);
      select(enabled ? (changes[0] ?? failure) : failure);
      center();
    };
    const nav = el("div", "vg-diff-nav");
    nav.role = "group";
    nav.ariaLabel = "Graph differences";
    const current = el("span", "vg-current");
    current.ariaLive = "polite";
    current.append(position, variable);
    function move(direction: 1 | -1) {
      const index = changes.indexOf(selected);
      const start = index < 0 && direction < 0 ? 0 : index;
      select(changes[(start + direction + changes.length) % changes.length]);
      center();
    }
    const previous = el("button", "");
    previous.title = previous.ariaLabel = "Previous difference";
    previous.append(createElement(ChevronLeft, { width: 16, height: 16 }));
    previous.onclick = () => move(-1);
    const next = el("button", "");
    next.title = next.ariaLabel = "Next difference";
    next.append(createElement(ChevronRight, { width: 16, height: 16 }));
    next.onclick = () => move(1);
    nav.onkeydown = (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    };
    if (changes.length) nav.append(previous, current, next);
    else nav.textContent = "No differing values";
    bar.append(differences, nav);
    const summary = el("div", "vg-summary");
    for (const status of ["shared", "changed", "exclusive"] as const) {
      const count = nodes.filter((n) => n.status === status).length;
      const key = el("span", "", count + " " + labels[status]);
      key.dataset.status = status;
      summary.append(key);
    }
    root.append(summary);
    if (unknown)
      root.append(
        el(
          "small",
          "vg-warning",
          "Partial graph · Some writes or inputs are unknown. Unresolved writes stay separate.",
        ),
      );
  }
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
  const id = (node: Group) => String(nodes.indexOf(node));
  const width = overlay ? 154 : 136,
    height = overlay ? 72 : 60;
  nodes.forEach((node) => graph.setNode(id(node), { width, height }));
  links.forEach(({ from, to, kind, status }) =>
    graph.setEdge(
      id(from),
      id(to),
      overlay && status === "exclusive"
        ? { width: 32, height: 16, labelpos: "c" }
        : {},
      kind,
    ),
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
  function delay(node: Group) {
    return (
      levels.indexOf(graph.node(id(node)).y) *
      Math.min(470, 3500 / levels.length)
    );
  }
  const paths = links.map(({ from, to, kind, status, tags }) => {
    const { points, x, y } = graph.edge(id(from), id(to), kind);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.classList.add("vg-edge");
    path.dataset.kind = kind;
    path.setAttribute(
      "d",
      "M" + points.map(({ x, y }: Point) => x + "," + y).join(" L"),
    );
    path.setAttribute("pathLength", "1");
    path.style.animationDelay = delay(from) + "ms";
    path.style.animationDuration = Math.abs(delay(to) - delay(from)) + "ms";
    svg.append(path);
    if (overlay) {
      path.dataset.status = status;
      path.dataset.paths = tags.join("");
      if (status === "exclusive") {
        const badge = el("span", "vg-badge", tags.join("·"));
        badge.ariaHidden = "true";
        badge.style.left = x + "px";
        badge.style.top = y + "px";
        canvas.append(badge);
      }
    }
    return path;
  });
  const buttons = nodes.map((group) => {
    const node = group.members[0].node;
    const button = el("button", "vg-node");
    const { x, y } = graph.node(id(group));
    Object.assign(button.style, {
      left: x - width / 2 + "px",
      top: y - height / 2 + "px",
      width: width + "px",
      height: height + "px",
      animationDelay: delay(group) + "ms",
    });
    if (overlay) {
      const { members, status } = group;
      const tags = members.map((m) => m.tag).join("·");
      button.dataset.status = status;
      const heading = el("small", "", tags + " · " + labels[status]);
      const values = new Set(members.map((m) => m.node.value));
      const line = members
        .map(({ tag, node }) => tag + " " + node.value)
        .join("  ");
      button.append(
        heading,
        el("code", "", node.name),
        el("strong", "", values.size === 1 ? node.value : line),
      );
      button.title = node.name + " · " + line;
    } else {
      button.append(
        el("small", "", "Step " + node.step),
        el("code", "", node.name),
        el("strong", "", node.value),
      );
      button.title = node.name + " = " + node.value;
    }
    if (group === failure) button.classList.add("vg-failure");
    button.onclick = () => select(group);
    canvas.append(button);
    return button;
  });
  function select(group: Group) {
    selected = group;
    if (differences.ariaPressed === "true") {
      const index = changes.indexOf(group);
      position.textContent =
        index < 0 ? "Shared" : index + 1 + " / " + changes.length;
      variable.dataset.status = group.status;
      variable.textContent = variable.title = group.members[0].node.name;
    }
    const related = new Set([group]);
    const active = new Set<(typeof links)[number]>();
    for (const { tag } of group.members) {
      for (const direction of ["from", "to"] as const) {
        const seen = new Set([group]);
        for (const current of seen)
          for (const link of links)
            if (link[direction] === current && link.tags.includes(tag)) {
              active.add(link);
              const next = direction === "from" ? link.to : link.from;
              seen.add(next);
              related.add(next);
            }
      }
    }
    buttons.forEach((button, i) => {
      button.ariaPressed = String(nodes[i] === group);
      button.classList.toggle("vg-muted", !related.has(nodes[i]));
    });
    paths.forEach((path, i) =>
      path.classList.toggle("vg-muted", !active.has(links[i])),
    );
    detail.replaceChildren();
    for (const { node, route, tag } of group.members) {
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
      if (overlay) {
        jump.dataset.path = tag;
        jump.prepend(tag + " · ");
      }
      jump.onclick = () => seek(route, node.step);
      const copy = el("div", "vg-copy");
      copy.append(el("code", "", node.name + " = " + node.value));
      node.explanation.forEach((line) => copy.append(el("span", "", line)));
      if (overlay) {
        const row = el("div", "vg-row");
        const incoming = links.filter(
          (e) => e.to === group && e.tags.includes(tag),
        );
        if (incoming.length)
          copy.append(
            el(
              "span",
              "",
              incoming
                .map((e) => e.kind + " · " + e.from.members[0].node.name)
                .join(", "),
            ),
          );
        row.append(jump, copy);
        detail.append(row);
      } else detail.append(copy, jump);
    }
  }
  select(failure);
  function center() {
    const scale = Number(canvas.style.zoom) || 1;
    const { x, y } = graph.node(id(selected));
    viewport.scrollLeft = x * scale - viewport.clientWidth / 2;
    viewport.scrollTop = y * scale - viewport.clientHeight / 2;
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
    setDifferences(false);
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
    if (
      overlay &&
      viewport.scrollWidth > viewport.clientWidth &&
      viewport.clientWidth / graph.graph().width! > 0.75 &&
      (window.innerHeight * 0.53) / graph.graph().height! > 0.75
    ) {
      fit.ariaPressed = "true";
    }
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
