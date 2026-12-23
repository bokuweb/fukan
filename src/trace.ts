export type State = Record<string, unknown>;
export function record(v: unknown): v is State {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
export function trace(data: unknown): State[] {
  if (
    !record(data) ||
    !Array.isArray(data.states) ||
    !data.states.length ||
    !data.states.every(record)
  )
    throw Error("Expected an ITF file with a non-empty states array.");
  return data.states.map(({ "#meta": _, ...state }) => state);
}
export function show(v: unknown): string {
  if (v === undefined) return "—";
  if (Array.isArray(v)) return "[" + v.map(show).join(", ") + "]";
  if (!record(v)) return JSON.stringify(v);
  if (typeof v["#bigint"] === "string") return v["#bigint"];
  if (Array.isArray(v["#set"]))
    return "Set{" + v["#set"].map(show).sort().join(", ") + "}";
  if (Array.isArray(v["#tup"]))
    return "(" + v["#tup"].map(show).join(", ") + ")";
  if (Array.isArray(v["#map"]))
    return (
      "Map(" +
      v["#map"]
        .map((pair) => pair.map(show).join(" → "))
        .sort()
        .join(", ") +
      ")"
    );
  return (
    "{" +
    Object.keys(v)
      .sort()
      .map((k) => JSON.stringify(k) + ": " + show(v[k]))
      .join(", ") +
    "}"
  );
}
export function fields(state: State) {
  const values = new Map<string, unknown>();
  function add(v: unknown, path: string) {
    if (
      record(v) &&
      Object.keys(v).length &&
      !Object.keys(v).some((k) => k.startsWith("#"))
    ) {
      for (const [key, value] of Object.entries(v))
        add(
          value,
          path +
            (path ? "." : "") +
            (key.match(/^\w+$/) ? key : JSON.stringify(key)),
        );
    } else values.set(path, v);
  }
  for (const [key, value] of Object.entries(state))
    add(value, key.match(/^\w+$/) ? key : JSON.stringify(key));
  return values;
}
/** Write a Quint variant such as `Toggle(1)` instead of its tag and value. */
export function commandLabel(command: unknown): string {
  if (typeof command === "string") return command;
  if (
    !record(command) ||
    typeof command.tag !== "string" ||
    Object.keys(command).sort().join() !== "tag,value"
  )
    return show(command);
  const value = show(plain(command.value));
  return value === "[]" ? command.tag : `${command.tag}(${value})`;
}
export function action(state: State, index: number) {
  const cmd = state.command ?? state.action;
  if (cmd != null) return commandLabel(cmd);
  return index ? "step " + index : "init";
}
export function title(state: State, index: number) {
  const obs = record(state.observation) ? state.observation : state;
  const value = obs.status ?? obs.phase ?? obs.mode ?? obs.state;
  return typeof value === "string" ? value : "State " + index;
}
/** Decode ITF integers and tuples the way Tenkei does before it compares values. */
function plain(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plain);
  if (!record(value)) return value;
  if (Object.keys(value).length === 1) {
    if (Array.isArray(value["#tup"])) return value["#tup"].map(plain);
    const integer = Number(value["#bigint"]);
    if (Number.isSafeInteger(integer) && String(integer) === value["#bigint"])
      return integer;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, plain(item)]),
  );
}
export type Divergence = {
  history: number;
  law: string;
  step: number;
  path: string;
  expected: unknown;
  actual: unknown;
  driverError?: string;
};
/** Match each divergence in a Tenkei report to the history it came from. */
export function divergences(data: unknown, histories: State[][]): Divergence[] {
  if (
    !record(data) ||
    typeof data.law !== "string" ||
    !Array.isArray(data.divergences)
  )
    throw Error("Expected a Tenkei conformance report.");
  if (data.histories !== histories.length)
    throw Error(
      `The report covers ${data.histories} histories, but ${histories.length} loaded.`,
    );
  const { law } = data;
  const found = data.divergences.map((d) => locate(d, law, histories));
  if (new Set(found.map((d) => d.history)).size !== found.length)
    throw Error("The report lists a history more than once.");
  return found;
}
export function divergence(data: unknown, states: State[]) {
  if (
    !record(data) ||
    data.histories !== 1 ||
    !Array.isArray(data.divergences) ||
    data.divergences.length !== 1
  )
    throw Error("Choose a single-history Tenkei report with one divergence.");
  return divergences(data, [states])[0];
}
function locate(d: unknown, law: string, histories: State[][]): Divergence {
  const m = record(d) ? d.mismatch : undefined;
  const state =
    record(d) &&
    record(m) &&
    Number.isInteger(d.history) &&
    Number.isInteger(m.step)
      ? histories[d.history as number]?.[m.step as number]
      : undefined;
  if (
    !record(d) ||
    !record(m) ||
    !state ||
    typeof m.path !== "string" ||
    !("command" in state) ||
    !("observation" in state) ||
    m.law !== law ||
    (m.path !== "" && !m.path.startsWith("/")) ||
    show(plain(state.command)) !== show(plain(d.command))
  )
    throw Error("Report step or command does not match this trace.");
  let value = plain(state.observation);
  for (const segment of m.path.split("/").slice(1)) {
    const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
    value =
      record(value) || Array.isArray(value)
        ? Object.hasOwn(value, key)
          ? Reflect.get(value, key)
          : undefined
        : undefined;
  }
  if (show(value) !== show(plain(m.expected)))
    throw Error("Expected value does not match the recorded observation.");
  show(m.actual);
  return {
    history: d.history as number,
    law,
    step: m.step as number,
    path: m.path,
    expected: m.expected,
    actual: m.actual,
    ...(typeof d.driverError === "string" && { driverError: d.driverError }),
  };
}

