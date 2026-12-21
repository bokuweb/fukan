import {
  ArrowRight,
  ArrowUpRight,
  Check,
  GitBranch,
  ShieldAlert,
  X,
  createElement,
} from "lucide";
import { invariantInfo } from "./flow";
import { siteKey } from "./instances";
import type { Guard, Provenance } from "./provenance";
import type { Route } from "./routes";
import type { Space } from "./space";
import { showStructure } from "./structure";
import { fields, show } from "./trace";
import "./counterexample.css";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const item = document.createElement(tag);
  item.className = cls;
  item.textContent = text;
  return item;
}
function icon(shape: typeof X) {
  return createElement(shape, { width: 15, height: 15, "aria-hidden": "true" });
}

function clause(test: Guard, previous: Guard | undefined, inputs: Set<string>) {
  const row = el("div", "", "clause");
  row.dataset.status = test.status;
  const labels = {
    passed: "True",
    failed: "False",
    unknown: "Unknown",
    unevaluated: "Not evaluated",
  };
  const status = el("span", labels[test.status]);
  if (
    previous &&
    previous.status !== test.status &&
    previous.expression === test.expression
  ) {
    status.prepend(el("small", labels[previous.status]), icon(ArrowRight));
  }
  if (test.children && test.operator) {
    row.classList.add("group");
    row.append(
      el(
        "b",
        {
          all: "All required",
          any: "At least one required",
          not: "NOT · condition must be false",
        }[test.operator],
      ),
    );
    row.append(status);
    test.children.forEach((child, i) =>
      row.append(clause(child, previous?.children?.[i], inputs)),
    );
    return row;
  }
  test.fields?.forEach((k) => inputs.add(k));
  const code = el("code", test.expression ?? "Condition unavailable");
  row.append(code, status);
  const reads = test.fields?.filter((key) => !test.expression?.includes(key));
  if (reads?.length) row.append(el("small", "Reads " + reads.join(", ")));
  if (
    test.actual !== undefined &&
    test.expected !== undefined &&
    test.expected !== "true"
  ) {
    const note = el(
      "small",
      "Actual " + test.actual + " · Test " + test.expected,
    );
    row.append(note);
  }
  return row;
}

