import { test } from "node:test";
import assert from "node:assert/strict";
import { search } from "../src/strategy.ts";

function tree() {
  const nodes = [{ state: { n: 1 }, depth: 0, limit: "depth" }];
  const space = { nodes, edges: [] };
  function expand([id]) {
    delete nodes[id].limit;
    const {
      state: { n },
      depth,
    } = nodes[id];
    for (const child of [2 * n, 2 * n + 1])
      nodes.push({ state: { n: child }, depth: depth + 1, limit: "depth" });
  }
  return (order, budget) =>
    search(
      space,
      {
        order,
        budget,
        goal: { kind: "field", field: "n", op: "=", value: "8" },
      },
      expand,
    );
}

test("changing the order changes which states fit the same budget", () => {
  const breadth = tree();
  assert.deepEqual(breadth("breadth", 3), {
    reason: "budget",
    batches: [[0], [1], [2]],
  });
  assert.deepEqual(breadth("breadth", 1), {
    reason: "match",
    batches: [[3]],
    match: 7,
  });
  assert.deepEqual(tree()("depth", 3), {
    reason: "match",
    batches: [[0], [1], [3]],
    match: 5,
  });
});

test("known results prefer shallow states, preserve exact integers and skip absent fields", () => {
  const nodes = [
    { depth: 0, state: {} },
    {
      depth: 3,
      state: { order: { amount: { "#bigint": "9007199254740993" } } },
    },
    {
      depth: 1,
      state: { order: { amount: { "#bigint": "9007199254740992" } } },
    },
  ];
  const space = { nodes, check: { violations: [1, 2] } };
  const run = (goal) =>
    search(space, { order: "depth", budget: 1, goal }, assert.fail);
  const field = {
    kind: "field",
    field: "order.amount",
    op: ">",
    value: "9007199254740992",
  };
  assert.equal(run(field).match, 1);
  assert.equal(run({ ...field, op: "!=" }).match, 1);
  assert.deepEqual(run({ kind: "violation" }), {
    batches: [],
    match: 2,
    reason: "match",
  });
  assert.equal(run({ ...field, op: "<" }).reason, "exhausted");
  nodes[2].limit = "choices";
  assert.equal(run({ ...field, op: "<" }).reason, "limited");
});

test("quoted and plain strings match without numeric coercion", () => {
  const space = { nodes: [{ depth: 0, state: { s: "42" } }] };
  const run = (value, op = "=") =>
    search(
      space,
      {
        order: "depth",
        budget: 1,
        goal: { kind: "field", field: "s", op, value },
      },
      assert.fail,
    );
  assert.equal(run("42").match, 0);
  assert.equal(run('"42"').match, 0);
  assert.equal(run("41", ">").reason, "exhausted");
});
