import { test } from "node:test";
import assert from "node:assert/strict";
import { failureEvidence } from "../src/failure-evidence.ts";

const leaf = (name, status) => ({ status, expression: name, fields: [name] });
const initial = { root: 0, edges: [] };
test("only false conjuncts contribute, including true inputs under NOT", () => {
  const space = { nodes: [{ state: { x: false, ready: true, other: true } }] };
  const byCheck = [
    {
      status: "failed",
      operator: "all",
      children: [
        leaf("other", "passed"),
        { status: "unknown" },
        {
          status: "failed",
          operator: "any",
          children: [
            leaf("x", "failed"),
            {
              status: "failed",
              operator: "not",
              children: [leaf("ready", "passed")],
            },
          ],
        },
      ],
    },
  ];
  const evidence = failureEvidence(space, initial, { byCheck });
  assert.deepEqual(
    evidence.facts.map((f) => f.label),
    ["x", "NOT (ready)"],
  );
  assert.deepEqual(
    [...evidence.values],
    [
      ["x", "false"],
      ["ready", "true"],
    ],
  );
  assert.equal(evidence.partial, true);
  assert.deepEqual(
    [...failureEvidence(space, initial).values.keys()],
    ["x", "ready", "other"],
  );
});

function run(fast, branches = [1]) {
  const space = {
    nodes: [
      { state: { fast, ready: false } },
      { state: { fast, ready: true } },
      { state: { total: fast ? 7 : 9 } },
      { state: { total: fast ? 7 : 9 } },
    ],
    edges: [
      { from: 0, to: 1, label: "start" },
      { from: 1, to: 2, label: "post" },
      { from: 2, to: 3, label: "copy" },
    ],
  };
  return failureEvidence(
    space,
    { root: 0, edges: [0, 1, 2] },
    {
      byCheck: [, , , { ...leaf("total", "failed"), expression: "total == 0" }],
      byEdge: [[0], branches, [2]],
      branches: [{ start: 10 }, { start: 20 }, { start: 30 }],
      byState: [
        [{ unguarded: true, status: "unknown" }],
        [, leaf("ready", "passed")],
      ],
      assignments: [
        [
          { target: "fast", copy: true },
          { target: "ready", expression: "ready' = true", inputs: [] },
        ],
        [
          {
            target: "total",
            expression: "total' = if (fast) 7 else 9",
            inputs: [],
            decisions: [leaf("fast", fast ? "passed" : "failed")],
          },
        ],
        [{ target: "total", copy: true }],
      ],
    },
  );
}
test("one write site shares its key across values, with distinct decisions and an earlier guard input", () => {
  const a = run(true);
  const b = run(false);
  assert.equal(a.partial, false);
  assert.deepEqual(
    a.facts.map((f) => f.label),
    [
      "total == 0",
      "total' = if (fast) 7 else 9",
      "Then · fast",
      "ready",
      "ready' = true",
    ],
  );
  assert.equal(a.facts[1].key, b.facts[1].key);
  assert.match(
    [...a.facts[1].occurrences.keys()][0],
    /Step 2 · post · total = 7/,
  );
  assert.match([...b.facts[1].occurrences.keys()][0], /total = 9/);
  assert.notEqual(a.facts[2].key, b.facts[2].key);
  assert.equal(b.facts[2].label, "Else · fast");
});
test("ambiguous edges stop the history without guessing a write", () => {
  const result = run(false, [0, 1]);
  assert.equal(result.partial, true);
  assert.deepEqual(
    result.facts.map((f) => f.kind),
    ["clause"],
  );
});

test("a repeated write shows each step's own pre-state", () => {
  const space = {
    nodes: [0, 1, 2].map((n) => ({ state: { n } })),
    edges: [
      { from: 0, to: 1, label: "add" },
      { from: 1, to: 2, label: "add" },
    ],
  };
  const write = {
    target: "n",
    start: 1,
    expression: "n' = n + 1",
    inputs: ["n"],
  };
  const evidence = failureEvidence(
    space,
    { root: 0, edges: [0, 1] },
    {
      byCheck: [, , { ...leaf("n", "failed"), expression: "n < 2" }],
      byEdge: [[0], [0]],
      branches: [{ start: 0 }],
      byState: [[{ unguarded: true }], [{ unguarded: true }]],
      assignments: [[write], [write]],
    },
  );
  const changes = evidence.facts.find(
    (f) => f.kind === "assignment",
  ).occurrences;
  assert.equal(changes.size, 2);
  assert.equal(changes.get("Step 2 · add · n = 2").get("n"), "1");
  assert.equal(changes.get("Step 1 · add · n = 1").get("n"), "0");
});
