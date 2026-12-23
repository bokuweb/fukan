import test from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import {
  fields,
  trace,
  show,
  divergence,
  divergences,
  coverage,
  commandLabel,
} from "../src/trace.ts";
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

async function fixture(name) {
  return JSON.parse(
    await readFile(new URL(`fixtures/${name}`, import.meta.url), "utf8"),
  );
}
test("match a tagged command that Tenkei decoded from an ITF tuple", async () => {
  const found = divergence(
    await fixture("todo.tenkei.json"),
    trace(await fixture("todo.itf.json")),
  );
  assert.equal(found.step, 0);
  assert.equal(found.path, "/status");
});
test("tie each divergence to its history", async () => {
  const report = await fixture("stock-two.tenkei.json");
  const short = trace(await fixture("stock-first.itf.json"));
  const long = trace(await fixture("stock.itf.json"));
  const found = divergences(report, [short, long]);
  assert.deepEqual(
    found.map(({ history, step, path }) => ({ history, step, path })),
    [{ history: 1, step: 2, path: "/accepted" }],
  );
  assert.throws(() => divergences(report, [long, short]), /does not match/);
  assert.throws(() => divergences(report, [long]), /covers 2 histories/);
  assert.deepEqual(
    divergences({ ...report, divergences: [] }, [short, long]),
    [],
  );
});
test("a decoded integer still differs from the string with the same digits", async () => {
  const report = await fixture("stock.tenkei.json");
  const states = trace(await fixture("stock.itf.json"));
  report.divergences[0].mismatch.path = "/remaining";
  report.divergences[0].mismatch.expected = 0;
  assert.equal(divergence(report, states).expected, 0);
  report.divergences[0].mismatch.expected = "0";
  assert.throws(() => divergence(report, states), /Expected value/);
});
test("keep the driver error from a run that stopped", async () => {
  const report = await fixture("stock.tenkei.json");
  report.divergences[0].driverError = "connection lost";
  const states = trace(await fixture("stock.itf.json"));
  assert.equal(divergence(report, states).driverError, "connection lost");
});
test("locate unconfirmed transitions in the loaded histories", async () => {
  const first = trace(await fixture("stock-first.itf.json"));
  const full = trace(await fixture("stock.itf.json"));
  const diverged = coverage(await fixture("stock-two.tenkei.json"), [
    first,
    full,
  ]);
  assert.deepEqual(diverged.transitions, { matched: 1, total: 2 });
  assert.deepEqual(
    diverged.missing.map(({ command, at }) => ({ command, at })),
    [{ command: "reserve", at: { history: 1, step: 2 } }],
  );
  const reference = coverage(await fixture("stock-gap.tenkei.json"), [first]);
  assert.equal(reference.missing.length, 1);
  assert.equal(reference.missing[0].at, undefined);
});
test("count reviewed items lost since the baseline", async () => {
  const report = await fixture("stock-gap.tenkei.json");
  report.coverageLoss = {
    states: ["a"],
    transitions: ["b", "c"],
    histories: [],
  };
  assert.equal(coverage(report, []).lost, 3);
});
test("label tagged commands by name and argument", () => {
  assert.equal(commandLabel("reserve"), "reserve");
  assert.equal(commandLabel({ tag: "Start", value: { "#tup": [] } }), "Start");
  assert.equal(
    commandLabel({ tag: "Toggle", value: { "#bigint": "1" } }),
    "Toggle(1)",
  );
  assert.equal(commandLabel({ tag: "Pay", id: 1 }), '{"id": 1, "tag": "Pay"}');
});
