import { compareSnapshots, type Snapshot } from "./session-diff.view";
import { parseSession, type Session } from "./session";

const prefix = "fukan.snapshot.";

function decode(raw: string): Snapshot | undefined {
  try {
    const { label, time, session } = JSON.parse(raw);
    if (typeof label !== "string" || !label.trim() || !Number.isFinite(time))
      return;
    return { label, time, session: parseSession(session) };
  } catch {
    return;
  }
}

export function savedSessions(
  dialog: HTMLDialogElement,
  read: () => Session | undefined,
  restore: (session: Session) => void,
  includeSource: () => boolean,
) {
  dialog.insertAdjacentHTML(
    "beforeend",
    `
    <div role="region" id="saved-sessions" aria-labelledby="saved-title">
      <div><h2 id="saved-title">Saved snapshots</h2><button type="button" disabled>Compare snapshots</button></div>
      <form>
        <input aria-label="Session name" placeholder="Session name" maxlength="80" required>
        <button class="primary">Save snapshot</button>
      </form>
      <small role="status"></small>
      <ul></ul>
    </div>`,
  );
  const section = dialog.querySelector("#saved-sessions")!;
  const form = section.querySelector("form")!;
  const name = form.querySelector("input")!;
  const notice = section.querySelector("small")!;
  const list = section.querySelector("ul")!;

  const compare = section.querySelector("button")!;
  let comparison: HTMLDialogElement | undefined;
  let cancelEdit: (() => void) | undefined;
  function refresh(message = "") {
    cancelEdit = undefined;
    list.replaceChildren();
    compare.disabled = true;
    compare.onclick = null;
    comparison?.close();
    comparison = undefined;
    try {
      const rows = [];
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix)) continue;
        const raw = localStorage.getItem(key);
        if (raw !== null) rows.push({ key, raw, copy: decode(raw) });
      }
      rows.sort((a, b) => (b.copy?.time ?? 0) - (a.copy?.time ?? 0));
      for (const row of rows) addRow(row.key, row.raw, row.copy);
      const copies = rows.flatMap(({ copy }) => (copy ? [copy] : []));
      if (copies.length >= 2) {
        compare.disabled = false;
        compare.onclick = () => {
          comparison = compareSnapshots(dialog, copies);
        };
      }
      notice.textContent =
        message ||
        (rows.length
          ? ""
          : "No snapshots yet. Save the current exploration to revisit it later.");
    } catch {
      notice.textContent =
        "Cannot read snapshots. Use Save session to download a file.";
    }
  }

  function addRow(key: string, raw: string, copy?: Snapshot) {
    const row = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = copy?.label ?? "Unreadable snapshot";
    const details = document.createElement("small");
    if (copy) {
      const { session, time } = copy;
      const rounds = session.validations?.length ?? 0;
      details.textContent = [
        session.name,
        "Step " + session.cursor,
        rounds + (rounds === 1 ? " validation round" : " validation rounds"),
        session.model ? "Source included" : "No source",
        new Date(time).toLocaleString(),
      ].join(" · ");
    }
    const actions = document.createElement("form");
    row.append(title, details, actions);
    list.append(row);

    async function change(label?: string) {
      function write() {
        if (localStorage.getItem(key) !== raw) {
          refresh(
            "This snapshot changed in another tab. Check it and try again.",
          );
          return;
        }
        if (label && copy)
          localStorage.setItem(key, JSON.stringify({ ...copy, label }));
        else localStorage.removeItem(key);
        refresh(label ? "Snapshot renamed." : "Snapshot deleted.");
        name.focus();
      }
      try {
        if (navigator.locks) await navigator.locks.request(key, write);
        else write();
      } catch {
        notice.textContent =
          "Could not update this snapshot. Check browser storage.";
      }
    }

    function button(text: string, click?: () => void) {
      const control = document.createElement("button");
      control.type = "button";
      control.textContent = text;
      if (click) control.onclick = click;
      actions.append(control);
      return control;
    }
    function edit() {
      cancelEdit?.();
      const controls = Array.from(actions.children);
      actions.replaceChildren();
      cancelEdit = () => {
        actions.replaceChildren(...controls);
        actions.onsubmit = null;
        cancelEdit = undefined;
      };
    }
    function cancel() {
      cancelEdit?.();
      actions.querySelector("button")?.focus();
    }
    if (copy) {
      button("Restore", () => restore(copy.session));
      button("Rename", () => {
        edit();
        const input = name.cloneNode() as HTMLInputElement;
        input.setAttribute("aria-label", "New session name");
        input.value = copy.label;
        actions.append(input);
        button("Save").type = "submit";
        button("Cancel", cancel);
        actions.onsubmit = (event) => {
          event.preventDefault();
          if (input.value.trim()) void change(input.value.trim());
          else input.focus();
        };
        input.select();
      });
    }
    button("Delete", () => {
      edit();
      button("Confirm delete", () => change()).className = "remove";
      const back = button("Cancel", cancel);
      back.focus();
    }).className = "remove";
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    const label = name.value.trim();
    if (!label) {
      notice.textContent = "Enter a session name.";
      name.focus();
      return;
    }
    const session = read();
    if (!session) {
      notice.textContent = "Open an exploration first.";
      return;
    }
    try {
      if (!includeSource()) delete session.model;
      const time = Date.now();
      const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
      localStorage.setItem(
        prefix + id,
        JSON.stringify({ label, time, session }),
      );
      name.value = "";
      refresh("Snapshot saved.");
    } catch {
      notice.textContent =
        "Could not save snapshot. Use Save session to download a file.";
    }
  };
  window.addEventListener("storage", (event) => {
    if (dialog.open && (event.key === null || event.key.startsWith(prefix)))
      refresh("Snapshots updated in another tab.");
  });
  return refresh;
}
