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
  stopMotion();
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

type Move = { reverse: boolean; duration: number };
let motion: Animation[] = [];

function stopMotion() {
  for (const animation of motion) animation.cancel();
  motion = [];
  graph.querySelector(".beam")?.remove();
}
reducedMotion.addEventListener("change", stopMotion);

function traverse(index: number, { reverse, duration }: Move) {
  const edge = buttons[reverse ? index : index - 1].nextElementSibling;
  if (!edge) return;
  const beam = document.createElement("i");
  beam.className = "beam";
  edge.append(beam);
  const horizontal = edge.clientWidth > edge.clientHeight;
  const leftward = horizontal && edge.parentElement!.classList.contains("left");
  const travel = horizontal
    ? [{ left: "0%" }, { left: "100%" }]
    : [{ top: "0%" }, { top: "100%" }];
  const flight = duration * 0.8;
  const pulse = beam.animate(travel, {
    direction: reverse !== leftward ? "reverse" : "normal",
    duration: flight,
    easing: "ease-in-out",
  });
  pulse.onfinish = () => beam.remove();
  motion = [
    pulse,
    edge
      .querySelector("em")!
      .animate([{}, { color: "var(--accent)", scale: "1.1" }, {}], flight),
    buttons[index].animate(
      [{ scale: "1" }, { scale: "1.045" }, { scale: "1" }],
      { delay: duration * 0.7, duration: duration * 0.3, easing: "ease-out" },
    ),
  ];
}

export function focusStep(index: number, move?: Move) {
  const active = buttons[index];
  stopMotion();
  const animate = move && !reducedMotion.matches;
  if (animate) traverse(index, move);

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
