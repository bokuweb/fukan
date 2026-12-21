import "./graph.css";
import { action, title, type State } from "./trace";

const canvas = document.getElementById("canvas")!;
const graph = document.getElementById("graph")!;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const icons = {
  start: '<path d="M8 5.5v13l10-6.5Z"/>',
  past: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  current:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  future: '<circle cx="12" cy="12" r="8" stroke-dasharray="2.4 4"/>',
  end: '<path d="M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0"/>',
  error: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3v.1"/>',
};

let current = -1;
let buttons: HTMLButtonElement[] = [];

function stateIcon(i: number, last: number, index: number, failed: boolean) {
  if (failed) return icons.error;
  if (i === index) return icons.current;
  if (i === 0) return icons.start;
  if (i === last) return icons.end;
  return i < index ? icons.past : icons.future;
}

export function drawGraph(
  states: State[],
  failedStep?: number,
  labels?: string[],
) {
  current = -1;
  graph.replaceChildren();
  buttons = states.map((state, i) => {
    const row = Math.floor(i / 3);
    const reverse = row % 2 === 1;
    const cell = document.createElement("div");
    cell.style.gridRow = String(row + 1);
    cell.style.gridColumn = String(reverse ? 3 - (i % 3) : 1 + (i % 3));
    cell.className = i % 3 === 2 ? "down" : reverse ? "left" : "right";

    const button = document.createElement("button");
    button.dataset.i = String(i);
    if (i === failedStep) button.className = "bad";
    button.innerHTML = `<small>STEP ${String(i).padStart(2, "0")}</small>
      <svg aria-hidden="true" viewBox="0 0 24 24">${stateIcon(i, states.length - 1, current, i === failedStep)}</svg>
      <b></b>`;
    const name = button.querySelector("b")!;
    name.title = name.textContent = title(state, i);
    cell.append(button);

    if (i + 1 < states.length) {
      const edge = document.createElement("span");
      edge.innerHTML =
        '<svg aria-hidden="true" viewBox="0 0 10 12"><path d="m2 1 5 5-5 5"/></svg><em></em>';
      const label = edge.querySelector("em")!;
      label.title = label.textContent =
        labels?.[i] ?? action(states[i + 1], i + 1);
      cell.append(edge);
    }
    graph.append(cell);
    return button;
  });
}

export function focusStep(index: number) {
  const active = buttons[index];
  const animate = current >= 0 && !reducedMotion.matches;
  graph.querySelector(".beam")?.classList.remove("beam");
  if (animate && index === current + 1)
    buttons[index - 1].nextElementSibling!.classList.add("beam");

  for (
    let i = Math.max(0, Math.min(current, index));
    i <= Math.max(current, index);
    i++
  ) {
    const button = buttons[i];
    button.classList.toggle("past", i < index);
    button.classList.toggle("selected", i === index);
    button.ariaCurrent = i === index ? "step" : null;
    button.querySelector("svg")!.innerHTML = stateIcon(
      i,
      buttons.length - 1,
      index,
      button.classList.contains("bad"),
    );
  }
  current = index;
  const top =
    active.getBoundingClientRect().top - canvas.getBoundingClientRect().top;
  canvas.scrollTo({
    top:
      canvas.scrollTop + top + (active.offsetHeight - canvas.clientHeight) / 2,
    behavior: animate ? "smooth" : "instant",
  });
}
