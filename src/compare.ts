import { createElement, GitFork, RotateCcw } from "lucide";
import { path, type Route } from "./routes";
import type { Space } from "./space";
import { fields, show, title } from "./trace";
import "./compare.css";

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

export function drawComparison(
  space: Space,
  pinned: Route,
  current: Route,
  seek: (index: number) => void,
  restore: () => void,
) {
  const host = document.getElementById("comparison")!;
  const a = path(space, pinned);
  const b = path(space, current);
  let shared = pinned.root === current.root ? 1 : 0;
  while (
    shared &&
    shared < Math.min(a.length, b.length) &&
    pinned.edges[shared - 1] === current.edges[shared - 1]
  )
    shared++;
  const same = shared === a.length && shared === b.length;
  const heading = element("div", "", "comparison-heading");
  const reset = element("button", "Restore pinned path");
  reset.prepend(createElement(RotateCcw, { width: 14, height: 14 }));
  reset.disabled = same;
  reset.onclick = restore;
  heading.append(
    createElement(GitFork, { width: 16, height: 16 }),
    element(
      "strong",
      same ? "Identical paths" : "First difference · Step " + shared,
    ),
    reset,
  );

  const pane = element("div", "", "fork-pane");
  const grid = element("div", "", "fork-grid");
  pane.append(grid);
  for (const pinnedTrack of [true, false]) {
    const route = pinnedTrack ? pinned : current;
    const ids = pinnedTrack ? a : b;
    ids.forEach((id, i) => {
      if (pinnedTrack && i < shared) return;
      const lane = i < shared ? "shared" : pinnedTrack ? "pinned" : "current";
      const label = i ? space.edges[route.edges[i - 1]].label : "init";
      const name = title(space.nodes[id].state, id);
      const card = element(
        pinnedTrack ? "div" : "button",
        "",
        "fork-card " + lane,
      );
      card.style.gridColumn = String(i + 1);
      card.title = "Step " + i + " · " + label + " → S" + id + " · " + name;
      if (i) {
        const line = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "svg",
        );
        const curve = document.createElementNS(line.namespaceURI, "path");
        curve.setAttribute(
          "d",
          i !== shared
            ? "M0 52 H56"
            : pinnedTrack
              ? "M0 104 C36 104 20 52 56 52"
              : "M0 0 C36 0 20 52 56 52",
        );
        line.setAttribute("aria-hidden", "true");
        line.append(curve);
        card.append(line);
      }
      const meta = element("code", "S" + id);
      meta.append(element("span", label));
      card.append(meta, element("b", name));
      if (!pinnedTrack) {
        card.onclick = () => seek(i);
      }
      if (!same && i === a.length - 1 && (pinnedTrack || i < shared))
        card.append(element("small", "Pinned", "pinned"));
      if (!same && !pinnedTrack && i === b.length - 1)
        card.append(element("small", "Current", "current"));
      grid.append(card);
    });
  }
  const before = fields(space.nodes[a.at(-1)!].state);
  const after = fields(space.nodes[b.at(-1)!].state);
  const table = element("table");
  const header = table.createTHead().insertRow();
  header.append(
    element("th", "End state"),
    element("th", "Pinned · S" + a.at(-1), "pinned"),
    element("th", "Current · S" + b.at(-1), "current"),
  );
  const body = table.createTBody();
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const left = show(before.get(key));
    const right = show(after.get(key));
    if (left === right) continue;
    body
      .insertRow()
      .append(
        element("th", key),
        element("td", left, "pinned"),
        element("td", right, "current"),
      );
  }
  if (!body.rows.length) {
    const message = body.insertRow().insertCell();
    message.colSpan = 3;
    message.textContent = same
      ? "Select an earlier step and choose another transition to compare paths."
      : "Both paths end with the same values.";
  }
  host.replaceChildren(heading, pane, table);
  const cards = grid.querySelectorAll("button");
  return (cursor: number) => {
    grid.querySelector("[aria-current]")?.removeAttribute("aria-current");
    cards[cursor].ariaCurrent = "step";
    center(pane);
  };
}

function center(pane: HTMLElement) {
  const selected = pane.querySelector<HTMLElement>("[aria-current]");
  if (selected)
    pane.scrollLeft =
      selected.offsetLeft + (selected.offsetWidth - pane.clientWidth) / 2;
}

new ResizeObserver(([entry]) => {
  const pane = entry.target.querySelector<HTMLElement>(".fork-pane");
  if (pane) center(pane);
}).observe(document.getElementById("comparison")!);
