import { graphButton, showOverview } from "./overview.view";
import { stateOverlay, type OverlayNode, type Presence } from "./state-overlay";
import type { Space } from "./space";
import { show, title } from "./trace";
import "./state-overlay.css";

const mark = { shared: "=", added: "+", removed: "−" };
function ids(n: OverlayNode) {
  if (n.before === n.after) return "S" + n.before;
  if (n.before === undefined || n.after === undefined)
    return "S" + (n.before ?? n.after);
  return "S" + n.before + " → S" + n.after;
}

export function overlayView(before: Space, after: Space) {
  const { nodes, edges, adjacent, changes } = stateOverlay(before, after);
  const view = document.createElement("div");
  view.className = "state-overlay";
  view.innerHTML = `
 <div class="overlay-head"><strong>State graph</strong><button type="button" aria-pressed="false">Changes only</button></div>
 <div class="graph-key"></div>
 <div class="graph-canvas"><div class="graph-plot"></div></div>
 <input type="search" placeholder="Find a state by number or value" aria-label="Find graph state" hidden>
 <div class="graph-nav"><select aria-label="Inspect state"></select><button aria-label="Previous change">‹</button><button aria-label="Next change">›</button></div>
 <div class="graph-info" aria-live="polite"></div>
 <div class="graph-edges"></div>
 <small>Matched by state values. A transition matches when its action and both endpoints match. Differences describe saved exploration coverage.</small>`;
  const key = view.querySelector(".graph-key")!;
  const canvas = view.querySelector(".graph-canvas")!;
  const plot = view.querySelector<HTMLElement>(".graph-plot")!;
  const details = view.querySelector<HTMLElement>(".graph-info")!;
  const list = view.querySelector<HTMLElement>(".graph-edges")!;
  const pick = view.querySelector("select")!;
  const find = view.querySelector("input")!;
  find.hidden = nodes.length <= 64;
  find.oninput = () => options();
  find.onkeydown = (e) => {
    if (e.key === "Enter" && find.value.trim() && pick.options.length > 1) {
      e.preventDefault();
      select(
        Number([...pick.options].find((o) => /^\d+$/.test(o.value))!.value),
      );
    }
  };
  const [filter, prev, next] = view.querySelectorAll("button");
  if (nodes.length > 24 || edges.length > 48) {
    filter.before(
      graphButton(() =>
        showOverview(
          { nodes, edges },
          focus,
          (id) => {
            if (only && !changed.has(id)) {
              only = false;
              filter.ariaPressed = "false";
            }
            select(id);
          },
          (id) => ids(nodes[id]),
        ),
      ),
    );
  }
  const labels = nodes.map((n, i) => {
    const label = title(n.state, i);
    const first = Object.entries(n.state)[0];
    return label === "State " + i && first
      ? first[0] + " = " + show(first[1])
      : label;
  });
  for (const p of ["shared", "removed", "added"] as Presence[]) {
    const badge = document.createElement("span");
    badge.className = p;
    const states = nodes.filter((n) => n.presence === p).length;
    const links = edges.filter((e) => e.presence === p).length;
    badge.textContent = `${mark[p]} ${p === "shared" ? "Shared" : p === "added" ? "Added" : "Removed"} · ${states} state${states === 1 ? "" : "s"} · ${links} edge${links === 1 ? "" : "s"}`;
    key.append(badge);
  }
  let focus = changes[0] ?? 0;
  let only = false;
  let page = 0;
  const all = nodes.map((_, i) => i);
  const changedEdges = edges.flatMap((edge, i) =>
    edge.presence === "shared" ? [] : [i],
  );
  const changed = new Set(changes);
  const size = 6;
  function select(id: number) {
    focus = id;
    find.value = "";
    options();
    page = 0;
    render();
  }
  function cycle(direction: number) {
    const index = changes.indexOf(focus);
    select(
      changes[
        index < 0 ? 0 : (index + direction + changes.length) % changes.length
      ],
    );
  }
  prev.onclick = () => cycle(-1);
  next.onclick = () => cycle(1);
  prev.disabled = next.disabled = changes.length < 2;
  filter.disabled = !changes.length;
  pick.onchange = () => {
    if (pick.value.startsWith("page:")) options(Number(pick.value.slice(5)));
    else if (pick.value) select(Number(pick.value));
  };
  const values = nodes.map((n) => show(n.state));
  function options(offset?: number) {
    const query = find.value.toLowerCase().trim();
    const pool = only ? changes : all;
    const id = /^s\d+$/.test(query) ? Number(query.slice(1)) : undefined;
    const results =
      id !== undefined
        ? pool.filter((i) => nodes[i].before === id || nodes[i].after === id)
        : query
          ? pool.filter(
              (i) =>
                ids(nodes[i]).toLowerCase().includes(query) ||
                values[i].toLowerCase().includes(query),
            )
          : pool;
    const start =
      offset ?? (query ? 0 : Math.max(0, results.indexOf(focus) - 32));
    const shown = results.slice(start, start + 64);
    pick.replaceChildren(
      ...shown.map(
        (i) =>
          new Option(
            mark[nodes[i].presence] +
              " " +
              ids(nodes[i]) +
              " · " +
              labels[i].slice(0, 80),
            String(i),
          ),
      ),
    );
    if (start > 0)
      pick.prepend(
        new Option("Earlier results…", "page:" + Math.max(0, start - 64)),
      );
    if (start + 64 < results.length)
      pick.append(new Option("More results…", "page:" + (start + 64)));
    if (query || offset !== undefined) {
      pick.prepend(
        new Option(
          results.length
            ? `Results ${start + 1}–${start + shown.length} of ${results.length}`
            : "No matching states",
          "",
        ),
      );
      pick.selectedIndex = 0;
    } else pick.value = String(focus);
  }
  filter.onclick = () => {
    only = !only;
    filter.ariaPressed = String(only);
    select(only && !changed.has(focus) ? changes[0] : focus);
  };
  function render() {
    pick.value = String(focus);
    const visible = only ? changes : all;
    const incident = adjacent[focus].filter(
      (i) => !only || edges[i].presence !== "shared",
    );
    const slice = incident.slice(page * size, (page + 1) * size);
    const local =
      visible.length > 24 ||
      (only ? changedEdges.length : edges.length) > 48 ||
      incident.length > size;
    const links = local ? slice : only ? changedEdges : edges.map((_, i) => i);
    const displayed = local
      ? [
          ...new Set([
            focus,
            ...slice.flatMap((i) => [edges[i].from, edges[i].to]),
          ]),
        ]
      : visible;
    const columns = new Map<number, number[]>();
    for (const id of displayed) {
      const rank = local
        ? id === focus
          ? 1
          : slice.some((i) => edges[i].from === id)
            ? 0
            : 2
        : nodes[id].depth;
      if (!columns.has(rank)) columns.set(rank, []);
      columns.get(rank)!.push(id);
    }
    const rows = [...columns.keys()]
      .sort((a, b) => a - b)
      .map((k) => columns.get(k)!);
    const compact = matchMedia("(max-width: 560px)").matches;
    const half = compact ? 39 : 56;
    const gap = compact ? 101 : 180;
    const margin = compact ? 12 : 21;
    const width = (rows.length - 1) * gap + 2 * (half + margin);
    const height = Math.max(...rows.map((r) => r.length)) * 74 + 48;
    const points = new Map<number, { x: number; y: number }>();
    rows.forEach((row, col) =>
      row.forEach((id, i) =>
        points.set(id, {
          x: half + margin + col * gap,
          y: height / 2 + (i - (row.length - 1) / 2) * 74,
        }),
      ),
    );
    plot.replaceChildren();
    plot.style.width = width + "px";
    plot.style.height = height + "px";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.setAttribute("aria-hidden", "true");
    plot.append(svg);
    const lanes = new Map<string, number>();
    const paths = new Map<number, Element>();
    for (const index of links) {
      const edge = edges[index];
      const from = points.get(edge.from)!;
      const to = points.get(edge.to)!;
      const lane = edge.from + "-" + edge.to;
      const order = lanes.get(lane) ?? 0;
      lanes.set(lane, order + 1);
      const shift = order ? Math.ceil(order / 2) * 6 * (order % 2 ? 1 : -1) : 0;
      const x = from.x + half,
        y = from.y + shift;
      const end = to.x - half,
        ey = to.y + shift;
      const path = document.createElementNS(svg.namespaceURI, "path");
      const d =
        from.x < to.x
          ? `M${x} ${y} C${x + (gap / 2 - half)} ${y} ${end - (gap / 2 - half)} ${ey} ${end} ${ey}`
          : from.x === to.x && from.y !== to.y
            ? `M${x} ${y} C${x + margin * 1.25} ${y} ${x + margin * 1.25} ${ey} ${x} ${ey}`
            : `M${from.x + 18} ${y - 23} C${from.x + 30} ${y - 54} ${to.x - 30} ${ey - 54} ${to.x - 18} ${ey - 23}`;
      const arrow =
        from.x < to.x
          ? "l-6 -4v8z"
          : from.y !== to.y && from.x === to.x
            ? "l6 -4v8z"
            : "l-4 -6h8z";
      path.setAttribute("d", d + " m0 0" + arrow);
      path.setAttribute("class", edge.presence);
      svg.append(path);
      paths.set(index, path);
    }
    for (const [id, { x, y }] of points) {
      const n = nodes[id];
      const button = document.createElement("button");
      button.className = n.presence;
      button.dataset.node = String(id);
      button.ariaPressed = String(id === focus);
      button.style.width = 2 * half + "px";
      button.style.left = x - half + "px";
      button.style.top = y - 23 + "px";
      button.innerHTML = "<span></span><strong></strong>";
      button.children[0].textContent = mark[n.presence] + " " + ids(n);
      button.children[1].textContent = labels[id];
      button.title = values[id];
      button.onclick = () => {
        select(id);
        plot
          .querySelector<HTMLButtonElement>("[aria-pressed=true]")
          ?.focus({ preventScroll: true });
      };
      plot.append(button);
    }
    const center = () => {
      const p = points.get(focus)!;
      canvas.scrollTo(
        p.x - canvas.clientWidth / 2,
        p.y - canvas.clientHeight / 2,
      );
    };
    requestAnimationFrame(center);
    details.textContent =
      (local ? "Neighborhood · " : "") +
      ids(nodes[focus]) +
      " · " +
      values[focus];
    list.replaceChildren();
    for (const i of slice) {
      const edge = edges[i];
      const button = document.createElement("button");
      button.className = edge.presence;
      button.textContent =
        mark[edge.presence] +
        " " +
        ids(nodes[edge.from]) +
        " → " +
        ids(nodes[edge.to]) +
        " · " +
        edge.label;
      const path = paths.get(i)!;
      button.onmouseenter = button.onfocus = () => path.classList.add("lit");
      button.onmouseleave = button.onblur = () => path.classList.remove("lit");
      button.onclick = () => select(edge.from === focus ? edge.to : edge.from);
      list.append(button);
    }
    if (incident.length > size) {
      const more = document.createElement("button");
      more.textContent = `Next edges · ${page + 1}/${Math.ceil(incident.length / size)}`;
      more.onclick = () => {
        page = (page + 1) % Math.ceil(incident.length / size);
        render();
      };
      list.append(more);
    }
  }
  options();
  render();
  if (!changes.length)
    details.insertAdjacentText(
      "beforebegin",
      "Identical states and transitions.",
    );
  return view;
}
