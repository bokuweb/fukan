import "./lanes.css";
import { fields, show, type State } from "./trace";

const windowSize = 128;
const maxRows = 200;

function levels(values: string[]) {
  const numbers = values.map(Number);
  if (!numbers.every(Number.isFinite)) {
    if (!values.every((v) => v === "true" || v === "false")) return;
    return values.map((v) => (v === "true" ? 4 : 24));
  }
  const low = Math.min(...numbers),
    range = Math.max(...numbers) - low;
  if (
    !Number.isFinite(range) ||
    numbers.some((n) => Math.abs(n) > Number.MAX_SAFE_INTEGER)
  )
    return;
  return numbers.map((n) => (range ? 24 - ((n - low) / range) * 20 : 14));
}

function signal(y: number, previous: number) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 28");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", `M0 ${previous}V${y}H100`);
  svg.append(path);
  return svg;
}

export function drawLanes(states: State[], failedStep?: number) {
  const root = document.getElementById("lanes")!;
  let start = -1;
  let columns: HTMLButtonElement[][] = [];
  let active: HTMLButtonElement[] = [];

  function render(index: number) {
    start = Math.max(
      0,
      Math.min(index - windowSize / 2, states.length - windowSize),
    );
    const steps = states.slice(start, start + windowSize).map(fields);
    const names = new Set<string>();
    for (const step of steps) {
      for (const key of step.keys()) {
        names.add(key);
        if (names.size > maxRows) break;
      }
    }
    const table = document.createElement("table");
    table.setAttribute("aria-label", "Variable history");
    table.style.setProperty("--steps", String(steps.length));
    const head = table.createTHead().insertRow();
    const corner = document.createElement("th");
    corner.textContent = "Variable";
    head.append(corner);
    columns = steps.map((_, i) => {
      const cell = document.createElement("th");
      const button = document.createElement("button");
      button.dataset.i = String(start + i);
      button.textContent = "Step " + (start + i);
      if (start + i === failedStep) {
        button.className = "failed";
        button.title = "Divergence";
      }
      cell.append(button);
      head.append(cell);
      return [button];
    });
    const body = table.createTBody();
    for (const name of [...names].slice(0, maxRows)) {
      const row = body.insertRow();
      const label = document.createElement("th");
      label.scope = "row";
      label.title = name;
      const split = name.includes('"') ? -1 : name.lastIndexOf(".");
      if (split >= 0) {
        const prefix = document.createElement("small");
        prefix.textContent = name.slice(0, split + 1);
        label.append(prefix);
      }
      label.append(name.slice(split + 1));
      row.append(label);
      const values = steps.map((step) => show(step.get(name)));
      const heights = levels(values);
      if (heights && !Number.isNaN(Number(values[0])))
        row.className = "numeric";
      const categories = new Map<string, number>();
      values.forEach((value, i) => {
        const button = document.createElement("button");
        button.tabIndex = -1;
        button.dataset.i = String(start + i);
        const changed = i > 0 && value !== values[i - 1];
        button.classList.toggle("changed", changed);
        button.title =
          name + " · " + (changed ? values[i - 1] + " → " : "") + value;
        const text = document.createElement("span");
        text.textContent = value;
        if (heights) {
          const y = heights[i];
          button.append(signal(y, heights[i - 1] ?? y));
          button.style.setProperty("--level", y + "px");
        } else {
          if (!categories.has(value))
            categories.set(value, categories.size % 4);
          text.className = "category c" + categories.get(value);
        }
        button.append(text);
        row.insertCell().append(button);
        columns[i].push(button);
      });
    }
    root.replaceChildren(table);
    if (!names.size || names.size > maxRows) {
      const note = document.createElement("p");
      note.textContent = names.size
        ? `Showing the first ${maxRows} variables.`
        : "No variables in these steps.";
      root.append(note);
    }
  }

  return (index: number) => {
    const end = start + columns.length;
    if (
      start < 0 ||
      !columns[index - start] ||
      (index === start && start > 0) ||
      (index === end - 1 && end < states.length)
    )
      render(index);
    for (const button of active) button.removeAttribute("aria-current");
    active = columns[index - start] ?? [];
    for (const button of active) button.setAttribute("aria-current", "step");
    const header = active[0];
    if (!header || !root.clientWidth) return;
    const bounds = root.getBoundingClientRect();
    const cell = header.getBoundingClientRect();
    const left = root.querySelector("th")!.getBoundingClientRect().right;
    if (cell.left < left || cell.right > bounds.right)
      root.scrollLeft +=
        cell.left - left - (bounds.right - left - cell.width) / 2;
  };
}
