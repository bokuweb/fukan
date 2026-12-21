import { fields, show, record } from "./trace";
import type { Space } from "./space";
import type { SearchResult, Strategy, FieldGoal, Condition } from "./strategy";
import "./target.css";

const dialog = document.querySelector<HTMLDialogElement>("#target-dialog")!;
const form = dialog.querySelector("form")!;
const budget = form.querySelector<HTMLInputElement>("#target-budget")!;
const mode = form.querySelector<HTMLSelectElement>("#target-mode")!;
const add = document.getElementById("target-add")!;
const rows = document.getElementById("target-rows")!;
const template = document.querySelector<HTMLTemplateElement>(
  "#condition-template",
)!;
const result = document.getElementById("search-result")!;
const match = document.getElementById("result-state")!;
const more = document.getElementById("resume-search")!;
const target = document.getElementById("target")!;
const details =
  document.querySelector<HTMLDetailsElement>("#condition-results")!;

document.getElementById("close-target")!.onclick = () => dialog.close();
document.getElementById("edit-search")!.onclick = () => target.click();
document.getElementById("clear-search")!.onclick = () => resetTarget(true);

export function resetTarget(keepInputs = false) {
  result.hidden = true;
  more.onclick = match.onclick = add.onclick = null;
  form.onsubmit = null;
  if (keepInputs) return;
  form.reset();
  rows.replaceChildren();
}

function inputs(row: Element) {
  return {
    field: row.querySelector<HTMLSelectElement>(".target-field")!,
    op: row.querySelector<HTMLSelectElement>(".target-op")!,
    value: row.querySelector<HTMLInputElement>(".target-value")!,
  };
}
function readRow(row: Element): Condition {
  const { field, op, value } = inputs(row);
  return value.disabled
    ? { kind: "violation" }
    : {
        kind: "field",
        field: field.value,
        op: op.value as FieldGoal["op"],
        value: value.value.trim(),
      };
}

function renumber() {
  mode.parentElement!.hidden = rows.childElementCount === 1;
  for (const [i, row] of [...rows.children].entries()) {
    row.setAttribute("aria-label", "Condition " + (i + 1));
    for (const [name, control] of Object.entries(inputs(row)))
      control.id = "target-" + name + (i ? "-" + (i + 1) : "");
    const remove = row.querySelector<HTMLButtonElement>("button")!;
    remove.hidden = rows.childElementCount === 1;
    remove.ariaLabel = "Remove condition " + (i + 1);
  }
}

