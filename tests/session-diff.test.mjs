import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionDiff } from "../src/session-diff.ts";

test("validation rounds accumulate and missing checks differ from zero violations", () => {
  const snapshot = {
    route: { root: 1, edges: [] },
    cursor: 0,
    space: {
      nodes: [{ state: { x: 1 } }, { state: { x: { "#set": [2, 1] } } }],
      edges: [],
    },
  };
  const checked = {
    ...snapshot,
    validations: [{}],
    space: {
      ...snapshot.space,
      check: { name: "safe", violations: [] },
      nodes: [{ state: { x: 2 } }, { state: { x: { "#set": [1, 2] } } }],
    },
  };
  const { counts, changes } = sessionDiff(snapshot, checked);
  assert.deepEqual(changes, []);
  assert.deepEqual(
    counts.find((c) => c.name === "Validation rounds"),
    {
      name: "Validation rounds",
      before: 0,
      after: 1,
      delta: 1,
    },
  );
  assert.deepEqual(
    counts.find((c) => c.name === "Violations"),
    {
      name: "Violations",
      before: undefined,
      after: 0,
      delta: undefined,
    },
  );
});
