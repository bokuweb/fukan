import { test } from "node:test";
import assert from "node:assert/strict";
import { align } from "../src/overlay.ts";

function slice(edges, branch = 0, start = 10) {
  const failure = {
    name: "safe",
    step: edges.length,
    value: "Failed",
    explanation: [],
  };
  const nodes = [failure];
  const links = [];
  let to = failure;
  for (let step = edges.length; step > 0; step--) {
    const from = {
      name: "count",
      step,
      value: String(step),
      explanation: [],
      origin: {
        step,
        branch,
        assignment: {
          target: "count",
          start,
          expression: "count' = count + 1",
          inputs: ["count"],
        },
      },
    };
    nodes.push(from);
    links.push({ from, to, kind: "value" });
    to = from;
  }
  return {
    route: { root: 0, edges },
    failure,
    nodes,
    links,
    partial: false,
    unknown: false,
  };
}

test("align repeated writes from the failure while preserving each route and step", () => {
  const { nodes, links } = align([slice([2, 2]), slice([4]), slice([7, 7])]);
  assert.deepEqual(
    nodes.map((group) => group.status),
    ["shared", "changed", "exclusive"],
  );
  assert.deepEqual(
    nodes[1].members.map(({ tag, node }) => [tag, node.step]),
    [
      ["A", 2],
      ["B", 1],
      ["C", 2],
    ],
  );
  assert.deepEqual(
    links.map((link) => [link.status, ...link.tags]),
    [
      ["changed", "A", "B", "C"],
      ["exclusive", "A", "C"],
    ],
  );
});
test("equal values from distinct assignment sites and branches stay separate", () => {
  const { nodes } = align([slice([1]), slice([2], 1), slice([3], 0, 45)]);
  assert.equal(nodes.filter((g) => g.status === "exclusive").length, 3);
});
test("unresolved writes cannot be evidence of shared origin", () => {
  const paths = [slice([1]), slice([1])];
  for (const path of paths) path.nodes[1].origin = { step: 1 };
  const result = align(paths);
  assert.equal(result.unknown, true);
  assert.equal(result.nodes.length, 3);
  assert.deepEqual(
    result.links.map((e) => e.tags),
    [["A"], ["B"]],
  );
});
