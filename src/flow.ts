import { compactName, siteKey, parameters } from "./instances";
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

import { blockedBranches } from "./guard-panel";
import type { Runtime, Provenance, Guard } from "./provenance";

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

export function invariantInfo(runtime: Runtime) {
  const { project, checkStart } = runtime;
  const owner = project.views.find(
    (v) =>
      v.instance === runtime.checkInstance &&
      v.data.checks.some((c) => c.start === checkStart),
  );
  const invariant = owner?.data.checks.find((c) => c.start === checkStart);
  const inputs = new Set(
    owner?.data.variables
      .filter((v) =>
        invariant?.reads.some(
          (r) => r.name === v.name && r.instance === v.instance,
        ),
      )
      .map(siteKey),
  );
  return { owner, invariant, inputs };
}

export function flowPanel(
  runtime: Runtime | undefined,
  states: State[],
  route?: {
    space: Space;
    locate: (matches: ReadonlySet<number>) => void;
    provenance?: Provenance;
    reveal?: (guard: Guard, index: number) => void;
    take: (edge: number) => void;
    explain: () => void;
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
  const { project, bindings, entry } = runtime;
  const check = route?.space.check;
  const { owner, invariant, inputs } = invariantInfo(runtime);
  const valid = (id: number) => !check?.violations.includes(id);
  const keys = new Map(bindings.map((b) => [b.name, b]));
  let current = 0;
  let prior: number | undefined;
  let label = "";
  let pinned: number | undefined;
  const choices = element("div", "", "flow-choices");
  const details = element("div", "", "flow-detail");
  const intro = element("div", entry, "flow-entry");
  intro.append(
    element("small", project.graph.find((m) => m.name === entry)?.path),
  );
  const blocked = element("div");
  root.append(intro, choices, blocked, details);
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
    blocked.hidden = !!preview;
    details.replaceChildren(heading);
    const list = element("div", "", "flow-values");
    const observations = new Map<string, string>();
    for (const [key, value] of Object.entries(state)) {
      const binding = keys.get(key);
      const start = binding && siteKey(binding);
      const params = parameters(project.graph, binding?.instance);
      const row = element("button");
      const caption = element("span");
      const short = binding?.instance?.startsWith(entry + "::")
        ? key.slice(entry.length + 2)
        : key;
      caption.append(element("code", short));

      if (start !== undefined && inputs.has(start))
        caption.append(element("small", "Input"));
      if (start !== undefined) {
        row.title = "Show references to " + key;
        row.onclick = () =>
          showStructure(project, undefined, { view: "References", start });
        caption.append(createElement(ArrowUpRight));
      } else row.disabled = true;
      if (params) caption.append(element("small", params, "instance-param"));
      const values = element("span");
      const next = show(value);
      const changed = before && show(before[key]) !== next;
      if (start !== undefined && inputs.has(start))
        observations.set(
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
        observations.set(siteKey(invariant), ok ? "Pass" : "Fail");
        card.onclick = () =>
          showStructure(project, undefined, {
            view: "Invariants",
            module: owner?.name,
            start: siteKey(invariant),
            values: observations,
            caption:
              (preview ? "Preview · " : "") +
              (from === undefined ? "" : name(from) + " → ") +
              name(to),
          });
      }
      details.append(card);
      if (!ok && !preview && route) {
        const why = element("button", "Explain violation", "flow-why");
        why.onclick = route.explain;
        details.append(why);
      }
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
    if (route?.provenance)
      blocked.replaceChildren(
        blockedBranches(
          route.space,
          route.provenance,
          current,
          (edge) => {
            pinned = edge;
            route.highlight(edge);
            render(edge);
            choices
              .querySelector<HTMLButtonElement>(`[data-edge="${edge}"]`)
              ?.focus({ preventScroll: true });
            details.scrollIntoView({ block: "nearest" });
          },
          route.locate,
          route.reveal,
        ),
      );
    route?.space.edges.forEach((e, i) => {
      if (e.from !== current) return;
      const button = element("button");
      button.dataset.edge = String(i);
      button.append(
        createElement(GitFork),
        element("span", e.label),
        element("code", "S" + e.to),
      );
      if (check) button.append(element("small", valid(e.to) ? "Pass" : "Fail"));
      const next = states[e.to];
      const fields = Object.keys(next);
      const changes = fields.filter(
        (key) =>
          key !== "command" &&
          key !== "action" &&
          show(next[key]) !== show(states[current][key]),
      );
      if (changes.length) {
        const first = changes[0];
        const summary = element("span", "", "branch-change");
        summary.append(
          element("code", compactName(first, fields)),
          element("del", show(states[current][first])),
          createElement(ArrowRight),
          element("strong", show(next[first])),
        );
        if (changes.length > 1)
          summary.append(element("em", "+" + (changes.length - 1)));
        button.append(summary);
      }
      button.dataset.valid = String(valid(e.to));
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
    route?.locate(new Set());
    route?.highlight();
    update();
  };
  return {
    select(id: number, previous?: number, action = "Initial") {
      if (!root.hidden) route?.locate(new Set());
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
