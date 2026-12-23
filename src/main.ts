import { drawLiveGraph } from "./live-graph";
import type { SearchProgress } from "./search-progress";
import atlas from "../examples/atlas.qnt?raw";
import { compareSnapshots } from "./session-diff.view";
import sampleCheckout from "../examples/checkout.fukan.json?raw";
import type { Checkpoint } from "./session";
import releaseWindow from "../examples/release-window.qnt?raw";
import type { AutoSummary, RoundProgress } from "./auto-validation";
import type { ValidationEntry } from "./validation";
import dispatchChecks from "../examples/dispatch-checks.qnt?raw";
import { autosave } from "./autosave";
import { termsOf } from "./passing-condition";
import {
  validationRoundSize,
  maxValidations,
  recordValidation,
  validateCondition,
} from "./validation";
import audit from "../examples/audit.qnt?raw";
import invoices from "../examples/failures.qnt?raw";
import approval from "../examples/approval.qnt?raw";
import billing from "../examples/billing.qnt?raw";
import deploy from "../examples/deploy.qnt?raw";
import access from "../examples/access.qnt?raw";
import reserve from "../examples/future.qnt?raw";
import release from "../examples/release.qnt?raw";
import type { Strategy, SearchResult, Continuation } from "./strategy";
import { describe, openTarget, resetTarget, showResult } from "./target";
import frontier from "../examples/frontier.qnt?raw";
import { canExpand } from "./frontier";
import "./style.css";
import { flowPanel } from "./flow";
import { watch, showValue } from "./watch";
import "./motion.css";
import "./session.css";
import { parseSession, resumeSession, type Session } from "./session";
import guards from "../examples/guards.qnt?raw";
import dispatch from "../examples/dispatch.qnt?raw";
import type { RunPlan } from "./guide-run";
import checkout from "../examples/checkout.qnt?raw";
import { showStructure } from "./structure";
import type { Project } from "./structure";
import warehouse from "../examples/warehouse.qnt?raw";
import type { Provenance, Runtime } from "./provenance";
import type { Space } from "./space";
import { mount, type Continuity } from "./explorer";
import order from "../examples/order.qnt?raw";
import example from "../examples/order.itf.json";
import {
  action,
  divergence,
  divergences,
  commandLabel,
  coverage,
  type Coverage,
  type Divergence,
  fields,
  show,
  trace,
  record,
  title,
} from "./trace";

import { drawGraph, focusStep } from "./graph";
import {
  createElement,
  FolderOpen,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Bookmark,
  FileJson,
  PanelRight,
  Activity,
  Play,
  Pause,
  StepBack,
  StepForward,
  Download,
  HardDrive,
  Save,
  FileCode2,
  Paperclip,
  ArrowRight,
  Terminal,
  RotateCcw,
  Search,
  Undo2,
  Redo2,
  GitCompare,
  Columns2,
  Network,
  GitBranch,
  Split,
  FastForward,
  Route,
  ChartNoAxesCombined,
  Target,
  X,
} from "lucide";
import { drawLanes } from "./lanes";
import type { State } from "./trace";
import "./theme";
import { gallery } from "./gallery";
import "./workspace.css";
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
let issue: Divergence | undefined;
type Batch = {
  /** Executed histories in run order, followed by reference traces. */
  traces: { name: string; data: unknown }[];
  executed: number;
  issues?: Divergence[];
  coverage?: Coverage;
};
let batch: Batch | undefined;
const historyPicker = document.querySelector<HTMLSelectElement>("#history")!;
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
  examples: LayoutGrid,
  focus: Maximize2,
  breakpoint: Bookmark,
  quint: Terminal,
  prev: StepBack,
  next: StepForward,
  download: Download,
  autosave: HardDrive,
  "save-session": Save,
  "save-model": FileCode2,
  "restore-model": RotateCcw,
  "extend-model": GitBranch,
  "file-icon": FileJson,
  "panel-icon": PanelRight,
  browse: FileCode2,
  demo: RotateCcw,
  reset: RotateCcw,
  undo: Undo2,
  redo: Redo2,
  "compare-view": GitCompare,
  find: Search,
  target: Target,
  "target-title": Target,
  "clear-search": X,
  "close-target": X,
  "run-search": Search,
  outcomes: Columns2,
  sample: GitBranch,
  "space-view": Network,
  "guide-view": Split,
  "source-toggle": FileCode2,
  structure: Network,
  "trace-view": Route,
  "values-view": ChartNoAxesCombined,
}))
  el(id).prepend(glyph(icon));
