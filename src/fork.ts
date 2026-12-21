import { ArrowRight, GitFork, X, createElement } from "lucide";
import type { Space } from "./space";
import { fields, show, title } from "./trace";
import "./fork.css";

export function showFork(
  space: Space,
  id: number,
  edges: readonly number[],
  taken: ReadonlySet<number>,
  take: (edge: number) => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>("#fork")!;
  const heading = document.createElement("div");
  const name = document.createElement("h2");
  name.textContent = "Branch outcomes";
  const close = document.createElement("button");
  close.ariaLabel = "Close outcomes";
  close.append(createElement(X, { width: 17, height: 17 }));
  close.onclick = () => dialog.close();
  heading.append(
    createElement(GitFork, { width: 19, height: 19 }),
    name,
    close,
  );
  const scroller = document.createElement("div");
  const table = document.createElement("table");
  const group = document.createElement("colgroup");
  group.append(document.createElement("col"));
  table.append(group);
  const head = table.createTHead().insertRow();
  const label = document.createElement("th");
  label.textContent = "Changed fields";
  head.append(label);
  table.style.minWidth = (2 + edges.length) * 84 + "px";

  const columns = [undefined, ...edges].map((index) => {
    const to = index === undefined ? id : space.edges[index].to;
    const state = space.nodes[to].state;
    const col = document.createElement("col");
    group.append(col);
    const cell = document.createElement("th");
    cell.scope = "col";
    const destination = document.createElement("strong");
    destination.textContent = title(state, to);
    const meta = document.createElement("small");
    meta.textContent = "S" + to;
    if (index === undefined) {
      const current = document.createElement("b");
      current.textContent = "Current";
      cell.append(current);
    } else {
      const button = document.createElement("button");
      const action = space.edges[index].label;
      button.ariaLabel = "Take " + action;
      button.textContent = action;
      button.append(createElement(ArrowRight, { width: 14, height: 14 }));
      button.onclick = () => {
        dialog.close();
        take(index);
      };
      cell.append(button);
      if (taken.has(index)) meta.append(" · Tried");
    }
    if (space.check?.violations.includes(to)) {
      meta.className = "violation";
      meta.append(" · Violates " + space.check.name);
    }
    cell.append(destination, meta);
    head.append(cell);
    return fields(state);
  });
  const body = table.createTBody();
  const keys = new Set(columns.flatMap((values) => [...values.keys()]));
  for (const key of keys) {
    const values = columns.map((column) => show(column.get(key)));
    if (values.every((value) => value === values[0])) continue;
    const row = body.insertRow();
    const field = document.createElement("th");
    field.scope = "row";
    const prefix = key.lastIndexOf(".") + 1;
    if (prefix)
      field.append(key.slice(0, prefix), document.createElement("wbr"));
    field.append(key.slice(prefix));
    row.append(field);
    for (const value of values) {
      const cell = row.insertCell();
      const code = document.createElement("code");
      code.textContent = value;
      if (value !== values[0]) code.className = "changed";
      cell.append(code);
    }
  }
  if (!body.rows.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = columns.length + 1;
    cell.textContent = "No fields change";
  }
  function highlight(target: EventTarget | null) {
    const cell = target instanceof Element ? target.closest("td,th") : null;
    group.querySelector(".active")?.classList.remove("active");
    if (cell instanceof HTMLTableCellElement && cell.cellIndex > 1)
      group.children[cell.cellIndex].classList.add("active");
  }
  table.onmouseover = (e) => highlight(e.target);
  table.addEventListener("focusin", (e) => highlight(e.target));
  table.onmouseleave = () => highlight(document.activeElement);
  table.addEventListener("focusout", () => highlight(null));
  scroller.append(table);
  dialog.replaceChildren(heading, scroller);
  dialog.showModal();
}