export function openTarget(
  space: Space,
  id: number,
  watched: string | undefined,
  run: (s: Strategy) => void,
  seed?: string | Strategy["goal"],
) {
  const current = fields(space.nodes[id].state);
  const options = new Map(current);
  for (const { state } of space.nodes)
    for (const [key, sample] of fields(state))
      if (!options.has(key)) options.set(key, sample);
  const keys = [...options.keys()];
  document.getElementById("target-scope")!.textContent =
    "Check all " +
    space.nodes.length +
    " known states, then expand until the first match.";

  function append(condition?: Condition) {
    const row = template.content.firstElementChild!.cloneNode(
      true,
    ) as HTMLElement;
    const { field, op, value } = inputs(row);
    const example = row.querySelector("small")!;
    field.replaceChildren(...keys.map((k) => new Option(k, k)));
    if (space.check)
      field.append(new Option("Violation · " + space.check.name, "@violation"));
    if (condition?.kind === "violation") field.value = "@violation";
    else {
      if (condition) field.value = condition.field;
      else if (!rows.childElementCount && watched) field.value = watched;
      else if (rows.childElementCount) {
        const used = new Set(
          [...rows.children].map((r) => inputs(r).field.value),
        );
        field.value = keys.find((k) => !used.has(k)) ?? keys[0];
      }
      op.value = condition?.op ?? "=";
      value.value =
        condition?.value ??
        (typeof seed === "string" && !rows.childElementCount ? seed : "");
    }
    if (field.selectedIndex < 0) field.selectedIndex = 0;
    function update() {
      const violation = field.value === "@violation";
      op.parentElement!.hidden = value.parentElement!.hidden = violation;
      value.disabled = op.disabled = violation;
      const sample = options.get(field.value);
      const numeric =
        typeof sample === "number" ||
        (record(sample) && typeof sample["#bigint"] === "string");
      for (const item of op.options)
        item.disabled = item.index >= 2 && !numeric;
      if (!numeric && op.selectedIndex >= 2) op.selectedIndex = 0;
      const boolean = typeof sample === "boolean";
      value.pattern = numeric ? "-?[0-9]+" : boolean ? "true|false" : ".*";
      value.placeholder = numeric
        ? "Integer"
        : boolean
          ? "true or false"
          : "Exact value";
      value.title = value.placeholder;
      value.setCustomValidity("");
      example.textContent = violation
        ? "Matches states where the check fails"
        : (current.has(field.value) ? "At S" + id : "Example") +
          " · " +
          field.value +
          " = " +
          show(sample);
      example.title = example.textContent;
    }
    field.onchange = () => {
      value.value = "";
      update();
    };
    value.oninput = () =>
      value.setCustomValidity(
        value.value && !value.value.trim() ? "Enter a value." : "",
      );
    update();
    row.querySelector("button")!.onclick = () => {
      row.remove();
      renumber();
      add.focus();
    };
    rows.append(row);
    return field;
  }
  let conditions = [...rows.children].map(readRow);
  if (typeof seed === "object") {
    conditions = "conditions" in seed ? seed.conditions : [seed];
    if ("conditions" in seed) mode.value = seed.kind;
  }
  rows.replaceChildren();
  if (conditions.length) conditions.forEach(append);
  else append();
  renumber();
  add.onclick = () => {
    const field = append();
    renumber();
    field.focus();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const conditions = [...rows.children].map(readRow);
    dialog.close();
    run({
      order:
        form.querySelector<HTMLInputElement>("input:checked")!.value ===
        "breadth"
          ? "breadth"
          : "depth",
      budget: budget.valueAsNumber,
      goal:
        conditions.length === 1
          ? conditions[0]
          : { kind: mode.value === "any" ? "any" : "all", conditions },
    });
  };
  dialog.showModal();
  const { value } = inputs(rows.firstElementChild!);
  (value.disabled ? budget : value).select();
}

function describe(goal: Condition) {
  return goal.kind === "violation"
    ? "Invariant violation"
    : goal.field + " " + goal.op + " " + goal.value;
}

export function showResult(
  strategy: Strategy,
  search: SearchResult,
  jump: (id: number) => void,
  run: (strategy: Strategy) => void,
) {
  const { goal } = strategy;
  const { match: id, reason, batches } = search;
  result.hidden = false;
  details.hidden = !("conditions" in goal);
  details.open = false;
  if ("conditions" in goal) {
    const matched = search.satisfied?.filter(Boolean).length;
    details.querySelector("summary")!.textContent =
      matched === undefined
        ? "Conditions"
        : matched + " of " + goal.conditions.length + " met";
    details.querySelector("ul")!.replaceChildren(
      ...goal.conditions.map((item, i) => {
        const li = document.createElement("li");
        li.textContent =
          (search.satisfied ? (search.satisfied[i] ? "✓ " : "× ") : "") +
          describe(item);
        return li;
      }),
    );
  }
  const condition =
    "conditions" in goal
      ? (goal.kind === "all" ? "All" : "Any") + " of " + goal.conditions.length
      : describe(goal);
  match.textContent = (id === undefined ? "" : "S" + id + " · ") + condition;
  match.title = match.textContent;
  match.toggleAttribute("disabled", id === undefined);
  match.onclick = () => {
    if (id !== undefined) jump(id);
  };
  const summary = {
    match: batches.length ? "Matched" : "Already known",
    budget: "No match within budget",
    exhausted: "No match in reachable states",
    limited: "No match before cutoff",
  };
  result.querySelector("span")!.textContent =
    summary[reason] + " · " + batches.length + " expanded";
  more.hidden = reason !== "budget";
  more.onclick = () => run(strategy);
  if (id !== undefined) jump(id);
}