rail.oninput = () => select(rail.valueAsNumber);
function download(data: unknown, suffix: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  link.download = name.replace(/(\.qnt|\.itf(\.json)?|\.json)$/i, "") + suffix;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
el("download").onclick = () => download(raw, ".itf.json");
let snapshot: Session["model"];
function currentSession(): Session {
  return { format: "fukan/1", name, view, watched, ...explorer!.snapshot() };
}
const local = autosave(
  () => (explorer ? { ...currentSession(), model: snapshot } : undefined),
  (saved) => {
    stop();
    openSpace(saved.space, saved.name, saved);
    notifySession("Restored from this browser · Step " + saved.cursor);
  },
);
el("pin").addEventListener("click", () => local.schedule());
document.addEventListener(
  "beforetoggle",
  (e) => {
    if (
      e.target instanceof HTMLDialogElement &&
      e.target.id === "full-graph" &&
      e.newState === "open"
    )
      stop();
  },
  true,
);
el("autosave").addEventListener("click", () => stop());
function saveSession(includeSource: boolean) {
  if (!explorer) return;
  stop();
  const session = currentSession();
  if (includeSource) session.model = snapshot;
  download(session, ".fukan.json");
  notifySession(
    includeSource
      ? "Session includes Quint source"
      : "Session download started",
  );
}
el("save-session").onclick = () => saveSession(false);
el("save-model").onclick = () => saveSession(true);
let noticeTimer: number | undefined;
function notifySession(text: string) {
  const notice = el("session-notice");
  notice.textContent = text;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    notice.hidden = true;
  }, 2400);
}
let explorer: ReturnType<typeof mount> | undefined;
const modes = ["space", "guide", "trace", "values", "compare"] as const;
type View = (typeof modes)[number];
let view: View = "trace";
let focusLanes: ((index: number) => void) | undefined;
function switchView(next: View) {
  view = next;
  el("view-name").textContent = {
    space: "State map",
    guide: "Guide",
    trace: "Execution path",
    values: "Variable history",
    compare: "Compare paths",
  }[view];
  el("map").hidden = el("spacebar").hidden = view !== "space";
  el("itinerary").hidden = view !== "guide";
  el("guide").hidden = el("guide-tools").hidden = view !== "guide";
  el("canvas").hidden = view !== "trace";
  el("lanes").hidden = view !== "values";
  el("comparison").hidden = view !== "compare";
  for (const mode of modes) {
    el(mode + "-view").ariaPressed = String(view === mode);
  }
}
for (const mode of modes) {
  el(mode + "-view").onclick = () => {
    if (mode === "compare") explorer?.pin();
    switchView(mode);
    draw();
  };
}
let watched: string | undefined;
let timeline: ReturnType<typeof watch> | undefined;
function pathValues() {
  if (view === "trace")
    el("graph")
      .querySelectorAll<HTMLButtonElement>("button")
      .forEach((card, i) => showValue(card, states[i], watched));
}
function showWatch(key?: string) {
  watched = key;
  explorer?.watch(key);
  const strip = el("watch");
  strip.hidden = key === undefined;
  strip.replaceChildren();
  timeline =
    key === undefined
      ? undefined
      : watch(states, key, select, () => {
          showWatch();
          pathValues();
          inspect();
        });
  timeline?.focus(index);
}
el("detail").onclick = (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>(
    "button[data-watch]",
  );
  if (!button) return;
  const key = button.dataset.watch;
  stop();
  showWatch(key === watched ? undefined : key);
  local.schedule();
  pathValues();
  for (const item of el("detail").querySelectorAll<HTMLButtonElement>(
    "button[data-watch]",
  ))
    item.ariaPressed = String(item.dataset.watch === watched);
};
function draw() {
  for (const id of [
    "space-view",
    "guide-view",
    "journey",
    "branch",
    "compare-view",
    "save-session",
  ])
    el(id).hidden = !explorer;
  for (const id of [
    "sample",
    "count",
    "command-label",
    "command",
    "trace-state",
    "rail",
  ])
    el(id).hidden = !!explorer;
  el("file").textContent = name;
  el("count").textContent =
    states.length + (states.length === 1 ? " state" : " states");
  if (view === "trace") drawGraph(states, issue?.step, explorer?.labels());
  pathValues();
  focusLanes = view === "values" ? drawLanes(states, issue?.step) : undefined;
  rail.max = String(states.length - 1);
  rail.disabled = play.disabled = states.length === 1;
  el("ticks").innerHTML =
    states.length <= 32
      ? states
          .map((_, i) => `<i class="${issue?.step === i ? "fault" : ""}"></i>`)
          .join("")
      : "";
  el("failure").innerHTML = issue
    ? `<button data-i="${issue.step}">↗ Step ${issue.step} · ${escape(issue.law)}</button><p>${escape(issue.path || "/")}</p>Expected <code>${escape(show(issue.expected))}</code><br>${issue.driverError === undefined ? `Actual <code>${escape(show(issue.actual))}</code>` : `Driver error <code>${escape(issue.driverError)}</code>`}`
    : "";
  el("histories").hidden = !batch;
  el("gaps").hidden = !batch?.coverage;
  el("attach").hidden = !!batch?.issues;
  el("attach").textContent = issue ? "Remove report" : "Attach Tenkei report";
  if (!issue) el("attach").prepend(glyph(Paperclip));
  select(index);
  paintStops();
}
const stops = new Set<number>();
const marker = el("breakpoint") as HTMLButtonElement;
function markStops() {
  marker.ariaPressed = String(stops.has(index));
  marker.disabled = index === 0 || index === states.length - 1;
  marker.title = marker.disabled
    ? "Choose an intermediate step to pause here"
    : stops.has(index)
      ? "Remove pause (B)"
      : "Pause at this step (B)";
}
function paintStops() {
  for (const selector of ["#trail button", "#ticks i", "#graph button"]) {
    document
      .querySelectorAll(selector)
      .forEach((item, i) => item.toggleAttribute("data-pause", stops.has(i)));
  }
}
marker.onclick = () => {
  stop();
  if (stops.has(index)) stops.delete(index);
  else stops.add(index);
  markStops();
  paintStops();
};
const focusButton = el("focus");
function focusMode(enabled: boolean) {
  document.body.classList.toggle("focused", enabled);
  focusButton.ariaPressed = String(enabled);
  focusButton.title = enabled ? "Exit focus mode (Esc)" : "Focus mode (F)";
  focusButton.replaceChildren(glyph(enabled ? Minimize2 : Maximize2));
  if (view === "trace") focusStep(index);
  focusLanes?.(index);
}
focusButton.onclick = () => focusMode(focusButton.ariaPressed !== "true");
el("counterexample").addEventListener("beforetoggle", (e) => {
  if (e.newState === "open") stop();
});
const library = el("gallery") as HTMLDialogElement;
gallery((mode) => (mode ? demo(mode) : el("demo").click()));
el("examples").onclick = () => {
  stop();
  library.showModal();
};
let simulation: ReturnType<typeof flowPanel>;
let displayedState: State | undefined;
function select(i: number, playing = false) {
  if (!playing || stops.has(i) || i >= states.length - 1) stop();
  const previous = index;
  index = Math.min(states.length - 1, Math.max(0, i));
  const state = states[index];
  el("step").textContent = "Step " + index;
  const duration = Math.min(980, 680 / Number(speed.value));
  const move = explorer
    ? explorer.select(index, duration)
    : Math.abs(index - previous) === 1
      ? { reverse: index < previous, duration }
      : undefined;
  if (view === "guide") {
    if (playing && explorer?.atFork()) stop();
    guideControls();
  }
  if (!explorer) {
    simulation?.select(
      index,
      index ? index - 1 : undefined,
      action(state, index),
    );
    el("trace-state").textContent = title(state, index);
    el("command").textContent = action(state, index);
  }
  markStops();
  timeline?.focus(index);
  inspect(undefined, undefined, move ? displayedState : undefined);
  displayedState = state;
  if (move) el("detail").style.setProperty("--travel", duration + "ms");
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
  if (view === "trace") focusStep(index, move);
  focusLanes?.(index);
  if (explorer) local.schedule();
}
const filter = el("filter");
filter.onclick = () => {
  filter.ariaPressed = String(filter.ariaPressed !== "true");
  inspect();
};
function inspect(preview?: State, target?: number, departure?: State) {
  timeline?.preview(preview);
  const origin = departure && fields(departure);
  el("detail").classList.toggle("preview", !!preview);
  const isChange = !!preview || index > 0;
  el("variables").textContent = preview ? "Preview · S" + target : "Variables";
  const before = fields(states[preview ? index : index - 1] ?? {}),
    after = fields(preview ?? states[index]);
  const keys = new Set([...after.keys(), ...before.keys()]);
  const changesOnly = isChange && filter.ariaPressed === "true";
  filter.hidden = !isChange;
  const rows = [];
  let count = 0;
  for (const k of keys) {
    const a = show(before.get(k)),
      b = show(after.get(k));
    const changed = isChange && a !== b;
    if (changed) count++;
    if (!changed && changesOnly) continue;
    const pair = changed
      ? `<del>${escape(a)}</del>${glyph(ArrowRight).outerHTML}<mark>${escape(b)}</mark>`
      : escape(b);
    const arrived = origin && show(origin.get(k)) !== b;
    rows.push(
      `<div class="field${arrived ? " arriving" : ""}"><button data-watch="${escape(k)}" aria-pressed="${watched === k}" title="Watch ${escape(k)}" aria-label="Watch ${escape(k)}">${glyph(Activity).outerHTML}<code>${escape(k)}</code></button><code>${pair}</code></div>`,
    );
  }
  filter.textContent = "Changes " + count;
  el("detail").innerHTML =
    rows.join("") ||
    `<p>${changesOnly ? "No changes in this step." : "No variables."}</p>`;
}
const advance = el("advance") as HTMLButtonElement;
let guided: RunPlan | undefined;
function guideControls() {
  if (!explorer || view !== "guide") return;
  const plan = guided ?? explorer.plan();
  const count = plan.edges.length;
  const status = el("guide-status");
  const reasons = {
    fork: "Choose a branch",
    terminal: "End of path",
    violation: "Invariant violated",
    limit: "Exploration limit",
    cycle: "Cycle detected",
  };
  status.textContent = count
    ? count +
      (count === 1 ? " step" : " steps") +
      " to " +
      {
        fork: "next fork",
        terminal: "end",
        violation: "violation",
        limit: "limit",
        cycle: "repeat",
      }[plan.reason]
    : reasons[plan.reason];
  advance.hidden = false;
  if (guided) {
    advance.replaceChildren(glyph(Pause), "Pause");
    advance.onclick = stop;
  } else if (count) {
    advance.replaceChildren(glyph(FastForward), "Run");
    advance.onclick = () => runGuide(plan);
  } else if (explorer.atFork()) {
    advance.replaceChildren(glyph(Columns2), "Outcomes");
    advance.onclick = () => outcomes.click();
  } else {
    advance.hidden = !explorer.hasPreviousFork();
    advance.replaceChildren(glyph(StepBack), "Back to fork");
    advance.onclick = () => explorer?.seekBranch(-1);
  }
}
function runGuide(plan: RunPlan) {
  stop();
  if (!plan.edges.length) return;
  guided = plan;
  play.disabled = true;
  guideControls();
  timer = window.setTimeout(
    () => {
      const [edge, ...edges] = plan.edges;
      guided = undefined;
      explorer!.advance(edge);
      if (stops.has(index)) return;
      if (edges.length) runGuide({ edges, reason: plan.reason });
      else if (plan.reason === "cycle")
        el("guide-status").textContent = "Cycle detected";
    },
    1100 / Number(speed.value),
  );
}
function stop() {
  clearInterval(timer);
  timer = undefined;
  if (guided) {
    guided = undefined;
    guideControls();
  }
  play.disabled = states.length === 1;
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
  if (guided) runGuide(guided);
  else if (timer) start();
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
const finder = document.querySelector<HTMLDialogElement>("#finder")!;
el("browse-frontier").onclick = () => findState(true);
el("find").onclick = () => findState(false);
function findState(frontierOnly: boolean) {
  stop();
  finder.showModal();
  explorer?.search(frontierOnly);
}
const progressDialog =
  document.querySelector<HTMLDialogElement>("#progress-dialog")!;
el("progress").onclick = () => {
  stop();
  progressDialog.showModal();
};
const fork = document.querySelector<HTMLDialogElement>("#fork")!;
const outcomes = el("outcomes");
outcomes.onclick = () => {
  stop();
  explorer?.outcomes();
};
document.onkeydown = (e) => {
  if (
    document.getElementById("full-graph")?.hasAttribute("open") ||
    el("recheck").hasAttribute("open") ||
    el("spec").hasAttribute("open") ||
    el("target-dialog").hasAttribute("open") ||
    el("counterexample").hasAttribute("open") ||
    finder.open ||
    progressDialog.open ||
    library.open ||
    fork.open
  )
    return;
  if (
    explorer &&
    !dialog.open &&
    (e.metaKey || e.ctrlKey) &&
    e.key.toLowerCase() === "z" &&
    !(e.target instanceof HTMLInputElement)
  ) {
    e.preventDefault();
    el(e.shiftKey ? "redo" : "undo").click();
    return;
  }
  if (
    explorer &&
    !dialog.open &&
    (e.metaKey || e.ctrlKey) &&
    e.key.toLowerCase() === "k"
  ) {
    e.preventDefault();
    el("find").click();
    return;
  }
  if (
    dialog.open ||
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLSelectElement ||
    e.metaKey ||
    e.altKey ||
    e.ctrlKey
  )
    return;
  if (view === "guide" && !e.repeat && /^[1-9]$/.test(e.key))
    explorer?.choose(Number(e.key) - 1);
  if (!e.repeat && explorer && !outcomes.hidden && e.key.toLowerCase() === "c")
    outcomes.click();
  if (!e.repeat && e.key.toLowerCase() === "f") focusButton.click();
  if (!e.repeat && e.key.toLowerCase() === "b") marker.click();
  if (e.key === "Escape") focusMode(false);
  if (e.code === "Space" && e.target === document.body) {
    e.preventDefault();
    if (!e.repeat) play.click();
  }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    const direction = e.key === "ArrowLeft" ? -1 : 1;
    if (e.shiftKey && explorer) explorer.seekBranch(direction);
    else select(index + direction);
  }
};
function openSpace(
  space: Space,
  filename: string,
  saved?: Session,
  provenance?: Provenance,
  model = saved?.model,
  carry?: Continuity,
) {
  live?.terminate();
  live = undefined;
  snapshot = model;
  showCheckpoint(model?.checkpoint, saved);
  resetTarget(!!carry);
  el("target").hidden = !provenance;
  el("model-tools").hidden = !model;
  el("restore-model").hidden = !!provenance;
  el("save-model").hidden = !provenance;
  const pending = space.nodes.flatMap((_, i) =>
    canExpand(space, i) ? [i] : [],
  );
  el("extend-model").hidden = !provenance || !pending.length;
  el("extend-model").onclick = () => revisit({ expand: pending });
  el("frontier").hidden = !provenance || !pending.length;
  el("browse-frontier").textContent = "Frontier · " + pending.length;
  el("expand-state").onclick = () => revisit({ expand: [explorer!.current()] });
  simulation = undefined;
  switchView("space");
  el("file").title = saved ? "Saved exploration · " + filename : filename;
  watched = saved?.watched;
  filter.ariaPressed = "false";
  explorer = mount(
    space,
    (data, cursor) => load(data, filename, cursor),
    () => {
      if (view === "compare") el("space-view").click();
    },
    (i) => select(i),
    inspect,
    saved,
    provenance,
    carry,
    model
      ? (avoid, future, validation) => revisit({ avoid, future, validation })
      : undefined,
  );
  const paused = carry ? [...stops] : [];
  explorer.begin();
  if (paused.length) {
    paused.forEach((i) => stops.add(i));
    markStops();
    paintStops();
  }
  if (saved && saved.view !== "space") {
    switchView(saved.view);
    draw();
  }
  return explorer;
}
function load(
  data: unknown,
  filename: string,
  cursor?: number,
  runtime?: Runtime,
) {
  const parsed = trace(data);
  if (fork.open) fork.close();
  el("session-notice").hidden = true;
  parsed.forEach((s) => show(s));
  readId++;
  stops.clear();
  if (cursor === undefined) {
    local.flush();
    live?.terminate();
    live = undefined;
    explorer = undefined;
    snapshot = undefined;
    showCheckpoint();
    el("model-tools").hidden = true;
    el("frontier").hidden = true;
    resetTarget();
    simulation = flowPanel(runtime, parsed);
    el("source-toggle").hidden = true;
    el("source-toggle").onclick = null;
    el("run-source").hidden = true;
    el("run-source").replaceChildren();
    el("inspect").hidden = false;
    el("file").title = filename;
    switchView("trace");
    filter.ariaPressed = "false";
  }
  raw = data;
  states = parsed;
  name = filename;
  issue = undefined;
  batch = undefined;
  index = cursor ?? 0;
  showWatch(cursor === undefined ? undefined : watched);
  el("error").hidden = true;
  draw();
}
function historyName({ executed }: Batch, history: number) {
  return history < executed
    ? `History ${history + 1}`
    : `Reference ${history - executed + 1}`;
}
const shownGaps = 50;
function drawGaps(opened: Batch) {
  const panel = el("gaps") as HTMLDetailsElement;
  panel.hidden = !opened.coverage;
  if (!opened.coverage) return;
  const { states, transitions, missing, lost } = opened.coverage;
  const complete =
    states.matched === states.total &&
    transitions.matched === transitions.total &&
    !lost;
  panel.classList.toggle("incomplete", !complete);
  panel.open = !complete && !opened.issues?.length;
  panel.querySelector("summary")!.textContent =
    `${transitions.matched} of ${transitions.total} transitions confirmed`;
  const notes = [`${states.matched} of ${states.total} states confirmed.`];
  if (lost)
    notes.push(`${lost} reviewed items are no longer covered by this run.`);
  if (missing.length > shownGaps)
    notes.push(`Showing the first ${shownGaps} of ${missing.length}.`);
  panel.querySelector("p")!.textContent = notes.join(" ");
  panel.querySelector("ul")!.replaceChildren(
    ...missing.slice(0, shownGaps).map(({ from, command, to, at }) => {
      const item = document.createElement("li");
      const row = document.createElement(at ? "button" : "div");
      const heading = document.createElement("b");
      heading.textContent = commandLabel(command);
      const place = document.createElement("small");
      place.textContent = at
        ? `${historyName(opened, at.history)} · Step ${at.step}`
        : "Only in a reference trace";
      const values = document.createElement("code");
      values.textContent = `${show(from)} → ${show(to)}`;
      row.append(heading, place, values);
      if (at)
        row.onclick = () => {
          stop();
          showHistory(opened, at.history, at.step);
        };
      item.append(row);
      return item;
    }),
  );
}
function showHistory(opened: Batch, history: number, step?: number) {
  const { name, data } = opened.traces[history];
  load(data, name);
  batch = opened;
  issue = opened.issues?.find((d) => d.history === history);
  index = step ?? issue?.step ?? 0;
  historyPicker.value = String(history);
  draw();
}
/** Show the traces and report passed to `fukan open`. */
async function openCommand() {
  try {
    const response = await fetch("/input.json");
    if (!response.ok)
      throw Error("Start Fukan with `fukan open` to use this address.");
    const input = (await response.json()) as {
      traces: Batch["traces"];
      references: Batch["traces"];
      report?: unknown;
    };
    const { report } = input;
    const executed = input.traces.length;
    const traces = [...input.traces, ...input.references];
    const opened: Batch = { traces, executed };
    const histories = traces.map(({ data }) => trace(data));
    if (report !== undefined) {
      opened.issues = divergences(report, histories.slice(0, executed));
      opened.coverage = coverage(report, histories);
    }
    drawGaps(opened);
    const failed = new Set(opened.issues?.map((d) => d.history));
    historyPicker.replaceChildren(
      ...traces.map(({ name }, i) => {
        const result = !opened.issues
          ? ""
          : failed.has(i)
            ? " · diverged"
            : " · matched";
        const label =
          i < executed
            ? `${i + 1}. ${name}${result}`
            : `${historyName(opened, i)}. ${name} · not run`;
        return new Option(label, String(i));
      }),
    );
    el("history-summary").textContent = opened.issues
      ? `${failed.size} of ${executed} diverged`
      : `${executed} loaded`;
    historyPicker.onchange = () => {
      stop();
      showHistory(opened, Number(historyPicker.value));
    };
    showHistory(opened, opened.issues?.[0]?.history ?? 0);
  } catch (error) {
    el("error").hidden = false;
    el("error").textContent = String(error);
  }
}
const exampleModels = [
  checkout,
  dispatch,
  guards,
  frontier,
  release,
  reserve,
  access,
  deploy,
  billing,
  approval,
  invoices,
];
el("demo").onclick = () => {
  if (documents.length < 2 && exampleModels.includes(source.value)) {
    invariant.value = "";
    source.value = order;
    el("source-name").textContent = filename = "order.qnt";
    lineNumbers();
  }
  load(example, "order.itf.json");
};
let readId = 0;
async function openFiles(batch: File[], report = false, editor = false) {
  if (!batch.length) return;
  const file = batch[0];
  stop();
  const id = ++readId;
  if (editor) busy("Reading…");
  try {
    if (editor && !batch.every((f) => /\.qnt$/i.test(f.name)))
      throw Error("Select .qnt files.");
    if (!report && batch.every((f) => /\.qnt$/i.test(f.name))) {
      const files = await Promise.all(
        batch.map(async (f) => ({
          path: f.webkitRelativePath?.split("/").slice(1).join("/") || f.name,
          source: await f.text(),
        })),
      );
      if (id !== readId || (editor && !dialog.open)) return;
      if (editor) busy();
      el("error").hidden = true;
      loadFiles(files);
      if (!editor) {
        dialog.showModal();
        structure.click();
      }
      return;
    }
    if (batch.length > 1)
      throw Error("Choose Quint files together, or one trace or session.");
    const text = await file.text();
    if (id !== readId) return;
    const data = JSON.parse(text);
    if (report) {
      issue = divergence(data, states);
      if (view === "space" || view === "compare" || view === "guide")
        switchView("trace");
      index = issue.step;
      draw();
    } else if (
      (record(data) &&
        typeof data.format === "string" &&
        data.format.startsWith("fukan/")) ||
      file.name.endsWith(".fukan.json")
    ) {
      const saved = parseSession(data);
      for (const node of saved.space.nodes) show(node.state);
      local.finishDemo();
      openSpace(saved.space, saved.name, saved);
      notifySession("Session restored · Step " + saved.cursor);
    } else load(data, file.name);
    el("error").hidden = true;
  } catch (e) {
    if (id !== readId) return;
    if (editor) {
      busy();
      return fail(String(e));
    }
    el("error").hidden = false;
    el("error").textContent =
      e instanceof SyntaxError
        ? "Invalid JSON. Check the selected file."
        : String(e);
  }
}
const drop = el("drop-zone");
document.ondragover = (event) => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  if (document.querySelector("dialog[open]")) return;
  event.dataTransfer.dropEffect = "copy";
  drop.hidden = false;
};
document.ondragleave = (event) => {
  if (!event.relatedTarget) drop.hidden = true;
};
document.ondrop = (event) => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  drop.hidden = true;
  if (document.querySelector("dialog[open]")) return;
  const files = event.dataTransfer.files;
  openFiles([...files]);
};
function choose(report: boolean) {
  stop();
  input.multiple = !report;
  input.value = "";
  input.onchange = () => {
    openFiles([...(input.files ?? [])], report);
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

type QuintResult =
  | { spec: Project }
  | {
      space: Space;
      provenance: Provenance;
      search?: SearchResult;
      checkpoint?: Checkpoint;
      batches?: number[][];
      rounds?: ValidationEntry[];
      summary?: AutoSummary;
    }
  | { trace: unknown; runtime?: Runtime }
  | { error: string };
const dialog = document.querySelector("dialog")!;
const source = el("source") as HTMLTextAreaElement;
const model = el("model") as HTMLInputElement;
const invariant = el("invariant") as HTMLInputElement;
const steps = el("steps") as HTMLInputElement;
const run = el("run") as HTMLButtonElement;
const small = document.querySelector<HTMLButtonElement>("#start-small")!;
const explore = document.querySelector<HTMLButtonElement>("#explore")!;
const quintError = el("quint-error");
let filename = "order.qnt";
const lines = el("lines");
const browse = document.querySelector<HTMLButtonElement>("#browse")!;
const structure = el("structure") as HTMLButtonElement;
structure.onclick = () =>
  execute(currentFiles(), filename, steps.valueAsNumber, "structure");
const entry = document.querySelector<HTMLSelectElement>("#entry-file")!;
const editFile = document.querySelector<HTMLSelectElement>("#edit-file")!;
const folder = document.querySelector<HTMLInputElement>("#folder")!;
let documents: { path: string; source: string }[] = [];
function currentFiles() {
  return documents.length > 1
    ? documents
    : [{ path: filename, source: source.value }];
}
function loadFiles(files: typeof documents) {
  documents = files;
  el("entry-row").hidden = files.length < 2;
  entry.replaceChildren(...files.map((f) => new Option(f.path, f.path)));
  const main =
    files.find((f) => f.path === "main.qnt") ??
    files.find((f) => f.path.endsWith("/main.qnt"));
  if (main) entry.value = main.path;
  editFile.replaceChildren(...files.map((f) => new Option(f.path, f.path)));
  editFile.hidden = files.length < 2;
  el("source-name").hidden = !editFile.hidden;
  invariant.value = "";
  editFile.value = entry.value;
  const initial = files[entry.selectedIndex];
  loadModule(initial.source, initial.path);
}
editFile.onchange = () => {
  const doc = documents[editFile.selectedIndex];
  loadModule(doc.source, doc.path);
};
function loadModule(contents: string, file: string) {
  source.value = contents;
  source.scrollTop = source.scrollLeft = 0;
  lineNumbers();
  el("source-name").textContent = filename = file;
}
function lineNumbers() {
  const count = source.value.split("\n").length;
  lines.textContent = Array.from({ length: count }, (_, i) => i + 1).join("\n");
  lines.scrollTop = source.scrollTop;
}
source.oninput = () => {
  if (documents.length) documents[editFile.selectedIndex].source = source.value;
  lineNumbers();
};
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
  for (const control of [
    source,
    model,
    browse,
    editFile,
    entry,
    document.querySelector<HTMLButtonElement>("#browse-folder")!,
    structure,
    steps,
    invariant,
    run,
    explore,
    small,
  ])
    control.disabled = !!label;
  run.textContent = label === "Running…" ? label : "Run";
  explore.textContent = label === "Exploring…" ? label : "Explore";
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
model.onchange = () => openFiles([...(model.files ?? [])], false, true);
el("browse-folder").onclick = () => {
  folder.value = "";
  folder.click();
};
folder.onchange = () => {
  const files = [...(folder.files ?? [])].filter((f) => /\.qnt$/i.test(f.name));
  if (!files.length) return fail("No Quint files in this folder.");
  openFiles(files, false, true);
};
let live: Worker | undefined;
let active: { worker: Worker; timeout: number } | undefined;
function finish(keep = false) {
  if (!active) return;
  clearTimeout(active.timeout);
  active.worker.onmessage = active.worker.onerror = null;
  if (!keep) active.worker.terminate();
  active = undefined;
  busy();
}
dialog.onclose = () => {
  if (!active && source.disabled) {
    readId++;
    busy();
  }
};
dialog.oncancel = () => finish();
el("cancel").onclick = () => {
  finish();
  dialog.close();
};
const form = dialog.querySelector("form")!;
el("sample").onclick = () => demo();
function demo(mode = "") {
  if (mode === "?snapshots") {
    const before = parseSession(JSON.parse(sampleCheckout));
    const after = structuredClone(before);
    after.space.nodes[4].state = {
      command: "review",
      observation: { paid: true, shipped: false, status: "In review" },
    };
    after.space.edges[3].label = "review";
    after.space.edges[4].label = "retry";
    const parent =
      document.querySelector<HTMLDialogElement>("#autosave-dialog")!;
    parent.showModal();
    const comparison = compareSnapshots(parent, [
      { label: "Review required", session: after, time: 0 },
      { label: "Direct refund", session: before, time: 0 },
    ]);
    comparison.addEventListener("close", () => parent.close());
    return;
  }
  if (["?flow", "?instances", "?nested"].includes(mode))
    return projectDemo(mode);
  function treeTarget(size: number) {
    chooseTarget(String(size));
    const budget = el("target-budget") as HTMLInputElement;
    budget.value = String(size / 2);
    budget.dispatchEvent(new Event("input"));
  }
  const demos: Record<string, (session: ReturnType<typeof mount>) => void> = {
    "?atlas": () => treeTarget(262144),
    "?atlas-xl": () => treeTarget(524288),
    "?million": () => treeTarget(1048576),
    "?large": () => treeTarget(4096),
    "?target": () => chooseTarget("42"),
    "?auto": (session) => {
      el("check-result").click();
      session.showAvoidance(2);
    },
    "?rounds": (session) => {
      el("check-result").click();
      session.showAvoidance(2);
    },
    "?audit": (session) => {
      el("check-result").click();
      session.showAvoidance(2);
    },
    "?infer": (session) => {
      el("check-result").click();
      session.showAvoidance(2);
    },
    "?rank": (session) => {
      session.followLabel("guest");
      session.followLabel("enter");
      session.showAvoidance(2);
    },
    "?future": (session) => {
      session.followLabel("standard");
      session.followLabel("confirm");
      session.showAvoidance(2);
    },
    "?avoid": (session) => {
      session.followLabel("review");
      session.followLabel("publish");
      session.showAvoidance(2);
    },
    "?overlay": (session) => {
      session.followLabel("smallCart");
      session.followLabel("charge");
      el("explain").click();
      el("compare-failures").click();
      el("overlay-graphs").click();
    },
    "?failures": (session) => {
      session.followLabel("smallCart");
      session.followLabel("charge");
      el("explain").click();
      el("compare-failures").click();
    },
    "?graph": (session) => {
      session.followLabel("expedite");
      session.followLabel("charge");
      el("explain").click();
      el("dependency-graph").click();
    },
    "?causes": (session) => {
      session.followLabel("expedite");
      session.followLabel("charge");
      el("explain").click();
      el("trace-inputs").click();
    },
    "?lineage": (session) => {
      for (const label of ["addItem", "quote", "charge"])
        session.followLabel(label);
      el("explain").click();
      el("trace-inputs").click();
    },
    "?groups": () =>
      chooseTarget({
        kind: "all",
        conditions: [
          { kind: "field", field: "phase", op: "=", value: "Live" },
          {
            kind: "any",
            conditions: [
              { kind: "field", field: "reviews", op: "=", value: "0" },
              { kind: "violation" },
            ],
          },
        ],
      }),
    "?counterexample": (session) => {
      session.followLabel("review");
      session.followLabel("publish");
      el("explain").click();
    },
    "?compound": () =>
      chooseTarget({
        kind: "all",
        conditions: [
          { kind: "field", field: "phase", op: "=", value: "Live" },
          { kind: "field", field: "reviews", op: "<", value: "2" },
          { kind: "violation" },
        ],
      }),
    "?frontier": (session) => {
      session.followLabel("left");
      session.followLabel("right");
    },
    "?guards": () => el("flow-toggle").click(),
    "?source": () => el("source-toggle").click(),
    "?guide": (session) => {
      showWatch("observation.fee");
      el("guide-view").click();
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        runGuide(session.plan());
    },
    "?workspace": (session) => {
      session.followLabel("decline");
      session.followLabel("pay");
      showWatch("observation.paid");
      inspect();
    },
    "?compare": compareCheckout,
    "?motion": playCheckout,
    "?progress": (session) => {
      compareCheckout(session);
      el("space-view").click();
      el("progress").click();
    },
  };
  stop();
  dialog.showModal();
  const tree = [frontier, "frontier.qnt", 2] as const;
  const scenarios: Record<string, readonly [string, string, number, string?]> =
    {
      "?frontier": tree,
      "?atlas": [atlas, "atlas.qnt", 2, "allowed"],
      "?million": [
        atlas.replaceAll("131072", "524288"),
        "million.qnt",
        2,
        "allowed",
      ],
      "?atlas-xl": [
        atlas.replaceAll("131072", "262144"),
        "atlas-xl.qnt",
        2,
        "allowed",
      ],
      "?large": [
        frontier.replace("n < 512", "n <= 2048").replace("n < 512", "n < 2048"),
        "large-tree.qnt",
        2,
      ],
      "?target": tree,
      "?guide": [dispatch, "dispatch.qnt", 8],
      "?guards": [guards, "guards.qnt", 5],
      "?auto": [releaseWindow, "release-window.qnt", 2, "safe"],
      "?rounds": [dispatchChecks, "dispatch-checks.qnt", 2, "safe"],
      "?audit": [audit, "audit.qnt", 2, "authorized"],
      "?infer": [deploy, "deploy.qnt", 3, "allowed"],
      "?rank": [access, "access.qnt", 3, "permitted"],
      "?future": [reserve, "future.qnt", 5, "covered"],
      "?avoid": [release, "release.qnt", 4, "safeRelease"],
      "?overlay": [invoices, "failures.qnt", 3, "safeInvoice"],
      "?failures": [invoices, "failures.qnt", 3, "safeInvoice"],
      "?graph": [approval, "approval.qnt", 3, "withinLimit"],
      "?causes": [approval, "approval.qnt", 3, "withinLimit"],
      "?lineage": [billing, "billing.qnt", 4, "withinLimit"],
      "?groups": [release, "release.qnt", 1, "safeRelease"],
      "?compound": [release, "release.qnt", 1, "safeRelease"],
      "?counterexample": [release, "release.qnt", 4, "safeRelease"],
      "?check": [checkout, "checkout.qnt", 5, "noRefund"],
    };
  const [modelSource, file, depth, checkName = ""] = scenarios[mode] ?? [
    checkout,
    "checkout.qnt",
    5,
  ];
  if (
    documents.length < 2 &&
    (source.value === order || exampleModels.includes(source.value))
  ) {
    invariant.value = checkName;
    source.value = modelSource;
    el("source-name").textContent = filename = file;
    steps.value = String(depth);
    lineNumbers();
  }
  execute([{ source: modelSource, path: file }], file, depth, {
    invariant: checkName,
    onExplore: demos[mode],
  });
}
function playCheckout(session: ReturnType<typeof mount>) {
  for (const label of ["decline", "pay", "ship"]) session.followLabel(label);
  select(0);
  showWatch("observation.status");
  inspect();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) start();
}
function compareCheckout(session: ReturnType<typeof mount>) {
  for (const label of ["decline", "pay", "ship"]) session.followLabel(label);
  session.pin();
  select(2);
  session.followLabel("refund");
  el("compare-view").click();
}
form.onsubmit = (event) => {
  event.preventDefault();
  execute(
    currentFiles(),
    documents.length > 1 ? entry.value : filename,
    event.submitter === small ? 1 : steps.valueAsNumber,
    event.submitter === explore || event.submitter === small
      ? { invariant: invariant.value.trim() }
      : undefined,
  );
};
const recheck = document.querySelector<HTMLDialogElement>("#recheck")!;
const message = recheck.querySelector("p")!;
const dismiss = recheck.querySelector("button")!;
const liveSearch = el("live-search");
function plotSearch(frame: SearchProgress) {
  const { levels, states, transitions, violations } = frame;
  const plot = liveSearch.querySelector("div")!;
  liveSearch.hidden = false;
  drawLiveGraph(liveSearch.querySelector("svg")!, frame);
  liveSearch.querySelector("b")!.textContent = "Path to S" + frame.graph.latest;
  liveSearch.querySelector("em")!.textContent = frame.graph.sizes.some(
    (count, d) => count < levels[d],
  )
    ? "Grouped by depth"
    : "Individual states";
  liveSearch.querySelector("strong")!.textContent =
    states.toLocaleString() + " states";
  liveSearch.querySelector("figcaption span")!.textContent =
    transitions.toLocaleString() + " transitions";
  const peak = Math.max(...levels);
  while (plot.childElementCount > levels.length)
    plot.lastElementChild!.remove();
  levels.forEach((count, i) => {
    const bar =
      (plot.children[i] as HTMLElement) ??
      plot.appendChild(document.createElement("i"));
    bar.style.height = (100 * count) / peak + "%";
    bar.title = "Depth " + i + " · " + count.toLocaleString() + " states";
  });
  plot.ariaLabel =
    "States by depth. Largest layer at depth " +
    levels.indexOf(peak) +
    " with " +
    peak.toLocaleString() +
    " states.";
  liveSearch.querySelector(".depth-axis span:last-child")!.textContent =
    "Depth " + (levels.length - 1);
  const note = liveSearch.querySelector("small")!;
  note.hidden = violations === undefined;
  note.classList.toggle("violations", !!violations);
  note.textContent =
    violations === 1
      ? "1 violation found"
      : (violations ?? 0).toLocaleString() + " violations so far";
}

const meter = recheck.querySelector("progress")!;
const pauseButton = document.createElement("button");
pauseButton.className = "primary";
function showCheckpoint(point?: Checkpoint, saved?: Session) {
  const bar = el("checkpoint");
  bar.hidden = !point;
  if (!point) {
    el("resume-checkpoint").onclick = null;
    return;
  }
  const title = bar.querySelector("strong")!;
  const detail = bar.querySelector("span")!;
  const resume = el("resume-checkpoint");
  if (point.kind === "search") {
    const { strategy, expanded } = point;
    title.textContent = "Search paused · " + describe(strategy.goal);
    detail.textContent = `${strategy.order === "breadth" ? "Breadth" : "Depth"} first · ${expanded} expanded · ${strategy.budget} remaining`;
    resume.onclick = () => revisit({ strategy, expanded });
  } else {
    const history = saved!.validations!.slice(-point.completed);
    const last = history.at(-1)!;
    title.textContent = "Validation paused";
    detail.textContent = `${point.completed * validationRoundSize} expanded · ${last.edgeEnd} transitions on the map`;
    resume.onclick = () =>
      revisit({
        avoid: last.failed,
        future: last.selected,
        validation: {
          previous: history.map((entry, i) => ({
            round: i + 1,
            expanded: (i + 1) * validationRoundSize,
            terms: termsOf(entry.condition).length,
            violations: validateCondition(
              saved!.space,
              entry.failed,
              undefined,
              entry,
            ).violations,
          })),
          condition: point.condition,
          edgeStart: point.edgeStart,
          automation: "run",
        },
      });
  }
  el("end-checkpoint").onclick = () => {
    if (snapshot) delete snapshot.checkpoint;
    showCheckpoint();
    local.schedule();
  };
}
recheck.oncancel = () => finish();
dismiss.onclick = () => {
  finish();
  recheck.close();
};
function searchTarget(strategy: Strategy, pause = false) {
  revisit({ strategy });
  if (pause && active) pauseButton.click();
}
function chooseTarget(seed?: string | Strategy["goal"]) {
  if (!explorer) return;
  stop();
  openTarget(
    explorer.snapshot().space,
    explorer.current(),
    watched,
    searchTarget,
    seed,
  );
}
el("target").onclick = () => chooseTarget();

function revisit(request?: Continuation) {
  if (!explorer || !snapshot || active) return;
  stop();
  const saved = currentSession();
  const strategy =
    request && "strategy" in request ? request.strategy : undefined;
  const detour = request && "avoid" in request ? request : undefined;
  const automatic = detour?.validation?.automation === "run";
  el("recheck-title").textContent = automatic
    ? "Validating and refining…"
    : detour?.validation
      ? "Testing the original condition…"
      : detour
        ? detour.future
          ? "Checking later transitions…"
          : "Finding a passing path…"
        : strategy
          ? "Searching for a match…"
          : request
            ? "Expanding frontier…"
            : "Checking saved states…";
  message.textContent = automatic
    ? "Checking the frontier in rounds of 32 states. Cancel to discard this run."
    : detour
      ? "Expanding up to 32 passing states. Cancel to keep the previous map."
      : strategy
        ? "Expanding up to " +
          strategy.budget +
          " states. Cancel to keep the previous map."
        : request
          ? "Looking for new transitions in " + snapshot.entry
          : "Running " + snapshot.entry + " and comparing the recorded path.";
  dismiss.textContent = "Cancel";
  pauseButton.remove();
  liveSearch.hidden = true;
  meter.hidden = !(strategy || automatic);
  if (!meter.hidden) {
    pauseButton.disabled = false;
    pauseButton.textContent = "Pause";
    pauseButton.title = automatic
      ? "Keep completed validation rounds"
      : "Keep completed groups of 16 expansions";
    dismiss.after(pauseButton);
    if (strategy) {
      meter.max = strategy.budget;
      meter.value = 0;
    } else meter.removeAttribute("value");
    pauseButton.onclick = () => {
      pauseButton.disabled = true;
      pauseButton.textContent = "Pausing…";
      message.textContent = automatic
        ? "Finishing the current round…"
        : "Finishing the current group of states…";
    };
  }
  recheck.classList.toggle("quick", !!request && meter.hidden);
  recheck.showModal();
  execute(
    snapshot.files,
    snapshot.entry,
    snapshot.initialSteps ?? snapshot.maxSteps,
    {
      invariant: saved.space.check?.name ?? "",
      resume: { saved, request, model: snapshot },
      onExplore: (session, search, summary) => {
        if (detour) {
          const history = detour.validation && session.snapshot().validations;
          const latest = history?.at(-1);
          if (summary && history) {
            const offset = history.length - summary.steps.length;
            for (const step of summary.steps) step.round += offset;
          }
          session.showAvoidance(
            detour.avoid.edges.length,
            detour.future,
            latest && summary ? { ...latest, automation: summary } : latest,
          );
        } else if (strategy && search) {
          const previous =
            request && "strategy" in request ? (request.expanded ?? 0) : 0;
          showResult(
            { ...strategy, budget: strategy.budget + previous },
            search,
            session.jump,
            searchTarget,
            previous,
            chooseTarget,
          );
        } else if (!request) {
          el("flow-toggle").click();
          notifySession("Source and references restored");
        } else {
          const added =
            session.snapshot().space.nodes.length - saved.space.nodes.length;
          notifySession(
            added
              ? "+" + added + " new state" + (added === 1 ? "" : "s")
              : "No new states",
          );
        }
      },
    },
  );
}
el("restore-model").onclick = () => revisit();
function execute(
  files: typeof documents,
  file: string,
  maxSteps: number,
  exploration?:
    | "structure"
    | {
        invariant: string;
        resume?: {
          saved: Session;
          request?: Continuation;
          model: NonNullable<Session["model"]>;
        };
        onExplore?: (
          session: ReturnType<typeof mount>,
          search?: SearchResult,
          summary?: AutoSummary,
        ) => void;
      },
) {
  const discover = typeof exploration === "object";
  const resume = discover ? exploration.resume : undefined;
  if (resume || !discover || !exploration.onExplore) local.finishDemo();
  function reportError(text: string) {
    if (!resume) return fail(text);
    el("recheck-title").textContent = "Exploration unchanged";
    message.textContent = text;
    pauseButton.remove();
    liveSearch.hidden = true;
    meter.hidden = true;
    dismiss.textContent = "Close";
  }
  if (run.disabled) return;
  try {
    const request = resume?.request;
    const manual = request && "expand" in request ? [request.expand] : [];
    const reuse = request && live;
    const worker =
      reuse ||
      new Worker(new URL("./quint.worker.ts", import.meta.url), {
        type: "module",
      });
    if (reuse) live = undefined;
    busy(
      discover
        ? "Exploring…"
        : exploration === "structure"
          ? "Parsing…"
          : "Running…",
    );
    const complete = (result: QuintResult) => {
      if (worker !== active?.worker) return;
      finish("space" in result);
      if ("error" in result) return reportError(result.error);
      try {
        if ("spec" in result)
          return showStructure(
            result.spec,
            explorer?.context(
              result.spec,
              documents.length > 1 ? entry.value : file,
            ),
            location.search === "?dependencies" &&
              result.spec.source === warehouse
              ? { view: "Variables" }
              : undefined,
          );
        if ("space" in result) {
          const batches = result.batches ?? result.search?.batches ?? manual;
          const expanded = batches.flat();
          const saved =
            resume &&
            resumeSession(
              resume.saved,
              result.space,
              expanded.length ? expanded : undefined,
            );
          if (
            saved &&
            request &&
            "avoid" in request &&
            request.validation &&
            request.future
          ) {
            const rounds = result.rounds ?? [
              recordValidation(
                result.space,
                request.avoid,
                request.future,
                result.provenance,
                request.validation,
              ),
            ];
            saved.validations = [...(saved.validations ?? []), ...rounds].slice(
              -maxValidations,
            );
          }
          const model = resume?.model ?? {
            files: structuredClone(files),
            entry: file,
            maxSteps,
          };
          const updated = expanded.length
            ? {
                ...model,
                initialSteps: model.initialSteps ?? model.maxSteps,
                expansions: [...(model.expansions ?? []), ...batches],
                maxSteps: expanded.reduce(
                  (steps, id) =>
                    Math.max(steps, result.space.nodes[id].depth + 1),
                  model.maxSteps,
                ),
              }
            : model;
          if (request) {
            const checkpoint = result.checkpoint;
            if (checkpoint?.kind === "search" && "strategy" in request)
              checkpoint.expanded += request.expanded ?? 0;
            if (checkpoint) updated.checkpoint = checkpoint;
            else delete updated.checkpoint;
            if (
              saved &&
              "avoid" in request &&
              request.validation?.automation === "run" &&
              !checkpoint
            ) {
              saved.route = request.avoid;
              saved.cursor = request.avoid.edges.length;
            }
          }
          const flowOpen = !el("flow").hidden;
          const sourceOpen = !el("run-source").hidden;
          const session = openSpace(
            result.space,
            saved?.name ?? file,
            saved,
            result.provenance,
            updated,
            request ? explorer?.continuity() : undefined,
          );
          live = worker;
          if (request && (flowOpen || sourceOpen))
            el(flowOpen ? "flow-toggle" : "source-toggle").click();
          if (discover && !result.checkpoint)
            exploration.onExplore?.(session, result.search, result.summary);
        } else load(result.trace, file, undefined, result.runtime);
        if (resume) recheck.close();
        else dialog.close();
      } catch (error) {
        worker.terminate();
        reportError(String(error));
      }
    };
    active = {
      worker,
      timeout: window.setTimeout(
        () => complete({ error: "Quint timed out. Try fewer steps." }),
        resume ? 120000 : 30000,
      ),
    };
    worker.onerror = (e) =>
      complete({ error: e.message || "Quint failed to start." });
    worker.onmessage = ({
      data,
    }: MessageEvent<
      QuintResult | { progress: RoundProgress | SearchProgress }
    >) => {
      if (worker !== active?.worker) return;
      if ("progress" in data) {
        worker.postMessage({ pause: pauseButton.disabled });
        if (pauseButton.disabled) return;
        if ("states" in data.progress) {
          meter.value = data.progress.expanded;
          plotSearch(data.progress);
          message.textContent =
            data.progress.expanded.toLocaleString() +
            " of " +
            meter.max.toLocaleString() +
            " expanded";
          return;
        }
        const { round, expanded, terms, violations } = data.progress;
        message.textContent = `Round ${round} · ${expanded} states expanded · ${terms} checks · ${violations} counterexamples. Cancel to discard this run.`;
      } else complete(data);
    };

    worker.postMessage(
      reuse
        ? request
        : exploration === "structure"
          ? { structure: true, files }
          : {
              files,
              entry: file,
              maxSteps,
              explore: discover,
              batchCaps: resume?.model.batchCaps,
              expansions: [...(resume?.model.expansions ?? []), ...manual],
              ...(request && "avoid" in request ? request : {}),
              strategy:
                request && "strategy" in request ? request.strategy : undefined,
              invariant: discover ? exploration.invariant : undefined,
            },
    );
  } catch (error) {
    finish();
    reportError(String(error));
  }
}
switchView("trace");
draw();

function projectDemo(mode: string) {
  const files = import.meta.glob<string>(
    "../examples/{instances,fulfillment,nested}/**/*.qnt",
    { query: "?raw", import: "default", eager: true },
  );
  const queues = mode !== "?flow";
  const folder =
    "../examples/" + (queues ? mode.slice(1) : "fulfillment") + "/";
  const project = Object.entries(files)
    .filter(([path]) => path.startsWith(folder))
    .map(([path, source]) => ({ path: path.slice(folder.length), source }));
  const check = queues ? "bothSafe" : "stockSafe";
  if (
    !documents.length &&
    (source.value === order || exampleModels.includes(source.value))
  ) {
    loadFiles(project);
    invariant.value = check;
  }
  dialog.showModal();
  execute(project, "main.qnt", queues ? 3 : 5, {
    invariant: check,
    onExplore: (session) => {
      session.followLabel(queues ? "east" : "reserve");
      el("flow-toggle").click();
    },
  });
}
if (location.search === "?open") {
  openCommand();
} else if (["?flow", "?instances", "?nested"].includes(location.search)) {
  local.startDemo();
  projectDemo(location.search);
} else if (location.search === "?project") {
  const files = import.meta.glob<string>("../examples/project/**/*.qnt", {
    query: "?raw",
    import: "default",
    eager: true,
  });
  loadFiles(
    Object.entries(files).map(([name, source]) => ({
      path: name.slice("../examples/project/".length),
      source,
    })),
  );
  dialog.showModal();
  structure.click();
} else if (location.search === "?dependencies") {
  loadModule(warehouse, "warehouse.qnt");
  dialog.showModal();
  structure.click();
} else if (location.search === "?structure") {
  loadModule(checkout, "checkout.qnt");
  dialog.showModal();
  structure.click();
} else if (
  [
    "?atlas",
    "?atlas-xl",
    "?million",
    "?large",
    "?snapshots",
    "?auto",
    "?rounds",
    "?audit",
    "?infer",
    "?rank",
    "?future",
    "?avoid",
    "?overlay",
    "?failures",
    "?graph",
    "?causes",
    "?lineage",
    "?groups",
    "?counterexample",
    "?compound",
    "?target",
    "?frontier",
    "?guards",
    "?explore",
    "?source",
    "?guide",
    "?compare",
    "?check",
    "?motion",
    "?progress",
    "?workspace",
  ].includes(location.search)
) {
  local.startDemo();
  demo(location.search);
}
