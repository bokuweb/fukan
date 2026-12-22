import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSession, resumeSession } from "../src/session.ts";

const session = {
  format: "fukan/1",
  name: "main.qnt",
  model: {
    files: [
      { path: "main.qnt", source: 'module Main { import Lib.* from "./lib" }' },
      {
        path: "lib.qnt",
        source:
          "module Lib { var n: int action init = n' = 0 action step = n' = n + 1 invariant small = n < 2 }",
      },
    ],
    entry: "main.qnt",
    maxSteps: 1,
  },
  space: {
    vars: ["n"],
    roots: [0],
    initialLimited: false,
    nodes: [
      { state: { n: 0 }, depth: 0 },
      { state: { n: 1 }, depth: 1, limit: "depth" },
    ],
    edges: [{ from: 0, to: 1, label: "step" }],
    check: { name: "small", violations: [] },
  },
  route: { root: 0, edges: [0] },
  cursor: 1,
  visited: [0, 1],
  taken: [0],
  pinned: { root: 0, edges: [] },
  view: "space",
  watched: "n",
};

test("source snapshots round-trip and invalid entry points or depths are rejected", () => {
  assert.deepEqual(parseSession(structuredClone(session)), session);
  for (const corrupt of [
    (m) => (m.entry = "missing.qnt"),
    (m) => (m.files[1].path = "main.qnt"),
    (m) => (m.files[0].source = null),
    (m) => (m.maxSteps = 0),
    (m) => (m.maxSteps = 101),
    (m) =>
      Object.assign(m, {
        initialSteps: 1,
        expansions: [[1]],
        legacyLimitBatch: 1,
      }),
    ...[{ 0: 2048 }, { 1: 4096 }, { "00": 1024 }, [4096], null].map(
      (batchCaps) => (m) =>
        Object.assign(m, { initialSteps: 1, expansions: [[1]], batchCaps }),
    ),
    (m) => Object.assign(m, { initialSteps: 1, expansions: [[1, 1]] }),
    (m) => Object.assign(m, { initialSteps: 1, expansions: [[2]] }),
    (m) => Object.assign(m, { initialSteps: 0, expansions: [[1]] }),
  ]) {
    const data = structuredClone(session);
    corrupt(data.model);
    assert.throws(() => parseSession(data), /saved model/);
  }
});

test("replaying a source snapshot cannot silently change a saved choice or its check", () => {
  assert.deepEqual(
    resumeSession(session, structuredClone(session.space)),
    session,
  );
  for (const corrupt of [
    (s) => (s.nodes[1].state.n = 10),
    (s) => (s.edges[0].label = "different"),
    (s) => (s.check.violations = [1]),
    (s) => (s.check.name = "other"),
    (s) => s.edges.push({ from: 0, to: 0, label: "back" }),
  ]) {
    const changed = structuredClone(session.space);
    corrupt(changed);
    for (const extend of [[1], undefined])
      assert.throws(
        () => resumeSession(session, changed, extend),
        /does not match/,
      );
  }
});

test("only extension can open the frontier while keeping the selected path and new violations", () => {
  const next = structuredClone(session.space);
  delete next.nodes[1].limit;
  next.nodes.push({ state: { n: 2 }, depth: 2, limit: "depth" });
  next.edges.push({ from: 1, to: 2, label: "step" });
  next.check.violations.push(2);
  assert.throws(() => resumeSession(session, next), /does not match/);
  assert.deepEqual(resumeSession(session, next, [1]), {
    ...session,
    space: next,
  });
  assert.equal(session.space.nodes[1].limit, "depth");
});

test("malformed checkpoints cannot launch a saved search or validation", () => {
  const strategy = {
    order: "breadth",
    budget: 16,
    goal: { kind: "field", field: "n", op: "=", value: "25" },
  };
  const boundary = structuredClone(session);
  boundary.model.checkpoint = {
    kind: "search",
    expanded: 1,
    strategy: { ...strategy, budget: 1048575 },
  };
  assert.deepEqual(parseSession(boundary), boundary);
  for (const patch of [
    { expanded: -1 },
    { strategy: { ...strategy, budget: 1048576 } },
    { strategy: { ...strategy, goal: { kind: "all", conditions: [] } } },
    { strategy: { ...strategy, goal: { ...strategy.goal, conditions: null } } },
    {
      strategy: {
        ...strategy,
        goal: { ...strategy.goal, op: "<", value: "bad" },
      },
    },
    { kind: "validation", edgeStart: 1 },
  ]) {
    const copy = structuredClone(session);
    copy.model.checkpoint = { kind: "search", expanded: 1, strategy, ...patch };
    assert.throws(() => parseSession(copy), /paused/);
  }
});

test("large imports require exactly the depth-zero states as roots", () => {
  const data = structuredClone(session);
  for (let id = 2; id < 1048576; id++) {
    data.space.roots.push(id);
    data.space.nodes.push({ state: { n: id }, depth: 0 });
  }
  assert.equal(parseSession(data).space.nodes.length, 1048576);
  data.space.roots.pop();
  assert.throws(() => parseSession(data), /reachable states/);
  data.space.roots.push(1048575, 1);
  assert.throws(() => parseSession(data), /reachable states/);
  data.space.roots.pop();
  data.space.nodes.push({ state: { n: 1048576 }, depth: 0 });
  assert.throws(() => parseSession(data), /state space/);
});
