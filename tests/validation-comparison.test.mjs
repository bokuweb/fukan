import assert from "node:assert/strict";
import test from "node:test";
import { compareValidations } from "../src/validation-comparison.ts";

const a = { field: "ok", value: "true" };
const b = { field: "limit", op: ">=", value: "2" };
const c = { field: "limit", op: "<=", value: "2" };
const round = (terms, eligible = []) => ({ condition: { terms }, eligible });

test("reordering leaves a grouped rule intact, changing its connective does not", () => {
  const from = round([a, { terms: [b, c], join: "OR" }]);
  const reordered = round([{ terms: [c, b], join: "OR" }, { ...a }]);
  assert.equal(compareValidations(from, reordered).sameRule, true);
  const changed = compareValidations(from, round([a, { terms: [b, c] }]));
  assert.equal(changed.sameRule, false);
  assert.equal(changed.added.size, 0);
  assert.equal(changed.removed.size, 0);
});

test("each occurrence is matched once and changing a bound replaces the check", () => {
  const from = round([a, b, { ...a }]);
  const to = round([a, c]);
  const diff = compareValidations(from, to);
  assert.deepEqual([...diff.removed], [b, a]);
  assert.deepEqual([...diff.added], [c]);
});

test("equal totals can conceal different transitions", () => {
  const from = round([a], [1, 2]);
  const different = compareValidations(from, round([a], [2, 3]));
  assert.equal(different.sameEvidence, false);
  assert.equal(different.shared, 1);
  assert.equal(compareValidations(from, round([b], [1, 2])).sameEvidence, true);
});
