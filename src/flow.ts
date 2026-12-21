import {
  createElement,
  ArrowRight,
  ShieldCheck,
  ShieldAlert,
  GitFork,
  ArrowUpRight,
} from "lucide";
import { showStructure } from "./structure";
import { show, type State } from "./trace";
import type { Space } from "./space";
import "./flow.css";

import type { Runtime } from "./provenance";

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
}

export function flowPanel(
  runtime: Runtime | undefined,
  states: State[],
  route?: {
    space: Space;
    take: (edge: number) => void;
    highlight: (edge?: number) => void;
  },
) {
  const root = document.getElementById("flow")!;
  const toggle = document.getElementById("flow-toggle")!;
  const inspector = document.getElementById("inspect")!;
  const source = document.getElementById("source-toggle")!;
  toggle.hidden = !runtime;
  toggle.ariaPressed = "false";
  toggle.onclick = null;
  root.hidden = true;
  root.replaceChildren();
  if (!runtime) return;
  const { project, bindings, checkStart } = runtime;
  const check = route?.space.check;
  const owner = project.views.find((v) =>
    v.data.checks.some((c) => c.start === checkStart),
  );
  const invariant = owner?.data.checks.find((c) => c.start === checkStart);
  const inputs = new Set(
    invariant?.reads.map(
      (r) => owner?.data.variables.find((v) => v.name === r.name)?.start,
    ),
  );
  const valid = (id: number) => !check?.violations.includes(id);
  const keys = new Map(bindings.map((b) => [b.name, b.start]));
  let current = 0;
  let prior: number | undefined;
  let label = "";
  let pinned: number | undefined;
  const choices = element("div", "", "flow-choices");
  const details = element("div", "", "flow-detail");
  const intro = element("div", runtime.entry, "flow-entry");
  intro.append(
    element("small", project.graph.find((m) => m.name === runtime.entry)?.path),
  );
  root.append(intro, choices, details);
  function render(edge?: number) {
    if (root.hidden) return;
    const preview = edge === undefined ? undefined : route?.space.edges[edge];
    const from = preview?.from ?? prior;
    const to = preview?.to ?? current;
    const state = states[to];
    const before = from === undefined ? undefined : states[from];
    const name = (n: number) => (route ? "S" + n : "Step " + n);
    const heading = element("div", "", "flow-step");
    if (from !== undefined)
      heading.append(element("code", name(from)), createElement(ArrowRight));
    heading.append(
      element("code", name(to)),
      element("strong", preview?.label ?? label),
    );
    details.replaceChildren(heading);
    const list = element("div", "", "flow-values");
    const valuesByStart = new Map<number, string>();
    for (const [key, value] of Object.entries(state)) {
      const start = keys.get(key);
      const row = element("button");
      const caption = element("span");
      caption.append(element("code", key));
      if (start !== undefined && inputs.has(start))
        caption.append(element("small", "Input"));
      if (start !== undefined) {
        row.title = "Show references to " + key;
        row.onclick = () =>
          showStructure(project, undefined, { view: "References", start });
        caption.append(createElement(ArrowUpRight));
      } else row.disabled = true;
      const values = element("span");
      const next = show(value);
      const changed = before && show(before[key]) !== next;
      if (start !== undefined && inputs.has(start))
        valuesByStart.set(
          start,
          changed ? show(before![key]) + " → " + next : next,
        );
      if (changed) {
        row.className = "changed";
        values.append(
          element("del", show(before[key])),
          createElement(ArrowRight),
        );
      }
      values.append(element("code", next));
      row.append(caption, values);
      list.append(row);
    }
    details.append(list);
    if (check) {
      const card = element("button", "", "flow-check");
      const ok = valid(to);
      card.dataset.valid = String(ok);
      card.append(
        createElement(ok ? ShieldCheck : ShieldAlert),
        element("strong", check.name),
      );
      const status = (id: number) => (valid(id) ? "Pass" : "Fail");
      card.append(
        element(
          "b",
          from !== undefined && valid(from) !== ok
            ? status(from) + " → " + status(to)
            : status(to),
        ),
      );
      if (invariant) {
        card.append(
          element("code", project.source.slice(invariant.start, invariant.end)),
        );
        valuesByStart.set(invariant.start, ok ? "Pass" : "Fail");
        card.onclick = () =>
          showStructure(project, undefined, {
            view: "Invariants",
            module: owner?.name,
            start: invariant.start,
            values: valuesByStart,
            caption:
              (preview ? "Preview · " : "") +
              (from === undefined ? "" : name(from) + " → ") +
              name(to),
          });
      }
      details.append(card);
    }
    if (route && edge !== undefined && preview) {
      const take = element(
        "button",
        "Take " + preview.label,
        "primary flow-take",
      );
      take.append(createElement(ArrowRight));
      take.onclick = () => route.take(edge);
      details.append(take);
    }
    for (const button of choices.querySelectorAll("button"))
      button.ariaPressed = String(Number(button.dataset.edge) === edge);
  }
  function update() {
    if (root.hidden) return;
    choices.replaceChildren();
    route?.space.edges.forEach((e, i) => {
      if (e.from !== current) return;
      const button = element("button");
      button.dataset.edge = String(i);
      button.append(
        createElement(GitFork),
        element("span", e.label),
        element("code", "S" + e.to),
      );
      if (!valid(e.to)) button.append(element("small", "Fail"));
      button.onclick = () => {
        pinned = pinned === i ? undefined : i;
        route.highlight(pinned);
        render(pinned);
      };
      choices.append(button);
    });
    if (choices.childElementCount)
      choices.prepend(element("b", "Preview next transition"));
    render(pinned);
  }
  toggle.onclick = () => {
    if (source.ariaPressed === "true") source.click();
    root.hidden = !root.hidden;
    toggle.ariaPressed = String(!root.hidden);
    inspector.hidden = !root.hidden;
    pinned = undefined;
    route?.highlight();
    update();
  };
  return {
    select(id: number, previous?: number, action = "Initial") {
      current = id;
      prior = previous;
      label = action;
      pinned = undefined;
      update();
    },
    preview(edge?: number) {
      if (!root.hidden && edge === undefined && pinned !== undefined)
        route?.highlight(pinned);
      render(edge ?? pinned);
    },
  };
}
