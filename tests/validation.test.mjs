import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSession, resumeSession } from "../src/session.ts";
import { maxConditionTerms } from "../src/passing-condition.ts";
import {
  recordValidation,
  maxValidations,
  validateCondition,
  validationFrontier,
} from "../src/validation.ts";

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

function session() {
  const space = {
    vars: ["n"],
    initialLimited: false,
    roots: [0, 1],
    nodes: [0, 1, 2].map((n) => ({ state: { n }, depth: n === 2 ? 1 : 0 })),
    edges: [
      { from: 0, to: 2, label: "enter" },
      { from: 1, to: 1, label: "enter" },
      { from: 1, to: 0, label: "enter" },
      { from: 1, to: 2, label: "enter" },
      { from: 2, to: 0, label: "enter" },
      { from: 1, to: 2, label: "other" },
    ],
    check: { name: "safe", violations: [2] },
  };
  const failed = { root: 0, edges: [0] };
  const selected = { root: 1, edges: [1] };
  const entry = recordValidation(
    space,
    failed,
    selected,
    { byEdge: [[0], [0], [0], [1], [0], [0]] },
    {
      edgeStart: 2,
      condition: {
        terms: [{ field: "n", value: "1" }],
        passing: 1,
        failing: 1,
      },
    },
  );
  return {
    format: "fukan/1",
    name: "test",
    space,
    route: failed,
    cursor: 0,
    visited: [0],
    taken: [],
    view: "space",
    validations: [entry],
  };
}

test("restoring without sources keeps each batch's action identity and verdict", () => {
  const saved = session();
  const { validations, ...legacy } = saved;
  assert.equal(parseSession(legacy).validations, undefined);
  assert.deepEqual(
    parseSession({ ...legacy, validations: [] }).validations,
    [],
  );
  const [entry] = validations;
  assert.deepEqual(entry.eligible, [2]);
  const space = structuredClone(saved.space);
  space.edges.push({ from: 1, to: 2, label: "enter" });
  const next = resumeSession(saved, space, [1]);
  next.validations.push(
    recordValidation(
      space,
      entry.failed,
      entry.selected,
      { byEdge: [[0], [0], [0], [1], [0], [0], [0]] },
      entry,
    ),
  );
  const restored = parseSession(JSON.parse(JSON.stringify(next)));
  const [first, second] = restored.validations;
  assert.equal(second.edgeStart, first.edgeStart);
  assert.deepEqual(
    validateCondition(restored.space, first.failed, undefined, first),
    {
      matched: 1,
      missed: 0,
      rejected: 0,
      violations: 0,
      witness: undefined,
    },
  );
  assert.deepEqual(
    validateCondition(restored.space, second.failed, undefined, second),
    {
      matched: 1,
      missed: 0,
      rejected: 0,
      violations: 1,
      witness: { root: 1, edges: [6] },
    },
  );
});

test("session import rejects invalid validation ranges, paths and conditions", () => {
  const saved = session();
  const [entry] = saved.validations;
  const { condition } = entry;
  const [term] = condition.terms;
  let deep = term;
  for (let i = 0; i <= maxConditionTerms; i++) deep = { terms: [deep] };
  const invalid = [
    { edgeStart: -1 },
    { edgeEnd: 1 },
    { edgeEnd: 7 },
    { failed: entry.selected },
    { selected: { root: 1, edges: [] } },
    { failed: { root: 1, edges: [0] } },
    { selected: { root: 1, edges: [2] } },
    ...[[0], [2, 2], [4], [5], [6], null].map((eligible) => ({ eligible })),
    ...[
      { terms: [] },
      { terms: [deep] },
      { join: "AND" },
      { passing: -1 },
      { failing: 0 },
      { terms: [{ ...term, op: "!=" }] },
      { terms: [{ ...term, value: 1 }] },
      { terms: [term, { terms: Array(maxConditionTerms).fill(term) }] },
    ].map((change) => ({ condition: { ...condition, ...change } })),
  ];
  for (const validations of [
    null,
    [null],
    Array(maxValidations + 1).fill(entry),
    ...invalid.map((change) => [{ ...entry, ...change }]),
  ]) {
    assert.throws(
      () => parseSession({ ...saved, validations }),
      /Invalid Fukan session/,
    );
  }
});

test("a later shortcut cannot replace the original counterexample in history", () => {
  const space = {
    vars: ["n"],
    roots: [0],
    initialLimited: false,
    nodes: [0, 1, 2, 3, 1, 1, 2].map((depth, i) => ({
      depth,
      state: { n: i === 1 || i === 3 ? 1 : 0 },
      ...(i === 5 && { limit: "depth" }),
    })),
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [0, 4],
      [1, 6],
      [0, 5],
      [3, 4],
    ].map(([from, to], i) => ({
      from,
      to,
      label: [3, 4, 6].includes(i) ? "enter" : "next",
    })),
    check: { name: "safe", violations: [4] },
  };
  const failed = { root: 0, edges: [3] };
  const entry = recordValidation(
    space,
    failed,
    { root: 0, edges: [0, 4] },
    undefined,
    {
      edgeStart: 6,
      condition: {
        terms: [{ field: "n", value: "1" }],
        passing: 1,
        failing: 1,
      },
    },
  );
  const saved = { ...session(), space, route: failed, validations: [entry] };
  const larger = structuredClone(space);
  larger.edges.push({ from: 5, to: 3, label: "shortcut" });
  larger.nodes[3].depth = 2;
  delete larger.nodes[5].limit;
  const restored = parseSession(
    JSON.parse(JSON.stringify(resumeSession(saved, larger, [5]))),
  );
  const [round] = restored.validations;
  assert.deepEqual(
    validateCondition(larger, failed, undefined, round).witness.edges,
    [0, 1, 2, 6],
  );
  round.witness.edges = [5, 7, 6];
  assert.throws(() => parseSession(restored), /validation witness/);
});
