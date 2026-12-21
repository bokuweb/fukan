import { fields, show, record } from "./trace";
import type { Space } from "./space";
import type { SearchResult, Strategy, FieldGoal } from "./strategy";
import "./target.css";

const dialog = document.querySelector<HTMLDialogElement>("#target-dialog")!;
const form = dialog.querySelector("form")!;
const field = form.querySelector<HTMLSelectElement>("#target-field")!;
const op = form.querySelector<HTMLSelectElement>("#target-op")!;
const value = form.querySelector<HTMLInputElement>("#target-value")!;
const budget = form.querySelector<HTMLInputElement>("#target-budget")!;
const result = document.getElementById("search-result")!;
const match = document.getElementById("result-state")!;
const more = document.getElementById("resume-search")!;
const target = document.getElementById("target")!;
const example = document.getElementById("target-example")!;

document.getElementById("close-target")!.onclick = () => dialog.close();
document.getElementById("edit-search")!.onclick = () => target.click();
document.getElementById("clear-search")!.onclick = () => resetTarget(true);

export function resetTarget(keepInputs = false) {
  result.hidden = true;
  more.onclick = match.onclick = null;
  form.onsubmit = field.onchange = null;
  if (keepInputs) return;
  form.reset();
  field.replaceChildren();
}

export function openTarget(
  space: Space,
  id: number,
  watched: string | undefined,
  run: (s: Strategy) => void,
  seed?: string,
) {
  const current = fields(space.nodes[id].state);
  const options = new Map(current);
  for (const { state } of space.nodes)
    for (const [key, sample] of fields(state))
      if (!options.has(key)) options.set(key, sample);
  const previous = field.value;
  const keys = [...options.keys()];
  field.replaceChildren(...keys.map((k) => new Option(k, k)));
  if (space.check)
    field.append(new Option("Violation · " + space.check.name, "@violation"));
  const initial = previous || watched;
  if (initial) field.value = initial;
  if (field.selectedIndex < 0) field.selectedIndex = 0;
  document.getElementById("target-scope")!.textContent =
    "Check all " +
    space.nodes.length +
    " known states, then expand until the first match.";
  if (seed) value.value = seed;
  function update() {
    const violation = field.value === "@violation";
    op.parentElement!.hidden = value.parentElement!.hidden = violation;
    value.disabled = op.disabled = violation;
    const sample = options.get(field.value);
    const numeric =
      typeof sample === "number" ||
      (record(sample) && typeof sample["#bigint"] === "string");
    for (const item of op.options) item.disabled = item.index >= 2 && !numeric;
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
      ? "Stop at the first state that fails " + space.check?.name + "."
      : (current.has(field.value) ? "At S" + id : "Example") +
        " · " +
        field.value +
        " = " +
        show(sample);
  }
  field.onchange = () => {
    value.value = "";
    update();
  };
  value.oninput = op.onchange = () => value.setCustomValidity("");
  update();
  form.onsubmit = (e) => {
    e.preventDefault();
    const text = value.value.trim();
    if (!value.disabled && !text) {
      value.setCustomValidity("Enter a value.");
      value.reportValidity();
      return;
    }
    const goal: Strategy["goal"] = value.disabled
      ? { kind: "violation" }
      : {
          kind: "field",
          field: field.value,
          op: op.value as FieldGoal["op"],
          value: text,
        };
    dialog.close();
    run({
      order:
        form.querySelector<HTMLInputElement>("input:checked")!.value ===
        "breadth"
          ? "breadth"
          : "depth",
      budget: budget.valueAsNumber,
      goal,
    });
  };
  dialog.showModal();
  (value.disabled ? budget : value).select();
}

export function showResult(
  strategy: Strategy,
  search: SearchResult,
  jump: (id: number) => void,
  run: (strategy: Strategy) => void,
) {
  const { goal } = strategy;
  const condition =
    goal.kind === "violation"
      ? "Invariant violation"
      : goal.field + " " + goal.op + " " + goal.value;
  const { match: id, reason, batches } = search;
  result.hidden = false;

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
