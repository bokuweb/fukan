import { test } from "node:test";
import assert from "node:assert/strict";
import { futureSafety, safetyIndex } from "../src/future.ts";
import { maxStates } from "../src/frontier.ts";

test("a closed cycle excludes incoming failures and unrelated limits", () => {
  const space = {
    nodes: [{ limit: "depth", depth: 1 }, {}, {}],
    check: { violations: [0] },
    edges: [
      { from: 0, to: 1 },
      { from: 1, to: 2 },
      { from: 2, to: 1 },
    ],
  };
  assert.deepEqual(futureSafety(space, 1), {
    visited: 2,
    frontier: [],
    limited: 0,
  });
});

test("the shortest failure suffix wins and exploration continues past failures", () => {
  const space = {
    nodes: [{}, {}, {}, {}, {}, {}, { depth: 3, limit: "depth" }],
    check: { violations: [4, 0] },
    edges: [
      { from: 1, to: 2 },
      { from: 2, to: 3 },
      { from: 3, to: 4 },
      { from: 1, to: 5 },
      { from: 5, to: 0 },
      { from: 0, to: 6 },
    ],
  };
  assert.deepEqual(futureSafety(space, 1), {
    visited: 7,
    frontier: [6],
    limited: 1,
    witness: [3, 4],
  });
});

test("partial states retain known paths and list expandable states breadth first", () => {
  const space = {
    nodes: [
      { depth: 0, limit: "transitions" },
      { depth: 2, limit: "depth" },
      { depth: 1, limit: "choices" },
      { depth: 1, limit: "states" },
      { depth: 100, limit: "depth" },
    ],
    edges: [
      { from: 0, to: 2 },
      { from: 2, to: 1 },
      { from: 0, to: 3 },
      { from: 3, to: 1 },
      { from: 1, to: 4 },
    ],
  };
  assert.deepEqual(futureSafety(space, 0), {
    visited: 5,
    frontier: [0, 3, 1],
    limited: 5,
  });
});

test("a full state space blocks expansion but still reports the limit", () => {
  const space = {
    nodes: Array(maxStates).fill({ depth: 1, limit: "states" }),
    edges: [],
  };
  assert.deepEqual(futureSafety(space, 0), {
    visited: 1,
    frontier: [],
    limited: 1,
  });
});

test("known failures outrank hard limits and shortest distances survive cycles", () => {
  const space = {
    nodes: [
      {},
      { limit: "choices" },
      {},
      {},
      { limit: "depth", depth: 100 },
      {},
      {},
    ],
    check: { violations: [3, 2] },
    edges: [
      { from: 0, to: 1 },
      { from: 1, to: 0 },
      { from: 1, to: 3 },
      { from: 0, to: 2 },
      { from: 5, to: 4 },
      { from: 4, to: 5 },
    ],
  };
  assert.deepEqual(safetyIndex(space), [
    { status: "risk", distance: 1 },
    { status: "risk", distance: 1 },
    { status: "risk", distance: 0 },
    { status: "risk", distance: 0 },
    { status: "partial" },
    { status: "partial" },
    { status: "clear" },
  ]);
});
