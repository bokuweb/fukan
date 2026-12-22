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

test("compound goals evaluate all clauses on the same state, including failures", () => {
  const space = {
    nodes: [
      { state: { n: 1 }, depth: 0 },
      { state: { n: 2 }, depth: 1 },
      { state: { n: 3 }, depth: 2 },
    ],
    check: { violations: [2] },
  };
  const field = { kind: "field", field: "n", op: ">", value: "1" };
  const run = (kind, conditions) =>
    search(
      space,
      { goal: { kind, conditions }, budget: 2, order: "breadth" },
      assert.fail,
    );
  const conditions = [field, { kind: "violation" }];
  assert.equal(run("all", conditions).match, 2);
  assert.equal(run("any", conditions).match, 1);
  assert.deepEqual(run("any", conditions).satisfied, [true, false]);
  assert.equal(
    run("all", [{ ...field, op: "<", value: "3" }, { kind: "violation" }])
      .reason,
    "exhausted",
  );
  assert.throws(() => run("all", []), /at least one/);
});

test("grouping changes the match on the same state", () => {
  const space = { nodes: [{ state: { n: 1 }, depth: 0 }] };
  const run = (goal) =>
    search(space, { goal, budget: 1, order: "breadth" }, assert.fail);
  const a = { kind: "field", field: "n", op: "=", value: "0" };
  const b = { ...a, op: ">" };
  const c = { ...a, value: "1" };
  const all = (...conditions) => ({ kind: "all", conditions });
  const any = (...conditions) => ({ kind: "any", conditions });
  assert.equal(run(all(a, any(b, c))).reason, "exhausted");
  const hit = run(any(all(a, b), c));
  assert.equal(hit.match, 0);
  assert.deepEqual(hit.satisfied, [
    { met: false, children: [false, true] },
    true,
  ]);
  assert.throws(() => run(any(c, all())), /at least one/);
  assert.throws(() => run(any(c, all({ kind: "violation" }))), /invariant/);
  assert.throws(() => run(any(c, all({ ...b, value: "x" }))), /integer/);
});

test("a shortcut reorders the pending frontier by depth and then state id", () => {
  const nodes = [1, 100, 2].map((depth) => ({
    depth,
    state: {},
    limit: "depth",
  }));
  const result = search(
    { nodes, edges: [] },
    {
      order: "breadth",
      budget: 3,
      goal: { kind: "field", field: "n", op: "=", value: "5" },
    },
    ([id]) => {
      delete nodes[id].limit;
      if (id === 0) {
        nodes[1].depth = 2;
        return true;
      }
    },
  );
  assert.deepEqual(result, { reason: "exhausted", batches: [[0], [1], [2]] });
});

test("a violation found during expansion satisfies the goal immediately", () => {
  const nodes = [{ state: {}, depth: 0, limit: "depth" }];
  const check = { violations: [] };
  const result = search(
    { nodes, edges: [], check },
    { order: "breadth", budget: 1, goal: { kind: "violation" } },
    () => {
      delete nodes[0].limit;
      nodes.push({ state: {}, depth: 1 });
      check.violations.push(1);
    },
  );
  assert.deepEqual(result, { reason: "match", batches: [[0]], match: 1 });
});
