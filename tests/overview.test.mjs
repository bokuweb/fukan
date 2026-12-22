import { test } from "node:test";
import assert from "node:assert/strict";
import { overview } from "../src/overview.ts";

test("every state and directed transition contributes exactly once, including loops and revisits", () => {
  const nodes = Array.from({ length: 16384 }, (_, id) => ({
    depth: id % 101,
    limit: id % 2 ? "depth" : undefined,
  }));
  const edges = nodes.flatMap((_, id) => [
    { from: id, to: id },
    { from: id, to: id ? id - 1 : 0 },
  ]);
  const { clusters, owner, links, layers } = overview(
    { nodes, edges, check: { violations: [0, 16383] } },
    9,
    7,
  );
  assert.ok(layers.length <= 9);
  assert.ok(layers.every((layer) => layer.length <= 7));
  assert.deepEqual(
    clusters.flatMap((c) => c.ids).sort((a, b) => a - b),
    nodes.map((_, i) => i),
  );
  assert.deepEqual(
    clusters.filter((c) => c.tone === "violation").flatMap((c) => c.ids),
    [0, 16383],
  );
  const counts = new Map(links.map((l) => [[l.from, l.to].join("/"), l.count]));
  for (const { from, to } of edges) {
    const key = [owner[from], owner[to]].join("/");
    counts.set(key, counts.get(key) - 1);
  }
  assert.ok([...counts.values()].every((c) => c === 0));
});
test("added and removed actions between identical endpoints stay separate", () => {
  const nodes = [
    { depth: 0, presence: "shared" },
    { depth: 1, presence: "shared" },
  ];
  const edges = ["added", "removed", "shared", "added"].map((presence) => ({
    from: 0,
    to: 1,
    presence,
  }));
  const { links } = overview({ nodes, edges }, 17, 9);
  assert.deepEqual(
    links.map((l) => l.lane),
    [-1, 0, 1],
  );
  assert.deepEqual(
    links.map((l) => [l.tone, l.count]),
    [
      ["added", 2],
      ["removed", 1],
      ["shared", 1],
    ],
  );
});
