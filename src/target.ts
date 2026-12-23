import { fields, show, record } from "./trace";
import type { Space } from "./space";
import {
  met,
  type Goal,
  type Outcome,
  type SearchResult,
  type Strategy,
  type FieldGoal,
  type Condition,
} from "./strategy";
import "./target.css";

const dialog = document.querySelector<HTMLDialogElement>("#target-dialog")!;
const form = dialog.querySelector("form")!;
const budget = form.querySelector<HTMLInputElement>("#target-budget")!;
const pauseFirst = form.querySelector<HTMLInputElement>("#pause-first")!;
const disk = form.querySelector<HTMLInputElement>("#use-disk")!;
const memoryMax = budget.max;
function updatePause() {
  pauseFirst.parentElement!.hidden =
    disk.checked || !(budget.valueAsNumber > 16);
}
budget.oninput = updatePause;
const rules = form.querySelector<HTMLElement>(".target-rules")!;
const groupTemplate =
  document.querySelector<HTMLTemplateElement>("#group-template")!;
const template = document.querySelector<HTMLTemplateElement>(
  "#condition-template",
)!;
const result = document.getElementById("search-result")!;
const match = document.getElementById("result-state")!;
const more = document.getElementById("resume-search")!;

const details =
  document.querySelector<HTMLDetailsElement>("#condition-results")!;

document.getElementById("close-target")!.onclick = () => dialog.close();

document.getElementById("clear-search")!.onclick = () => resetTarget(true);

