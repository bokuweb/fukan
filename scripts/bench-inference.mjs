import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as current from "../src/passing-condition.ts";
import { fields } from "../src/trace.ts";

const engines = { current };
if (process.argv[2]) {
  const file = resolve(process.argv[2], "src/passing-condition.ts");
  engines.baseline = await import(pathToFileURL(file));
}

let seed = 42;
function random(limit) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * limit);
}

const nodes = [{ state: {} }, { state: {} }];
const edges = Array.from({ length: 1024 }, (_, i) => {
  const ready = Boolean(i & 1);
  const retry = Boolean(i & 2);
  const leader = Boolean(i & 4);
  const lease = Boolean(i & 8);
  const peers = {};
  for (let p = 0; p < 7; p++) {
    peers[p] = {
      offset: { "#bigint": String(random(100000)) },
      lag: random(4096),
      queue: random(8),
      online: random(4) > 0,
    };
  }
  nodes.push({ state: { ready, retry, leader, lease, peers } });
  const to = (ready || retry) && (leader || lease) ? 1 : 0;
  return { from: i + 2, to, label: "send" };
});
const space = { nodes, edges, check: { violations: [0] } };
const failed = { root: 2, edges: [0] };
const passed = { root: 7, edges: [5] };
const rows = edges.map(({ from }) => fields(nodes[from].state));
assert.equal(rows[0].size, 32);
const passing = edges.filter(({ to }) => to === 1).length;

const samples = new Map(Object.keys(engines).map((name) => [name, []]));
for (let round = -2; round < 7; round++) {
  for (const [name, { passingCondition, termMatches }] of Object.entries(
    engines,
  )) {
    const start = performance.now();
    const condition = passingCondition(space, failed, passed);
    const elapsed = performance.now() - start;

    assert.equal(condition?.passing, passing);
    assert.equal(condition.failing, edges.length - passing);
    function matches(expr, row) {
      if ("field" in expr) return termMatches(expr, row.get(expr.field));
      const method = expr.join === "OR" ? "some" : "every";
      return expr.terms[method]((child) => matches(child, row));
    }
    assert.ok(matches(condition, rows[passed.edges[0]]));
    edges.forEach(({ to }, i) => {
      assert.equal(matches(condition, rows[i]), to === 1, name + " edge " + i);
    });
    if (round >= 0) samples.get(name).push(elapsed);
  }
}
console.log(
  `${process.version}, 1024 edges × 32 fields, ${passing} passing, ${edges.length - passing} failing, selected covered, 0 mismatches`,
);
for (const [name, times] of samples) {
  const sorted = times.sort((a, b) => a - b).map((t) => t.toFixed(2));
  console.log(
    `${name}: median ${sorted[3]} ms, range ${sorted[0]} to ${sorted.at(-1)} ms, 7 runs after 2 warmups`,
  );
}
