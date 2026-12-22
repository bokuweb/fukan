import { savedSessions } from "./saved-sessions";
import { parseSession, type Session } from "./session";
import "./autosave.css";

const key = "fukan.autosave";
const preference = "fukan.autosave.mode";

export function autosave(
  read: () => Session | undefined,
  restore: (session: Session) => void,
) {
  const trigger = document.querySelector<HTMLButtonElement>("#autosave")!;
  const dialog = document.querySelector<HTMLDialogElement>("#autosave-dialog")!;
  const status = dialog.querySelector("p")!;
  const mode = dialog.querySelector("select")!;
  const resume = dialog.querySelector<HTMLButtonElement>("#resume-local")!;
  const clear = dialog.querySelector<HTMLButtonElement>("#forget-local")!;
  let pending: number | undefined;
  let error = "";
  let saved: Session | undefined;
  let stamp = 0;
  let removal: string | null | undefined;
  function disarm() {
    removal = undefined;
    clear.textContent = "Forget copy";
  }
  let protectDemo = false;

  function showStatus() {
    trigger.dataset.state = error
      ? "error"
      : mode.value === "off"
        ? "off"
        : saved
          ? "saved"
          : "ready";
    trigger.title =
      "Browser sessions · " +
      (error ||
        (mode.value === "off"
          ? "Autosave off"
          : saved
            ? "Saved in this browser · " + saved.name
            : "Autosave ready"));
    status.textContent =
      error ||
      (saved
        ? saved.name +
          " · Step " +
          saved.cursor +
          " · " +
          (saved.validations?.length ?? 0) +
          ((saved.validations?.length ?? 0) === 1
            ? " validation round"
            : " validation rounds") +
          (saved.model ? " · Source included" : " · No source") +
          " · " +
          new Date(stamp).toLocaleString()
        : "No recovery copy saved.");
    resume.disabled = !saved;
    clear.disabled = !saved && !error;
  }
  function load() {
    saved = undefined;
    error = "";
    try {
      mode.value = localStorage.getItem(preference) ?? "map";
      if (!mode.value) mode.value = "map";
      const raw = localStorage.getItem(key);
      if (raw) {
        const value = JSON.parse(raw);
        saved = parseSession(value.session);
        stamp = value.time;
      }
    } catch {
      error = "Cannot read the browser copy. You can still use session files.";
    }
    showStatus();
  }
  load();
  function interact(event: Event) {
    if (!protectDemo || !event.isTrusted || !(event.target instanceof Element))
      return;
    if (event.target.closest("#autosave,#autosave-dialog,.theme")) return;
    if (
      event instanceof KeyboardEvent &&
      !["ArrowLeft", "ArrowRight", "Enter", " "].includes(event.key)
    )
      return;
    protectDemo = false;
  }
  document.addEventListener("click", interact, true);
  document.addEventListener("keydown", interact, true);

  function flush() {
    if (pending === undefined) return;
    clearTimeout(pending);
    pending = undefined;
    const session = read();
    if (!session) return;
    try {
      const setting = localStorage.getItem(preference);
      if (setting === "off") return;
      if (setting !== "source") delete session.model;
      const time = Date.now();
      localStorage.setItem(key, JSON.stringify({ time, session }));
      stamp = time;
      saved = session;
      error = "";
    } catch {
      error =
        "Could not autosave. Use Save session to keep your latest changes.";
    }
    showStatus();
  }
  function schedule() {
    if (protectDemo || mode.value === "off") return;
    clearTimeout(pending);
    pending = window.setTimeout(flush, 300);
  }
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== key && event.key !== preference && event.key !== null)
      return;
    clearTimeout(pending);
    pending = undefined;
    load();
    disarm();
  });
  function openSession(session: Session) {
    dialog.close();
    protectDemo = false;
    restore(session);
  }
  const refresh = savedSessions(
    dialog,
    read,
    openSession,
    () =>
      mode.value === "source" && localStorage.getItem(preference) === "source",
  );
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  trigger.onclick = () => {
    flush();
    disarm();
    refresh();
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  resume.onclick = () => {
    if (saved) openSession(saved);
  };
  clear.onclick = () => {
    try {
      const copy = localStorage.getItem(key);
      if (removal === undefined) {
        removal = copy;
        clear.textContent = "Confirm removal";
        return;
      }
      if (removal === copy) localStorage.removeItem(key);
      load();
      disarm();
    } catch {
      error = "Could not remove the browser copy.";
      showStatus();
    }
  };
  mode.onchange = () => {
    disarm();
    try {
      localStorage.setItem(preference, mode.value);
      if (mode.value !== "source" && saved?.model) {
        const { model, ...session } = saved;
        localStorage.setItem(key, JSON.stringify({ time: stamp, session }));
        saved = session;
      }
      error = "";
      if (!protectDemo) {
        schedule();
        flush();
      }
    } catch {
      error = "Could not update browser storage. Use Save session instead.";
    }
    showStatus();
  };
  return {
    schedule,
    flush,
    startDemo() {
      protectDemo = !!saved;
    },
    finishDemo() {
      protectDemo = false;
    },
  };
}
