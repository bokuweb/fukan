import type { Spec, SpecNode } from "./spec";
import type { Provenance } from "./provenance";
import "./structure.css";
import { bindingPath, siteKey } from "./instances";
import { impact } from "./impact";
import { sourcePane, type SourcePane } from "./source-pane";
import type { parseProject } from "./project";

import { relations } from "./relations";
import {
  createElement,
  Workflow,
  ArrowRightLeft,
  ShieldCheck,
  Boxes,
  ScanSearch,
} from "lucide";

export type Project = ReturnType<typeof parseProject>;

type Context = {
  id: number;
  entry?: string;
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
  project: Project,
  context?: Context,
  focus?: {
    view: "References" | "Invariants" | "Variables";
    start?: string;
    module?: string;
    values?: Map<string, string>;
    caption?: string;
  },
) {
  const { source, graph, views, files, issues } = project;
  const pane = sourcePane(project);
  const warnings = document.querySelector<HTMLDetailsElement>("#spec-issues")!;
  warnings.hidden = !issues.length;
  warnings.open = false;
  warnings.querySelector("summary")!.textContent =
    issues.length +
    " import " +
    (issues.length === 1 ? "issue" : "issues") +
    " · " +
    issues[0];
  warnings
    .querySelector("div")!
    .replaceChildren(...issues.map((issue) => item("p", issue)));
  const dialog = document.querySelector<HTMLDialogElement>("#spec")!;
  const picker = document.querySelector<HTMLSelectElement>("#spec-module")!;
  const nav = document.getElementById("spec-views")!;
  const name = document.getElementById("spec-name")!;
  name.hidden = views.length !== 1 || files.length > 1;
  name.textContent = views[0]?.name ?? "";
  picker.replaceChildren(...views.map((v) => new Option(v.name, v.name)));
  picker.selectedIndex = views.length - 1;
  const selectedModule = focus?.module ?? context?.entry;
  if (selectedModule) picker.value = selectedModule;
  let active =
    focus?.view ??
    (!views.length || (files.length > 1 && !context) ? "Modules" : "Actions");
  const icons = {
    Actions: Workflow,
    Variables: ArrowRightLeft,
    Invariants: ShieldCheck,
    Modules: Boxes,
    References: ScanSearch,
  };
  nav.replaceChildren();
  for (const [label, icon] of Object.entries(icons)) {
    const button = item("button");
    button.append(createElement(icon), item("span", label));
    button.ariaLabel = label;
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
  function render(initial?: string) {
    observer?.disconnect();
    document.getElementById("spec-instance")!.hidden = true;
    for (const button of nav.querySelectorAll("button"))
      button.ariaPressed = String(button.textContent === active);
    picker.hidden =
      views.length < 2 || active === "Modules" || active === "References";
    const spec = views[picker.selectedIndex];
    const runtime = active === "Actions" ? context : undefined;
    document.getElementById("spec-mode")!.textContent = runtime
      ? "Explored · S" + runtime.id
      : files.length > 1
        ? files.length + " files"
        : "Static view";
    for (const id of ["actions", "body-tree", "spec-text", "spec-location"])
      document.getElementById(id)!.replaceChildren();
    document.getElementById("actions")!.ariaLabel =
      active === "Variables" ? "Action filter" : active;
    const owner = graph.find((m) => m.name === spec?.template);
    const bindings = bindingPath(graph, spec?.instance);
    const banner = document.getElementById("instance-banner")!;
    banner.hidden =
      !bindings.length || active === "Modules" || active === "References";
    banner.replaceChildren(
      ...bindings.map((link) =>
        item(
          "code",
          (link.alias ? link.alias + " · " : "") +
            link.name +
            "(" +
            link.parameters +
            ")",
        ),
      ),
    );
    pane.reset(active === "Modules" ? 0 : (owner?.start ?? 0));
    if (active === "Actions") {
      pane.picker.disabled = true;
      showActions(spec, source, filter, pane, runtime);
    } else if (active === "References") {
      const local = spec?.data.variables.find(
        (v) =>
          spec.instance &&
          (v.instance === spec.instance ||
            v.instance?.startsWith(spec.instance + "::")),
      );
      impact(project, pane.reveal, initial ?? (local && siteKey(local)));
      pane.picker.onchange = () => {
        pane.open(files[pane.picker.selectedIndex]);
        document
          .querySelector("#body-tree [aria-pressed=true]")
          ?.setAttribute("aria-pressed", "false");
      };
    } else
      observer = relations(
        active,
        source,
        graph,
        filter,
        pane,
        (start) => {
          active = "References";
          render(start);
        },
        (name) => {
          if (
            picker.value !== name &&
            views.some((view) => view.name === name)
          ) {
            picker.value = name;
            filter.action = undefined;
          }
        },
        spec?.data,
        initial,
        active === "Invariants" && spec?.name === focus?.module
          ? focus
          : undefined,
      );
  }
  picker.onchange = () => {
    filter.action = undefined;
    render();
  };
  dialog.showModal();
  render(focus?.start);
}

function showActions(
  spec: Spec,
  source: string,
  filter: { action?: string },
  pane: SourcePane,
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
    pane.line(node.start);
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

  let offset = pane.current.start;
  code.replaceChildren();
  for (const action of [...spec.actions].sort((a, b) => a.start - b.start)) {
    const tab = item("button", action.label);
    tab.onclick = () => select(action);
    tabs.append(tab);
    buttons.set(action.id, tab);
    const end = Math.max(action.end, ...action.children.map((c) => c.end));
    fragment(code, offset, end, [action, ...action.children], action);
    offset = end;
  }
  code.append(source.slice(offset, pane.current.end));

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
