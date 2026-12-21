import { ChevronLeft, ChevronRight, createElement, Eye, X } from "lucide";
import { fields, show, type State } from "./trace";
import "./watch.css";

export function watch(
  states: State[],
  key: string,
  seek: (index: number) => void,
  close: () => void,
) {
  const root = document.getElementById("watch")!;
  const values = states.map((state) => show(fields(state).get(key)));
  const changes = values.flatMap((value, i) =>
    i && values[i - 1] !== value ? [i] : [],
  );
  const icon = (shape: typeof Eye) =>
    createElement(shape, { width: 16, height: 16, "aria-hidden": "true" });
  function control(label: string, shape: typeof Eye) {
    const button = document.createElement("button");
    button.ariaLabel = button.title = label;
    button.append(icon(shape));
    return button;
  }
  const name = document.createElement("code");
  name.title = name.textContent = key;
  const value = document.createElement("output");
  const count = document.createElement("small");
  count.textContent =
    changes.length + (changes.length === 1 ? " change" : " changes");
  const prev = control("Previous change", ChevronLeft);
  const next = control("Next change", ChevronRight);
  const stop = control("Stop watching", X);
  stop.onclick = close;

  const track = document.createElement("div");
  const runs = [0, ...changes].map((step, i) => {
    const marker = document.createElement("button");
    marker.title = marker.ariaLabel = "Step " + step + " · " + values[step];
    marker.style.flexGrow = String((changes[i] ?? states.length) - step);
    marker.onclick = () => seek(step);
    track.append(marker);
    return marker;
  });
  root.replaceChildren(icon(Eye), name, value, count, prev, next, stop, track);

  return (index: number) => {
    value.textContent = value.title = values[index];
    const before = changes.findLast((step) => step < index);
    const after = changes.findIndex((step) => step > index);
    prev.disabled = before === undefined;
    prev.onclick = before === undefined ? null : () => seek(before);
    next.disabled = after < 0;
    next.onclick = after < 0 ? null : () => seek(changes[after]);
    const active = runs[after < 0 ? changes.length : after];
    track.querySelector(".active")?.classList.remove("active");
    active.classList.add("active");
    if (
      active.offsetLeft < track.scrollLeft ||
      active.offsetLeft + active.offsetWidth >
        track.scrollLeft + track.clientWidth
    )
      track.scrollLeft =
        active.offsetLeft - (track.clientWidth - active.offsetWidth) / 2;
  };
}

export function showValue(card: HTMLElement, state: State, key?: string) {
  card.querySelector(".card-value")?.remove();
  if (key === undefined) return;
  const value = fields(state).get(key);
  const chip = document.createElement("code");
  chip.className = "card-value";
  chip.textContent = show(value);
  chip.title = key + " = " + chip.textContent;
  if (typeof value === "boolean") chip.dataset.boolean = String(value);
  card.append(chip);
}
