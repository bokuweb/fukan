import { test } from "node:test";
import assert from "node:assert/strict";
import { autoValidate } from "../src/auto-validation.ts";

function run(count, outcome, initialLimited = false) {
  const nodes = Array.from({ length: count + 3 }, (_, id) => ({
    state: { ok: id !== 0 },
    depth: 0,
    ...(id >= 3 ? { limit: "depth" } : {}),
  }));
  const edge = (from, to) => ({ from, to, label: "enter" });
  const space = {
    nodes,
    initialLimited,
    roots: nodes.map((_, i) => i),
    check: { violations: [2] },
    edges: [edge(0, 2), edge(1, 1)],
  };
  const updates = [];
  const result = autoValidate(
    space,
    { root: 0, edges: [0] },
    { root: 1, edges: [1] },
    undefined,
    {
      condition: {
        terms: [{ field: "ok", value: "true" }],
        passing: 1,
        failing: 1,
      },
      edgeStart: 2,
    },
    ([id]) => {
      delete nodes[id].limit;
      const target = outcome(id - 2);
      if (target) space.edges.push(edge(id, target));
    },
    (step) => updates.push(step),
  );
  assert.deepEqual(result.summary.steps, updates);
  return result;
}
test("one clean batch cannot hide a later contradictory observation", () => {
  const { summary, rounds } = run(65, (i) => (i === 33 ? 2 : 1));
  assert.equal(summary.reason, "unresolved");
  assert.deepEqual(
    summary.steps.map((step) => step.violations),
    [0, 1],
  );
  assert.equal(rounds[1].eligible.length, 64);
  assert.equal(rounds[1].witness.root, 35);
});
test("distinguishes missing matches, incomplete exploration and clean evidence", () => {
  assert.equal(run(1, () => undefined).summary.reason, "no-matches");
  assert.equal(run(1, () => 1, true).summary.reason, "limited");
  assert.equal(run(1, () => 1).summary.reason, "exhausted");
});
