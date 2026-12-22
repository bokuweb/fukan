import { overlayView } from "./state-overlay.view";
import { sessionDiff } from "./session-diff";
import type { Session } from "./session";

export type Snapshot = { label: string; time: number; session: Session };

export function compareSnapshots(
  dialog: HTMLDialogElement,
  copies: Snapshot[],
) {
  const panel = document.createElement("dialog");
  panel.id = "session-diff";
  panel.setAttribute("aria-labelledby", "diff-title");
  panel.innerHTML = `
    <form method="dialog"><h2 id="diff-title">Compare snapshots</h2><button>Close</button></form>
    <div class="pair">
      <label>Before<select aria-label="Before"></select><small></small></label>
      <button type="button">Swap</button>
      <label>After<select aria-label="After"></select><small></small></label>
    </div>
    <div class="graph-host"></div>
    <article aria-live="polite"></article>`;
  dialog.append(panel);
  const [before, after] = panel.querySelectorAll("select");
  const [left, right] = panel.querySelectorAll("small");
  const swap = panel.querySelector<HTMLButtonElement>(".pair button")!;
  const result = panel.querySelector("article")!;

  panel.onclose = () => panel.remove();
  for (const select of [before, after]) {
    select.replaceChildren(
      ...copies.map(
        ({ label, time }, i) =>
          new Option(
            "#" +
              (i + 1) +
              " " +
              label +
              (time ? " · " + new Date(time).toLocaleString() : ""),
            String(i),
          ),
      ),
    );
  }
  before.selectedIndex = 1;
  after.selectedIndex = 0;

  function render() {
    const a = copies[before.selectedIndex].session;
    const b = copies[after.selectedIndex].session;
    const describe = (s: Session) =>
      [s.name, "Step " + s.cursor, s.space.check?.name ?? "No invariant"].join(
        " · ",
      );
    left.textContent = describe(a);
    right.textContent = describe(b);
    result.replaceChildren();
    const host = panel.querySelector(".graph-host")!;
    host.replaceChildren();
    if (before.value === after.value) {
      result.textContent = "Choose two different snapshots.";
      return;
    }
    let diff;
    try {
      diff = sessionDiff(a, b);
      host.append(overlayView(a.space, b.space));
    } catch {
      result.textContent =
        "Cannot read the selected values. Choose another snapshot.";
      return;
    }
    const { counts, changes } = diff;
    result.innerHTML = `
         <table><thead><tr><th>Map</th><th>Before</th><th>After</th><th>Change</th></tr></thead><tbody></tbody></table>
         <h3>Selected variables</h3>`;
    const body = result.querySelector("tbody")!;
    for (const { name, before, after, delta } of counts) {
      const row = body.insertRow();
      row.append(document.createElement("th"));
      row.cells[0].textContent = name;
      row.insertCell().textContent = before?.toString() ?? "N/A";
      row.insertCell().textContent = after?.toString() ?? "N/A";
      const cell = row.insertCell();
      cell.textContent =
        delta === undefined ? "—" : (delta > 0 ? "+" : "") + delta;
      if (delta) {
        cell.className = "changed";
        if (name === "Violations")
          cell.className = delta > 0 ? "worse" : "better";
      }
    }
    if (!changes.length) {
      result.append("No variable changes at these steps.");
    }
    for (const { name, before, after } of changes) {
      const line = document.createElement("div");
      line.innerHTML = "<b></b><code></code><span>→</span><code></code>";
      line.children[0].textContent = name;
      line.children[1].textContent = before;
      line.children[3].textContent = after;
      result.append(line);
    }
  }
  before.onchange = after.onchange = render;
  swap.onclick = () => {
    [before.value, after.value] = [after.value, before.value];
    render();
  };
  render();
  panel.showModal();
  panel.scrollTop = 0;
  return panel;
}
