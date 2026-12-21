import {
  createElement,
  ArrowRight,
  Pin,
  PinOff,
  ShieldCheck,
  ChevronRight,
  Flag,
  TriangleAlert,
  GitFork,
  RotateCcw,
} from "lucide";
import type { Space } from "./space";
import {
  follow,
  path,
  shortest,
  toTrace,
  traversal,
  type Position,
  type Route,
} from "./routes";
import { fields, show, title, type State } from "./trace";
import { flowPanel } from "./flow";
import type { Project } from "./structure";
import { sourcePanel } from "./source-panel";
import type { Provenance } from "./provenance";
import { guide } from "./guide";
import { planRun } from "./guide-run";
import { showFork } from "./fork";
import { drawMap } from "./map";
import "./explorer.css";
import { drawComparison } from "./compare";
import "./review.css";
import { progress } from "./progress";
import type { Session } from "./session";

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
  const before = fields(from),
    after = fields(to);
  const changes = [];
  for (const key of new Set([...after.keys(), ...before.keys()])) {
    const value = after.get(key);
    if (show(before.get(key)) !== show(value) && key !== "command")
      changes.push({ key, value, text: key + " = " + show(value) });
  }
  return changes;
}

export function mount(
  space: Space,
  onRoute: (data: ReturnType<typeof toTrace>, cursor: number) => void,
  leaveComparison: () => void,
  seek: (index: number) => void,
  inspect: (preview?: State, target?: number) => void,
  saved?: Session,
  provenance?: Provenance,
) {
  let route: Route = saved?.route ?? { root: space.roots[0], edges: [] };
  let cursor = saved?.cursor ?? 0;
  const visited = new Set(saved?.visited);
  const taken = new Set(saved?.taken);
  const updateProgress = progress(space, visited, taken, (edge) => {
    const prefix = shortest(space, space.edges[edge].from);
    replace(follow(space, prefix, prefix.edges.length, edge));
  });
  let ids = path(space, route);
  let displayed: Position = { route, cursor };
  const past: Position[] = [],
    future: Position[] = [];
  let pinned: Route | undefined;
  let focusComparison: ((index: number) => void) | undefined;
  const pinButton = byId("pin");
  function setPin(value?: Route) {
    if (pinned !== value) focusComparison = undefined;
    pinned = value;
    pinButton.ariaPressed = String(!!pinned);
    pinButton.ariaLabel = pinned ? "Pinned" : "Pin path";
    pinButton.title = pinned
      ? "Unpin path"
      : "Pin this path to compare branches";
    pinButton.replaceChildren(
      icon(pinned ? PinOff : Pin),
      pinned ? "Pinned" : "Pin path",
    );
    byId("compare-view").title = pinned
      ? "Compare with pinned path"
      : "Pin this path and compare";
  }
  setPin(saved?.pinned);
  pinButton.onclick = () => {
    if (pinned) leaveComparison();
    setPin(pinned ? undefined : route);
  };
  function travel(from: Position[], to: Position[]) {
    const saved = from.pop();
    if (!saved) return;
    to.push({ route, cursor });
    render(saved.route, saved.cursor);
  }
  byId("undo").onclick = () => travel(past, future);
  byId("redo").onclick = () => travel(future, past);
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
  const outgoing = space.nodes.map((): number[] => []);
  space.edges.forEach(({ from }, i) => outgoing[from].push(i));
  function seekBranch(direction: -1 | 1) {
    for (let i = cursor + direction; i >= 0 && i < ids.length; i += direction) {
      if (outgoing[ids[i]].length > 1) return seek(i);
    }
  }
  const trail = byId("trail");
  const limit = byId("limit");
  const blocked = byId("blocked-toggle");
  blocked.onclick = () => {
    byId("flow-toggle").click();
    const summary = document.querySelector<HTMLElement>(
      ".blocked-branches summary",
    );
    summary?.focus({ preventScroll: true });
    summary?.parentElement?.scrollIntoView({ block: "nearest" });
  };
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
  const result = byId("check-result") as HTMLButtonElement;
  const check = space.check;
  result.hidden = !check;
  result.onclick = null;
  if (check) {
    const { violations } = check;
    const name = saved && !provenance ? "Saved · " + check.name : check.name;
    result.disabled = !violations.length;
    result.classList.toggle("failed", !!violations.length);
    result.replaceChildren(
      icon(violations.length ? TriangleAlert : ShieldCheck),
      violations.length
        ? name +
            " · " +
            violations.length +
            (violations.length === 1 ? " violation" : " violations")
        : name +
            " · No violations in " +
            space.nodes.length +
            " checked " +
            (space.nodes.length === 1 ? "state" : "states"),
    );
    if (violations.length) {
      const jump = document.createElement("b");
      jump.textContent =
        violations.length === 1 ? "Show path" : "Next violation";
      result.append(jump, icon(ArrowRight));
      result.onclick = () => {
        const i = violations.indexOf(ids[cursor]);
        replace(shortest(space, violations[(i + 1) % violations.length]));
      };
    }
  }
  const map = drawMap(space, visit, take, highlight, taken);
  const panel = sourcePanel(space, provenance, map.locate);
  const flow = flowPanel(
    provenance,
    space.nodes.map((n) => n.state),
    {
      space,
      provenance,
      reveal: panel?.reveal,
      locate: map.locate,
      take,
      highlight: (edge) => {
        map.highlight(edge);
        diagram.highlight(edge);
      },
    },
  );
  const diagram = guide(space, taken, take, highlight);
  let watched: string | undefined;
  let highlighted: number | undefined;
  function highlight(edge?: number) {
    if (edge === highlighted) return;
    highlighted = edge;
    const to = edge === undefined ? undefined : space.edges[edge].to;
    map.highlight(edge);
    diagram.highlight(edge);
    panel?.preview(edge);
    flow?.preview(edge);
    for (const choice of choices.querySelectorAll("button"))
      choice.classList.toggle("preview", Number(choice.dataset.edge) === edge);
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
    if (
      route.root === next.root &&
      route.edges.length === next.edges.length &&
      route.edges.every((e, i) => e === next.edges[i])
    )
      return seek(next.edges.length);
    past.push({ route, cursor });
    if (past.length > 100) past.shift();
    future.length = 0;
    render(next, next.edges.length);
  }
  function render(next: Route, position: number) {
    byId("undo").toggleAttribute("disabled", !past.length);
    byId("redo").toggleAttribute("disabled", !future.length);
    focusComparison = undefined;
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
      const count = outgoing[id].length;
      if (count > 1) {
        chip.prepend(icon(GitFork));
        chip.title += " · " + count + " transitions (Shift + ← / →)";
      }
      chip.onclick = () => seek(i);
      trail.append(chip);
    }
    onRoute(toTrace(space, route), position);
  }
  function select(index: number, duration: number) {
    const next = { route, cursor: index };
    const crossed = traversal(displayed, next);
    displayed = next;
    const move = crossed && { ...crossed, duration };
    highlighted = undefined;
    cursor = index;
    const id = ids[index];
    const node = space.nodes[id];
    byId("state-id").classList.toggle(
      "violation",
      !!check?.violations.includes(id),
    );
    const baseline = pinned;
    if (baseline && !byId("comparison").hidden) {
      focusComparison ??= drawComparison(space, baseline, route, seek, () =>
        replace(baseline),
      );
      focusComparison(cursor);
    }
    const prefix = ids.slice(0, index + 1);
    const edges = route.edges.slice(0, index);
    for (const state of prefix) visited.add(state);
    for (const edge of edges) taken.add(edge);
    updateProgress();
    map.focus(prefix, edges, move);
    panel?.select(id, move?.edge ?? edges.at(-1));
    const crossedEdge = move?.edge ?? edges.at(-1);
    const transition =
      crossedEdge === undefined ? undefined : space.edges[crossedEdge];
    flow?.select(
      id,
      move?.reverse ? transition?.to : transition?.from,
      move?.reverse ? "Undo " + transition?.label : transition?.label,
    );
    if (!byId("guide").hidden) {
      diagram.render(id, outgoing[id], watched, move);
      diagram.history(ids, route.edges, cursor, seek);
    }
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
    for (const i of outgoing[id]) {
      const edge = space.edges[i];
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
      const summary = diff.map((change) => change.text).join(" · ");
      detail.textContent =
        edge.to === id
          ? "Same state"
          : destination === "State " + edge.to
            ? summary || destination
            : destination;

      btn.title =
        edge.label + " → S" + edge.to + " · " + (summary || detail.textContent);
      const target = document.createElement("code");
      target.textContent = (taken.has(i) ? "✓ Tried · " : "") + "S" + edge.to;
      target.classList.toggle("tried", taken.has(i));
      btn.append(
        icon(edge.to === id ? RotateCcw : GitFork),
        label,
        target,
        icon(ArrowRight),
        detail,
      );
      if (destination !== "State " + edge.to && edge.to !== id) {
        const effects = diff.filter(
          ({ key, value }) =>
            value !== destination ||
            !/^(observation\.)?(status|phase|state|mode)$/.test(key),
        );
        if (effects.length) {
          const extra = document.createElement("span");
          extra.className = "effects";
          for (const change of effects.slice(0, 2)) {
            const chip = document.createElement("span");
            chip.textContent = change.text.replace(/^observation\./, "");
            extra.append(chip);
          }
          if (effects.length > 2) extra.append("+" + (effects.length - 2));
          btn.append(extra);
        }
      }
      choices.append(btn);
    }
    const n = outgoing[id].length;
    byId("outcomes").hidden = n < 2;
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
    const count =
      provenance?.byState[id].filter(
        (guard, i) =>
          guard.status === "failed" &&
          !outgoing[id].some((e) => provenance.byEdge[e].includes(i)),
      ).length ?? 0;
    blocked.hidden = !count;
    if (count)
      blocked.replaceChildren(
        icon(GitFork),
        "Why " +
          count +
          (count === 1 ? " branch is" : " branches are") +
          " blocked",
        icon(ChevronRight),
      );
    return move;
  }
  return {
    select,
    watch(key?: string) {
      if (watched === key) return;
      watched = key;
      map.watch(key);
      const id = ids[cursor];
      if (!byId("guide").hidden) diagram.render(id, outgoing[id], key);
    },
    context(project: Project, file: string) {
      if (!provenance) return;
      const original = provenance.project;
      if (
        project.source !== original.source ||
        project.files.length !== original.files.length ||
        project.files.some(
          (f, i) =>
            f.path !== original.files[i].path ||
            f.end !== original.files[i].end,
        ) ||
        original.graph.find((m) => m.name === provenance.entry)?.path !== file
      )
        return;
      const id = ids[cursor];
      return {
        id,
        entry: provenance.entry,
        branches: provenance.branches,
        guards: provenance.byState[id],
        path: new Set(
          route.edges
            .slice(0, cursor)
            .flatMap((edge) => provenance.byEdge[edge]),
        ),
      };
    },
    plan: () => planRun(space, ids[cursor], outgoing),
    advance(edge: number) {
      if (route.edges[cursor] === edge) seek(cursor + 1);
      else take(edge);
    },
    choose(position: number) {
      const edge = outgoing[ids[cursor]][position];
      if (edge !== undefined) take(edge);
    },
    atFork: () => outgoing[ids[cursor]].length > 1,
    hasPreviousFork: () =>
      ids.slice(0, cursor).some((id) => outgoing[id].length > 1),
    seekBranch,
    outcomes: () => {
      const id = ids[cursor];
      showFork(space, id, outgoing[id], taken, take);
    },
    search,
    labels: () => route.edges.map((i) => space.edges[i].label),
    pin: () => setPin(pinned ?? route),
    begin: () => render(route, cursor),
    snapshot: () => ({
      space,
      route,
      cursor,
      pinned,
      visited: [...visited],
      taken: [...taken],
    }),
    followLabel(label: string) {
      const edge = space.edges.findIndex(
        (e) => e.from === ids[cursor] && e.label === label,
      );
      if (edge < 0) throw Error("Unknown transition " + label);
      take(edge);
    },
  };
}
