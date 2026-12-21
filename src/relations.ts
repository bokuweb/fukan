import { siteKey, parameters, compactName } from "./instances";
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
import type { SourcePane } from "./source-pane";

type Node = Ref & {
  instanceName?: string;
  detail: string;
  icon: typeof Box;
  warning?: boolean;
};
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
  pane: SourcePane,
  references: (start: string) => void,
  chooseModule: (name: string) => void,
  data?: Dependencies,
  initial?: string,
  observation?: { values?: Map<string, string>; caption?: string },
) {
  const multi = !pane.picker.hidden;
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
  const routes = element("div");
  routes.className = "read-paths";
  function showReads(node?: Node) {
    routes.replaceChildren();
    if (view !== "Invariants" || !node) return;
    const check = data?.checks.find((c) => siteKey(c) === siteKey(node));
    if (!check?.reads.some((r) => r.via?.length)) return;
    routes.append(element("h3", "How " + check.name + " reads its inputs"));
    const names = check.reads.map((r) => r.name);
    for (const read of check.reads) {
      const row = element("div");
      const chain = [read, ...(read.via ?? []).toReversed()];
      for (const [index, step] of chain.entries()) {
        const part = element("button", step.name.split("::").at(-1));
        part.title = step.name + " · " + pane.fileAt(step.start).path;
        part.ariaLabel = "Open " + step.name;
        if (index === 0 && read.name.includes("::")) {
          const label = compactName(read.name, names);
          part.prepend(
            element("strong", label.slice(0, label.lastIndexOf("::"))),
          );
        }
        part.onclick = () => {
          for (const b of routes.querySelectorAll("button"))
            b.ariaPressed = String(b === part);
          pane.reveal(step);
          highlight(
            [...cards.keys()].find(
              (n) => n.name === read.name && n.instance === read.instance,
            ),
          );
        };
        if (index) row.append(element("span", "→"));
        row.append(part);
      }
      routes.append(row);
    }
  }
  let selected: Node | undefined;
  let reverse = false;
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
    if (
      pane.current !== pane.fileAt(node.start) ||
      routes.querySelector('[aria-pressed="true"]')
    ) {
      pane.open(pane.fileAt(node.start));
      renderSource();
    }
    showReads(node);
    pane.line(node.start);
    pane.jump.hidden = true;
    const target = modules.find((m) => m.name === node.name);
    if (view === "Modules" && target && !node.warning)
      chooseModule(node.instanceName ?? target.name);
    if (
      view === "Modules" &&
      target &&
      !node.warning &&
      node.start !== target.start
    ) {
      pane.jump.hidden = false;
      pane.jump.textContent = reverse ? "Importer ↗" : "Definition ↗";
      pane.jump.onclick = () => {
        select([...cards.keys()].find((c) => c.start === target.start)!);
        if (!reverse && node.instanceName) chooseModule(node.instanceName);
      };
    }
    if (data?.variables.some((v) => v.start === node.start)) {
      pane.jump.hidden = false;
      pane.jump.textContent = "References ↗";
      pane.jump.onclick = () => references(siteKey(node));
    }
    const twins = new Map<string, Node>();
    for (const other of cards.keys())
      if (other.start === node.start && other.instance !== undefined)
        twins.set(siteKey(other), other);
    const which = document.querySelector<HTMLSelectElement>("#spec-instance")!;
    which.hidden = twins.size < 2;
    if (!which.hidden) {
      which.replaceChildren(
        ...[...twins].map(([key, other]) => new Option(other.name, key)),
      );
      which.value = siteKey(node);
      which.onchange = () => select(twins.get(which.value)!, true);
    }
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
  pane.picker.onchange = () => {
    pane.open(pane.fileAtIndex(pane.picker.selectedIndex));
    document.getElementById("spec-instance")!.hidden = true;
    selected = undefined;
    showReads();
    highlight();
    renderSource();
  };
  function renderSource() {
    const file = pane.current;
    const nodes = [...cards.keys()].filter(
      (n) => n.start >= file.start && n.end <= file.end,
    );
    code.replaceChildren();
    location.textContent = "";
    const cuts = [
      ...new Set([
        file.start,
        file.end,
        ...nodes.flatMap((n) => [n.start, n.end]),
      ]),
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
      span.onclick = () =>
        select(selected?.start === node.start ? selected : node, true);
      code.append(span);
    }
    code.scrollTop = 0;
  }
  function draw(labels: string[], left: Node[], right: Target[], hint: string) {
    document.getElementById("spec-instance")!.hidden = true;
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
        const title = element("code");
        for (const [i, part] of node.name.split("::").entries()) {
          if (i) title.append("::", element("wbr"));
          title.append(part);
        }
        caption.append(title, element("small", node.detail));
        const value = observation?.values?.get(siteKey(node));
        if (value !== undefined) {
          const state = element("em", value);
          state.className = "dep-value";
          if (siteKey(node) === initial) state.dataset.result = value;
          caption.append(state);
        }
        card.append(createElement(node.icon), caption);
        card.title = source.slice(node.start, node.end);
        if (node.warning) card.className = "warning";
        card.onclick = () => {
          if (selected !== node) return select(node);
          pane.jump.hidden = true;
          document.getElementById("spec-instance")!.hidden = true;
          selected = undefined;
          showReads();
          renderSource();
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
    tree.replaceChildren(sheet, routes, note);
    tree.scrollTop = 0;
    pane.jump.hidden = true;
    renderSource();
    observer.observe(sheet);
    for (const button of cards.values()) observer.observe(button);
    connect();
    highlight();
  }

  if (view === "Modules") {
    const left = modules.map((m) => ({
      ...m,
      icon: Box,
      detail: multi
        ? m.path
        : m.links.length === 1
          ? "1 dependency"
          : m.links.length + " dependencies",
    }));
    const dependencies = modules.flatMap((m) =>
      m.links.map((l) => ({
        ...l,
        icon: l.resolved ? ArrowDownLeft : TriangleAlert,
        warning: !l.resolved,
        inputs: [m],
        detail: l.resolved
          ? l.kind +
            (l.alias
              ? " as " + l.alias
              : l.kind === "instance"
                ? " · anonymous"
                : "") +
            (l.parameters ? " · " + l.parameters : "") +
            (multi ? " · " + l.path : "")
          : "Unresolved" + (l.path ? " · " + l.path : ""),
      })),
    );
    bar.append(
      element(
        "strong",
        modules.length === 1 ? "1 module" : modules.length + " modules",
      ),
      element(
        "span",
        dependencies.length === 1 ? "1 link" : dependencies.length + " links",
      ),
    );
    const uses = element("button", "Imports");
    const usedBy = element("button", "Used by");
    if (multi) bar.append(uses, usedBy);
    function direction(incoming: boolean) {
      reverse = incoming;
      uses.ariaPressed = String(!incoming);
      usedBy.ariaPressed = String(incoming);
      const targets = incoming
        ? dependencies
            .filter((d) => d.resolved)
            .map((d) => ({
              ...d,
              name: d.inputs[0].name,
              inputs: [d],
              detail: d.kind + " " + d.name + " · " + d.inputs[0].path,
            }))
        : dependencies;
      draw(
        ["Module", incoming ? "Used by" : "Depends on"],
        left,
        targets,
        incoming
          ? "Select a module to find its direct importers. Only resolved links are shown."
          : multi
            ? "Select an import to see its source. Choose Definition to follow it to the target file."
            : data
              ? "Select a module or dependency to locate it in the file."
              : "Unresolved imports · Only the module map is available. External files are never loaded.",
      );
    }
    uses.onclick = () => direction(false);
    usedBy.onclick = () => direction(true);
    direction(false);
  } else if (data) {
    const variables = data.variables.map((v) => ({
      ...v,
      icon: Variable,
      detail:
        parameters(modules, v.instance) ||
        (multi ? pane.fileAt(v.start).path : "State variable"),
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
        element("strong", observation?.caption ?? "References"),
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
  if (initial !== undefined) {
    const target = [...cards.keys()].find((n) => siteKey(n) === initial);
    if (target) {
      select(target);
      cards.get(target)?.scrollIntoView({ block: "nearest" });
    }
  }
  return observer;
}
