import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSession } from "../src/session.ts";

const session = {
  format: "fukan/1",
  name: "loop.qnt",
  space: {
    vars: ["x"],
    roots: [0, 2],
    initialLimited: false,
    nodes: [
      { state: { x: 0 }, depth: 0 },
      { state: { x: 1 }, depth: 1 },
      { state: { x: 2 }, depth: 0 },
    ],
    edges: [
      { from: 0, to: 1, label: "enter" },
      { from: 1, to: 1, label: "again" },
      { from: 1, to: 0, label: "return" },
    ],
    check: { name: "safe", violations: [1] },
  },
  route: { root: 0, edges: [0, 1, 1, 2] },
  cursor: 2,
  pinned: { root: 2, edges: [] },
  visited: [0, 1, 2],
  taken: [0, 1, 2],
  view: "compare",
  watched: "x",
};
test("a saved loop keeps repeated transitions, cursor, alternate root and progress", () => {
  const saved = JSON.parse(JSON.stringify(session));
  assert.deepEqual(parseSession(saved), session);
  assert.deepEqual(saved, session);
});

test("reject inconsistent sessions before restoring any path", () => {
  for (const corrupt of [
    (s) => (s.format = "fukan/2"),
    (s) => (s.route.edges = [0, 2, 1]),
    (s) => (s.pinned.root = 1),
    (s) => delete s.pinned,
    (s) => (s.cursor = 5),
    (s) => (s.space.edges[2].to = 4),
    (s) => (s.space.nodes[1].depth = 2),
    (s) => (s.space.nodes[1].limit = "depth"),
    (s) => (s.space.check.violations = [3]),
    (s) => (s.visited = [0, 2]),
    (s) => (s.taken = [1, 2]),
    (s) => (s.taken = [0, 1, 1]),
    (s) => (s.space.edges[0].to = 0),
  ]) {
    const data = structuredClone(session);
    corrupt(data);
    assert.throws(
      () => parseSession(data),
      /Invalid Fukan session/,
      String(corrupt),
    );
  }
});
