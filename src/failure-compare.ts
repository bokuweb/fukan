import { failureEvidence } from "./failure-evidence";
import type { failureRoutes } from "./failure-routes";
import type { Provenance } from "./provenance";
import type { Space } from "./space";
import type { Route } from "./routes";
import "./failure-compare.css";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
const names = {
  clause: "Failed check",
  assignment: "Assignment",
  decision: "Decision",
  guard: "Guard",
};

export function compareFailures(
  space: Space,
  cases: ReturnType<typeof failureRoutes>,
  data: Provenance | undefined,
  open: (route: Route) => void,
  graph: (route: Route, keys: string[]) => void,
  overlay: (paths: { route: Route; inputs: string[] }[]) => void,
) {
  const panel = el("div", "", "case-panel");
  const chosen = [0, 1];
  function draw() {
    const current = chosen.map((i) => cases[i]);
    const results = current.map((c) => failureEvidence(space, c.route, data));
    const cards = el("div", "", "case-cards");
    panel.style.setProperty("--cases", String(chosen.length));
    const controls = el("div", "", "case-controls");
    controls.append(
      el(
        "small",
        cases.length +
          " failure paths" +
          (cases.length > 2 ? " · Compare up to three." : ""),
      ),
    );
    if (
      data?.assignments &&
      current.every(
        ({ id }, i) =>
          data.byCheck?.[id]?.status === "failed" && results[i].values.size,
      )
    ) {
      const combine = el("button", "Overlay graphs");
      combine.id = "overlay-graphs";
      combine.onclick = () =>
        overlay(
          current.map(({ route }, i) => ({
            route,
            inputs: [...results[i].values.keys()],
          })),
        );
      controls.append(combine);
    }
    if (cases.length > 2) {
      const toggle = el(
        "button",
        chosen.length === 2 ? "+ Add path" : "Remove C",
      );
      toggle.onclick = () => {
        if (chosen.length === 2)
          chosen.push(cases.findIndex((_, i) => !chosen.includes(i)));
        else chosen.pop();
        draw();
        panel
          .querySelector<HTMLButtonElement>(".case-controls button")
          ?.focus();
      };
      controls.append(toggle);
    }
    panel.replaceChildren(controls, cards);
    current.forEach(({ route, id }, i) => {
      const tag = "ABC"[i];
      const card = el("div", "", "case-card");
      const line = el("div");
      const select = el("select");
      select.ariaLabel = "Path " + tag;
      cases.forEach((c, j) => {
        const option = new Option(c.label, String(j));
        option.disabled = chosen.includes(j) && j !== chosen[i];
        select.add(option);
      });
      select.value = String(chosen[i]);
      select.onchange = () => {
        chosen[i] = Number(select.value);
        draw();
        panel.querySelectorAll("select")[i].focus();
      };
      line.append(el("b", tag), select);
      const trail = el("div", "", "case-trail");
      trail.append(el("code", "S" + route.root));
      for (const edge of route.edges)
        trail.append(el("span", "→"), el("code", space.edges[edge].label));
      if (route.edges.length)
        trail.append(el("span", "→"), el("code", "S" + id));
      const actions = el("div");
      const view = el("button", "Open path");
      view.ariaLabel = "Open path " + tag;
      view.onclick = () => open(route);
      actions.append(view);
      if (
        data?.assignments &&
        results[i].values.size &&
        data.byCheck?.[id]?.status === "failed"
      ) {
        const inspect = el("button", "Graph");
        inspect.ariaLabel = "Graph " + tag;
        inspect.onclick = () => graph(route, [...results[i].values.keys()]);
        actions.append(inspect);
      }
      card.append(line, trail, actions);
      cards.append(card);
    });
    const facts = results.map((r) => new Map(r.facts.map((f) => [f.key, f])));
    const unique = new Map(
      results.flatMap((r) => r.facts.map((f) => [f.key, f] as const)),
    );
    const common = [...unique.values()].filter((f) =>
      facts.every((m) => m.has(f.key)),
    );
    const summary = el("div", "", "case-shared");
    summary.setAttribute("aria-live", "polite");
    summary.append(
      el("h3", "Shared evidence"),
      el(
        "small",
        "Observed on every selected path. Other causes may also contribute.",
      ),
    );
    if (!common.length)
      summary.append(
        el(
          "p",
          data
            ? "No confirmed explanation in common."
            : "Re-run with the source to compare conditions and assignments.",
        ),
      );
    function tableFor(columns: Map<string, string>[], label: string) {
      const keys = new Set(columns.flatMap((m) => [...m.keys()]));
      if (!keys.size) return;
      const table = el("table");
      const head = table.createTHead().insertRow();
      head.append(
        el("th", label),
        ...columns.map((_, i) => el("th", "ABC"[i])),
      );
      const tbody = table.createTBody();
      for (const key of keys) {
        const values = columns.map((m) => m.get(key));
        const row = tbody.insertRow();
        row.classList.toggle("different", new Set(values).size > 1);
        row.append(el("th", key), ...values.map((v) => el("td", v ?? "—")));
      }
      return table;
    }
    let expanded = false;
    for (const f of common) {
      const row = el("details");
      row.dataset.kind = f.kind;
      const head = el("summary");
      head.append(el("b", names[f.kind]), el("code", f.label));
      row.append(head);
      const entries = facts.map((m) => [...m.get(f.key)!.occurrences]);
      const repeated = entries.some((items) => items.length > 1);
      for (const [i, items] of entries.entries()) {
        for (const [detail, inputs] of items) {
          const reads =
            repeated && inputs?.size
              ? " · Read " +
                [...inputs].map(([k, v]) => k + " = " + v).join(", ")
              : "";
          row.append(el("small", "ABC"[i] + " · " + detail + reads));
        }
      }
      if (f.kind === "assignment" && !repeated) {
        const reads = tableFor(
          entries.map((items) => items[0][1] ?? new Map()),
          "Read before write",
        );
        if (reads) {
          row.append(reads);
          row.open = !expanded;
          expanded = true;
        }
      }
      summary.append(row);
    }
    if (data && results.some((r) => r.partial))
      summary.append(
        el(
          "small",
          "Some inputs could not be traced. Only confirmed evidence is shown.",
          "case-note",
        ),
      );
    panel.append(summary);
    const values = tableFor(
      results.map((r) => r.values),
      data ? "Input" : "Field",
    );
    if (values) panel.append(el("h3", "Values at failure"), values);
    if (common.length < unique.size) {
      const diff = el("details", "", "case-other");
      diff.append(el("summary", "Evidence that differs"));
      for (const f of unique.values()) {
        const paths = facts.flatMap((m, i) => (m.has(f.key) ? ["ABC"[i]] : []));
        if (paths.length === facts.length) continue;
        const row = el("div");
        row.append(el("b", paths.join(" + ")), el("code", f.label));
        diff.append(row);
      }
      panel.append(diff);
    }
  }
  draw();
  return panel;
}
