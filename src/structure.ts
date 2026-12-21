import type { Spec, SpecNode } from "./spec";
import type { Provenance } from "./provenance";
import "./structure.css";
import type { Dependencies } from "./dependencies";
import type { ModuleInfo } from "./modules";
import { relations } from "./relations";
import {
  createElement,
  Workflow,
  ArrowRightLeft,
  ShieldCheck,
  Boxes,
} from "lucide";

export type Project = {
  graph: ModuleInfo[];
  views: (Spec & { data: Dependencies })[];
};

type Context = {
  id: number;
  branches: Provenance["branches"];
  guards: Provenance["byState"][number];
  path: Set<number>;
};

function item<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

export function showStructure(
  { graph, views }: Project,
  source: string,
  context?: Context,
  variables = false,
) {
  const dialog = document.querySelector<HTMLDialogElement>("#spec")!;
  const picker = document.querySelector<HTMLSelectElement>("#spec-module")!;
  const nav = document.getElementById("spec-views")!;
  const name = document.getElementById("spec-name")!;
  name.hidden = views.length !== 1;
  name.textContent = views[0]?.name ?? "";
  picker.replaceChildren(...views.map((v) => new Option(v.name, v.name)));
  picker.selectedIndex = views.length - 1;
  let active = !views.length ? "Modules" : variables ? "Variables" : "Actions";
  const icons = {
    Actions: Workflow,
    Variables: ArrowRightLeft,
    Invariants: ShieldCheck,
    Modules: Boxes,
  };
  nav.replaceChildren();
  for (const [label, icon] of Object.entries(icons)) {
    const button = item("button");
    button.append(createElement(icon), label);
    button.disabled = !views.length && label !== "Modules";
    button.onclick = () => {
      active = label;
      render();
    };
    nav.append(button);
  }
  document.getElementById("spec-close")!.onclick = () => dialog.close();
  let observer: ResizeObserver | undefined;
  const filter: { action?: string } = {};
  dialog.onclose = () => observer?.disconnect();
  function render() {
    observer?.disconnect();
    for (const button of nav.querySelectorAll("button"))
      button.ariaPressed = String(button.textContent === active);
    picker.hidden = views.length < 2 || active === "Modules";
    const spec = views[picker.selectedIndex];
    const runtime =
      active === "Actions" && spec === views.at(-1) ? context : undefined;
    document.getElementById("spec-mode")!.textContent = runtime
      ? "Explored · S" + runtime.id
      : "Static view";
    for (const id of ["actions", "body-tree", "spec-text", "spec-location"])
      document.getElementById(id)!.replaceChildren();
    document.getElementById("actions")!.ariaLabel =
      active === "Variables" ? "Action filter" : active;
    if (active === "Actions") showActions(spec, source, filter, runtime);
    else observer = relations(active, source, graph, filter, spec?.data);
  }
  picker.onchange = () => {
    filter.action = undefined;
    render();
  };
  dialog.showModal();
  render();
}

function showActions(
  spec: Spec,
  source: string,
  filter: { action?: string },
  context?: Context,
) {
  const tabs = document.getElementById("actions")!;
  const tree = document.getElementById("body-tree")!;
  const code = document.getElementById("spec-text")!;
  const location = document.getElementById("spec-location")!;
  const ranges = new Map<string, HTMLElement>();
  const buttons = new Map<string, HTMLButtonElement>();
  const owners = new Map<string, SpecNode>();
  let current: SpecNode | undefined;

  function select(node: SpecNode, fromSource = false) {
    const owner = owners.get(node.id)!;
    if (current !== owner) {
      current = owner;
      filter.action = owner.label;
      for (const action of spec.actions)
        buttons.get(action.id)!.ariaPressed = String(owner === action);
      tree.replaceChildren(...owner.children.map(draw));
      tree.scrollTop = 0;
    }
    for (const panel of [code, tree])
      panel.querySelector("[data-selected]")?.removeAttribute("data-selected");
    const range = ranges.get(node.id);
    const button = buttons.get(node.id);
    if (node.kind !== "action") button?.setAttribute("data-selected", "");
    range?.setAttribute("data-selected", "");
    location.textContent =
      "Line " + source.slice(0, node.start).split("\n").length;
    if (fromSource) button?.focus({ preventScroll: true });
    const target = fromSource ? button : range;
    if (target) target.scrollIntoView({ block: "center", inline: "nearest" });
  }
  function draw(node: SpecNode): HTMLElement {
    const box = item("div");
    box.dataset.kind = node.kind;
    const button = item("button");
    button.dataset.expr = node.id;
    const caption =
      node.kind === "any"
        ? node.children.length + " alternatives"
        : node.kind === "all"
          ? "Together"
          : node.label;
    button.append(item("small", node.kind), item("code", caption));
    button.onclick = () => select(node);
    buttons.set(node.id, button);
    if (context) {
      const index = context.branches.findIndex(
        (branch) => branch.start === node.start && branch.end === node.end,
      );
      if (index >= 0) {
        const guard = context.guards[index];
        if (context.path.has(index)) button.append(item("em", "On path"));
        const badge = item("em", guard.status);
        badge.dataset.guard = guard.status;
        button.append(badge);
      }
    }
    box.append(button);
    const action = spec.actions.find((a) => a.id === node.target);
    if (action) {
      const jump = item("button", "↗");
      jump.ariaLabel = jump.title = "Open action " + action.label;
      jump.onclick = () => select(action);
      box.append(jump);
    }
    if (node.children.length) {
      const group = item("div");
      node.children.forEach((child, i) => {
        const part = draw(child);
        if (node.kind === "if")
          part.prepend(item("b", ["Condition", "Then", "Else"][i]));
        group.append(part);
      });
      box.append(group);
    }
    return box;
  }
  function fragment(
    parent: HTMLElement,
    start: number,
    end: number,
    nodes: SpecNode[],
    owner: SpecNode,
  ) {
    let offset = start;
    for (const node of nodes) {
      owners.set(node.id, owner);
      if (node.start < offset || node.end > end || node.end <= node.start)
        continue;
      parent.append(source.slice(offset, node.start));
      const range = item("span");
      range.dataset.expr = node.id;
      range.onclick = (e) => {
        e.stopPropagation();
        select(node, true);
      };
      ranges.set(node.id, range);
      fragment(
        range,
        node.start,
        node.end,
        node.kind === "action" ? [] : node.children,
        owner,
      );
      parent.append(range);
      offset = node.end;
    }
    parent.append(source.slice(offset, end));
  }

  let offset = 0;
  for (const action of [...spec.actions].sort((a, b) => a.start - b.start)) {
    const tab = item("button", action.label);
    tab.onclick = () => select(action);
    tabs.append(tab);
    buttons.set(action.id, tab);
    const end = Math.max(action.end, ...action.children.map((c) => c.end));
    fragment(code, offset, end, [action, ...action.children], action);
    offset = end;
  }
  code.append(source.slice(offset));

  const initial =
    spec.actions.find((a) => a.label === filter.action) ??
    spec.actions.find((a) => a.label === "step") ??
    spec.actions[0];
  if (initial) select(initial);
  else {
    location.textContent = "";
    tree.append(item("p", "No action declarations in this module."));
  }
}
