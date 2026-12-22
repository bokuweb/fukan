import { test } from "node:test";
import assert from "node:assert/strict";
import { searchProgress } from "../src/search-progress.ts";

test("a shortcut moves previously counted states into shallower layers", () => {
  const space = {
    nodes: [0, 1, 2, 3].map((depth) => ({ depth })),
    edges: [
      { from: 0, to: 1 },
      { from: 1, to: 2 },
      { from: 2, to: 3 },
    ],
    check: { violations: [] },
  };
  const report = searchProgress(space);
  const first = report(16, false);
  space.nodes.push({ depth: 3 });
  space.edges.push({ from: 2, to: 4 });
  space.check.violations.push(4);
  assert.deepEqual(report(32, false).levels, [1, 1, 1, 2]);
  assert.deepEqual(first.levels, [1, 1, 1, 1]);
  space.edges.push({ from: 0, to: 2 });
  space.nodes[2].depth = 1;
  space.nodes[3].depth = space.nodes[4].depth = 2;
  assert.deepEqual(report(48, true), {
    expanded: 48,
    levels: [1, 2, 2],
    states: 5,
    transitions: 5,
    violations: 1,
  });
});
