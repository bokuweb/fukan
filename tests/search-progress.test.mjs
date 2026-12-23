import { test } from "node:test";
import assert from "node:assert/strict";
import { searchProgress, rows, slots } from "../src/search-progress.ts";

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
  const { graph, ...summary } = report(48, true);
  assert.deepEqual(graph.path, [0, rows + 1]);
  assert.deepEqual(graph.failures, [2 * rows + 1]);
  assert.deepEqual(summary, {
    expanded: 48,
    levels: [1, 2, 2],
    states: 5,
    transitions: 5,
    violations: 1,
  });
});

test("coalescing a layer preserves back edges, loops and previous violations", () => {
  const space = {
    nodes: [{ depth: 0 }],
    edges: [],
    check: { violations: [rows] },
  };
  const report = searchProgress(space);
  function add() {
    space.edges.push({ from: 0, to: space.nodes.length });
    space.nodes.push({ depth: 1 });
  }
  for (let i = 0; i < rows; i++) add();
  space.edges.push({ from: rows, to: 0 }, { from: rows, to: rows });
  const first = report(16, false).graph;
  add();
  space.check.violations.push(rows - 1);
  const next = report(32, false).graph;
  const last = rows + rows / 2 - 1;
  assert.deepEqual(first.failures, [2 * rows - 1]);
  assert.deepEqual(next.failures, [last]);
  assert.deepEqual(first.failureCounts, [1]);
  assert.deepEqual(next.failureCounts, [2]);
  assert.deepEqual(first.widths, [1, 1]);
  assert.deepEqual(next.widths, [1, 2]);
  assert.ok(next.links.includes(last * slots));
  assert.ok(next.links.includes(last * slots + last));
  assert.deepEqual(next.path, [0, last + 1]);
  assert.equal(next.links.length, rows / 2 + 3);
});
