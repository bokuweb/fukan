import { requirements } from "./guard-panel";
import type { Guard, Provenance } from "./provenance";
import type { Space } from "./space";
import "./source-panel.css";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function sourcePanel(
  space: Space,
  data: Provenance | undefined,
  locate: (matches: ReadonlySet<number>) => void,
) {
  const root = document.getElementById("run-source")!;
  const toggle = document.getElementById("source-toggle")!;
  const inspector = document.getElementById("inspect")!;
  root.replaceChildren();
  root.hidden = true;
  inspector.hidden = false;
  toggle.hidden = true;
  toggle.ariaPressed = "false";
  toggle.onclick = null;
  if (!data) return;
  const { branches, byState, byEdge } = data;
  const { source, files } = data.project;
  if (
    !branches.length ||
    branches.some(
      ({ start, end }, i) =>
        !(
          start >= (branches[i - 1]?.end ?? 0) &&
          end > start &&
          end <= source.length
        ),
    )
  )
    return;
  toggle.hidden = false;
  const file = files.find(
    (f) => branches[0].start >= f.start && branches.at(-1)!.end <= f.end,
  );
  const header = element(
    "div",
    file && files.length > 1 ? file.path : "Run source",
  );
  const line = element("code");
  header.append(line);
  const listing = element("pre");
  listing.tabIndex = 0;
  listing.ariaLabel = "Read-only Quint source";
  const snippet = element("pre");
  const back = element("button", "Back to step");
  back.hidden = true;
  header.append(back);
  const heading = element("b");
  const guards = element("div");
  const matches = element("div");
  matches.setAttribute("role", "status");
  root.append(header, listing, matches, heading, guards);
  let state = 0;
  let active: number[] = [];
  let offset = file?.start ?? 0;
  let number = 1;
  const lines: number[] = [];
  const edges = branches.map((): number[] => []);
  byEdge.forEach((indices, i) =>
    indices.forEach((index) => edges[index].push(i)),
  );
  const ranges = branches.map(({ start, end }, i) => {
    const gap = source.slice(offset, start);
    listing.append(gap);
    number += gap.split("\n").length - 1;
    lines.push(number);
    const code = element("span", source.slice(start, end));
    code.role = "button";
    code.tabIndex = 0;
    code.onkeydown = (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        code.click();
      }
    };
    code.ariaLabel = "Locate branch at line " + number;
    code.onclick = () => mark([i], true);
    listing.append(code);
    number += code.textContent.split("\n").length - 1;
    offset = end;
    return code;
  });
  listing.append(source.slice(offset, file?.end));

  function resetSource() {
    snippet.replaceWith(listing);
    back.hidden = true;
  }
  back.onclick = () => mark(active);
  function reveal(guard: Guard, index: number) {
    if (root.hidden) toggle.click();
    mark([index], true);
    const { start, end } = guard;
    if (start === undefined || end === undefined || start === end) return;
    const origin = files.find((f) => start >= f.start && end <= f.end);
    if (!origin) return;
    listing.replaceWith(snippet);
    back.hidden = false;
    const selected = element("mark", source.slice(start, end));
    const before = source.slice(origin.start, start);
    snippet.replaceChildren(before, selected, source.slice(end, origin.end));
    line.textContent = origin.path + " · L" + before.split("\n").length;
    snippet.scrollTop = selected.offsetTop - snippet.clientHeight / 3;
  }
  function mark(indices: number[], manual = false) {
    if (root.hidden) return;
    resetSource();
    const selected = new Set(indices);
    ranges.forEach((range, i) => {
      range.ariaPressed = String(selected.has(i));
      guards.children[i]?.toggleAttribute("data-active", selected.has(i));
    });
    const ids = new Set(indices.flatMap((i) => edges[i]));
    locate(manual ? ids : new Set());
    matches.textContent =
      [...ids]
        .map((i) => {
          const { from, to, label } = space.edges[i];
          return "S" + from + " → S" + to + " · " + label;
        })
        .join("   /   ") ||
      (indices.length
        ? "No matching transition recorded"
        : "Select a branch to locate its transitions");
    line.textContent = indices.length
      ? indices.map((i) => "L" + lines[i]).join(", ")
      : "Read only";
    const target = ranges[indices[0] ?? 0];
    if (target) listing.scrollTop = target.offsetTop - listing.clientHeight / 3;
    const guard = guards.children[indices[0]];
    if (guard) {
      const rect = guard.getBoundingClientRect();
      const box = guards.getBoundingClientRect();
      if (rect.top < box.top || rect.bottom > box.bottom)
        guards.scrollTop += rect.top - box.top - (box.height - rect.height) / 2;
    }
  }

  function refresh() {
    if (root.hidden) return;
    heading.textContent = "Guards at S" + state;
    guards.replaceChildren();
    for (const [i, guard] of byState[state].entries()) {
      const button = element("button");
      button.dataset.status = guard.status;
      const badge = element("span", guard.status);
      button.append(element("small", "L" + lines[i]), badge);
      const label = [
        ...new Set(edges[i].map((id) => space.edges[id].label)),
      ].join(" / ");
      const enabled = edges[i].some((id) => space.edges[id].from === state);
      const caption = element(
        "strong",
        guard.label || label || "Branch " + (i + 1),
      );
      if (enabled || guard.status === "failed")
        caption.append(element("small", enabled ? "Enabled" : "Blocked"));
      button.append(caption);
      if (guard.children) button.append(requirements(guard));
      else if (guard.expression)
        button.append(element("code", guard.expression));
      if (guard.actual !== undefined && guard.expected !== undefined)
        button.append(
          element(
            "small",
            "Actual " + guard.actual + " · Expected " + guard.expected,
          ),
        );
      button.onclick = () => mark([i], true);
      guards.append(button);
    }
    mark(active);
  }
  toggle.onclick = () => {
    if (!document.getElementById("flow")!.hidden)
      document.getElementById("flow-toggle")!.click();
    root.hidden = !root.hidden;
    inspector.hidden = !root.hidden;
    toggle.ariaPressed = String(!root.hidden);
    if (root.hidden) locate(new Set());
    else refresh();
  };
  return {
    reveal,
    select(id: number, edge?: number) {
      state = id;
      active = edge === undefined ? [] : byEdge[edge];
      refresh();
    },
    preview(edge?: number) {
      mark(edge === undefined ? active : byEdge[edge]);
    },
  };
}
