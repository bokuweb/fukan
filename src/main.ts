import "./style.css";
import order from "../examples/order.qnt?raw";
import example from "../examples/order.itf.json";
import { action, divergence, fields, show, title, trace } from "./trace";

const el = (id: string) => document.getElementById(id)!;
const input = document.querySelector<HTMLInputElement>("header input")!;
const escape = (v: string) =>
  v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
let states = trace(example),
  index = 2,
  timer: number | undefined;
let issue: ReturnType<typeof divergence> | undefined;
let name = "order.itf.json";
function draw() {
  el("file").textContent = name;
  el("count").textContent = states.length + " steps · Recorded trace";
  el("graph").innerHTML = states
    .map((state, i) => {
      const row = Math.floor(i / 3),
        reverse = row % 2 === 1;
      const col = reverse ? 3 - (i % 3) : 1 + (i % 3);
      const direction = i % 3 === 2 ? "down" : reverse ? "left" : "right";
      const cmd = states[i + 1] ? escape(action(states[i + 1], i + 1)) : "";
      return `<div class="cell ${direction}" style="grid-row:${row + 1};grid-column:${col}">
 <button data-i="${i}" class="${issue?.step === i ? "bad" : ""}"><small>STEP ${String(i).padStart(2, "0")}</small><b title="${escape(title(state, i))}">${escape(title(state, i))}</b></button>
 ${i + 1 < states.length ? `<span><em title="${cmd}">${cmd}</em></span>` : ""}</div>`;
    })
    .join("");
  el("rail").innerHTML =
    '<input aria-label="Trace step" type="range" min="0" max="' +
    (states.length - 1) +
    '">';
  el("rail").querySelector("input")!.oninput = (e) =>
    select(Number((e.target as HTMLInputElement).value));
  el("failure").innerHTML = issue
    ? `<button data-i="${issue.step}">↗ Step ${issue.step} · ${escape(issue.law)}</button><p>${escape(issue.path || "/")}</p>Expected <code>${escape(show(issue.expected))}</code><br>Actual <code>${escape(show(issue.actual))}</code>`
    : "";
  el("attach").textContent = issue
    ? "Remove report"
    : "＋ Attach Tenkei report";
  select(index);
}
function select(i: number, playing = false) {
  if (!playing || i >= states.length - 1) stop();
  index = Math.min(states.length - 1, Math.max(0, i));
  const state = states[index];
  const before = fields(states[index - 1] ?? {}),
    after = fields(state);
  const keys = new Set([...after.keys(), ...before.keys()]);
  el("step").textContent = "Step " + index;
  el("detail").innerHTML =
    `<small>COMMAND</small><h2>${escape(action(state, index))}</h2>
 <div class="labels"><small>VARIABLE</small><small>${index ? "PREVIOUS → NOW" : "INITIAL"}</small></div>` +
    [...keys]
      .map((k) => {
        const a = show(before.get(k)),
          b = show(after.get(k));
        const changed = index > 0 && a !== b;
        return `<div class="field"><code>${escape(k)}</code><code>${changed ? `<del>${escape(a)}</del> → <mark>${escape(b)}</mark>` : escape(b)}</code></div>`;
      })
      .join("");
  el("position").textContent = "Step " + index + " / " + (states.length - 1);
  el("rail").querySelector("input")!.value = String(index);
  document.querySelector(".selected")?.classList.remove("selected");
  const active = el("graph").querySelector<HTMLElement>(`[data-i="${index}"]`)!;
  active.classList.add("selected");
  const canvas = el("canvas");
  canvas.scrollTop =
    active.offsetTop + active.offsetHeight / 2 - canvas.clientHeight / 2;
  canvas.scrollLeft =
    active.offsetLeft + active.offsetWidth / 2 - canvas.clientWidth / 2;
}
function stop() {
  clearInterval(timer);
  timer = undefined;
  el("play").textContent = "Play";
}
el("play").onclick = () => {
  if (timer) return stop();
  if (index === states.length - 1) select(0);
  if (states.length < 2) return;
  el("play").textContent = "Pause";
  timer = window.setInterval(() => select(index + 1, true), 1100);
};
el("prev").onclick = () => select(index - 1);
el("next").onclick = () => select(index + 1);
document.addEventListener("click", (e) => {
  const btn = (e.target as Element).closest<HTMLElement>("[data-i]");
  if (btn) select(Number(btn.dataset.i));
});
document.onkeydown = (e) => {
  if (
    dialog.open ||
    e.target instanceof HTMLInputElement ||
    e.metaKey ||
    e.altKey ||
    e.ctrlKey
  )
    return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    select(index + (e.key === "ArrowLeft" ? -1 : 1));
  }
};
function load(data: unknown, filename: string) {
  const parsed = trace(data);
  parsed.forEach((s) => show(s));
  states = parsed;
  name = filename;
  issue = undefined;
  index = 0;
  el("error").hidden = true;
  draw();
}
el("demo").onclick = () => load(example, "order.itf.json");
function choose(report: boolean) {
  stop();
  input.value = "";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (report) {
        issue = divergence(data, states);
        index = issue.step;
        draw();
      } else load(data, file.name);
      el("error").hidden = true;
    } catch (e) {
      el("error").hidden = false;
      el("error").textContent =
        e instanceof SyntaxError
          ? "Invalid JSON. Check the selected file."
          : String(e);
    }
  };
  input.click();
}
el("open").onclick = () => choose(false);
el("attach").onclick = () => {
  if (issue) {
    issue = undefined;
    draw();
  } else choose(true);
};