export type Gap = {
  from: unknown;
  command: unknown;
  to: unknown;
  /** Where a loaded trace expects this transition. Absent if that trace was not loaded. */
  at?: { history: number; step: number };
};
export type Coverage = {
  states: { matched: number; total: number };
  transitions: { matched: number; total: number };
  missing: Gap[];
  /** Reviewed states, transitions and histories that the run no longer covers. */
  lost: number;
};
/** Read which required transitions a Tenkei run did not confirm. */
export function coverage(data: unknown, histories: State[][]): Coverage {
  const totals = (value: unknown) => {
    if (
      !record(value) ||
      !Number.isInteger(value.matched) ||
      !Number.isInteger(value.total) ||
      !Array.isArray(value.missing)
    )
      throw Error("Expected coverage in the Tenkei report.");
    return {
      matched: value.matched as number,
      total: value.total as number,
      missing: value.missing as unknown[],
    };
  };
  if (!record(data)) throw Error("Expected a Tenkei conformance report.");
  const states = totals(data.states);
  const transitions = totals(data.transitions);
  const key = (from: unknown, command: unknown, to: unknown) =>
    show([from, command, to].map(plain));
  const places = new Map<string, { history: number; step: number }>();
  histories.forEach((steps, history) =>
    steps.slice(1).forEach((state, i) => {
      const id = key(steps[i].observation, state.command, state.observation);
      if (!places.has(id)) places.set(id, { history, step: i + 1 });
    }),
  );
  const loss = record(data.coverageLoss) ? data.coverageLoss : {};
  return {
    states: { matched: states.matched, total: states.total },
    transitions: { matched: transitions.matched, total: transitions.total },
    missing: transitions.missing.map((gap) => {
      if (!record(gap)) throw Error("Expected a transition in the report.");
      const { from, command, to } = gap;
      return { from, command, to, at: places.get(key(from, command, to)) };
    }),
    lost: Object.values(loss).reduce<number>(
      (sum, ids) => sum + (Array.isArray(ids) ? ids.length : 0),
      0,
    ),
  };
}
