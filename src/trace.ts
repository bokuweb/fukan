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
export function action(state: State, index: number) {
  const cmd = state.command ?? state.action;
  return typeof cmd === "string"
    ? cmd
    : cmd != null
      ? show(cmd)
      : index
        ? "step " + index
        : "init";
}
export function title(state: State, index: number) {
  const obs = record(state.observation) ? state.observation : state;
  const value = obs.status ?? obs.phase ?? obs.mode ?? obs.state;
  return typeof value === "string" ? value : "State " + index;
}
export function divergence(data: unknown, states: State[]) {
  if (
    !record(data) ||
    data.histories !== 1 ||
    !Array.isArray(data.divergences) ||
    data.divergences.length !== 1
  )
    throw Error("Choose a single-history Tenkei report with one divergence.");
  const d = data.divergences[0];
  const m = d?.mismatch;
  const state = states[m?.step];
  if (
    d?.history !== 0 ||
    !Number.isInteger(m?.step) ||
    !state ||
    typeof m.path !== "string" ||
    typeof data.law !== "string" ||
    !("command" in state) ||
    !("observation" in state) ||
    m.law !== data.law ||
    (m.path !== "" && !m.path.startsWith("/")) ||
    show(state.command) !== show(d.command)
  )
    throw Error("Report step or command does not match this trace.");
  let value: unknown = state.observation;
  for (const segment of m.path.split("/").slice(1)) {
    const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
    value =
      record(value) || Array.isArray(value)
        ? Object.hasOwn(value, key)
          ? Reflect.get(value, key)
          : undefined
        : undefined;
  }
  if (show(value) !== show(m.expected))
    throw Error("Expected value does not match the recorded observation.");
  show(m.actual);
  return {
    law: data.law,
    step: m.step as number,
    path: m.path as string,
    expected: m.expected,
    actual: m.actual,
  };
}