type QuintResult = { trace: unknown } | { error: string };
const dialog = document.querySelector("dialog")!;
const source = el("source") as HTMLTextAreaElement;
const model = el("model") as HTMLInputElement;
const steps = el("steps") as HTMLInputElement;
const run = el("run") as HTMLButtonElement;
const quintError = el("quint-error");
let filename = "order.qnt";
source.value = order;

function busy(label?: string) {
  source.disabled = model.disabled = steps.disabled = run.disabled = !!label;
  run.textContent = label ?? "Run";
  quintError.hidden = true;
}
function fail(message: string) {
  quintError.textContent = message;
  quintError.hidden = false;
}
el("quint").onclick = () => {
  stop();
  quintError.hidden = true;
  dialog.showModal();
};
model.onchange = async () => {
  const file = model.files?.[0];
  if (!file) return;
  busy("Reading…");
  try {
    source.value = await file.text();
    filename = file.name;
    busy();
  } catch (error) {
    model.value = "";
    busy();
    fail(String(error));
  }
};

let active: { worker: Worker; timeout: number } | undefined;
function finish() {
  if (!active) return;
  clearTimeout(active.timeout);
  active.worker.terminate();
  active = undefined;
  busy();
}
dialog.oncancel = finish;
el("cancel").onclick = () => {
  finish();
  dialog.close();
};
dialog.querySelector("form")!.onsubmit = (event) => {
  event.preventDefault();
  if (run.disabled) return;
  try {
    const worker = new Worker(new URL("./quint.worker.ts", import.meta.url), {
      type: "module",
    });
    busy("Running…");
    const complete = (result: QuintResult) => {
      if (worker !== active?.worker) return;
      finish();
      if ("error" in result) return fail(result.error);
      try {
        load(result.trace, filename);
        dialog.close();
      } catch (error) {
        fail(String(error));
      }
    };
    active = {
      worker,
      timeout: window.setTimeout(
        () => complete({ error: "Quint timed out. Try fewer steps." }),
        30000,
      ),
    };
    worker.onerror = (e) =>
      complete({ error: e.message || "Quint failed to start." });
    worker.onmessage = ({ data }: MessageEvent<QuintResult>) => complete(data);
    worker.postMessage({ source: source.value, maxSteps: steps.valueAsNumber });
  } catch (error) {
    finish();
    fail(String(error));
  }
};
draw();
