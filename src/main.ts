import "./style.css";
import order from "../examples/order.qnt?raw";
import example from "../examples/order.itf.json";
import { action, divergence, fields, show, trace } from "./trace";

import { drawGraph, focusStep } from "./graph";
import {
  createElement,
  FolderOpen,
  FileJson,
  PanelRight,
  Play,
  Pause,
  StepBack,
  StepForward,
  Download,
  FileCode2,
  Paperclip,
  ArrowRight,
  Terminal,
  RotateCcw,
} from "lucide";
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
let raw: unknown = example;
const rail = document.querySelector<HTMLInputElement>("#rail input")!;
const speed = document.querySelector<HTMLSelectElement>("#speed")!;
const play = document.querySelector<HTMLButtonElement>("#play")!;
const glyph = (icon: typeof Play) =>
  createElement(icon, {
    width: 16,
    height: 16,
    "stroke-width": 1.8,
    "aria-hidden": "true",
  });
for (const [id, icon] of Object.entries({
  open: FolderOpen,
  quint: Terminal,
  prev: StepBack,
  next: StepForward,
  download: Download,
  "file-icon": FileJson,
  "panel-icon": PanelRight,
  browse: FileCode2,
  demo: RotateCcw,
}))
  el(id).prepend(glyph(icon));
rail.oninput = () => select(rail.valueAsNumber);
el("download").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(raw, null, 2)], { type: "application/json" }),
  );
  link.download =
    name.replace(/(\.qnt|\.itf(\.json)?|\.json)$/i, "") + ".itf.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
function draw() {
  el("file").textContent = name;
  el("count").textContent =
    states.length + (states.length === 1 ? " state" : " states");
  drawGraph(states, issue?.step);
  rail.max = String(states.length - 1);
  rail.disabled = play.disabled = states.length === 1;
  el("ticks").innerHTML =
    states.length <= 32
      ? states
          .map((_, i) => `<i class="${issue?.step === i ? "fault" : ""}"></i>`)
          .join("")
      : "";
  el("failure").innerHTML = issue
    ? `<button data-i="${issue.step}">↗ Step ${issue.step} · ${escape(issue.law)}</button><p>${escape(issue.path || "/")}</p>Expected <code>${escape(show(issue.expected))}</code><br>Actual <code>${escape(show(issue.actual))}</code>`
    : "";
  el("attach").textContent = issue ? "Remove report" : "Attach Tenkei report";
  if (!issue) el("attach").prepend(glyph(Paperclip));
  select(index);
}
function select(i: number, playing = false) {
  if (!playing || i >= states.length - 1) stop();
  index = Math.min(states.length - 1, Math.max(0, i));
  const state = states[index];
  el("step").textContent = "Step " + index;
  el("command").textContent = action(state, index);
  inspect();
  el("position").textContent = "Step " + index + " / " + (states.length - 1);
  rail.value = String(index);
  el("rail").style.setProperty(
    "--progress",
    (100 * index) / Math.max(1, states.length - 1) + "%",
  );
  el("ticks")
    .querySelectorAll("i")
    .forEach((tick, i) => tick.classList.toggle("done", i <= index));
  document.querySelector<HTMLButtonElement>("#prev")!.disabled = index === 0;
  document.querySelector<HTMLButtonElement>("#next")!.disabled =
    index === states.length - 1;
  focusStep(index);
}
const filter = el("filter");
filter.onclick = () => {
  filter.ariaPressed = String(filter.ariaPressed !== "true");
  inspect();
};
function inspect() {
  const before = fields(states[index - 1] ?? {}),
    after = fields(states[index]);
  const keys = new Set([...after.keys(), ...before.keys()]);
  const changesOnly = index > 0 && filter.ariaPressed === "true";
  filter.hidden = index === 0;
  const rows = [];
  let count = 0;
  for (const k of keys) {
    const a = show(before.get(k)),
      b = show(after.get(k));
    const changed = index > 0 && a !== b;
    if (changed) count++;
    if (!changed && changesOnly) continue;
    const pair = changed
      ? `<del>${escape(a)}</del>${glyph(ArrowRight).outerHTML}<mark>${escape(b)}</mark>`
      : escape(b);
    rows.push(
      `<div class="field"><code>${escape(k)}</code><code>${pair}</code></div>`,
    );
  }
  filter.textContent = "Changes " + count;
  el("detail").innerHTML =
    rows.join("") ||
    `<p>${changesOnly ? "No changes in this step." : "No variables."}</p>`;
}
function stop() {
  clearInterval(timer);
  timer = undefined;
  play.replaceChildren(glyph(Play), "Play");
}
function start() {
  stop();
  play.replaceChildren(glyph(Pause), "Pause");
  timer = window.setInterval(
    () => select(index + 1, true),
    1100 / Number(speed.value),
  );
}
speed.onchange = () => {
  if (timer) start();
};
play.onclick = () => {
  if (timer) return stop();
  if (index === states.length - 1) select(0);
  start();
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
    e.target instanceof HTMLSelectElement ||
    e.metaKey ||
    e.altKey ||
    e.ctrlKey
  )
    return;
  if (e.code === "Space" && e.target === document.body) {
    e.preventDefault();
    if (!e.repeat) play.click();
  }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    select(index + (e.key === "ArrowLeft" ? -1 : 1));
  }
};
function load(data: unknown, filename: string) {
  const parsed = trace(data);
  parsed.forEach((s) => show(s));
  raw = data;
  filter.ariaPressed = "false";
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
const lines = el("lines");
const browse = document.querySelector<HTMLButtonElement>("#browse")!;
function lineNumbers() {
  const count = source.value.split("\n").length;
  lines.textContent = Array.from({ length: count }, (_, i) => i + 1).join("\n");
  lines.scrollTop = source.scrollTop;
}
source.oninput = lineNumbers;
source.onscroll = () => {
  lines.scrollTop = source.scrollTop;
};
source.onkeydown = (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    run.click();
  }
};
source.value = order;
lineNumbers();

function busy(label?: string) {
  for (const control of [source, model, browse, steps, run])
    control.disabled = !!label;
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
browse.onclick = () => {
  model.value = "";
  model.click();
};
model.onchange = async () => {
  const file = model.files?.[0];
  if (!file) return;
  busy("Reading…");
  try {
    const contents = await file.text();
    if (!dialog.open) {
      busy();
      return;
    }
    source.value = contents;
    source.scrollTop = source.scrollLeft = 0;
    lineNumbers();
    el("source-name").textContent = filename = file.name;
    busy();
  } catch (error) {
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
