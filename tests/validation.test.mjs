import { test } from "node:test";
import assert from "node:assert/strict";
import { validateCondition, validationFrontier } from "../src/validation.ts";

test("only new comparable transitions count, including a failure into an old state", () => {
  const nodes = [
    { state: {}, depth: 0 },
    ...[0, 1, 2, 3, 4].map((n) => ({
      state: { n, flag: n === 4 },
      depth: 1,
      limit: "depth",
    })),
  ];
  const edges = nodes
    .slice(1)
    .map((_, i) => ({ from: 0, to: i + 1, label: "choose" }));
  const enter = (from, to) => edges.push({ from, to, label: "enter" }) - 1;
  const old = enter(1, 2);
  const validation = {
    edgeStart: edges.length,
    condition: {
      terms: [
        { field: "n", op: ">=", value: "2" },
        {
          join: "OR",
          terms: [
            { field: "n", value: "2" },
            { field: "flag", value: "true" },
          ],
        },
      ],
    },
  };
  enter(3, 1);
  enter(4, 1);
  enter(4, 2);
  enter(2, 2);
  const other = enter(3, 2);
  const ambiguous = enter(3, 2);
  const wrong = enter(5, 2);
  const space = { nodes, edges, roots: [0], check: { violations: [2] } };
  const data = { byEdge: edges.map(() => [0]) };
  data.byEdge[other] = [1];
  data.byEdge[ambiguous] = [0, 1];
  assert.deepEqual(
    validateCondition(space, { root: 0, edges: [0, old] }, data, validation),
    {
      matched: 1,
      missed: 1,
      rejected: 1,
      violations: 1,
      witness: { root: 0, edges: [4, wrong] },
    },
  );
  nodes[1].depth = 2;
  assert.equal(validationFrontier(space), 3);
});
