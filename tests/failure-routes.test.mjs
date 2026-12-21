import { test } from "node:test";
import assert from "node:assert/strict";
import { failureRoutes } from "../src/failure-routes.ts";

test("comparison keeps distinct arrivals, recovery and pinned history without duplicating shortest prefixes", () => {
  const space = {
    roots: [0, 3],
    nodes: [0, 1, 2, 0].map((depth) => ({ depth })),
    check: { violations: [1, 2, 3] },
    edges: [
      { from: 0, to: 1, label: "charge" },
      { from: 0, to: 1, label: "retry" },
      { from: 1, to: 2, label: "still failing" },
      { from: 2, to: 0, label: "reset" },
    ],
  };
  const active = { root: 0, edges: [0, 2, 3, 0] };
  const pin = { root: 0, edges: [1] };
  const entries = failureRoutes(space, active, [1, 4], 4, pin);
  assert.deepEqual(
    entries.map((c) => c.route),
    [active, pin, { root: 0, edges: [0] }, { root: 3, edges: [] }],
  );
  assert.match(entries[1].label, /Pinned/);
});
