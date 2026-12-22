import { test } from "node:test";
import assert from "node:assert/strict";
import { autoValidate } from "../src/auto-validation.ts";

async function run(count, outcome, initialLimited = false) {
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
  const result = await autoValidate(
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
    async (step) => {
      updates.push(step);
      return false;
    },
  );
  assert.deepEqual(result.summary.steps, updates);
  return result;
}
test("one clean batch cannot hide a later contradictory observation", async () => {
  const { summary, rounds } = await run(65, (i) => (i === 33 ? 2 : 1));
  assert.equal(summary.reason, "unresolved");
  assert.deepEqual(
    summary.steps.map((step) => step.violations),
    [0, 1],
  );
  assert.equal(rounds[1].eligible.length, 64);
  assert.equal(rounds[1].witness.root, 35);
});
test("distinguishes missing matches, incomplete exploration and clean evidence", async () => {
  assert.equal((await run(1, () => undefined)).summary.reason, "no-matches");
  assert.equal((await run(1, () => 1, true)).summary.reason, "limited");
  assert.equal((await run(1, () => 1)).summary.reason, "exhausted");
});

test("a full automatic run fits in the saved history even beyond round 50", async () => {
  const { maxValidations } = await import("../src/validation.ts");
  const { rounds, summary } = await run(4092, () => 1);
  assert.equal(summary.reason, "exhausted");
  assert.equal(rounds.length, 128);
  assert.ok(rounds.length <= maxValidations);
  assert.equal(rounds.at(-1).eligible.length, 4092);
});
