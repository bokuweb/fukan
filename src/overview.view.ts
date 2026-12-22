import { overview, type OverviewGraph, type Tone } from "./overview";
import { show } from "./trace";
import { createElement, Network, X, ArrowRight } from "lucide";
import "./overview.css";

const names: Record<Tone, string> = {
  shared: "Shared",
  added: "Added",
  removed: "Removed",
  expanded: "Expanded",
  pending: "Partial",
  violation: "Violation",
};
const number = new Intl.NumberFormat("en-US");
export function graphButton(open: () => void) {
  const button = document.createElement("button");
  button.className = "graph-launch";
  button.ariaHasPopup = "dialog";
  button.append(
    createElement(Network, { width: 15, height: 15, "aria-hidden": "true" }),
    "Full graph",
  );
  button.onclick = open;
  return button;
}

export function showOverview(
  graph: OverviewGraph,
  current: number,
  jump: (id: number) => void,
  label = (id: number) => "S" + id,
) {
  const compact = matchMedia("(max-width: 650px)").matches;
  const data = overview(graph, compact ? 9 : 17, compact ? 7 : 9);
  const { clusters, layers, owner, links, span, depth } = data;
  const panel = document.createElement("dialog");
  panel.id = "full-graph";
  panel.setAttribute("aria-labelledby", "full-title");
  panel.innerHTML = `
   <div class="full-top"><div><h2 id="full-title">Full graph</h2><small></small></div><button aria-label="Close full graph"></button></div>
   <div class="full-legend"></div>
   <div class="full-plot"><svg aria-hidden="true" preserveAspectRatio="none"></svg></div>
   <div class="full-note">Depth increases to the right. Larger dots group more states. Select a dot to inspect its states.</div>
   <div class="full-details"><strong></strong><input type="search" placeholder="Find state ID or value" aria-label="Search all graph states"></div>
   <div class="full-results"></div>
   <div class="full-pages"><small role="status"></small><button aria-label="Previous states">‹</button><button aria-label="Next states">›</button></div>`;
  const close = panel.querySelector("button")!;
  close.append(createElement(X, { width: 16, height: 16 }));
  close.onclick = () => panel.close();
  panel.onkeydown = (e) => e.stopPropagation();
  const parent = document.querySelector<HTMLDialogElement>(
    "#session-diff[open]",
  );
  const dismiss = () => panel.close();
  parent?.addEventListener("close", dismiss);
  panel.onclose = () => {
    parent?.removeEventListener("close", dismiss);
    panel.remove();
  };
  const { nodes, edges } = graph;
  panel.querySelector("small")!.textContent =
    `${number.format(nodes.length)} states · ${number.format(edges.length)} transitions · Depth 0–${depth}`;
  const legend = panel.querySelector(".full-legend")!;
  const counts = new Map<Tone, number>();
  for (const c of clusters)
    counts.set(c.tone, (counts.get(c.tone) ?? 0) + c.ids.length);
  for (const [tone, n] of counts) {
    const item = document.createElement("button");
    item.onclick = () => {
      search.value = "";
      selectedTone = selectedTone === tone ? undefined : tone;
      page = 0;
      updateMatches();
    };
    item.className = tone;
    item.textContent = names[tone] + " " + number.format(n);
    legend.append(item);
  }
  const plot = panel.querySelector<HTMLElement>(".full-plot")!;
  const svg = plot.querySelector("svg")!;
  const width = compact ? 320 : 840;
  const height = compact ? 224 : 288;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const points: { x: number; y: number }[] = [];
  const range = (col: number) => {
    const first = col * span,
      last = Math.min(depth, first + span - 1);
    return String(first) + (first === last ? "" : "–" + last);
  };
  layers.forEach((layer, col) => {
    const x = ((col + 0.5) * width) / layers.length;
    const tick = document.createElement("span");
    tick.style.left = (x / width) * 100 + "%";
    tick.textContent = range(col);
    plot.append(tick);
    layer.forEach((i, row) => {
      const y =
        height / 2 +
        (row - (layer.length - 1) / 2) * Math.min(50, height / layer.length);
      points[i] = { x, y };
    });
  });
  const paths = links.map(({ from, to, count, tone, lane }) => {
    const a = points[from],
      b = points[to];
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const dx = (b.x - a.x) / 2;
    const bend = lane * 10;
    const d =
      from === to
        ? `M${a.x} ${a.y}c${-18 + bend} -20 ${18 + bend} -20 0 0`
        : dx === 0
          ? `M${a.x} ${a.y}Q${a.x + 16 + lane * 14} ${(a.y + b.y) / 2} ${b.x} ${b.y}`
          : `M${a.x} ${a.y}C${a.x + dx} ${a.y + bend} ${b.x - dx} ${b.y + bend} ${b.x} ${b.y}`;
    path.setAttribute("d", d);
    path.setAttribute("class", tone);
    path.setAttribute(
      "stroke-width",
      String(Math.min(6, 1 + Math.log2(count) * 0.52)),
    );
    svg.append(path);
    return path;
  });
  const search = panel.querySelector("input")!;
  const details = panel.querySelector(".full-details strong")!;
  const results = panel.querySelector(".full-results")!;
  const [prev, next] =
    panel.querySelectorAll<HTMLButtonElement>(".full-pages button");
  const status = panel.querySelector(".full-pages small")!;
  let active = owner[current],
    page = 0;
  let selectedTone: Tone | undefined;
  let matches: number[] | undefined;
  const buttons = clusters.map(({ ids, tone, column }, i) => {
    const { x, y } = points[i];
    const button = document.createElement("button");
    button.className = tone;
    button.style.left = (x / width) * 100 + "%";
    button.style.top = (y / height) * 100 + "%";
    button.style.setProperty(
      "--diameter",
      Math.min(compact ? 20 : 24, 8 + Math.log2(ids.length) * 1.65) + "px",
    );
    button.ariaLabel =
      button.title = `Depth ${range(column)} · ${names[tone]} · ${number.format(ids.length)} state${ids.length === 1 ? "" : "s"} · ${label(ids[0])}`;
    button.onkeydown = (e) => {
      const step =
        e.key === "ArrowRight" || e.key === "ArrowDown"
          ? 1
          : e.key === "ArrowLeft" || e.key === "ArrowUp"
            ? -1
            : 0;
      if (!step) return;
      e.preventDefault();
      const target = buttons[i + step];
      target?.focus();
      target?.click();
    };
    button.onclick = () => {
      page = 0;
      active = i;
      selectedTone = undefined;
      matches = undefined;
      search.value = "";
      render();
    };
    plot.append(button);
    return button;
  });
  const values = nodes.map((n) => show(n.state));
  const perPage = 4;
  function render() {
    for (const item of legend.children)
      item.ariaPressed = String(item.className === selectedTone);
    const cluster = clusters[active];
    const ids = matches ?? cluster.ids;
    const first = page * perPage;
    const visible = ids.slice(first, first + perPage);
    const selected = matches
      ? new Set(visible.map((i) => owner[i]))
      : new Set([active]);
    buttons.forEach((button, i) => {
      button.tabIndex = i === active ? 0 : -1;
      button.ariaPressed = String(selected.has(i));
    });
    links.forEach(({ from, to }, i) =>
      paths[i].classList.toggle(
        "linked",
        selected.has(from) || selected.has(to),
      ),
    );
    details.textContent = matches
      ? selectedTone
        ? names[selectedTone] + " states"
        : "Search results"
      : `Depth ${range(cluster.column)} · ${names[cluster.tone]}`;
    status.textContent = ids.length
      ? ids.length === 1
        ? "1 state"
        : `${first + 1}–${first + visible.length} of ${number.format(ids.length)} states`
      : "No matching states";
    prev.disabled = !page;
    next.disabled = first + perPage >= ids.length;
    results.replaceChildren();
    for (const id of visible) {
      const button = document.createElement("button");
      button.className = clusters[owner[id]].tone;
      button.innerHTML = "<span></span><code></code>";
      button.children[0].textContent = label(id);
      button.children[1].textContent = values[id];
      button.title = values[id];
      button.append(
        createElement(ArrowRight, {
          width: 15,
          height: 15,
          "aria-hidden": "true",
        }),
      );
      button.onclick = () => {
        panel.close();
        jump(id);
      };
      results.append(button);
    }
  }
  search.oninput = updateMatches;
  function updateMatches() {
    const q = search.value.trim().toLowerCase();
    const exact = /^s\d+$/.test(q);
    matches =
      q || selectedTone
        ? values.flatMap((v, i) =>
            (!selectedTone || clusters[owner[i]].tone === selectedTone) &&
            (exact
              ? label(i).toLowerCase().split(" → ").includes(q)
              : v.toLowerCase().includes(q))
              ? [i]
              : [],
          )
        : undefined;
    page = 0;
    render();
  }
  search.onkeydown = (e) => {
    if (e.key === "Enter") results.querySelector("button")?.click();
  };
  prev.onclick = () => {
    page--;
    render();
  };
  next.onclick = () => {
    page++;
    render();
  };
  page = Math.floor(clusters[active].ids.indexOf(current) / perPage);
  render();
  document.body.append(panel);
  panel.showModal();
  panel.scrollTop = 0;
}
