import {
  createElement,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  LockKeyhole,
  ArrowRight,
  ChevronDown,
  ExternalLink,
} from "lucide";
import type { Guard, Provenance } from "./provenance";
import type { Space } from "./space";
import "./guard-panel.css";

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

export function requirements(
  guard: Guard,
  reveal?: (leaf: Guard) => void,
  negate = false,
  required = true,
): HTMLElement {
  const { children, operator, status } = guard;
  if (operator === "not" && children?.length === 1)
    return requirements(children[0], reveal, !negate, required);
  if (children?.length) {
    const group = node("div");
    group.className = "guard-group";
    const all = (operator === "all") !== negate;
    const satisfied = status === (negate ? "failed" : "passed");
    group.append(
      node("b", all ? "All required" : "At least one"),
      ...children.map((child) =>
        requirements(child, reveal, negate, required && (all || !satisfied)),
      ),
    );
    return group;
  }
  const known = status === "failed" || status === "passed";
  const met = (status === "passed") !== negate;
  const row = node(reveal ? "button" : "div");
  row.className = "guard-leaf";
  row.dataset.met = known ? String(met) : "unknown";
  const icon = createElement(
    !known ? CircleHelp : met ? CircleCheck : CircleDashed,
  );
  icon.setAttribute("aria-hidden", "true");
  const text = guard.expression ?? "Condition unavailable";
  row.append(icon, node("code", negate ? "not(" + text + ")" : text));
  const { actual, expected } = guard;
  const value = node("small");
  if (!known)
    value.textContent = status === "unevaluated" ? "Not evaluated" : "Unknown";
  else if (actual !== undefined && expected !== undefined) {
    const target = negate
      ? expected === "true"
        ? "false"
        : expected === "false"
          ? "true"
          : "not (" + expected + ")"
      : expected;
    value.append(node("span", "Now " + actual));
    if (!met && required) value.append(node("strong", "Need " + target));
  } else value.textContent = met ? "Met" : "Not met";
  row.append(value);
  if (reveal) {
    row.title = "Show condition in source";
    row.onclick = () => reveal(guard);
  }
  return row;
}

function paths(space: Space, data: Provenance, current: number) {
  const outgoing = space.nodes.map((): number[] => []);
  space.edges.forEach((edge, i) => outgoing[edge.from].push(i));
  const found = new Map<number, number[]>();
  const queue = new Map<number, number[]>([[current, []]]);
  for (const [id, path] of queue) {
    for (const edge of outgoing[id]) {
      for (const branch of data.byEdge[edge])
        if (!found.has(branch)) found.set(branch, path);
      const next = space.edges[edge].to;
      if (!queue.has(next)) queue.set(next, [...path, edge]);
    }
  }
  return found;
}

export function blockedBranches(
  space: Space,
  data: Provenance,
  current: number,
  preview: (edge: number) => void,
  locate: (matches: ReadonlySet<number>) => void,
  reveal?: (guard: Guard, index: number) => void,
) {
  const panel = node("div");
  panel.className = "blocked-branches";
  if (!data.byState[current].some((g) => g.status === "failed")) return panel;
  const reachable = paths(space, data, current);
  const blocked = data.byState[current].flatMap((guard, index) =>
    guard.status === "failed" && reachable.get(index)?.length !== 0
      ? [{ guard, index }]
      : [],
  );
  if (!blocked.length) return panel;
  panel.append(node("b", "Blocked at S" + current));
  const labels = data.byState[current].map((g, i) => {
    const example = data.byEdge.findIndex((ids) => ids.includes(i));
    return g.label ?? space.edges[example]?.label ?? "Branch " + (i + 1);
  });
  for (const { guard, index } of blocked) {
    const card = node("details");
    const title = node("summary");
    let label = labels[index];
    if (labels.some((name, i) => i !== index && name === label)) {
      const { start } = data.branches[index];
      const file = data.project.files.find(
        (f) => f.start <= start && start < f.end,
      );
      const line = data.project.source
        .slice(file?.start ?? 0, start)
        .split("\n").length;
      label += " · L" + line;
    }
    title.append(
      createElement(LockKeyhole),
      node("strong", label),
      createElement(ChevronDown),
    );
    card.append(
      title,
      requirements(guard, reveal ? (leaf) => reveal(leaf, index) : undefined),
    );
    const path = reachable.get(index);
    const guide = node("div");
    guide.className = "guard-route";
    if (path?.length) {
      guide.append(node("b", "One way to enable " + label));
      const steps = node("div");
      for (const edge of path) {
        const { label, to } = space.edges[edge];
        const step = node("span", label);
        step.title = "S" + to;
        if (space.check?.violations.includes(to)) step.append(" · Fail");
        if (steps.childElementCount) steps.append(createElement(ArrowRight));
        steps.append(step);
      }
      const first = path[0];
      const button = node("button", "Preview " + space.edges[first].label);
      button.append(createElement(ArrowRight));
      guide.onpointerenter = button.onfocus = () => locate(new Set(path));
      guide.onpointerleave = button.onblur = () => locate(new Set());
      button.onclick = () => {
        locate(new Set());
        preview(first);
      };
      guide.append(steps, button);
    } else
      guide.append(node("small", "No route found in the explored states."));
    if (reveal) {
      const open = node("button", "Source");
      open.append(createElement(ExternalLink));
      open.onclick = () => reveal(guard, index);
      guide.append(open);
    }
    card.append(guide);
    card.open = blocked.length === 1;
    panel.append(card);
  }
  return panel;
}