export function resetTarget(keepInputs = false) {
  result.hidden = true;
  more.onclick = match.onclick = null;
  form.onsubmit = null;
  if (keepInputs) return;
  form.reset();
  rules.replaceChildren();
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

function readGoal(row: Element): Goal {
  if (!row.classList.contains("target-group")) return readRow(row);
  const mode = row.querySelector<HTMLSelectElement>(".target-mode")!;
  const rows = row.querySelector(".target-rows")!;
  return {
    kind: mode.value === "any" ? "any" : "all",
    conditions: [...rows.children].map(readGoal),
  };
}

function renumber() {
  for (const [i, group] of rules.querySelectorAll(".target-group").entries()) {
    const rows = group.querySelector(".target-rows")!;
    group.querySelector("label")!.hidden = rows.childElementCount === 1;
    group.setAttribute("aria-label", i ? "Group " + i : "Search conditions");
    const remove = group.querySelector<HTMLButtonElement>(".target-remove")!;
    remove.hidden = !i || group.parentElement!.childElementCount === 1;
    remove.ariaLabel = "Remove group " + i;
  }
  for (const [i, row] of rules
    .querySelectorAll(".target-condition")
    .entries()) {
    row.setAttribute("aria-label", "Condition " + (i + 1));
    for (const [name, control] of Object.entries(inputs(row)))
      control.id = "target-" + name + (i ? "-" + (i + 1) : "");
    const remove = row.querySelector<HTMLButtonElement>("button")!;
    remove.hidden = row.parentElement!.childElementCount === 1;
    remove.ariaLabel = "Remove condition " + (i + 1);
  }
}

export function openTarget(
  space: Space,
  id: number,
  watched: string | undefined,
  run: (s: Strategy, pause?: boolean, disk?: boolean) => void,
  seed?: string | Strategy["goal"],
) {
  const current = fields(space.nodes[id].state);
  const options = new Map(current);
  for (const { state } of space.nodes)
    for (const [key, sample] of fields(state))
      if (!options.has(key)) options.set(key, sample);
  const keys = [...options.keys()];
  const scope =
    "Check all " +
    space.nodes.length +
    " known states, then expand until the first match.";

  disk.checked = false;
  function storageMode() {
    budget.max = disk.checked ? "2147483647" : memoryMax;
    if (budget.valueAsNumber > Number(budget.max)) budget.value = budget.max;
    form.querySelector("fieldset")!.hidden = disk.checked;
    document.getElementById("target-scope")!.textContent = disk.checked
      ? "Use temporary browser storage. The current map stays unchanged."
      : scope;
    updatePause();
  }
  disk.onchange = storageMode;
  storageMode();
  function append(rows: Element, condition?: Condition) {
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
      else if (!rules.querySelector(".target-field") && watched)
        field.value = watched;
      else if (rules.querySelector(".target-field")) {
        const used = new Set(
          [...rules.querySelectorAll<HTMLSelectElement>(".target-field")].map(
            (field) => field.value,
          ),
        );
        field.value = keys.find((k) => !used.has(k)) ?? keys[0];
      }
      op.value = condition?.op ?? "=";
      value.value =
        condition?.value ??
        (typeof seed === "string" && !rules.querySelector(".target-field")
          ? seed
          : "");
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
    rows.append(row);
    return field;
  }

  function group(parent: Element, kind: "all" | "any", conditions: Goal[]) {
    const box = groupTemplate.content.firstElementChild!.cloneNode(
      true,
    ) as HTMLElement;
    parent.append(box);
    const rows = box.querySelector<HTMLElement>(".target-rows")!;
    const mode = box.querySelector<HTMLSelectElement>(".target-mode")!;
    const add = box.querySelector<HTMLButtonElement>(".target-add")!;
    const subgroup = box.querySelector<HTMLButtonElement>(".target-add-group")!;
    if (parent === rules) {
      mode.id = "target-mode";
      rows.id = "target-rows";
      add.id = "target-add";
      subgroup.id = "target-add-group";
    }
    mode.value = kind;
    for (const item of conditions) {
      if ("conditions" in item) group(rows, item.kind, item.conditions);
      else append(rows, item);
    }
    if (!conditions.length) append(rows);
    add.onclick = () => {
      const field = append(rows);
      renumber();
      field.focus();
    };
    subgroup.onclick = () => {
      const nested = group(rows, mode.value === "all" ? "any" : "all", []);
      append(nested);
      renumber();
      inputs(nested).field.focus();
    };
    return rows;
  }

  rules.onclick = (event) => {
    const button = (event.target as Element).closest(".target-remove");
    if (!button) return;
    const item = button.closest(".target-condition, .target-group")!;
    const parent = item.parentElement!.closest(".target-group")!;
    item.remove();
    renumber();
    parent.querySelector<HTMLButtonElement>(".target-add")!.focus();
  };
  const initial =
    typeof seed === "object"
      ? seed
      : rules.firstElementChild
        ? readGoal(rules.firstElementChild)
        : undefined;
  rules.replaceChildren();
  if (initial && "conditions" in initial)
    group(rules, initial.kind, initial.conditions);
  else group(rules, "all", initial ? [initial] : []);
  renumber();
  form.onsubmit = (e) => {
    e.preventDefault();
    const goal = readGoal(rules.firstElementChild!);
    dialog.close();
    run(
      {
        order:
          disk.checked ||
          form.querySelector<HTMLInputElement>("input[name=order]:checked")!
            .value === "breadth"
            ? "breadth"
            : "depth",
        budget: budget.valueAsNumber,
        goal:
          "conditions" in goal &&
          goal.conditions.length === 1 &&
          !("conditions" in goal.conditions[0])
            ? goal.conditions[0]
            : goal,
      },
      !disk.checked && pauseFirst.checked && budget.valueAsNumber > 16,
      disk.checked,
    );
  };
  updatePause();
  dialog.showModal();
  const { value } = inputs(rules);
  (value.disabled ? budget : value).select();
}

export function describe(goal: Goal): string {
  if ("conditions" in goal)
    return (
      (goal.kind === "all" ? "All" : "Any") + " of " + goal.conditions.length
    );
  return goal.kind === "violation"
    ? "Invariant violation"
    : goal.field + " " + goal.op + " " + goal.value;
}

function checklist(conditions: Goal[], outcomes?: Outcome[]): HTMLLIElement[] {
  return conditions.map((item, i) => {
    const li = document.createElement("li");
    const outcome = outcomes?.[i];
    li.textContent =
      (outcome === undefined ? "" : met(outcome) ? "✓ " : "× ") +
      describe(item);
    if ("conditions" in item) {
      const list = document.createElement("ul");
      list.append(
        ...checklist(
          item.conditions,
          typeof outcome === "object" ? outcome.children : undefined,
        ),
      );
      li.append(list);
    }
    return li;
  });
}

export function showResult(
  strategy: Strategy,
  search: SearchResult,
  jump: (id: number) => void,
  run: (strategy: Strategy) => void,
  previous: number,
  edit: (goal: Goal) => void,
) {
  const { goal } = strategy;
  document.getElementById("edit-search")!.onclick = () => {
    budget.value = String(strategy.budget);
    form.querySelector<HTMLInputElement>(
      `input[name=order][value="${strategy.order}"]`,
    )!.checked = true;
    edit(goal);
  };
  const { match: id, reason, batches } = search;
  result.hidden = false;
  details.hidden = !("conditions" in goal);
  details.open = false;
  if ("conditions" in goal) {
    const matched = search.satisfied?.filter(met).length;
    details.querySelector("summary")!.textContent =
      matched === undefined
        ? "Conditions"
        : matched + " of " + goal.conditions.length + " met";
    details
      .querySelector("ul")!
      .replaceChildren(...checklist(goal.conditions, search.satisfied));
  }
  const condition = describe(goal);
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
    summary[reason] + " · " + (previous + batches.length) + " expanded";
  more.hidden = reason !== "budget";
  more.onclick = () => run(strategy);
  if (id !== undefined) jump(id);
}
