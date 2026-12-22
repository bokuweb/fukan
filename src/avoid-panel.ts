import {
  ArrowRight,
  Check,
  GitFork,
  Search,
  Repeat,
  ShieldCheck,
  ShieldAlert,
  CircleDashed,
  createElement,
} from "lucide";
import { findAvoidance } from "./avoidance";
import { futureSafety } from "./future";
import {
  type Group,
  type Term,
  maxConditionTerms,
  betterCondition,
  maxConditionFields,
  maxConditionValues,
  type passingCondition,
  termMatches,
  termsOf,
} from "./passing-condition";
import type { Guard, Provenance } from "./provenance";
import type { Route } from "./routes";
import type { Space } from "./space";
import { fields, show } from "./trace";
import {
  canValidate,
  counterexampleRoutes,
  validateCondition,
  type Validation,
  type ValidationEntry,
} from "./validation";
import "./avoid-panel.css";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
function icon(shape: typeof Check) {
  return createElement(shape, { width: 15, height: 15, "aria-hidden": "true" });
}
function leaves(test?: Guard): Guard[] {
  if (!test) return [];
  return test.children?.flatMap(leaves) ?? [test];
}
function expressionView(
  group: Group,
  inputs?: Map<string, unknown>,
  nested = false,
  previous?: Term[],
) {
  const row = el("div", "", nested ? "avoid-group" : "avoid-expression");
  row.role = "group";
  row.ariaLabel = group.join ? "Any of" : "All of";
  if (nested) row.append(el("span", "(", "group-boundary"));
  const parts =
    previous && group.terms.every((t) => "field" in t)
      ? group.terms.toSorted((a, b) => position(a) - position(b))
      : group.terms;
  function position(term: Term | Group) {
    if (!previous || "terms" in term) return Infinity;
    const i = previous.findIndex(
      (t) =>
        t.field === term.field && t.value === term.value && t.op === term.op,
    );
    return i < 0 ? Infinity : i;
  }
  parts.forEach((term, index) => {
    if (index) row.append(el("small", group.join ?? "AND"));
    if ("terms" in term) {
      row.append(expressionView(term, inputs, true, previous));
      return;
    }
    const { field, op, value } = term;
    const label = el(
      "code",
      field + " " + (op === ">=" ? "≥" : op === "<=" ? "≤" : "=") + " " + value,
    );
    if (
      inputs &&
      (group.join || nested || group.terms.some((t) => "terms" in t))
    ) {
      const matches = termMatches(term, inputs.get(field));
      label.dataset.matches = String(matches);
      label.ariaLabel =
        label.textContent + (matches ? ", matched" : ", not matched");
      if (matches) label.prepend(icon(Check));
    }
    if (previous && position(term) === Infinity) {
      label.classList.add("added-check");
      label.prepend(el("span", "New"));
    }
    row.append(label);
  });
  if (nested) row.append(el("span", ")", "group-boundary"));
  return row;
}

function forkStep(failed: Route, route: Route) {
  let step = 0;
  while (step < failed.edges.length && failed.edges[step] === route.edges[step])
    step++;
  return step;
}

