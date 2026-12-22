import {
  ArrowRight,
  CircleDashed,
  GitCompareArrows,
  Search,
  ShieldAlert,
  X,
  createElement,
} from "lucide";
import type { Space } from "./space";
import type { Route } from "./routes";
import {
  maxValidations,
  validateCondition,
  type ValidationEntry,
} from "./validation";
import type { Group, Term } from "./passing-condition";
import { compareValidations } from "./validation-comparison";
import "./validation-history.css";

export function showValidationHistory(
  space: Space,
  entries: ValidationEntry[],
  review: (entry: ValidationEntry) => void,
  open: (route: Route) => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>("#validation-log")!;
  function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }
  const icon = (shape: typeof X) =>
    createElement(shape, { width: 16, height: 16, "aria-hidden": "true" });
  const heading = el("div");
  const title = el("h2", "Validation history");
  title.id = "validation-title";
  const close = el("button");
  close.ariaLabel = "Close validation history";
  close.append(icon(X));
  close.onclick = () => dialog.close();
  heading.append(title, close);
  dialog.replaceChildren(
    heading,
    el(
      "p",
      "Newest first. Each result covers the transitions checked through that round. Sessions keep the last " +
        maxValidations +
        " rounds.",
    ),
  );
  const rounds = entries.map((entry, index) => {
    const counts = validateCondition(space, entry.failed, undefined, entry);
    const target = space.edges[entry.failed.edges.at(-1)!];
    const action = target.label + " · S" + target.from + " → S" + target.to;
    const verdict = counts.witness
      ? "Refuted"
      : counts.matched
        ? "No counterexample"
        : "No matches";
    return { entry, number: index + 1, counts, action, verdict };
  });

  function expression(group: Group, changed: Set<Term>, label: string) {
    const result = el("code");
    group.terms.forEach((term, index) => {
      if (index) result.append(el("b", " " + (group.join ?? "AND") + " "));
      if ("terms" in term) {
        result.append("(", expression(term, changed, label), ")");
        return;
      }
      const op = term.op === ">=" ? "≥" : term.op === "<=" ? "≤" : "=";
      const text = term.field + " " + op + " " + term.value;
      if (changed.has(term)) {
        const mark = el("mark", text);
        mark.dataset.change = label;
        mark.prepend(el("small", label + " "));
        result.append(mark);
      } else result.append(el("span", text));
    });
    return result;
  }

  if (rounds.length > 1) {
    const toggle = el("button", "Compare latest two");
    toggle.prepend(icon(GitCompareArrows));
    const panel = el("div");
    panel.role = "region";
    panel.id = panel.className = "validation-comparison";
    panel.ariaLabel = "Round comparison";
    panel.hidden = true;
    toggle.setAttribute("aria-controls", panel.id);
    toggle.ariaExpanded = "false";
    toggle.onclick = () => {
      panel.hidden = !panel.hidden;
      toggle.ariaExpanded = String(!panel.hidden);
      toggle.replaceChildren(
        icon(GitCompareArrows),
        panel.hidden ? "Compare latest two" : "Hide comparison",
      );
      if (!panel.hidden) {
        from.value = String(rounds.length - 1);
        to.value = String(rounds.length);
        render();
      }
    };
    const controls = el("div");
    const output = el("div");
    output.ariaLive = "polite";
    function picker(name: string) {
      const label = el("label", name);
      const select = el("select");
      for (const { number, entry } of rounds.toReversed()) {
        select.add(
          new Option(
            "Round " + number + " · " + entry.edgeEnd + " transitions",
            String(number),
          ),
        );
      }
      select.onchange = render;
      label.append(select);
      controls.append(label);
      return select;
    }
    const from = picker("From round");
    const to = picker("To round");
    function render() {
      const first = rounds[Number(from.value) - 1];
      const second = rounds[Number(to.value) - 1];
      if (first === second) {
        output.replaceChildren(el("p", "Choose two different rounds."));
        return;
      }
      const { added, removed, sameRule, sameEvidence, shared } =
        compareValidations(first.entry, second.entry);
      const change = sameRule
        ? "Same condition"
        : added.size || removed.size
          ? added.size + " added · " + removed.size + " removed"
          : "Grouping or AND/OR changed";
      const evidence = sameEvidence
        ? shared
          ? "Same evidence"
          : "No comparable transitions"
        : "Different evidence · " +
          shared +
          (shared === 1 ? " shared transition" : " shared transitions");
      const cards = el("div");
      const simple =
        first.entry.condition.join === second.entry.condition.join &&
        [first, second].every(({ entry }) =>
          entry.condition.terms.every((t) => "field" in t),
        );
      const common = simple
        ? first.entry.condition.terms.filter(
            (t) => "field" in t && !removed.has(t),
          )
        : [];
      const compact = common.length > 0;
      const details = el("details");
      if (compact) {
        details.append(
          el(
            "summary",
            common.length +
              " shared " +
              (common.length === 1 ? "check" : "checks") +
              " · " +
              (first.entry.condition.join ?? "AND"),
          ),
          expression(
            { terms: common, join: first.entry.condition.join },
            new Set(),
            "",
          ),
        );
      }
      for (const round of [first, second]) {
        const { number, entry, counts, action, verdict } = round;
        const { matched, missed, violations, rejected } = counts;
        const card = el("article");
        const status = el("strong", verdict);
        status.dataset.status = counts.witness
          ? "risk"
          : matched
            ? "observed"
            : "empty";
        const changes = round === first ? removed : added;
        const label = round === first ? "Removed" : "Added";
        const rule = compact
          ? { terms: [...changes], join: entry.condition.join }
          : entry.condition;
        card.append(
          el(
            "small",
            "Round " + number + " · " + entry.eligible.length + " comparable",
          ),
          el("code", action),
          status,
          el(
            "span",
            "Passes · " + matched + " matched · " + missed + " excluded",
          ),
          el(
            "span",
            "Failures · " + violations + " matched · " + rejected + " excluded",
          ),
          rule.terms.length
            ? expression(rule, changes, label)
            : el("small", "Shared checks only"),
        );
        cards.append(card);
      }
      output.replaceChildren(el("strong", change), el("p", evidence), cards);
      if (compact) output.append(details);
    }
    panel.append(controls, output);
    dialog.append(toggle, panel);
  }
  const list = el("ol");
  for (const {
    entry,
    number,
    counts: result,
    action,
    verdict,
  } of rounds.toReversed()) {
    const { matched, missed, rejected, violations, witness } = result;
    const row = el("li");
    row.dataset.status = witness ? "risk" : matched ? "observed" : "empty";
    const status = el("strong", verdict);
    status.prepend(
      icon(witness ? ShieldAlert : matched ? Search : CircleDashed),
    );
    const summary = el("div");
    summary.append(el("code", action), status);
    const meta = el(
      "small",
      "Round " +
        number +
        " · Map at " +
        entry.edgeEnd +
        " transitions · " +
        entry.eligible.length +
        " comparable",
    );
    const actions = el("div");
    const inspect = el("button", "Review condition");
    inspect.append(icon(ArrowRight));
    inspect.onclick = () => {
      dialog.close();
      review(entry);
    };
    actions.append(inspect);
    if (witness) {
      const show = el("button", "Open counterexample");
      show.onclick = () => {
        dialog.close();
        open(witness);
      };
      actions.append(show);
    }
    const counts = [];
    const passes = matched + missed;
    const failures = rejected + violations;
    if (passes)
      counts.push(
        matched + " of " + passes + (passes === 1 ? " pass" : " passes"),
      );
    if (failures)
      counts.push(
        violations +
          " of " +
          failures +
          (failures === 1 ? " failure" : " failures"),
      );
    row.append(
      summary,
      meta,
      el(
        "p",
        counts.length
          ? "Matched " + counts.join(" and ") + "."
          : "No comparable transitions in this round.",
      ),
      actions,
    );
    list.append(row);
  }
  dialog.append(list);
  dialog.showModal();
  dialog.scrollTop = 0;
}
