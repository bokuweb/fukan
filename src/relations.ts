import {
  createElement,
  Variable,
  Equal,
  ShieldCheck,
  Box,
  ArrowDownLeft,
  TriangleAlert,
  FunctionSquare,
} from "lucide";
import type { Dependencies, Ref } from "./dependencies";
import type { ModuleInfo } from "./modules";
import "./relations.css";

type Node = Ref & { detail: string; icon: typeof Box; warning?: boolean };
type Target = Node & { inputs: Ref[] };

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

export function relations(
  view: string,
  source: string,
  modules: ModuleInfo[],
  filter: { action?: string },
  data?: Dependencies,
) {
  const bar = document.getElementById("actions")!;
  const tree = document.getElementById("body-tree")!;
  const code = document.getElementById("spec-text")!;
  const location = document.getElementById("spec-location")!;
  const observer = new ResizeObserver(connect);
  const sheet = element("div");
  sheet.className = "dep-sheet";
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  const cards = new Map<Node, HTMLButtonElement>();
  const links: { from: Node; to: Node; path: SVGPathElement }[] = [];
  let selected: Node | undefined;
  function connect() {
    for (const { from, to, path } of links) {
      const a = cards.get(from)!,
        b = cards.get(to)!;
      const x = a.offsetLeft + a.offsetWidth,
        y = a.offsetTop + a.offsetHeight / 2;
      const u = b.offsetLeft,
        v = b.offsetTop + b.offsetHeight / 2;
      const mid = (x + u) / 2;
      path.setAttribute("d", `M${x},${y} C${mid},${y} ${mid},${v} ${u},${v}`);
    }
  }
  function highlight(node?: Node) {
    const related = new Set([node]);
    for (const { from, to, path } of links) {
      const match = node === from || node === to;
      if (match) {
        related.add(from);
        related.add(to);
      }
      path.classList.toggle("active", match);
      path.classList.toggle("dim", !!node && !match);
    }
    for (const [ref, button] of cards) {
      button.classList.toggle("dim", !!node && !related.has(ref));
      button.ariaPressed = String(ref === selected);
    }
  }
  function select(node: Node, fromSource = false) {
    selected = node;
    highlight(node);
    location.textContent =
      "Line " + source.slice(0, node.start).split("\n").length;
    const related = new Set<number>();
    if (view !== "Modules")
      for (const { from, to } of links) {
        if (node === from) related.add(to.start);
        if (node === to) related.add(from.start);
      }
    const spans = code.querySelectorAll("span");
    let first: HTMLElement | undefined;
    for (const span of spans) {
      const offset = Number(span.dataset.offset);
      const match = offset >= node.start && offset < node.end;
      span.toggleAttribute("data-selected", match);
      span.toggleAttribute("data-related", related.has(offset));
      if (match) first ??= span;
    }
    if (fromSource) cards.get(node)?.focus({ preventScroll: true });
    (fromSource ? cards.get(node) : first)?.scrollIntoView({
      block: "center",
      inline: "nearest",
    });
  }
  function renderSource(nodes: Node[]) {
    code.replaceChildren();
    location.textContent = "";
    const cuts = [
      ...new Set([0, source.length, ...nodes.flatMap((n) => [n.start, n.end])]),
    ].sort((a, b) => a - b);
    const ordered = nodes
      .slice()
      .sort((a, b) => b.start - a.start || a.end - b.end);
    const stack: Node[] = [];
    for (let i = 1; i < cuts.length; i++) {
      const start = cuts[i - 1],
        value = source.slice(start, cuts[i]);
      while (ordered.length && ordered.at(-1)!.start <= start)
        stack.push(ordered.pop()!);
      while (stack.length && stack.at(-1)!.end <= start) stack.pop();
      const node = stack.at(-1);
      if (!node) {
        code.append(value);
        continue;
      }
      const span = element("span", value);
      span.dataset.offset = String(start);
      span.onclick = () => select(node, true);
      code.append(span);
    }
    code.scrollTop = 0;
  }
  function draw(labels: string[], left: Node[], right: Target[], hint: string) {
    selected = undefined;
    observer.disconnect();
    cards.clear();
    links.length = 0;
    svg.replaceChildren();
    sheet.replaceChildren(svg);
    const columns = labels.map((label, i) => {
      const column = element("div");
      column.append(element("h3", label));
      for (const node of i ? right : left) {
        const card = element("button");
        const caption = element("span");
        caption.append(
          element("code", node.name),
          element("small", node.detail),
        );
        card.append(createElement(node.icon), caption);
        card.title = source.slice(node.start, node.end);
        if (node.warning) card.className = "warning";
        card.onclick = () => {
          if (selected !== node) return select(node);
          selected = undefined;
          highlight();
          location.textContent = "";
          for (const span of code.querySelectorAll("span")) {
            span.removeAttribute("data-selected");
            span.removeAttribute("data-related");
          }
        };
        card.onpointerenter = card.onfocus = () => highlight(node);
        card.onpointerleave = card.onblur = () => highlight(selected);
        cards.set(node, card);
        column.append(card);
      }
      if (column.childElementCount === 1) column.append(element("p", "None"));
      return column;
    });
    const byName = new Map(left.map((n) => [n.name, n]));
    for (const to of right) {
      for (const input of to.inputs) {
        const from = byName.get(input.name);
        if (!from) continue;
        const path = document.createElementNS(ns, "path");
        svg.append(path);
        links.push({ from, to, path });
      }
    }
    for (const [node, button] of cards) {
      const related = links
        .filter((l) => l.from === node || l.to === node)
        .map((l) => (l.from === node ? l.to.name : l.from.name));
      button.ariaDescription = related.length
        ? "Linked to " + related.join(", ")
        : "No connections";
    }
    sheet.append(...columns);
    const note = element("p", hint);
    note.className = "dep-note";
    tree.replaceChildren(sheet, note);
    tree.scrollTop = 0;
    renderSource([...cards.keys()]);
    observer.observe(sheet);
    for (const button of cards.values()) observer.observe(button);
    connect();
    highlight();
  }

  if (view === "Modules") {
    const left = modules.map((m) => ({
      ...m,
      icon: Box,
      detail:
        m.links.length === 1
          ? "1 dependency"
          : m.links.length + " dependencies",
    }));
    const right = modules.flatMap((m) =>
      m.links.map((l) => ({
        ...l,
        icon: l.resolved ? ArrowDownLeft : TriangleAlert,
        warning: !l.resolved,
        inputs: [m],
        detail: l.resolved
          ? l.kind + (l.alias ? " as " + l.alias : "")
          : "Unresolved" + (l.path ? " · " + l.path : ""),
      })),
    );
    bar.append(
      element(
        "strong",
        modules.length === 1 ? "1 module" : modules.length + " modules",
      ),
      element("span", right.length === 1 ? "1 link" : right.length + " links"),
    );
    draw(
      ["Module", "Depends on"],
      left,
      right,
      data
        ? "Select a module or dependency to locate it in the file."
        : "Unresolved imports · Only the module map is available. External files are never loaded.",
    );
  } else if (data) {
    const variables = data.variables.map((v) => ({
      ...v,
      icon: Variable,
      detail: "State variable",
    }));
    if (view === "Invariants") {
      const right = data.checks.map((c) => ({
        ...c,
        inputs: c.reads,
        icon: c.kind === "val" ? FunctionSquare : ShieldCheck,
        detail:
          (c.kind === "val" ? "Named value" : "Invariant") +
          " · " +
          c.reads.length +
          (c.reads.length === 1 ? " read" : " reads"),
      }));
      bar.append(
        element("strong", "References"),
        element("span", "Including helper definitions"),
      );
      draw(
        ["State variables", "Invariants & values"],
        variables,
        right,
        "Lines include indirect reads. Named values are shown separately from declared invariants.",
      );
    } else {
      function choose(action?: Dependencies["actions"][number]) {
        filter.action = action?.name;
        for (const [i, b] of [...bar.querySelectorAll("button")].entries())
          b.ariaPressed = String(data?.actions[i] === action);
        const right = (action?.writes ?? []).map((w) => ({
          ...w,
          icon: Equal,
          name: w.name + "′",
          detail: source.slice(w.start, w.end).replace(/^[^=]*=\s*/, ""),
        }));
        const reads = new Set(action?.reads.map((r) => r.name));
        const inputs = new Set(
          right.flatMap((w) => w.inputs.map((i) => i.name)),
        );
        const left = variables
          .filter((v) => !action || reads.has(v.name))
          .map((v) => ({
            ...v,
            detail: !action
              ? "Declared"
              : inputs.has(v.name)
                ? "Assignment input"
                : "Read only",
          }));
        draw(
          ["Current reads", "Next values"],
          left,
          right,
          action
            ? "Lines trace right-hand inputs. Reads used only in guards stay unconnected."
            : "No actions in this module.",
        );
      }
      for (const action of data.actions) {
        const button = element("button", action.name);
        button.onclick = () => choose(action);
        bar.append(button);
      }
      choose(
        data.actions.find((a) => a.name === filter.action) ??
          data.actions.find((a) => a.name === "step") ??
          data.actions[0],
      );
    }
  }
  return observer;
}
