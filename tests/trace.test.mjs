import test from "node:test";
import assert from "node:assert/strict";
import { fields, trace, show, divergence } from "../src/trace.ts";
import order from "../examples/order.itf.json" with { type: "json" };
import report from "../examples/order.tenkei.json" with { type: "json" };

test("ITF structure and metadata", () => {
  assert.throws(() => trace({ states: [] }));
  assert.throws(() => trace({ states: [null] }));
  assert.equal(fields(trace(order)[1]).get("observation.status"), "Declined");
  assert.ok(!("#meta" in trace(order)[0]));
});
test("ITF values keep precision and ignore set and map order", () => {
  assert.equal(show({ "#bigint": "9007199254740993" }), "9007199254740993");
  assert.equal(show({ "#tup": [true, null] }), "(true, null)");
  assert.equal(show({ "#set": [2, 1] }), show({ "#set": [1, 2] }));
  assert.equal(
    show({
      "#map": [
        ["b", 1],
        ["a", 2],
      ],
    }),
    'Map("a" → 2, "b" → 1)',
  );
  assert.notEqual(show(null), show(undefined));
});
test("Tenkei divergence is tied to a recorded step", () => {
  assert.equal(divergence(report, trace(order)).step, 4);
  assert.throws(() => divergence(report, trace(order).reverse()));
  assert.throws(() => divergence({ ...report, histories: 2 }, trace(order)));
});
test("reject a different observation even when the command matches", () => {
  const states = structuredClone(trace(order));
  states[4].observation.shipped = false;
  assert.throws(() => divergence(report, states), /Expected value/);
});
