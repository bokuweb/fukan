import type { Validation } from "./validation";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  GitBranch,
  Columns2,
  Network,
  Route as RouteIcon,
  ShieldAlert,
  X,
  createElement,
} from "lucide";
import { invariantInfo } from "./flow";
import { siteKey } from "./instances";
import type { Guard, Provenance } from "./provenance";
import { path as routeIds, type Route } from "./routes";
import { valueOrigin } from "./origins";
import { failureRoutes } from "./failure-routes";
import { failureEvidence } from "./failure-evidence";
import { compareFailures } from "./failure-compare";
import { avoidancePanel } from "./avoid-panel";
import { overlayGraph, valueGraph } from "./value-graph";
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

const truth = {
  passed: "True",
  failed: "False",
  unknown: "Unknown",
  unevaluated: "Not evaluated",
};

function clause(test: Guard, previous: Guard | undefined, inputs: Set<string>) {
  const row = el("div", "", "clause");
  row.dataset.status = test.status;
  const status = el("span", truth[test.status]);
  if (
    previous &&
    previous.status !== test.status &&
    previous.expression === test.expression
  ) {
    status.prepend(el("small", truth[previous.status]), icon(ArrowRight));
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
  pinned: Route | undefined,
  replace: (route: Route) => void,
  expandAvoidance?: (
    route: Route,
    future?: Route,
    validation?: Validation,
  ) => void,
  avoidAt?: number,
  future?: Route,
  validation?: Validation,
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
    picker.hidden = false;
    dialog.scrollTop = 0;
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
    const cases = failureRoutes(space, route, incidents, at, pinned);
    const tools = el("div", "", "analysis-actions");
    function wide(
      title: string,
      back: () => void,
      label = "Back to violation",
    ) {
      picker.hidden = true;
      const heading = el("h3", title, "analysis-heading");
      const button = el("button", label, "failure-link");
      button.prepend(icon(ArrowLeft));
      button.onclick = back;
      heading.append(button);
      body.replaceChildren(heading);
      dialog.scrollTop = 0;
      button.focus({ preventScroll: true });
    }
    function restore(control: string) {
      render(at);
      document.getElementById(control)?.focus({ preventScroll: true });
    }
    function graph(selected: Route, inputs: string[], back?: () => void) {
      const points = routeIds(space, selected);
      const step = selected.edges.length;
      wide(
        "Dependencies · S" + points[step],
        back ?? (() => restore("dependency-graph")),
        back ? "Back to comparison" : undefined,
      );
      body.append(
        valueGraph(space, selected, points, step, data!, inputs, (index) => {
          dialog.close();
          if (back) replace(selected);
          seek(index);
        }),
      );
    }
    if (at) {
      const avoid = el("button", "Find passing path");
      avoid.id = "find-avoidance";
      avoid.prepend(icon(RouteIcon));
      avoid.onclick = () => {
        const failed = cases[0].route;
        const view = avoidancePanel(
          space,
          failed,
          data,
          (selected, step) => {
            dialog.close();
            replace(selected);
            if (step !== undefined) seek(step);
          },
          expandAvoidance
            ? (candidate, check) => {
                dialog.close();
                expandAvoidance(failed, candidate, check);
              }
            : undefined,
          at === avoidAt ? future : undefined,
          at === avoidAt ? validation : undefined,
        );
        dialog.addEventListener("close", view.dispose, { once: true });
        wide("Avoid this failure", () => {
          dialog.removeEventListener("close", view.dispose);
          view.dispose();
          restore("find-avoidance");
        });
        body.append(view.panel);
      };
      tools.append(avoid);
    }
    if (cases.length > 1) {
      const compare = el("button", "Compare failures");
      compare.prepend(icon(Columns2));
      compare.id = "compare-failures";
      compare.onclick = () => {
        const view = compareFailures(
          space,
          cases,
          data,
          (selected) => {
            dialog.close();
            replace(selected);
          },
          (selected, inputs) => graph(selected, inputs, showComparison),
          (paths) => {
            wide("Dependency overlay", showComparison, "Back to comparison");
            body.append(
              overlayGraph(space, paths, data!, (selected, index) => {
                dialog.close();
                replace(selected);
                seek(index);
              }),
            );
          },
        );
        function showComparison() {
          wide("Compare failures", () => restore("compare-failures"));
          body.append(view);
        }
        showComparison();
      };
      tools.append(compare);
    }
    if (data?.assignments && observed.length) {
      const button = el("button", "Dependency graph");
      button.id = "dependency-graph";
      button.prepend(icon(Network));
      button.onclick = () => {
        const selected = cases[0].route;
        graph(selected, [
          ...failureEvidence(space, selected, data).values.keys(),
        ]);
      };
      tools.append(button);
    }
    if (tools.childElementCount) path.after(tools);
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
    function traceInputs(evidence: Provenance) {
      const back = el("button", "Back to violation", "failure-link");
      back.prepend(icon(ArrowLeft));
      back.onclick = () => {
        render(at);
        document.getElementById("trace-inputs")?.focus();
      };
      const head = el("h3", "Value history", "history-title");
      head.append(back);
      const roots = el("div", "", "history-inputs");
      const list = el("ol", "", "history");
      const caption = el(
        "small",
        "Failed at step " + at + " · Select an input to trace its source.",
      );
      body.replaceChildren(head, caption);
      if (observed.length > 1) body.append(roots);
      body.append(list);
      dialog.scrollTop = 0;
      back.focus({ preventScroll: true });

      const snapshots = new Map([[id, after]]);
      function valuesAt(step: number) {
        const state = ids[step];
        if (!snapshots.has(state))
          snapshots.set(state, fields(space.nodes[state].state));
        return snapshots.get(state)!;
      }
      function options(container: HTMLElement, keys: string[], step: number) {
        const values = valuesAt(step);
        for (const key of keys) {
          const button = el("button");
          button.append(el("code", key), el("b", show(values.get(key))));
          button.ariaPressed = "false";
          button.onclick = () => {
            const current = container.closest("li");
            if (current) {
              while (current.nextElementSibling)
                current.nextElementSibling.remove();
            } else list.replaceChildren();
            followInput(button, key, step);
            (
              current?.nextElementSibling ?? list.firstElementChild
            )?.scrollIntoView({ block: "nearest" });
          };
          container.append(button);
        }
      }
      function condition(
        test: Guard,
        step: number,
        kind?: "guard" | "decision",
      ) {
        const row = el("div", "", "history-condition");
        const simple =
          test.fields?.length === 1 && test.fields[0] === test.expression;
        row.dataset.status = test.status;
        if (kind) {
          row.classList.add("history-" + kind);
          const choice = {
            passed: "Then branch",
            failed: "Else branch",
            unknown: "Condition",
            unevaluated: "Condition",
          };
          const guard = test.status === "passed" ? "Guard passed" : "Guard";
          row.append(
            el("strong", kind === "guard" ? guard : choice[test.status]),
          );
        }
        if (test.operator) {
          row.append(
            el("b", { all: "AND", any: "OR", not: "NOT" }[test.operator]),
          );
        } else if (test.expression && !simple) {
          row.append(el("code", test.expression));
        }
        if (!simple && !(kind === "guard" && test.status === "passed"))
          row.append(el("small", truth[test.status], test.status));
        if (test.fields?.length) options(row, test.fields, step);
        for (const child of test.children ?? [])
          row.append(condition(child, step));
        return row;
      }
      function followInput(selected: HTMLElement, key: string, step: number) {
        const previewSteps = 8;
        for (let i = 0; i < previewSteps; i++) {
          const group = selected.closest("li") ?? roots;
          for (const option of group.querySelectorAll("button[aria-pressed]"))
            option.ariaPressed = String(option === selected);
          const origin = valueOrigin(evidence, route, key, step);
          const { assignment } = origin;
          step = origin.step;
          const entry = el("li");
          list.append(entry);
          const line = el("div", "", "history-line");
          const jump = el(
            "button",
            step
              ? "Step " +
                  step +
                  " · " +
                  space.edges[route.edges[step - 1]].label
              : "Initial state",
            "failure-link",
          );
          const destination = step;
          jump.append(icon(ArrowUpRight));
          jump.onclick = () => {
            dialog.close();
            seek(destination);
          };
          line.append(
            el("code", key + " = " + show(valuesAt(step).get(key))),
            jump,
          );
          entry.append(line);
          if (!step) break;
          step--;
          if (assignment) {
            entry.append(
              el("code", assignment.expression, "history-expression"),
            );
            for (const test of assignment.decisions ?? [])
              entry.append(condition(test, step, "decision"));
          } else {
            entry.append(
              el("small", "No unambiguous assignment for this step."),
            );
          }
          if (origin.branch !== undefined) {
            const guard = evidence.byState[ids[step]][origin.branch];
            if (!guard.unguarded) entry.append(condition(guard, step, "guard"));
          }
          if (!assignment) break;
          if (assignment.inputs === null) {
            entry.append(el("small", "Value inputs unknown"));
            break;
          }
          if (!assignment.inputs.length) {
            if (!entry.querySelector("button[aria-pressed]"))
              entry.append(el("small", "No state inputs"));
            break;
          }
          const inputs = el("div", "", "history-inputs");
          inputs.append(el("small", "Reads at step " + step));
          options(inputs, assignment.inputs, step);
          entry.append(inputs);
          if (i === previewSteps - 1) {
            entry.append(el("small", "Choose an input to continue."));
            break;
          }
          selected = inputs.querySelector("button")!;
          key = assignment.inputs[0];
        }
      }
      options(roots, observed, at);
      const first = Math.max(0, observed.findIndex(changed));
      followInput(roots.querySelectorAll("button")[first], observed[first], at);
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
      const heading = el("h3", "Inputs and last changes");
      if (at && data?.assignments) {
        const trace = el("button", "Trace inputs", "failure-link");
        trace.id = "trace-inputs";
        trace.prepend(icon(GitBranch));
        trace.onclick = () => traceInputs(data);
        heading.append(trace);
      }
      body.append(heading, rows);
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
  const selected =
    avoidAt !== undefined && incidents.includes(avoidAt)
      ? avoidAt
      : incidents.at(-1)!;
  picker.value = String(selected);
  render(selected);
  dialog.showModal();
  if (avoidAt !== undefined)
    body.querySelector<HTMLButtonElement>("#find-avoidance")?.click();
}
