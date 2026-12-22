import { test } from "node:test";
import assert from "node:assert/strict";
import { stateOverlay } from "../src/state-overlay.ts";

test("state values align despite reordered ids, records and sets, while parallel actions remain distinct", () => {
  const a = {
    nodes: [
      { state: { x: 0, items: { "#set": [1, 2] } }, depth: 0 },
      { state: { x: 1 }, depth: 1 },
    ],
    edges: [
      { from: 0, to: 1, label: "go" },
      { from: 0, to: 1, label: "retry" },
      { from: 1, to: 1, label: "wait" },
    ],
  };
  const b = {
    nodes: [
      a.nodes[1],
      { state: { items: { "#set": [2, 1] }, x: 0 }, depth: 0 },
    ],
    edges: [
      { from: 0, to: 0, label: "wait" },
      { from: 1, to: 0, label: "go" },
      { from: 0, to: 1, label: "retry" },
    ],
  };
  const { nodes, edges, adjacent, changes } = stateOverlay(a, b);
  assert.deepEqual(
    nodes.map((n) => [n.before, n.after, n.presence]),
    [
      [0, 1, "shared"],
      [1, 0, "shared"],
    ],
  );
  assert.deepEqual(
    edges.map((e) => e.presence),
    ["shared", "removed", "shared", "added"],
  );
  assert.deepEqual(adjacent[1], [0, 1, 2, 3]);
  assert.deepEqual(changes, [0, 1]);
});
test("matching IDs with different values split, and repeated edges pair once", () => {
  const a = {
    nodes: [
      { state: { x: 1 }, depth: 0 },
      { state: { x: 2 }, depth: 1 },
    ],
    edges: [
      { from: 0, to: 0, label: "wait" },
      { from: 0, to: 1, label: "go" },
    ],
  };
  const b = {
    nodes: [a.nodes[0], { state: { x: 3 }, depth: 1 }],
    edges: [...a.edges, a.edges[0]],
  };
  const result = stateOverlay(a, b);
  assert.deepEqual(
    result.nodes.map((n) => n.presence),
    ["shared", "removed", "added"],
  );
  assert.deepEqual(
    result.edges.map((e) => e.presence),
    ["shared", "removed", "added", "added"],
  );
  assert.deepEqual(stateOverlay(a, a).changes, []);
});
