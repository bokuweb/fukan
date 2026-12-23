import { withDiskFile } from "./disk-storage";
import type { DiskProgress, DiskResult } from "./disk-search";
import type { Strategy } from "./strategy";
import type { Session } from "./session";
import { describe } from "./target";
import "./disk.css";

const dialog = document.querySelector<HTMLDialogElement>("#disk-search")!;
const title = dialog.querySelector("h2")!;
const status = dialog.querySelector<HTMLElement>('[role="status"]')!;
const meter = dialog.querySelector("progress")!;
const values = dialog.querySelectorAll("dd");
const preview = dialog.querySelector("pre")!;
const path = dialog.querySelector("input")!;
const step = dialog.querySelector("output")!;
const save = dialog.querySelector<HTMLButtonElement>("#disk-download")!;
const dismiss = dialog.querySelector<HTMLButtonElement>("#disk-dismiss")!;

function paint({ states, expanded, depth, bytes, violations }: DiskProgress) {
  values[0].textContent = states.toLocaleString();
  values[1].textContent = String(depth);
  values[2].textContent = (bytes / 1048576).toFixed(1) + " MiB";
  meter.value = expanded;
  status.textContent =
    expanded.toLocaleString() +
    " of " +
    meter.max.toLocaleString() +
    " expanded · " +
    violations.toLocaleString() +
    (violations === 1 ? " violation" : " violations");
}

export async function openDiskSearch(
  model: NonNullable<Session["model"]>,
  invariant: string | undefined,
  strategy: Strategy,
  download: (data: unknown) => void,
) {
  let done: (() => void) | undefined;
  let worker: Worker | undefined;
  let closed = false;
  let fallback: number | undefined;
  function release() {
    clearTimeout(fallback);
    worker?.terminate();
    worker = undefined;
    done?.();
  }
  function close() {
    closed = true;
    window.removeEventListener("pagehide", close);
    save.onclick = path.oninput = null;
    if (worker) fallback = window.setTimeout(release, 4000);
    else release();
    dialog.close();
  }
  function finish(text: string) {
    release();
    title.textContent = text;
    dismiss.textContent = "Close";
  }
  function fail(error: string) {
    if (closed) return release();
    finish("Disk search stopped");
    status.textContent = error + " Your map is unchanged.";
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  dismiss.onclick = close;
  window.addEventListener("pagehide", close);
  title.textContent = "Searching on disk…";
  dialog.querySelector(".disk-goal")!.textContent = describe(strategy.goal);
  meter.max = strategy.budget;
  paint({ states: 0, depth: 0, bytes: 0, expanded: 0, violations: 0 });
  preview.textContent = "";
  path.parentElement!.hidden = preview.hidden = save.hidden = true;
  dismiss.textContent = "Cancel";
  dialog.showModal();
  try {
    await withDiskFile(async (file) => {
      if (closed) return;
      const completed = new Promise<void>((resolve) => {
        done = resolve;
      });
      worker = new Worker(new URL("./quint.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onerror = (e) => fail(e.message || "Worker unavailable.");
      worker.onmessage = ({
        data,
      }: MessageEvent<
        DiskResult | { progress: DiskProgress } | { error: string }
      >) => {
        if ("progress" in data) {
          worker?.postMessage({ pause: closed });
          if (!closed) paint(data.progress);
          return;
        }
        if (closed) return release();
        if ("error" in data) return fail(data.error);
        paint(data);
        finish(
          {
            match: "Match at depth " + data.depth,
            limited: "Exploration limit reached",
            exhausted: "No match in reachable states",
            budget: "Expansion budget reached",
          }[data.reason],
        );
        if (data.trace) {
          const trace = data.trace;
          path.parentElement!.hidden = preview.hidden = save.hidden = false;
          path.max = String(trace.states.length - 1);
          path.value = path.max;
          function inspect() {
            step.textContent = "Step " + path.value + " / " + path.max;
            preview.textContent = JSON.stringify(
              trace.states[path.valueAsNumber],
              null,
              2,
            );
          }
          path.oninput = inspect;
          inspect();
          save.onclick = () => download(trace);
        }
      };
      worker.postMessage({
        files: model.files,
        entry: model.entry,
        maxSteps: model.maxSteps,
        explore: true,
        invariant,
        strategy,
        disk: file,
      });
      await completed;
    });
  } catch (error) {
    fail(String(error));
  }
}
