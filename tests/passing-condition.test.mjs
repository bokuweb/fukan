import { test } from "node:test";
import assert from "node:assert/strict";
import { passingCondition } from "../src/passing-condition.ts";

function samples(...rows) {
  return {
    nodes: [
      { state: {} },
      { state: {} },
      ...rows.map(([state]) => ({ state })),
    ],
    edges: rows.map(([, to, label = "pay"], i) => ({ from: i + 2, to, label })),
    check: { violations: [0] },
  };
}
const failed = { root: 2, edges: [0] };
const passed = { root: 3, edges: [1] };

test("prefers the changed scalar with the most passing edges before the action", () => {
  const space = samples(
    [{ a: false, wallet: { n: 0 } }, 0],
    [{ a: true, wallet: { n: { "#bigint": "1" } } }, 1],
    [{ a: false, wallet: { n: 1 } }, 1],
    [{ a: true, wallet: { n: 1 } }, 0, "cancel"],
  );
  space.edges.push({ from: 0, to: 0, label: "pay" });
  assert.deepEqual(passingCondition(space, failed, passed), {
    terms: [{ field: "wallet.n", value: "1" }],
    passing: 2,
    failing: 1,
  });
});

test("requires both terms when each alone also appears before a failure", () => {
  const space = samples(
    [{ b: false, a: false }, 0],
    [{ b: true, a: true }, 1],
    [{ b: true, a: false }, 0],
    [{ b: false, a: true }, 0],
  );
  assert.deepEqual(passingCondition(space, failed, passed), {
    terms: [
      { field: "a", value: "true" },
      { field: "b", value: "true" },
    ],
    passing: 1,
    failing: 3,
  });
  space.edges.push({ from: 3, to: 0, label: "pay" });
  assert.equal(passingCondition(space, failed, passed), undefined);
});

test("only compares unambiguous edges on the same branch", () => {
  const space = samples(
    [{ x: 0 }, 0],
    [{ x: 1 }, 1],
    [{ x: 1 }, 0],
    [{ x: 1 }, 1],
  );
  const data = { byEdge: [[0], [0], [1], [0, 1]] };
  assert.deepEqual(passingCondition(space, failed, passed, data), {
    terms: [{ field: "x", value: "1" }],
    passing: 1,
    failing: 1,
  });
  data.byEdge[1] = [0, 1];
  assert.equal(passingCondition(space, failed, passed, data), undefined);
});

test("ignores changed collections and unchanged scalar fields", () => {
  const space = samples([{ x: 0, y: [0] }, 0], [{ x: 0, y: [1] }, 1]);
  assert.equal(passingCondition(space, failed, passed), undefined);
});

test("can distinguish a pair using the last field in the search window", () => {
  const low = Object.fromEntries(
    Array.from({ length: 32 }, (_, i) => [
      "v" + String(i).padStart(2, "0"),
      false,
    ]),
  );
  const high = Object.fromEntries(Object.keys(low).map((k) => [k, true]));
  const space = samples(
    [low, 0],
    [high, 1],
    [{ ...high, v00: false }, 0],
    [{ ...high, v31: false }, 0],
  );
  assert.deepEqual(passingCondition(space, failed, passed)?.terms, [
    { field: "v00", value: "true" },
    { field: "v31", value: "true" },
  ]);
});
