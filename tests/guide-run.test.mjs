import { test } from "node:test";
import assert from "node:assert/strict";
import { planRun } from "../src/guide-run.ts";

const space = {
  nodes: [0, 1, 2, 3].map((x) => ({ state: { x }, depth: x })),
  edges: [
    { from: 1, to: 2 },
    { from: 0, to: 1 },
    { from: 2, to: 3 },
    { from: 2, to: 3 },
  ],
};
const outgoing = [[1], [0], [2, 3], []];

test("a run stops before choosing between edges even when they converge", () => {
  assert.deepEqual(planRun(space, 0, outgoing), {
    edges: [1, 0],
    reason: "fork",
  });
  assert.deepEqual(planRun(space, 2, outgoing), { edges: [], reason: "fork" });
  assert.deepEqual(planRun(space, 3, outgoing), {
    edges: [],
    reason: "terminal",
  });
});

test("a violation or incomplete expansion blocks an otherwise automatic step", () => {
  const checked = { ...space, check: { name: "safe", violations: [1] } };
  assert.deepEqual(planRun(checked, 0, outgoing), {
    edges: [1],
    reason: "violation",
  });
  const partial = structuredClone(space);
  partial.nodes[1].limit = "choices";
  assert.deepEqual(planRun(partial, 0, outgoing), {
    edges: [1],
    reason: "limit",
  });
  partial.nodes[3].limit = "depth";
  assert.deepEqual(planRun(partial, 3, outgoing), {
    edges: [],
    reason: "limit",
  });
});

test("a run includes the edge closing a cycle exactly once", () => {
  const cyclic = structuredClone(space);
  cyclic.edges[2].to = 1;
  cyclic.edges[3] = { from: 3, to: 3 };
  const links = [[1], [0], [2], [3]];
  assert.deepEqual(planRun(cyclic, 0, links), {
    edges: [1, 0, 2],
    reason: "cycle",
  });
  assert.deepEqual(planRun(cyclic, 3, links), { edges: [3], reason: "cycle" });
});
