import {
  createElement,
  ArrowRight,
  ChevronRight,
  Flag,
  TriangleAlert,
  GitFork,
  RotateCcw,
} from "lucide";
import type { Space } from "./space";
import { follow, path, shortest, toTrace, type Route } from "./routes";
import { fields, show, title, type State } from "./trace";
import { drawMap } from "./map";
import "./explorer.css";

const byId = (id: string) => document.getElementById(id)!;
const icon = (shape: typeof ArrowRight) =>
  createElement(shape, { width: 16, height: 16, "aria-hidden": "true" });
const limits = {
  depth: "Depth limit",
  states: "State limit",
  transitions: "Transition limit",
  choices: "Choice limit",
};

function describe(state: State) {
  return [...fields(state)]
    .map(([key, value]) => key + " = " + show(value))
    .join(" · ");
}
function preview(from: State, to: State) {
  const before = fields(from);
  const changes = [];
  for (const [key, v] of fields(to)) {
    if (show(before.get(key)) !== show(v) && key !== "command")
      changes.push(key + " = " + show(v));
  }
  return changes.join(" · ");
}

export function mount(
  space: Space,
  onRoute: (data: ReturnType<typeof toTrace>) => void,
  seek: (index: number) => void,
  inspect: (preview?: State, target?: number) => void,
) {
  let route: Route = { root: space.roots[0], edges: [] };
  let cursor = 0;
  let ids = path(space, route);
  const finder = document.querySelector<HTMLDialogElement>("#finder")!;
  const input = finder.querySelector("input")!;
  function search() {
    const results = byId("results");
    input.value = "";
    const buttons = space.nodes.map(({ state, depth }, id) => {
      const button = document.createElement("button");
      const tag = document.createElement("code");
      tag.textContent = "S" + id;
      const name = document.createElement("b");
      name.textContent = title(state, id);
      const badge = document.createElement("span");
      badge.textContent = depth ? "Depth " + depth : "Initial";
      const detail = document.createElement("small");
      detail.textContent = describe(state);
      button.append(tag, name, badge, detail);
      button.onclick = () => {
        finder.close();
        replace(shortest(space, id));
      };
      return button;
    });
    function updateResults() {
      const words = input.value.toLowerCase().trim().split(/\s+/);
      const hits = buttons.filter((b) =>
        words.every((word) => b.textContent.toLowerCase().includes(word)),
      );
      results.replaceChildren(...hits);
      if (!hits.length) results.textContent = "No matching states.";
      results.scrollTop = 0;
    }
    input.oninput = updateResults;
    updateResults();
    finder.onkeydown = (e) => {
      const items = [input, ...results.querySelectorAll("button")];
      if (e.key === "Enter" && e.target === input) {
        e.preventDefault();
        items[1]?.click();
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const pos = items.findIndex((el) => el === e.target);
      items[
        (pos + items.length + (e.key === "ArrowUp" ? -1 : 1)) % items.length
      ].focus();
    };
    finder.onclose = () => {
      results.replaceChildren();
      finder.onkeydown = null;
      input.oninput = null;
    };
  }
  const choices = byId("choices");
  const trail = byId("trail");
  const limit = byId("limit");
  const rootSelect = document.querySelector<HTMLSelectElement>("#roots")!;
  const reasons = new Set(
    space.nodes.flatMap((n) => (n.limit ? [limits[n.limit]] : [])),
  );
  if (space.initialLimited) reasons.add("Initial choices limited");
  const partial = reasons.size > 0;
  const summary = byId("summary");
  summary.textContent =
    space.nodes.length +
    (space.nodes.length === 1 ? " state · " : " states · ") +
    space.edges.length +
    (space.edges.length === 1 ? " transition" : " transitions");
  const status = byId("coverage");
  status.textContent = partial ? "Partial" : "Explored";
  status.classList.toggle("partial", partial);
  status.title = partial
    ? [...reasons].join(", ")
    : "All discovered states were expanded.";
  rootSelect.hidden = space.roots.length === 1;
  rootSelect.replaceChildren(
    ...space.roots.map(
      (id) =>
        new Option(
          "Start at S" + id + " · " + title(space.nodes[id].state, id),
          String(id),
        ),
    ),
  );
  rootSelect.onchange = () =>
    replace({ root: Number(rootSelect.value), edges: [] });
  byId("reset").onclick = () => replace({ root: route.root, edges: [] });
  const map = drawMap(space, visit, take, highlight);
  let highlighted: number | undefined;
  function highlight(edge?: number) {
    if (edge === highlighted) return;
    highlighted = edge;
    const to = edge === undefined ? undefined : space.edges[edge].to;
    map.highlight(edge);
    inspect(to === undefined ? undefined : space.nodes[to].state, to);
  }
  function visit(id: number) {
    const edge = space.edges.findIndex(
      (e) => e.from === ids[cursor] && e.to === id,
    );
    if (edge >= 0) return take(edge);
    const previous = ids.lastIndexOf(id, cursor);
    if (previous >= 0) seek(previous);
    else replace(shortest(space, id));
  }
  function take(edge: number) {
    replace(follow(space, route, cursor, edge));
  }
  function replace(next: Route) {
    route = next;
    ids = path(space, next);
    rootSelect.value = String(route.root);
    trail.replaceChildren();
    for (const [i, id] of ids.entries()) {
      if (i) trail.append(icon(ChevronRight));
      const chip = document.createElement("button");
      chip.textContent = "S" + id;
      chip.title =
        (i ? space.edges[route.edges[i - 1]].label + " → " : "") +
        title(space.nodes[id].state, id);
      chip.onclick = () => seek(i);
      trail.append(chip);
    }
    onRoute(toTrace(space, route));
  }
  function select(index: number) {
    highlighted = undefined;
    cursor = index;
    const id = ids[index];
    const node = space.nodes[id];
    map.focus(ids.slice(0, index + 1), route.edges.slice(0, index));
    trail.querySelector("[aria-current]")?.removeAttribute("aria-current");
    const selected = trail.children[2 * index] as HTMLElement;
    selected.ariaCurrent = "step";
    trail.scrollLeft =
      selected.offsetLeft - (trail.clientWidth - selected.offsetWidth) / 2;
    byId("reset").toggleAttribute("disabled", ids.length === 1);
    byId("current-state").textContent = title(node.state, id);
    byId("state-id").textContent = "S" + id;
    choices.replaceChildren();
    choices.scrollTop = 0;
    space.edges.forEach((edge, i) => {
      if (edge.from !== id) return;
      const dest = space.nodes[edge.to].state;
      const btn = document.createElement("button");
      btn.dataset.edge = String(i);
      btn.onclick = () => take(i);
      btn.onpointermove = (e) => {
        if (e.pointerType === "mouse") highlight(i);
      };
      btn.onfocus = () => highlight(i);
      btn.onblur = btn.onpointerleave = () => highlight();
      const label = document.createElement("b");
      label.textContent = edge.label;
      const detail = document.createElement("small");
      const diff = preview(node.state, dest);
      const destination = title(dest, edge.to);
      detail.textContent =
        edge.to === id
          ? "Same state"
          : destination === "State " + edge.to
            ? diff || destination
            : destination;

      btn.title =
        edge.label + " → S" + edge.to + " · " + (diff || detail.textContent);
      const target = document.createElement("code");
      target.textContent = "S" + edge.to;
      btn.append(
        icon(edge.to === id ? RotateCcw : GitFork),
        label,
        target,
        icon(ArrowRight),
        detail,
      );
      choices.append(btn);
    });
    const n = choices.childElementCount;
    byId("choice-count").textContent = String(n);
    limit.hidden = !!n && !node.limit;
    limit.replaceChildren(
      icon(node.limit ? TriangleAlert : Flag),
      node.limit
        ? limits[node.limit] +
            " reached. " +
            (node.limit === "depth"
              ? "Increase Max steps to explore further."
              : "More transitions may exist.")
        : "Terminal state · No enabled transitions",
    );
    limit.classList.toggle("limited", !!node.limit);
  }
  return {
    select,
    search,
    labels: () => route.edges.map((i) => space.edges[i].label),
    begin: () => replace(route),
  };
}
