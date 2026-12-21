import {
  ArrowRight,
  CircleDot,
  Flag,
  TriangleAlert,
  createElement,
} from "lucide";
import type { Space } from "./space";
import { fields, show, title } from "./trace";
import "./guide.css";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
reduced.addEventListener("change", () => {
  document
    .getElementById("guide")
    ?.getAnimations({ subtree: true })
    .forEach((a) => a.cancel());
});
const icon = (shape: typeof Flag) =>
  createElement(shape, { width: 16, height: 16, "aria-hidden": "true" });

function label(text: string, className: string) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

let observer: ResizeObserver | undefined;

export function guide(
  space: Space,
  taken: ReadonlySet<number>,
  take: (edge: number) => void,
  preview: (edge?: number) => void,
) {
  const root = document.getElementById("guide")!;
  const stage = document.createElement("div");
  stage.className = "decision";
  const lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  lines.setAttribute("aria-hidden", "true");
  const current = document.createElement("div");
  current.className = "origin";
  const choices = document.createElement("div");
  choices.className = "options";
  stage.append(lines, current, choices);
  root.replaceChildren(stage);
  const targets = new Map<
    number,
    { card: HTMLButtonElement; path: SVGPathElement }
  >();

  function connect() {
    if (!stage.offsetWidth) return;
    const x = current.offsetLeft + current.offsetWidth;
    const y = current.offsetTop + current.offsetHeight / 2;
    for (const { card, path } of targets.values()) {
      const end = card.offsetLeft;
      const mid = card.offsetTop + card.offsetHeight / 2;
      const bend = (x + end) / 2;
      path.setAttribute(
        "d",
        end > x
          ? `M${x} ${y} C${bend} ${y} ${bend} ${mid} ${end} ${mid}`
          : `M${end - 24} ${current.offsetTop + current.offsetHeight} V${mid - 16} Q${end - 24} ${mid} ${end - 8} ${mid} H${end}`,
      );
    }
  }
  observer?.disconnect();
  observer = new ResizeObserver(connect);
  observer.observe(stage);
  observer.observe(choices);

  function highlight(edge?: number) {
    for (const [i, { card, path }] of targets) {
      card.classList.toggle("lit", i === edge);
      path.classList.toggle("lit", i === edge);
    }
  }

  function heading(id: number) {
    const row = label("", "destination");
    row.append(
      label(title(space.nodes[id].state, id), "state-name"),
      label("S" + id, "number"),
    );
    return row;
  }

  function render(
    id: number,
    outgoing: readonly number[],
    watched: string | undefined,
    move?: { edge: number; reverse: boolean; duration: number },
  ) {
    const source =
      move && (move.reverse ? current : targets.get(move.edge)?.card);
    const from = source?.getBoundingClientRect();
    stage.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    root.scrollTop = 0;
    targets.clear();
    lines.replaceChildren();
    choices.replaceChildren();
    const node = space.nodes[id];
    const before = fields(node.state);
    const state = label("Current state", "state-caption");
    state.prepend(icon(CircleDot));
    current.replaceChildren(state, heading(id));
    if (watched !== undefined) {
      const row = label("", "delta");
      row.append(
        label(watched, "field-name"),
        label(show(before.get(watched)), "result"),
      );
      current.append(row);
    }
    function status(card: HTMLElement, index: number) {
      const violated = space.check?.violations.includes(index);
      if (
        violated ||
        (space.nodes[index].limit && (card !== current || outgoing.length))
      ) {
        const badge = label(
          violated ? "Violates " + space.check!.name : "Partial exploration",
          violated ? "unsafe" : "partial",
        );
        badge.prepend(icon(TriangleAlert));
        card.append(badge);
      }
    }
    status(current, id);
    if (!outgoing.length) {
      const end = label(
        node.limit ? "Exploration limit reached" : "Terminal state",
        "end",
      );
      end.prepend(icon(node.limit ? TriangleAlert : Flag));
      current.append(end);
    }
    const alternatives = outgoing.map((i) =>
      fields(space.nodes[space.edges[i].to].state),
    );
    const scales = new Map<string, number>();
    if (alternatives.length > 1) {
      for (const key of alternatives[0].keys()) {
        const values = alternatives.map((fields) =>
          Number(show(fields.get(key))),
        );
        if (
          values.every((v) => Number.isFinite(v) && v >= 0) &&
          Math.min(...values) !== Math.max(...values)
        )
          scales.set(key, Math.max(...values));
      }
    }
    for (const [position, i] of outgoing.entries()) {
      const { label: action, to } = space.edges[i];
      const path = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      path.setAttribute("pathLength", "100");
      lines.append(path);
      const card = document.createElement("button");
      card.ariaLabel = "Choose " + action;
      const caption = label("", "action");
      caption.append(label(action, "action-name"));
      if (taken.has(i)) caption.append(label("Tried", "tried"));
      if (position < 9) {
        card.setAttribute("aria-keyshortcuts", String(position + 1));
        caption.append(label(String(position + 1), "shortcut"));
      }
      caption.append(icon(ArrowRight));
      card.append(caption, heading(to));
      status(card, to);
      const after = alternatives[position];
      const keys = new Set([...after.keys(), ...before.keys()]);
      const changed = [...keys].filter(
        (key) =>
          key !== "command" &&
          key !== watched &&
          (scales.has(key) || show(before.get(key)) !== show(after.get(key))),
      );
      if (watched !== undefined) changed.unshift(watched);
      for (const key of changed.slice(0, 3)) {
        const row = label("", "delta");
        const a = show(before.get(key)),
          b = show(after.get(key));
        if (
          key !== watched &&
          after.get(key) === title(space.nodes[to].state, to) &&
          /^(observation\.)?(status|phase|state|mode)$/.test(key)
        )
          row.classList.add("repeated-title");
        row.append(label(key, "field-name"));
        const max = scales.get(key);
        if (max !== undefined) {
          const bar = label("", "scale");
          bar.style.setProperty("--portion", (Number(b) / max) * 100 + "%");
          bar.title = key + " · " + b + " / " + max + " (largest option)";
          row.append(bar);
        }
        if (a !== b) row.append(label(a, "prior"), icon(ArrowRight));
        row.append(label(b, "result"));
        card.append(row);
      }
      if (changed.length > 3)
        card.append(label("+" + (changed.length - 3) + " more", "extra"));
      card.onclick = () => take(i);
      card.onpointermove = (e) => {
        if (e.pointerType === "mouse") preview(i);
      };
      card.onfocus = () => preview(i);
      card.onblur = card.onpointerleave = () => preview();
      choices.append(card);
      targets.set(i, { path, card });
    }
    connect();
    if (!move || !stage.offsetWidth || reduced.matches || !move.duration)
      return;
    const landing = move.reverse ? targets.get(move.edge)?.card : current;
    const duration = move.duration;
    if (landing && from?.width) {
      const to = landing.getBoundingClientRect();
      const dx = from.left - to.left + (from.width - to.width) / 2;
      const dy = from.top - to.top + (from.height - to.height) / 2;
      landing.animate(
        [
          {
            transform: `translate(${dx}px,${dy}px) scale(0.94)`,
            opacity: 0.6,
          },
          { transform: "none" },
        ],
        { duration: duration * 0.74, easing: "cubic-bezier(.22,.75,.2,1)" },
      );
    }
    if (watched !== undefined) {
      const edge = space.edges[move.edge];
      const sourceId = move.reverse ? edge.to : edge.from;
      if (
        show(fields(space.nodes[sourceId].state).get(watched)) !==
        show(before.get(watched))
      )
        current
          .querySelector(".result")
          ?.animate(
            [
              {},
              {
                background: "var(--tint)",
                boxShadow: "0 0 0 5px var(--tint)",
                scale: 1.16,
              },
              {},
            ],
            { delay: duration * 0.6, duration: duration * 0.55 },
          );
    }
    let order = 0;
    for (const { card, path } of targets.values()) {
      const delay = duration * (0.32 + Math.min(order++, 4) * 0.06);
      path.animate(
        { strokeDashoffset: [100, 0], strokeDasharray: ["100 100", "100 100"] },
        { duration: duration * 0.42, delay, fill: "backwards" },
      );
      if (card !== landing)
        card.animate([{ opacity: 0, translate: "-12px 0" }, {}], {
          duration: duration * 0.4,
          delay,
          fill: "backwards",
          easing: "ease-out",
        });
    }
  }
  function history(
    ids: number[],
    edges: number[],
    cursor: number,
    seek: (i: number) => void,
  ) {
    const list = document.getElementById("visits")!;
    list.replaceChildren();
    const start = Math.max(0, Math.min(cursor - 3, ids.length - 5));
    for (let i = start; i < Math.min(ids.length, start + 5); i++) {
      const row = document.createElement("button");
      if (i === cursor) row.ariaCurrent = "step";
      if (i > cursor) row.className = "future";
      const name = title(space.nodes[ids[i]].state, ids[i]);
      const action = i === 0 ? "init" : space.edges[edges[i - 1]].label;
      row.title = "Step " + i + " · " + action + " → " + name;
      row.append(
        label(String(i), "ordinal"),
        label(name, "visit"),
        label(action, "via"),
      );
      row.onclick = () => seek(i);
      list.append(row);
    }
  }
  return { render, highlight, history };
}
