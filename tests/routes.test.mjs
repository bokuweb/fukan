import { test } from "node:test";
import assert from "node:assert/strict";
import { follow, shortest, toTrace, traversal } from "../src/routes.ts";
const space = {
  vars: ["x"],
  roots: [0, 1],
  initialLimited: false,
  nodes: [0, 0, 1, 2].map((depth, x) => ({ depth, state: { x } })),
  edges: [
    { from: 0, to: 2 },
    { from: 1, to: 2 },
    { from: 2, to: 2 },
    { from: 2, to: 3 },
    { from: 2, to: 1 },
  ],
};
test("a chosen route preserves its root and repeats, then drops the replaced suffix", () => {
  const entered = follow(space, { root: 1, edges: [] }, 0, 1);
  const loop = follow(space, entered, 1, 2);
  const end = follow(space, loop, 2, 3);
  const branch = follow(space, end, 1, 4);
  const history = (r) =>
    toTrace(space, r).states.map((s) => [s.x, s["#meta"].index]);
  assert.deepEqual(history(end), [
    [1, 0],
    [2, 1],
    [2, 2],
    [3, 3],
  ]);
  assert.deepEqual(history(branch), [
    [1, 0],
    [2, 1],
    [1, 2],
  ]);
  assert.deepEqual(history(shortest(space, 3)), [
    [0, 0],
    [2, 1],
    [3, 2],
  ]);
  assert.throws(() => follow(space, end, 1, 0));
});

test("only an adjacent move on the same prefix crosses a specific edge", () => {
  const at = (edges, cursor = edges.length, root = 0) => ({
    route: { root, edges },
    cursor,
  });
  const before = at([0, 2, 3], 1);
  const loop = at([0, 2]);
  assert.deepEqual(traversal(before, loop), { edge: 2, reverse: false });
  assert.deepEqual(traversal(loop, before), { edge: 2, reverse: true });
  assert.deepEqual(traversal(before, at([0, 3])), { edge: 3, reverse: false });
  assert.equal(traversal(loop, at([])), undefined);
  assert.equal(traversal(before, at([1, 3], 2, 1)), undefined);
  assert.equal(traversal(at([0, 2]), at([0, 3])), undefined);
  assert.equal(traversal(at([0, 3]), at([0, 2, 3])), undefined);
});
