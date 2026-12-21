import { renderPage } from "./paged-list";
import { ArrowRight, ChevronDown, X, createElement } from "lucide";
import type { Space } from "./space";
import { title } from "./trace";
import "./progress.css";

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
}

export function progress(
  space: Space,
  visited: Set<number>,
  taken: Set<number>,
  choose: (edge: number) => void,
) {
  const button = document.getElementById("progress")!;
  const dialog = document.querySelector<HTMLDialogElement>("#progress-dialog")!;
  const total = space.edges.length;
  const outgoing = new Set(space.edges.map((e) => e.from));
  const limited =
    space.initialLimited || space.nodes.some((node) => node.limit);
  const meter = element("span", "", "mini-meter");
  const count = element("span");
  button.replaceChildren(
    meter,
    count,
    createElement(ChevronDown, { width: 13, height: 13 }),
  );
  button.title = "Explore transitions";
  button.setAttribute("aria-haspopup", "dialog");
  const head = element("div", "", "progress-head");
  const close = element("button");
  close.ariaLabel = "Close progress";
  close.append(createElement(X, { width: 17, height: 17 }));
  close.onclick = () => dialog.close();
  head.append(element("h2", "Exploration progress"), close);
  const stats = element("div", "", "progress-stats");
  function stat(label: string, max: number) {
    const card = element("div");
    const value = element("b");
    const bar = element("progress");
    bar.max = max || 1;
    bar.ariaLabel = label;
    card.append(value, element("span", label), bar);
    stats.append(card);
    return (n: number) => {
      value.textContent = n + " / " + max;
      bar.value = n;
    };
  }
  const updateNodes = stat("States visited", space.nodes.length);
  const updateEdges = stat("Transitions tried", total);
  const filters = element("div", "", "progress-filters");
  const untried = element("button", "Untried");
  const all = element("button", "All");
  filters.append(untried, all);
  const list = element("div", "", "progress-list");
  const help = element(
    "p",
    "Choose a transition to follow a shortest path that ends with it.",
  );
  dialog.replaceChildren(head, stats);
  if (limited)
    dialog.append(
      element(
        "p",
        "Exploration limit reached. Counts cover only discovered states and transitions.",
        "cutoff",
      ),
    );
  dialog.append(filters, list, help);
  function state(id: number) {
    const { state, limit } = space.nodes[id];
    const box = element("span");
    const name = title(state, id);
    box.append(element("code", "S" + id), element("b", name));
    if (limit || !outgoing.has(id))
      box.append(element("small", limit ? limit + " limit" : "Terminal"));
    return box;
  }
  function makeRow(i: number) {
    const { from, to, label } = space.edges[i];
    const row = element("button");
    const action = element("code", label);
    row.title = "S" + from + " · " + label + " → S" + to;
    row.append(
      action,
      state(from),
      createElement(ArrowRight, { width: 14, height: 14 }),
      state(to),
      element("span", "", "tried"),
    );
    row.onclick = () => {
      choose(i);
      dialog.close();
    };
    const tried = taken.has(i);
    row.lastElementChild!.textContent = tried ? "Tried" : "Untried";
    row.classList.toggle("done", tried);
    return row;
  }
  function show(onlyNew: boolean) {
    untried.ariaPressed = String(onlyNew);
    all.ariaPressed = String(!onlyNew);
    const visible = space.edges.flatMap((_, i) =>
      onlyNew && taken.has(i) ? [] : [i],
    );
    renderPage(list, visible, makeRow);
    if (!visible.length)
      list.append(
        element(
          "p",
          total
            ? "All discovered transitions tried."
            : "No transitions discovered.",
        ),
      );
    list.scrollTop = 0;
    help.hidden = !visible.length;
  }
  untried.onclick = () => show(true);
  all.onclick = () => show(false);
  dialog.onbeforetoggle = (e) => {
    if (e.newState === "open") show(taken.size < total);
  };
  return () => {
    updateNodes(visited.size);
    updateEdges(taken.size);
    count.textContent = taken.size + "/" + total + " tried";
    meter.style.setProperty(
      "--fill",
      (100 * taken.size) / Math.max(1, total) + "%",
    );
  };
}