export function avoidancePanel(
  space: Space,
  failed: Route,
  data: Provenance | undefined,
  apply: (route: Route, step?: number) => void,
  expand?: (candidate?: Route, validation?: Validation) => void,
  selected?: Route,
  validation?: Validation,
) {
  const result = findAvoidance(space, failed, data, selected);
  const panel = el("div", "", "avoid-panel");
  const target = space.edges[failed.edges.at(-1)!];
  const same = result.matches.length > 0;
  const routes = same ? result.matches : result.alternatives;
  const selectedIndex = selected
    ? routes.findIndex(
        (r) =>
          r.edges.length === selected.edges.length &&
          r.edges.every((edge, i) => edge === selected.edges[i]),
      )
    : -1;
  const validateMore = expand && canValidate(space) ? expand : undefined;
  const futures = routes.map((route) =>
    futureSafety(space, space.edges[route.edges.at(-1)!].to),
  );
  const title = el("div", "", "avoid-summary");
  const label = el(
    "strong",
    same
      ? "Keep " + target.label
      : "No confirmed passing path for " + target.label,
  );
  label.prepend(icon(same ? Check : GitFork));
  if (same) label.className = "passed";
  title.append(label);
  const buttons: HTMLButtonElement[] = [];
  if (routes.length > 1) {
    title.append(
      el("small", same ? "Ranked by future safety" : "Alternative branches"),
    );
    const list = el("div", "", "avoid-ranks");
    list.role = "group";
    list.ariaLabel = same ? "Ranked paths" : "Alternative branches";
    const branchNames = routes.map(
      (route) => space.edges[route.edges[forkStep(failed, route)]].label,
    );
    routes.forEach((route, i) => {
      const edge = space.edges[route.edges.at(-1)!];
      const branch = branchNames[i];
      const repeated =
        branchNames.indexOf(branch) !== branchNames.lastIndexOf(branch);
      const { witness, limited } = futures[i];
      const button = el("button");
      button.dataset.status = witness ? "risk" : limited ? "partial" : "clear";
      const name = el(
        "strong",
        repeated ? branch + " · S" + edge.from + "→S" + edge.to : branch,
      );
      button.title = branch + " · S" + edge.from + " → S" + edge.to;
      const rank = el("span", i === 3 ? "…" : String(i + 1), "rank-index");
      if (i === 3)
        rank.title = "Previously selected path outside the top three";
      const status = el(
        "span",
        witness
          ? "Violation in " +
              witness.length +
              (witness.length === 1 ? " step" : " steps")
          : limited
            ? "Incomplete"
            : "No violation",
        "rank-status",
      );
      status.prepend(
        icon(witness ? ShieldAlert : limited ? CircleDashed : ShieldCheck),
      );
      button.append(rank, name);
      if (!repeated) button.append(el("small", "S" + edge.to));
      button.append(status);
      button.onclick = () => preview(i);
      buttons.push(button);
      list.append(button);
    });
    title.append(list);
  }
  const detail = el("div", "", "avoid-preview");
  detail.ariaLive = "polite";
  panel.append(title);
  const summary = validation?.automation;
  let timelineCard: HTMLElement | undefined;
  if (summary && summary !== "run") {
    const { reason, steps } = summary;
    const result = el("div", "", "auto-validation");
    result.role = "status";
    const heading = el(
      "strong",
      {
        paused: "Validation paused",
        exhausted: "No further counterexample found",
        limited: "Exploration limit reached",
        unresolved: "No separating rule found",
        untested: "Counterexample in the final round",
        "no-matches": "No new match for the rule",
      }[reason],
    );
    heading.prepend(
      icon(
        reason === "exhausted"
          ? ShieldCheck
          : steps.at(-1)!.violations
            ? ShieldAlert
            : CircleDashed,
      ),
    );
    const review = el("button", "Review rounds");
    review.onclick = () => {
      panel.closest("dialog")?.close();
      document.getElementById("validation-history")?.click();
    };
    const line = el("div");
    line.append(heading, review);
    const timeline = el("ol");
    for (const step of steps) {
      const item = el(
        "li",
        `R${step.round} · ${step.terms} checks · ${step.violations} ${step.violations === 1 ? "counterexample" : "counterexamples"}`,
      );
      if (step.violations) item.className = "refuted";
      timeline.append(item);
    }
    result.append(
      line,
      el(
        "small",
        steps.at(-1)!.expanded +
          " states expanded · " +
          (reason === "exhausted"
            ? "All available passing states explored. Evidence only, not a proof."
            : reason === "unresolved"
              ? "Try Search wider or inspect the conflicting inputs."
              : "Insufficient evidence to confirm the rule."),
      ),
      timeline,
    );
    timelineCard = result;
    panel.append(result);
  }
  if (!same) {
    panel.append(
      el(
        "p",
        routes.length
          ? "These branches pass the next check. Continuing the original action is unverified."
          : "No passing fork was found on this part of the recorded path.",
      ),
    );
  }
  if (!data)
    panel.append(
      el(
        "p",
        "Matching by action label only. Re-run with source to check branch identity.",
      ),
    );
  panel.append(detail);
  if (!same && (result.frontier.length || result.limited)) {
    const limit = el("div", "", "avoid-limit");
    limit.append(
      el(
        "small",
        result.frontier.length
          ? "Partial search · " +
              result.frontier.length +
              " reachable states can expand."
          : "Exploration limits leave some possibilities unchecked.",
      ),
    );
    if (expand && result.frontier.length) {
      const more = el("button", "Search deeper");
      more.prepend(icon(Search));
      more.title = "Expand up to 32 passing states";
      more.onclick = () => expand();
      limit.append(more);
    }
    panel.append(limit);
  }
  const cache = new Map<
    Route,
    { condition: ReturnType<typeof passingCondition>; wide: boolean }
  >();
  let worker: Worker | undefined;
  function dispose() {
    worker?.terminate();
    worker = undefined;
  }

  function validationCard(
    route: Route,
    original: Validation | ValidationEntry,
    {
      matched,
      missed,
      rejected,
      violations,
      witness,
    }: ReturnType<typeof validateCondition>,
  ) {
    const card = el("div", "", "condition-validation");
    card.role = "region";
    card.ariaLabel = "Validation of the original condition";
    const info = el("div");
    const verdict = el(
      "strong",
      violations
        ? "Original condition refuted"
        : matched
          ? "No counterexample found"
          : "No new matches",
    );
    verdict.role = "status";
    verdict.prepend(
      icon(violations ? ShieldAlert : matched ? Search : CircleDashed),
    );
    if (violations) card.dataset.status = "risk";
    info.append(
      verdict,
      el(
        "small",
        (summary ? "Last rule tested before " : "Original condition before ") +
          target.label,
      ),
      expressionView(original.condition),
      el(
        "small",
        violations
          ? violations === 1
            ? "A newly explored failure satisfied the original condition."
            : "The original condition admitted " +
              violations +
              " failures. Select one to see what changed."
          : matched
            ? "Only new transitions were tested. Other transitions may still fail."
            : "No new transition for this action satisfied the condition.",
      ),
    );
    const counts = el("div", "", "validation-counts");
    counts.append(
      el("span", "Passes · " + matched + " matched · " + missed + " excluded"),
      el(
        "span",
        "Failures · " + violations + " matched · " + rejected + " excluded",
      ),
    );
    info.append(counts);
    card.append(info);
    const tools = el("div", "", "inference-tools");
    if (witness) {
      const evidence = el("div", "", "witness-evidence");
      evidence.ariaLive = "polite";
      const open = el("button", "Open counterexample");
      function showWitness(witness: Route) {
        evidence.replaceChildren();
        const labels = witness.edges.map((id) => space.edges[id].label);
        const path =
          labels.length > 5 ? [labels[0], "…", ...labels.slice(-3)] : labels;
        evidence.append(el("code", path.join(" → "), "validation-path"));
        const before = (r: Route) =>
          fields(space.nodes[space.edges[r.edges.at(-1)!].from].state);
        const a = before(route),
          b = before(witness);
        const changes = [...new Set([...a.keys(), ...b.keys()])].filter(
          (key) => show(a.get(key)) !== show(b.get(key)),
        );
        if (changes.length) {
          const diff = el("details");
          diff.open = changes.length <= 3;
          diff.append(
            el(
              "summary",
              "Inputs · passing path → counterexample (" + changes.length + ")",
            ),
          );
          for (const key of changes)
            diff.append(
              el(
                "code",
                key + "  " + show(a.get(key)) + " → " + show(b.get(key)),
              ),
            );
          evidence.append(diff);
        }

        open.onclick = () => apply(witness);
      }
      if (violations > 1 && "eligible" in original) {
        const paths = counterexampleRoutes(space, original);
        const picker = el("select");
        picker.ariaLabel = "Counterexample";
        paths.forEach((path, i) => {
          const edge = space.edges[path.edges.at(-1)!];
          const prior = path.edges.at(-2);
          const action =
            prior === undefined ? "" : space.edges[prior].label + " · ";
          picker.add(
            new Option(
              `${i + 1} of ${paths.length} · ${action}S${edge.from} → S${edge.to}`,
              String(i),
            ),
          );
        });
        picker.onchange = () => showWitness(paths[Number(picker.value)]);
        const label = el("label", "Counterexample", "witness-select");
        label.append(picker);
        info.append(label);
      }
      showWitness(witness);
      info.append(evidence);
      tools.append(open);
    }
    if (validateMore) {
      const more = el("button", "Continue validation");
      more.onclick = () =>
        validateMore(route, {
          condition: original.condition,
          edgeStart: original.edgeStart,
        });
      tools.append(more);
    }
    if (tools.childElementCount) card.append(tools);
    return card;
  }

  function inferenceCard(route: Route, original?: Validation, refuted = false) {
    const feedback = refuted ? original?.condition : undefined;
    const card = el("div", "", "avoid-condition");
    const info = el("div");
    const heading = el(
      "strong",
      (feedback
        ? "Counterexample-guided search before "
        : original
          ? "Expanded map · Suggestion before "
          : "Suggested condition before ") + target.label,
    );
    const content = el("div", "", "inference-result");
    const status = el("small", "", "inference-status");
    status.role = "status";
    const inspect = el("button", "Inspect inputs");
    inspect.title = "Open this path one step before " + target.label;
    inspect.onclick = () => apply(route, route.edges.length - 1);
    const action = el("button");
    const tools = el("div", "", "inference-tools");
    const validate = el("button", "Validate beyond map");
    validate.prepend(icon(Search));
    validate.title = "Check this condition on newly explored transitions";
    validate.hidden = true;
    const automatic = el("button", "Auto validate", "auto-run");
    automatic.prepend(icon(Repeat));
    automatic.hidden = true;
    automatic.title =
      "Expand in rounds of 32 states and refine after counterexamples until the frontier or a limit is reached";
    tools.append(action, inspect, validate, automatic);
    info.append(heading, content, status);
    card.append(info, tools);

    function render() {
      const result = cache.get(route);
      const condition = result?.condition;
      content.replaceChildren();
      if (feedback && condition)
        heading.textContent = "Refined condition before " + target.label;
      if (condition && validateMore) {
        automatic.hidden = false;
        automatic.onclick = () =>
          validateMore(route, {
            condition,
            edgeStart: space.edges.length,
            automation: "run",
          });
      }
      if (condition && validateMore && (!original || feedback)) {
        validate.hidden = false;
        if (feedback) validate.textContent = "Validate refined rule";
        validate.onclick = () =>
          validateMore(route, { condition, edgeStart: space.edges.length });
      }
      if (condition) {
        const from = space.edges[route.edges.at(-1)!].from;
        const { passing, failing } = condition;
        content.append(
          expressionView(
            condition,
            fields(space.nodes[from].state),
            false,
            feedback && termsOf(feedback),
          ),
          el(
            "small",
            "Matched " +
              passing +
              (passing === 1 ? " pass" : " passes") +
              " and 0 of " +
              failing +
              (failing === 1 ? " failure" : " failures") +
              " in the explored map.",
          ),
        );
      } else if (result) {
        content.append(
          el(
            "small",
            "No distinguishing condition found with up to " +
              maxConditionTerms +
              " terms, " +
              maxConditionFields +
              " inputs. Group search samples " +
              maxConditionValues +
              " values per input. Single-field rules also use additional values and ranges.",
          ),
        );
      }
      if (result?.wide && document.activeElement === action) inspect.focus();
      action.hidden = !!result?.wide;
      action.title =
        result && !result.wide
          ? "Keep more candidate combinations for each group size"
          : "";
      action.textContent = result ? "Search wider" : "Retry";
      action.onclick = () => run(!!result);
      status.textContent = result?.wide ? "Wider search complete" : "";
    }

    function run(wide: boolean) {
      dispose();
      status.textContent = wide
        ? "Testing more combinations…"
        : "Comparing passing and failing inputs…";
      action.title = "";
      status.ariaBusy = "true";
      action.hidden = false;
      action.textContent = "Cancel";
      action.onclick = () => {
        dispose();
        render();
        status.ariaBusy = "false";
        status.textContent = "Search cancelled";
      };
      function error() {
        dispose();
        render();
        status.ariaBusy = "false";
        status.textContent = "Could not finish the search. Try again.";
      }
      try {
        const current = new Worker(
          new URL("./condition.worker.ts", import.meta.url),
          { type: "module" },
        );
        worker = current;
        current.onmessage = ({
          data: condition,
        }: MessageEvent<ReturnType<typeof passingCondition>>) => {
          if (worker !== current) return;
          dispose();
          const previous = cache.get(route)?.condition;
          const best =
            previous && (!condition || !betterCondition(condition, previous))
              ? previous
              : condition;
          cache.set(route, { condition: best, wide });
          status.ariaBusy = "false";
          render();
        };
        current.onerror = () => {
          if (worker === current) error();
        };
        const request: Parameters<typeof passingCondition> = [
          space,
          failed,
          route,
          data && { byEdge: data.byEdge },
          wide ? "wide" : "standard",
          feedback,
        ];
        current.postMessage(request);
      } catch {
        error();
      }
    }
    if (cache.has(route)) render();
    else run(false);
    return card;
  }
  function preview(index: number) {
    dispose();
    const route = routes[index];
    if (timelineCard)
      timelineCard.hidden = index !== Math.max(0, selectedIndex);
    buttons.forEach((button, i) => (button.ariaPressed = String(index === i)));
    const fork = forkStep(failed, route);
    const split = space.edges[failed.edges[fork]].from;
    const last = route.edges.at(-1)!;
    const passed = space.edges[last];
    const head = el("h3", "Branch at step " + fork + " · S" + split);
    detail.replaceChildren(head);
    function trail(path: Route, ok: boolean, expanded = false) {
      const line = el(
        "div",
        "",
        ok ? "avoid-trail success" : "avoid-trail failure",
      );
      line.append(el("strong", ok ? "Pass" : "Fail"), el("code", "S" + split));
      const steps = path.edges.slice(fork);
      let more: HTMLButtonElement | undefined;
      if (!expanded && steps.length > 6) {
        more = el("button", steps.length - 2 + " more steps");
        more.onclick = () => {
          line.replaceChildren(...trail(path, ok, true).childNodes);
        };
      }
      for (const [index, id] of steps.entries()) {
        if (more && index > 0 && index < steps.length - 1) {
          if (index === 1) line.append(more);
          continue;
        }
        const edge = space.edges[id];
        const step = el("span");
        step.append(
          icon(ArrowRight),
          el("code", edge.label),
          el("small", "S" + edge.to),
        );
        line.append(step);
      }
      return line;
    }
    detail.append(trail(failed, false), trail(route, true));
    if (same) {
      const original =
        index === Math.max(0, selectedIndex) ? validation : undefined;
      const report =
        original && validateCondition(space, failed, data, original);
      if (original && report)
        detail.append(validationCard(selected ?? route, original, report));
      if (!original?.automation || report?.violations || validateMore)
        detail.append(inferenceCard(route, original, !!report?.violations));
      const { visited, limited, witness, frontier } = futures[index];
      const future = el("div", "", "avoid-future");
      future.dataset.status = witness ? "risk" : limited ? "partial" : "clear";
      const info = el("div");
      const heading = el(
        "strong",
        witness
          ? "Violation in " +
              witness.length +
              (witness.length === 1 ? " step" : " steps")
          : limited
            ? "Future checks incomplete"
            : "No reachable violation found",
      );
      heading.prepend(
        icon(witness ? ShieldAlert : limited ? CircleDashed : ShieldCheck),
      );
      info.append(
        heading,
        el(
          "small",
          "From S" +
            passed.to +
            " · " +
            visited +
            (visited === 1 ? " state checked" : " states checked") +
            (limited
              ? " · " + limited + " incomplete"
              : " · All branches explored"),
        ),
      );
      future.append(info);
      if (witness) {
        const open = el("button", "Open later failure");
        open.onclick = () =>
          apply({ root: route.root, edges: route.edges.concat(witness) });
        const chain = el("div", "", "future-chain");
        chain.append(el("code", "S" + passed.to));
        for (const id of witness) {
          const edge = space.edges[id];
          const step = el("span");
          step.append(
            icon(ArrowRight),
            el("code", edge.label),
            el("small", "S" + edge.to),
          );
          chain.append(step);
        }
        const failure = space.edges[witness[witness.length - 1]];
        const prior = leaves(data?.byCheck?.[failure.from]);
        const inputs = new Set(
          leaves(data?.byCheck?.[failure.to])
            .filter(
              (test, i) =>
                test.status === "failed" &&
                prior[i]?.status === "passed" &&
                prior[i].start === test.start &&
                prior[i].expression === test.expression,
            )
            .flatMap((test) => test.fields ?? []),
        );
        const before = fields(space.nodes[failure.from].state);
        const after = fields(space.nodes[failure.to].state);
        for (const key of inputs) {
          const left = show(before.get(key)),
            right = show(after.get(key));
          if (left !== right)
            chain.append(
              el("code", key + " " + left + " → " + right, "future-change"),
            );
        }
        future.append(open, chain);
      } else if (limited) {
        if (frontier.length && expand) {
          const more = el("button", "Explore future");
          more.prepend(icon(Search));
          more.onclick = () => expand(route);
          future.append(more);
          info.append(
            el(
              "small",
              "Expand up to 32 states to look for a later violation.",
            ),
          );
        } else
          info.append(
            el(
              "small",
              expand
                ? "Exploration limits prevent further checks."
                : "Re-run with source to explore more states.",
            ),
          );
      }
      detail.append(future);
    }
    const original = leaves(data?.byCheck?.[target.to]);
    const passing = leaves(data?.byCheck?.[passed.to]);
    const changes = el("div", "", "avoid-tests");
    original.forEach((test, i) => {
      const next = passing[i];
      if (
        !test.expression ||
        !next ||
        test.expression !== next.expression ||
        test.start !== next.start ||
        test.status === next.status ||
        ![test.status, next.status].every(
          (s) => s === "passed" || s === "failed",
        )
      )
        return;
      const row = el("div");
      row.append(
        el("code", test.expression),
        el("span", test.status === "passed" ? "True" : "False"),
        icon(ArrowRight),
        el("strong", next.status === "passed" ? "True" : "False"),
      );
      changes.append(row);
    });
    if (changes.childElementCount)
      detail.append(el("h3", "Conditions that changed"), changes);
    const keys = new Set(
      original.concat(passing).flatMap((c) => c.fields ?? []),
    );
    const shown = new Map<string, string>();
    function differences(
      before: number,
      after: number,
      heading: string,
      filter?: Set<string>,
    ) {
      const a = fields(space.nodes[before].state);
      const b = fields(space.nodes[after].state);
      const rows = el("div", "", "avoid-deltas");
      for (const key of filter ?? new Set([...a.keys(), ...b.keys()])) {
        const left = show(a.get(key)),
          right = show(b.get(key));
        const pair = JSON.stringify([left, right]);
        if (left === right || shown.get(key) === pair) continue;
        shown.set(key, pair);
        const row = el("div");
        row.append(
          el("code", key),
          el("code", left),
          icon(ArrowRight),
          el("code", right),
        );
        rows.append(row);
      }
      if (rows.childElementCount) detail.append(el("h3", heading), rows);
    }
    if (same)
      differences(
        target.from,
        passed.from,
        "Before " + target.label + " · original → proposed",
      );
    differences(
      target.to,
      passed.to,
      same
        ? "After " + target.label + " · additional changes"
        : "After the fork · original → proposed",
      keys.size ? keys : undefined,
    );
    const footer = el("div", "", "avoid-footer");
    const take = el("button", "Use this path", "primary");
    take.prepend(icon(GitFork));
    take.onclick = () => apply(route);
    footer.append(
      el(
        "small",
        "Checked from S" +
          split +
          " through S" +
          passed.to +
          (same
            ? ". Undo restores the original path."
            : ". Later steps may still fail."),
      ),
      take,
    );
    detail.append(footer);
  }
  if (routes.length) preview(Math.max(0, selectedIndex));
  return { panel, dispose };
}