export function explainViolation(
  space: Space,
  route: Route,
  ids: number[],
  incidents: number[],
  data: Provenance | undefined,
  seek: (index: number) => void,
  take: (index: number, edge: number) => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>("#counterexample")!;
  const check = space.check!;
  const info = data && invariantInfo(data);
  const failures = new Set(check.violations);
  const header = el("div", "", "failure-header");
  const title = el("h2", check.name);
  title.id = "failure-title";
  title.prepend(icon(ShieldAlert));
  const close = el("button");
  close.ariaLabel = "Close analysis";
  close.append(icon(X));
  close.onclick = () => dialog.close();
  header.append(title);
  const picker = el("select");
  if (incidents.length > 1) {
    picker.ariaLabel = "Failure on this path";
    incidents.forEach((step, i) =>
      picker.add(
        new Option("Failure " + (i + 1) + " · Step " + step, String(step)),
      ),
    );
    picker.value = String(incidents.at(-1));
    picker.onchange = () => render(Number(picker.value));
    header.append(picker);
  }
  header.append(close);
  const body = el("div", "", "failure-body");
  dialog.replaceChildren(header, body);
  dialog.onclose = () => {
    if (!dialog.open) dialog.replaceChildren();
  };
  function render(at: number) {
    const id = ids[at],
      from = ids[at - 1];
    const edge = space.edges[route.edges[at - 1]];
    const before = at
      ? fields(space.nodes[from].state)
      : new Map<string, unknown>();
    const after = fields(space.nodes[id].state);
    const inputs = new Set<string>();
    const guard = data?.byCheck?.[id];
    const path = el("div", "", "failure-path");
    function state(step: number, valid: boolean) {
      const button = el("button", "", valid ? "passed" : "failed");
      button.append(
        el("small", "Step " + step),
        el("code", "S" + ids[step]),
        el("strong", valid ? "Pass" : "Fail"),
      );
      button.onclick = () => {
        dialog.close();
        seek(step);
      };
      return button;
    }
    if (at) {
      const action = el("span", edge.label);
      action.append(icon(ArrowRight));
      path.append(state(at - 1, true), action);
    } else path.append(el("span", "Already false at initialization"));
    path.append(state(at, false));
    body.replaceChildren(path);
    const evidence = el("div", "", "failure-conditions");
    if (guard) evidence.append(clause(guard, data?.byCheck?.[from], inputs));
    if (data && info?.invariant) {
      const { invariant, owner } = info;
      const link = el("button", "References", "failure-link");
      link.append(icon(ArrowUpRight));
      link.onclick = () => {
        const values = new Map([[siteKey(invariant), "Fail"]]);
        for (const binding of data.bindings) {
          if (!info.inputs.has(siteKey(binding))) continue;
          const next = show(space.nodes[id].state[binding.name]);
          const prior = at ? show(space.nodes[from].state[binding.name]) : next;
          values.set(
            siteKey(binding),
            prior === next ? next : prior + " → " + next,
          );
        }
        dialog.close();
        showStructure(data.project, undefined, {
          view: "Invariants",
          module: owner?.name,
          start: siteKey(invariant),
          values,
          caption: "Step " + at + " · S" + id,
        });
      };
      const head = el("h3", "Invariant");
      head.append(link);
      body.append(
        head,
        el(
          "code",
          data.project.source.slice(invariant.start, invariant.end),
          "failure-source",
        ),
      );
    }
    if (guard) body.append(evidence);
    else
      body.append(
        el(
          "p",
          data
            ? "No clause details for this check."
            : "Recorded violation. Re-run the model with its source to inspect individual conditions.",
        ),
      );
    const keys = [...new Set([...after.keys(), ...before.keys()])];
    const changed = (key: string) =>
      show(before.get(key)) !== show(after.get(key));
    const observed = keys.filter((k) => inputs.has(k));
    const others = keys.filter((k) => !inputs.has(k) && changed(k));
    const rows = el("div", "", "failure-values");
    function row(key: string) {
      const item = el("div");
      item.append(el("code", key));
      const delta = el("span");
      if (at && changed(key))
        delta.append(el("code", show(before.get(key))), icon(ArrowRight));
      delta.append(el("code", show(after.get(key))));
      item.append(delta);
      return item;
    }
    if (observed.length) {
      const tracked = new Map(
        observed.map((key) => [key, show(after.get(key))]),
      );
      const last = new Map<string, number>();
      for (let i = at - 1; i >= 0 && tracked.size; i--) {
        const values = fields(space.nodes[ids[i]].state);
        for (const [key, value] of tracked)
          if (show(values.get(key)) !== value) {
            last.set(key, i + 1);
            tracked.delete(key);
          }
      }
      for (const key of observed) {
        const item = row(key);
        const step = last.get(key) ?? 0;
        const jump = el(
          "button",
          step
            ? "Step " + step + " · " + space.edges[route.edges[step - 1]].label
            : "Initial value",
        );
        jump.title = "Jump to the start of this value";
        jump.onclick = () => {
          dialog.close();
          seek(step);
        };
        item.append(jump);
        rows.append(item);
      }
      body.append(el("h3", "Inputs and last changes"), rows);
    }
    if (others.length) {
      const details = el("details");
      details.open = !observed.length;
      const list = el("div", "", "failure-values");
      list.append(...others.map(row));
      details.append(
        el(
          "summary",
          (observed.length
            ? "Other changes"
            : at
              ? "Recorded changes"
              : "Initial values") +
            " · " +
            others.length,
        ),
        list,
      );
      body.append(details);
    }
    if (!at) return;
    const alternatives = space.edges.flatMap((e, i) =>
      e.from === from && !failures.has(e.to) ? [i] : [],
    );
    if (!alternatives.length) {
      body.append(
        el("p", "No passing alternative recorded from S" + from + "."),
      );
      return;
    }
    const fork = el("div", "", "failure-fork");
    const choices = el("select");
    choices.ariaLabel = "Passing alternative";
    for (const i of alternatives) {
      const alt = space.edges[i];
      choices.add(new Option(alt.label + " → S" + alt.to, String(i)));
    }
    const diff = el("small");
    const follow = el("button", "Take branch");
    follow.prepend(icon(GitBranch));
    follow.onclick = () => {
      dialog.close();
      take(at - 1, Number(choices.value));
    };
    function compare() {
      const other = space.edges[Number(choices.value)].to;
      const values = fields(space.nodes[other].state);
      const different = (
        observed.length
          ? observed
          : [...new Set([...after.keys(), ...values.keys()])]
      ).filter((k) => show(after.get(k)) !== show(values.get(k)));
      diff.textContent =
        different.map((k) => k + " = " + show(values.get(k))).join(" · ") ||
        "Same displayed inputs";
    }
    choices.onchange = compare;
    compare();
    const heading = el("h3", "Passing alternative from S" + from);
    heading.prepend(icon(Check));
    fork.append(heading, choices, follow, diff);
    body.append(fork);
  }
  render(incidents.at(-1)!);
  dialog.showModal();
}
