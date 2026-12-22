import { overview, type OverviewGraph, type Tone } from "./overview";
import { show } from "./trace";
import {
  createElement,
  Network,
  X,
  ArrowRight,
  Minus,
  Plus,
  Maximize,
} from "lucide";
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
  selection?: { group: number[]; nearest: number },
) {
  const panel = document.createElement("dialog");
  panel.id = "full-graph";
  panel.setAttribute("aria-labelledby", "full-title");
  panel.innerHTML = `
   <div class="full-top"><div><h2 id="full-title">Full graph</h2><small></small></div><button aria-label="Close full graph"></button></div>
   <div class="full-tools"><div class="full-legend"></div>
   <div class="full-zoom"><button aria-label="Zoom out" title="Zoom out"></button><small role="status"></small><button aria-label="Zoom into group" title="Zoom into selected group"></button><button aria-label="Reset zoom" title="Return to full graph"></button></div></div>
   <div class="full-plot"><svg aria-hidden="true" preserveAspectRatio="none"></svg></div>
   <div class="full-note"></div>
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
  const { nodes } = graph;
  const values = new Map<number, string>();
  function value(id: number) {
    if (!values.has(id)) values.set(id, show(nodes[id].state));
    return values.get(id)!;
  }
  const history: {
    focus?: Set<number>;
    anchor: number;
    query?: string;
    tone?: Tone;
  }[] = [{ anchor: current }];
  const picked = selection && new Set(selection.group);
  if (selection && picked)
    history.push({ focus: picked, anchor: selection.nearest });
  const plot = panel.querySelector<HTMLElement>(".full-plot")!;
  const legend = panel.querySelector(".full-legend")!;
  const [out, into, reset] =
    panel.querySelectorAll<HTMLButtonElement>(".full-zoom button");
  out.append(createElement(Minus, { width: 15, height: 15 }));
  into.append(createElement(Plus, { width: 15, height: 15 }));
  reset.append(createElement(Maximize, { width: 14, height: 14 }));
  out.onclick = () => {
    history.pop();
    draw();
  };
  reset.onclick = () => {
    history.splice(0, history.length, { anchor: current });
    draw();
  };
  draw();
  document.body.append(panel);
  panel.showModal();
  panel.scrollTop = 0;
  function draw() {
    const frame = history.at(-1)!;
    const { focus, anchor } = frame;
    const inspecting = !!focus && focus === picked;
    panel.querySelector("h2")!.textContent = inspecting
      ? "Overlapping states"
      : "Full graph";
    const compact = matchMedia("(max-width: 650px)").matches;
    const {
      clusters,
      layers,
      owner,
      links,
      span,
      start,
      depth,
      visible: scope,
      transitions,
    } = overview(graph, compact ? 9 : 17, compact ? 7 : 9, focus);
    plot.innerHTML =
      '<svg aria-hidden="true" preserveAspectRatio="none"></svg>';
    legend.replaceChildren();
    if (panel.open && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      plot.animate(
        [
          { opacity: 0.55, transform: "scale(.985)" },
          { opacity: 1, transform: "scale(1)" },
        ],
        { duration: 170, easing: "ease-out" },
      );
    out.disabled = reset.disabled = !focus;
    panel.querySelector(".full-zoom small")!.textContent = focus
      ? "Level " + (history.length - 1)
      : "All";
    panel.querySelector(".full-note")!.textContent = inspecting
      ? "Select a dot and press + to narrow the group. Faded dots show connected states."
      : focus
        ? number.format(focus.size) +
          " states in focus. Faded dots show directly connected states."
        : "Larger dots group more states. Select a group and press + to see smaller groups and their connections.";

    panel.querySelector("small")!.textContent = inspecting
      ? `${number.format(focus.size)} selected · ${number.format(scope!.size - focus.size)} connected · Depth ${start}–${depth}`
      : `${number.format(scope?.size ?? nodes.length)} states · ${number.format(transitions)} transitions · Depth ${start}–${depth}`;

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

    const svg = plot.querySelector("svg")!;
    const width = compact ? 320 : 840;
    const height = compact ? 224 : 288;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const points: { x: number; y: number }[] = [];
    const range = (col: number) => {
      const first = start + col * span,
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
      const path = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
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
    search.value = frame.query ?? "";
    search.placeholder = focus ? "Find in this view" : "Find state ID or value";
    search.ariaLabel = focus
      ? "Search visible graph states"
      : "Search all graph states";
    let active = owner[anchor],
      page = 0;
    let selectedTone = frame.tone;
    let matches: number[] | undefined;
    const buttons = clusters.map(({ ids, tone, column }, i) => {
      const { x, y } = points[i];
      const button = document.createElement("button");
      button.className = tone;
      if (focus && !focus.has(ids[0])) button.classList.add("neighbor");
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

    const perPage = 4;
    function render() {
      for (const item of legend.children)
        item.ariaPressed = String(item.className === selectedTone);
      const cluster = clusters[active];
      const ids = matches ?? cluster.ids;
      const first = page * perPage;
      const visible = ids.slice(first, first + perPage);
      const target = visible.includes(anchor) ? anchor : visible[0];
      const group = target === undefined ? undefined : clusters[owner[target]];
      const selected = matches
        ? new Set(visible.map((i) => owner[i]))
        : new Set([active]);
      into.disabled =
        selected.size !== 1 ||
        !group ||
        group.ids.length < 2 ||
        (focus !== undefined && !focus.has(target));
      into.onclick = () => {
        if (!group) return;
        frame.anchor = target;
        frame.query = search.value;
        frame.tone = selectedTone;
        history.push({ focus: new Set(group.ids), anchor: target });
        draw();
      };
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
        button.children[1].textContent = value(id);
        button.title = value(id);
        if (inspecting && id === selection?.nearest) {
          button.classList.add("nearest");
          const badge = document.createElement("span");
          badge.textContent = "Nearest";
          button.children[1].append(badge);
        }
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
    search.oninput = () => updateMatches();
    function updateMatches(restore = false) {
      const q = search.value.trim().toLowerCase();
      const exact = /^s\d+$/.test(q);
      matches = undefined;
      if (q || selectedTone) {
        const found: number[] = [];
        matches = found;
        const consider = (id: number) => {
          if (selectedTone && clusters[owner[id]].tone !== selectedTone) return;
          if (
            q &&
            !(exact
              ? label(id).toLowerCase().split(" → ").includes(q)
              : value(id).toLowerCase().includes(q))
          )
            return;
          found.push(id);
        };
        if (scope) scope.forEach(consider);
        else if (exact && !nodes[0].presence) {
          const id = Number(q.slice(1));
          if (id < nodes.length) consider(id);
        } else nodes.forEach((_, id) => consider(id));
      }
      page = restore
        ? Math.floor(
            (matches ?? clusters[active].ids).indexOf(anchor) / perPage,
          )
        : 0;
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
    updateMatches(true);
  }
}
