import { test } from "node:test";
import assert from "node:assert/strict";
import { findAvoidance } from "../src/avoidance.ts";

function graph(transitions, violations = [2]) {
  const edges = transitions.map(([from, to, label]) => ({ from, to, label }));
  return {
    nodes: Array.from({ length: 8 }, () => ({ depth: 1 })),
    edges,
    check: { violations },
  };
}
const route = (...edges) => ({ root: 0, edges });

test("keeps the latest prefix, then prefers shortest passing detours and distinct final edges", () => {
  const space = graph([
    [0, 1, "start"],
    [1, 2, "pay"],
    [0, 3, "pay"],
    [1, 4, "prepare"],
    [4, 5, "fund"],
    [5, 6, "pay"],
    [4, 6, "pay"],
    [4, 1, "reset"],
    [1, 5, "fund"],
    [1, 1, "wait"],
    [2, 3, "pay"],
  ]);
  assert.deepEqual(findAvoidance(space, route(0, 1)), {
    matches: [route(0, 3, 6), route(0, 8, 5), route(2)],
    alternatives: [],
    frontier: [],
    limited: false,
  });
});

test("does not take a failing shortcut or treat an unchanged prefix as a fix", () => {
  const space = graph([
    [0, 1, "pay"],
    [1, 2, "pay"],
    [2, 3, "pay"],
    [0, 4, "prepare"],
    [4, 5, "fund"],
    [5, 6, "pay"],
  ]);
  assert.deepEqual(findAvoidance(space, route(0, 1)).matches, [route(3, 4, 5)]);
});

test("preserves the earlier failure and recovery, with no search before recovery", () => {
  const space = graph([
    [0, 2, "pay"],
    [2, 1, "reset"],
    [1, 2, "pay"],
    [0, 3, "pay"],
    [1, 4, "fund"],
  ]);
  assert.deepEqual(findAvoidance(space, route(0, 1, 2)).alternatives, [
    route(0, 1, 4),
  ]);
  space.edges.push({ from: 4, to: 3, label: "pay" });
  assert.deepEqual(findAvoidance(space, route(0, 1, 2)).matches, [
    route(0, 1, 4, 5),
  ]);
  assert.deepEqual(findAvoidance(space, { root: 2, edges: [] }).matches, []);
});

test("same labels need unambiguous matching source branches when provenance is available", () => {
  const space = graph([
    [0, 2, "pay"],
    [0, 1, "pay"],
    [0, 3, "pay"],
    [0, 4, "pay"],
  ]);
  const data = { byEdge: [[0], [1], [0, 1], [0]] };
  assert.deepEqual(findAvoidance(space, route(0), data).matches, [route(3)]);
  data.byEdge[0] = [0, 1];
  assert.deepEqual(findAvoidance(space, route(0), data).alternatives, [
    route(1),
    route(2),
    route(3),
  ]);
});

test("only reachable passing states contribute expansion candidates and incomplete evidence", () => {
  const space = graph([
    [0, 2, "pay"],
    [0, 1, "fund"],
    [1, 0, "loop"],
    [2, 3, "recover"],
  ]);
  space.nodes[3].limit = "depth";
  assert.equal(findAvoidance(space, route(0)).limited, false);
  space.nodes[1].limit = "choices";
  assert.equal(findAvoidance(space, route(0)).limited, true);
  space.nodes[0].limit = "states";
  assert.deepEqual(findAvoidance(space, route(0)).frontier, [0]);
});

test("ranks every passing target before the cap and retains a demoted selection", () => {
  const space = graph([
    [0, 2, "pay"],
    [0, 1, "pay"],
    [0, 3, "pay"],
    [0, 4, "pay"],
    [0, 5, "pay"],
    [3, 6, "later"],
    [6, 2, "fail"],
  ]);
  space.nodes[4].limit = "choices";
  const selected = findAvoidance(space, route(0)).matches[0];
  assert.deepEqual(selected, route(1));

  space.edges.push({ from: 1, to: 2, label: "fail" });
  const ranked = [route(4), route(3), route(2)];
  assert.deepEqual(findAvoidance(space, route(0)).matches, ranked);
  assert.deepEqual(
    findAvoidance(space, route(0), undefined, selected).matches,
    [...ranked, route(1)],
  );
  space.check.violations.push(1);
  assert.deepEqual(
    findAvoidance(space, route(0), undefined, selected).matches,
    ranked,
  );
});
