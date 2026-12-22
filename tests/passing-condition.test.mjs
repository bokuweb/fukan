import { test } from "node:test";
import assert from "node:assert/strict";
import {
  passingCondition,
  termMatches,
  termsOf,
  maxConditionTerms,
} from "../src/passing-condition.ts";

function samples(...rows) {
  return {
    nodes: [
      { state: {} },
      { state: {} },
      ...rows.map(([state]) => ({ state })),
    ],
    edges: rows.map(([, to, label = "pay"], i) => ({ from: i + 2, to, label })),
    check: { violations: [0] },
  };
}
const failed = { root: 2, edges: [0] };
const passed = { root: 3, edges: [1] };

test("prefers the changed scalar with the most passing edges before the action", () => {
  const space = samples(
    [{ a: false, wallet: { n: 0 } }, 0],
    [{ a: true, wallet: { n: { "#bigint": "1" } } }, 1],
    [{ a: false, wallet: { n: 1 } }, 1],
    [{ a: true, wallet: { n: 1 } }, 0, "cancel"],
  );
  space.edges.push({ from: 0, to: 0, label: "pay" });
  assert.deepEqual(passingCondition(space, failed, passed), {
    terms: [{ field: "wallet.n", value: "1" }],
    passing: 2,
    failing: 1,
  });
});

test("requires both terms when each alone also appears before a failure", () => {
  const space = samples(
    [{ b: false, a: false }, 0],
    [{ b: true, a: true }, 1],
    [{ b: true, a: false }, 0],
    [{ b: false, a: true }, 0],
  );
  assert.deepEqual(passingCondition(space, failed, passed), {
    terms: [
      { field: "a", value: "true" },
      { field: "b", value: "true" },
    ],
    passing: 1,
    failing: 3,
  });
  space.edges.push({ from: 3, to: 0, label: "pay" });
  assert.equal(passingCondition(space, failed, passed), undefined);
});

test("only compares unambiguous edges on the same branch", () => {
  const space = samples(
    [{ x: 0 }, 0],
    [{ x: 1 }, 1],
    [{ x: 1 }, 0],
    [{ x: 1 }, 1],
  );
  const data = { byEdge: [[0], [0], [1], [0, 1]] };
  assert.deepEqual(passingCondition(space, failed, passed, data), {
    terms: [{ field: "x", value: "1" }],
    passing: 1,
    failing: 1,
  });
  data.byEdge[1] = [0, 1];
  assert.equal(passingCondition(space, failed, passed, data), undefined);
});

test("ignores changed collections and unchanged scalar fields", () => {
  const space = samples([{ x: 0, y: [0] }, 0], [{ x: 0, y: [1] }, 1]);
  assert.equal(passingCondition(space, failed, passed), undefined);
});

test("can distinguish a pair using the last field in the search window", () => {
  const low = Object.fromEntries(
    Array.from({ length: 32 }, (_, i) => [
      "v" + String(i).padStart(2, "0"),
      false,
    ]),
  );
  const high = Object.fromEntries(Object.keys(low).map((k) => [k, true]));
  const space = samples(
    [low, 0],
    [high, 1],
    [{ ...high, v00: false }, 0],
    [{ ...high, v31: false }, 0],
  );
  assert.deepEqual(passingCondition(space, failed, passed)?.terms, [
    { field: "v00", value: "true" },
    { field: "v31", value: "true" },
  ]);
});

test("uses an observed integer boundary even when the selected pass is farther away", () => {
  const space = samples(
    [{ n: -3 }, 0],
    [{ n: 4 }, 1],
    [{ n: -2 }, 1],
    [{ n: 0 }, 1],
  );
  assert.deepEqual(passingCondition(space, failed, passed), {
    terms: [{ field: "n", op: ">=", value: "-2" }],
    passing: 3,
    failing: 1,
  });
});

test("orders ITF integers exactly beyond the safe number range", () => {
  const row = (n, to) => [{ n: { "#bigint": n } }, to];
  const space = samples(
    row("9007199254740993", 0),
    row("9007199254740992", 1),
    row("9007199254740991", 1),
  );
  assert.deepEqual(passingCondition(space, failed, passed), {
    terms: [{ field: "n", op: "<=", value: "9007199254740992" }],
    passing: 2,
    failing: 1,
  });
});

test("combines two bounds to explain an interval despite a safe equality", () => {
  const space = samples(
    [{ n: 1 }, 0],
    [{ n: 2 }, 1],
    [{ n: 3 }, 1],
    [{ n: 5 }, 1],
    [{ n: 6 }, 0],
  );
  assert.deepEqual(passingCondition(space, failed, passed), {
    terms: [
      { field: "n", op: ">=", value: "2" },
      { field: "n", op: "<=", value: "5" },
    ],
    passing: 3,
    failing: 2,
  });
});

test("joins disjoint numeric ranges and rejects a conflicting selected pass", () => {
  const space = samples(
    [{ n: 3 }, 0],
    [{ n: 1 }, 1],
    [{ n: 2 }, 1],
    [{ n: 8 }, 1],
    [{ n: 9 }, 1],
    [{ n: 5 }, 0],
    [{ n: 7 }, 0],
  );
  assert.deepEqual(passingCondition(space, failed, passed), {
    terms: [
      { field: "n", op: "<=", value: "2" },
      { field: "n", op: ">=", value: "8" },
    ],
    join: "OR",
    passing: 4,
    failing: 3,
  });
  space.edges.push({ from: 3, to: 0, label: "pay" });
  assert.equal(passingCondition(space, failed, passed), undefined);
});

test("the second OR term can use a field unchanged on the selected route", () => {
  const space = samples(
    [{ enabled: false, override: false }, 0],
    [{ enabled: true, override: false }, 1],
    [{ enabled: false, override: true }, 1],
    [{ enabled: true, override: true }, 1],
  );
  assert.deepEqual(passingCondition(space, failed, passed), {
    terms: [
      { field: "enabled", value: "true" },
      { field: "override", value: "true" },
    ],
    join: "OR",
    passing: 3,
    failing: 1,
  });
});

test("keeps safe bounds when the passing values exceed the search window", () => {
  const space = samples(
    [{ n: 10 }, 0],
    [{ n: 0 }, 1],
    ...Array.from({ length: 20 }, (_, n) => [{ n: n + 1 }, n === 9 ? 0 : 1]),
  );
  assert.deepEqual(passingCondition(space, failed, passed), {
    terms: [
      { field: "n", op: "<=", value: "9" },
      { field: "n", op: ">=", value: "11" },
    ],
    join: "OR",
    passing: 20,
    failing: 2,
  });
});

test("retains both sides of the selected interval among many passing values", () => {
  const space = samples(
    [{ n: 10 }, 0],
    [{ n: 15 }, 1],
    [{ n: 20 }, 0],
    ...[6, 7, 8, 9, 11, 12, 13, 14, 16, 17, 18, 19, 21, 22, 23, 24].map((n) => [
      { n },
      1,
    ]),
  );
  const condition = passingCondition(space, failed, passed);
  assert.equal(condition.passing, 17);
  assert.equal(condition.failing, 2);
  for (let n = 6; n <= 24; n++)
    assert.equal(matches(condition, { n }), n !== 10 && n !== 20);
});

function matches(expr, state) {
  if ("field" in expr) return termMatches(expr, state[expr.field]);
  return expr.terms[expr.join ? "some" : "every"]((term) =>
    matches(term, state),
  );
}

for (const predicate of [
  (a, b, c) => a && b && c,
  (a, b, c) => a && (b || c),
  (a, b, c) => a || (b && c),
  (a, b, c, d) => a && b && c && d,
  (a, b, c, d) => a || b || c || d,
  (a, b, c, d) => (a || b) && (c || d),
  (a, b, c, d) => (a && b) || (c && d),
  (a, b, c, d) => a || (b && (c || d)),
  (a, b, c, d, e) => a && (b || c) && (d || e),
  (a, b, c, d, e, f) => a && b && c && d && e && f,
  (a, b, c, d, e, f) => a || b || c || d || e || f,
]) {
  test("explains every row of " + predicate, () => {
    const rows = Array.from({ length: 2 ** predicate.length }, (_, bits) => {
      const values = Array.from({ length: predicate.length }, (_, i) =>
        Boolean(bits & (1 << i)),
      );
      return [
        Object.fromEntries(values.map((v, i) => ["abcdef"[i], v])),
        Number(predicate(...values)),
      ];
    });
    const good = rows.filter(([, to]) => to);
    const bad = rows.filter(([, to]) => !to);
    for (const selected of good) {
      const space = samples(
        bad[0],
        selected,
        ...bad.slice(1),
        ...good.filter((row) => row !== selected),
      );
      const condition = passingCondition(space, failed, passed);
      assert.equal(condition.passing, good.length);
      assert.equal(condition.failing, bad.length);
      for (const [state, to] of rows)
        assert.equal(matches(condition, state), Boolean(to));
      space.edges.push({ from: 3, to: 0, label: "pay" });
      assert.equal(passingCondition(space, failed, passed), undefined);
    }
  });
}

test("counts every edge across word boundaries with many distinct integer values", () => {
  let seed = 42;
  const rows = Array.from({ length: 1024 }, (_, i) => [
    Object.fromEntries(
      Array.from({ length: 32 }, (_, j) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return ["v" + j, seed >>> 20];
      }),
    ),
    i % 2,
  ]);
  const condition = passingCondition(samples(...rows), failed, passed);
  assert.ok(matches(condition, rows[1][0]));
  const matched = rows.filter(([state]) => matches(condition, state));
  assert.ok(matched.every(([, to]) => to));
  assert.equal(condition.passing, matched.length);
  assert.equal(condition.failing, 512);
});

test("finds a late pair even when many earlier fields change", () => {
  const row = (noise, x, y, to) => [
    {
      ...Object.fromEntries(
        Array.from({ length: 64 }, (_, i) => ["n" + i, noise]),
      ),
      x,
      y,
    },
    to,
  ];
  const space = samples(
    row(false, false, false, 0),
    row(true, true, true, 1),
    row(true, false, true, 0),
    row(true, true, false, 0),
    row(false, true, true, 1),
  );
  assert.equal(passingCondition(space, failed, passed)?.passing, 2);
});

test("rejects a failure identical to the selected state at a different node", () => {
  const space = samples([{ x: false }, 0], [{ x: true }, 1], [{ x: true }, 0]);
  assert.equal(passingCondition(space, failed, passed), undefined);
});

test("recovers a mixed guard with distractors and many more failures than passes", () => {
  let seed = 7;
  const rows = Array.from({ length: 1024 }, (_, i) => {
    const noise = Object.fromEntries(
      Array.from({ length: 36 }, (_, n) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return ["n" + n, seed < 0x20000000];
      }),
    );
    const [a, b, c, d, e] = [1, 2, 4, 8, 16].map((bit) => Boolean(i & bit));
    return [
      { ...noise, xa: a, xb: b, xc: c, xd: d, xe: e },
      Number(a && (b || c) && (d || e)),
    ];
  });
  [rows[1], rows[11]] = [rows[11], rows[1]];
  const condition = passingCondition(samples(...rows), failed, passed);
  for (const [state, to] of rows)
    assert.equal(matches(condition, state), Boolean(to));
});

test("keeps distinct predicates with colliding truth mask hashes", () => {
  const failures = Math.imul(-2, 16777619) ^ Math.imul(-1, 16777619);
  const rows = Array.from({ length: 32 }, (_, i) => [
    [{ a: Boolean(failures & (1 << i)), b: false }, 0],
    [{ a: i !== 0, b: true }, 1],
  ]).flat();
  const condition = passingCondition(samples(...rows), failed, passed);
  assert.deepEqual(condition, {
    terms: [{ field: "b", value: "true" }],
    passing: 32,
    failing: 32,
  });
});

test("wide search retains useful leaves behind dozens of tempting distractors", () => {
  function row(i) {
    const noise = Object.fromEntries(
      Array.from({ length: 56 }, (_, n) => ["n" + n, i < 3 || i === 3 + n]),
    );
    return [
      { ...noise, x: i % 3 !== 0, y: i % 3 !== 1, z: i % 3 !== 2 },
      Number(i < 0),
    ];
  }
  const rows = [
    row(0),
    row(-1),
    ...Array.from({ length: 60 }, (_, i) => row(i + 1)),
  ];
  assert.equal(passingCondition(samples(...rows), failed, passed), undefined);
  const condition = passingCondition(
    samples(...rows),
    failed,
    passed,
    undefined,
    "wide",
  );
  for (const [state, to] of rows)
    assert.equal(matches(condition, state), Boolean(to));
});

for (const predicate of [
  (a, b, c, d, e, f, g) => a && (b || c) && (d || e) && (f || g),
  (a, b, c, d, e, f, g, h) => (a && b) || (c && d) || (e && f) || (g && h),
]) {
  test("recovers " + predicate + " among distracting inputs", () => {
    let seed = 42;
    const rows = Array.from({ length: 2 ** predicate.length }, (_, bits) => {
      const noise = Object.fromEntries(
        Array.from({ length: 36 }, (_, i) => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return ["n" + i, seed < 0x20000000];
        }),
      );
      const values = Array.from({ length: predicate.length }, (_, i) =>
        Boolean(bits & (1 << i)),
      );
      const state = Object.fromEntries(
        values.map((v, i) => ["abcdefgh"[i], v]),
      );
      return [{ ...noise, ...state }, Number(predicate(...values))];
    });
    const selected = rows.findIndex(([, to]) => to);
    [rows[1], rows[selected]] = [rows[selected], rows[1]];
    const condition = passingCondition(samples(...rows), failed, passed);
    assert.equal(condition?.passing, rows.filter(([, to]) => to).length);
    for (const [state, to] of rows)
      assert.equal(matches(condition, state), Boolean(to));
  });
}

for (const rareOutcome of [0, 1]) {
  test("keeps a branch for overlooked rows with outcome " + rareOutcome, () => {
    const rows = Array.from({ length: 161 }, (_, i) => {
      const noise = Object.fromEntries(
        Array.from({ length: 56 }, (_, n) => ["n" + n, i < 60 || i === 64 + n]),
      );
      return [
        { ...noise, rare: i >= 60 && i < 64 },
        i < 64 ? rareOutcome : 1 - rareOutcome,
      ];
    });
    const swap = 1 - rareOutcome;
    [rows[swap], rows[160]] = [rows[160], rows[swap]];
    const condition = passingCondition(samples(...rows), failed, passed);
    for (const [state, to] of rows)
      assert.equal(matches(condition, state), Boolean(to));
  });
}

for (const count of [9, 12]) {
  test(`uses a counterexample to extend ${count} required flags beyond the field window`, () => {
    const flags = Array.from({ length: count }, (_, i) => "flag" + i);
    const state = Object.fromEntries(flags.map((field) => [field, true]));
    for (let i = 0; i < 110; i++) state["noise" + i] = false;
    state.revoked = false;
    const rows = flags.map((field) => [{ ...state, [field]: false }, 0]);
    rows.splice(1, 0, [state, 1]);
    const original = passingCondition(samples(...rows), failed, passed);
    assert.equal(original?.terms.length, count);
    rows.push([{ ...state, revoked: true }, 0]);
    const space = samples(...rows);
    assert.equal(passingCondition(space, failed, passed), undefined);
    const refined = passingCondition(
      space,
      failed,
      passed,
      undefined,
      "standard",
      original,
    );
    assert.equal(refined?.terms.length, count + 1);
    for (const [input, to] of rows)
      assert.equal(matches(refined, input), Boolean(to));
    assert.equal(matches(original, rows.at(-1)[0]), true);
  });
}

for (const count of [8, 9, 10, 11, 14]) {
  test(`recovers ${count} required flags and either of two alternatives`, () => {
    const flags = Array.from({ length: count }, (_, i) => "flag" + i);
    const state = Object.fromEntries(flags.map((field) => [field, true]));
    const first = { ...state, a: true, b: false };
    const rows = [
      [{ ...state, a: false, b: false }, 0],
      [first, 1],
      [{ ...state, a: false, b: true }, 1],
      ...flags.map((field) => [{ ...first, [field]: false }, 0]),
    ];
    const condition = passingCondition(samples(...rows), failed, passed);
    assert.equal(condition?.passing, 2);
    for (const [input, to] of rows)
      assert.equal(matches(condition, input), Boolean(to));
  });
}

test("refines ten flags against common and rare counterexamples beyond the field window", () => {
  const flags = Array.from({ length: 10 }, (_, i) => "flag" + i);
  const noise = Array.from({ length: 110 }, (_, i) => "noise" + i);
  const state = Object.fromEntries(flags.map((field) => [field, true]));
  for (const field of noise) state[field] = false;
  state.revoked = state.suspended = false;
  const rows = flags.map((field) => [{ ...state, [field]: false }, 0]);
  rows.splice(1, 0, [state, 1]);
  const original = passingCondition(samples(...rows), failed, passed);
  assert.equal(original?.terms.length, 10);
  const common = { ...state, revoked: true };
  for (const field of noise) common[field] = true;
  rows.push(
    [common, 0],
    [{ ...common, noise0: false }, 0],
    [{ ...state, revoked: true }, 0],
    [{ ...state, suspended: true }, 0],
  );
  const space = samples(...rows);
  assert.equal(passingCondition(space, failed, passed), undefined);
  const refined = passingCondition(
    space,
    failed,
    passed,
    undefined,
    "standard",
    original,
  );
  assert.equal(refined?.terms.length, 12);
  for (const [input, to] of rows)
    assert.equal(matches(refined, input), Boolean(to));
});

test("recovers a conjunction requiring all 96 fields", () => {
  const state = Object.fromEntries(
    Array.from({ length: 96 }, (_, i) => ["flag" + i, true]),
  );
  const rows = Object.keys(state).map((field) => [
    { ...state, [field]: false },
    0,
  ]);
  rows.splice(1, 0, [state, 1]);
  const condition = passingCondition(samples(...rows), failed, passed);
  assert.equal(condition?.terms.length, 96);
  for (const [input, to] of rows)
    assert.equal(matches(condition, input), Boolean(to));
});

test("covers all sixteen alternatives even with a short safe suggestion", () => {
  const state = Object.fromEntries(
    Array.from({ length: 16 }, (_, i) => ["flag" + i, false]),
  );
  const rows = [
    [state, 0],
    ...Object.keys(state).map((field) => [{ ...state, [field]: true }, 1]),
  ];
  const condition = passingCondition(samples(...rows), failed, passed);
  assert.equal(condition?.passing, 16);
  for (const [input, to] of rows)
    assert.equal(matches(condition, input), Boolean(to));
});

for (const count of [48, 120]) {
  test(`wide search finds three required flags behind ${count} numeric distractors`, () => {
    const indices = [
      0,
      -1,
      -2,
      ...Array.from({ length: count * 2 + 3 }, (_, i) => i + 1),
    ];
    const rows = indices.map((i) => {
      const noise = Object.fromEntries(
        Array.from({ length: count }, (_, n) => [
          "n" + n,
          i === -2 || i === 3 + count + n ? 1 : i < 3 || i === 3 + n ? 2 : 0,
        ]),
      );
      return [
        { ...noise, x: i % 3 !== 0, y: i % 3 !== 1, z: i % 3 !== 2 },
        Number(i < 0),
      ];
    });
    const condition = passingCondition(
      samples(...rows),
      failed,
      passed,
      undefined,
      "wide",
    );
    assert.equal(condition?.passing, 2);
    assert.equal(condition.terms.length, 3);
    for (const [state, to] of rows)
      assert.equal(matches(condition, state), Boolean(to));
  });
}

test("covers a second interior interval beyond the first eight passing values", () => {
  const space = samples(
    [{ n: 0 }, 0],
    [{ n: 4 }, 1],
    [{ n: 10 }, 0],
    [{ n: 20 }, 0],
    ...[1, 2, 3, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 17, 18, 19].map((n) => [
      { n },
      1,
    ]),
  );
  const condition = passingCondition(space, failed, passed);
  assert.equal(condition.passing, 17);
  assert.equal(condition.failing, 3);
  for (const { from, to } of space.edges)
    assert.equal(matches(condition, space.nodes[from].state), to === 1);
});

for (const [kind, values] of [
  ["intervals", Array.from({ length: 31 }, (_, n) => [n, Number(n % 5 !== 0)])],
  ["labels", Array.from({ length: 17 }, (_, n) => ["id" + n, Number(n !== 0)])],
]) {
  test("covers disjoint " + kind + " beyond eight passing values", () => {
    const rows = values.map(([x, to], i) => [
      kind === "labels" ? { x, flag: i % 2 === 0 } : { x },
      to,
    ]);
    const condition = passingCondition(samples(...rows), failed, passed);
    assert.equal(condition.passing, rows.filter(([, to]) => to).length);
    for (const [state, to] of rows)
      assert.equal(matches(condition, state), Boolean(to));
  });
}

test("skips conflicting values and counts repeated passes in a single field", () => {
  const rows = [
    [{ x: 0 }, 0],
    [{ x: 1 }, 1],
    [{ x: 0 }, 1],
    [{ x: "blocked" }, 0],
    [{ x: "blocked" }, 1],
    ...Array.from({ length: 18 }, (_, i) => [{ x: "id" + (i % 9) }, 1]),
  ];
  const condition = passingCondition(samples(...rows), failed, passed);
  assert.equal(condition.passing, 19);
  assert.equal(condition.failing, 2);
  for (const [state] of rows)
    assert.equal(
      matches(condition, state),
      state.x !== 0 && state.x !== "blocked",
    );
});

for (const kind of ["labels", "ranges"]) {
  test(
    "recovers " + kind + " that depend on a second field beyond eight values",
    () => {
      const rows = Array.from({ length: 24 }, (_, i) => {
        const x = kind === "labels" ? "id" + i : i;
        const enabled = (kind === "labels" ? i : Math.floor(i / 3)) % 2 === 0;
        return [
          [{ x, enabled: !enabled }, 0],
          [{ x, enabled }, 1],
        ];
      }).flat();
      const condition = passingCondition(samples(...rows), failed, passed);
      assert.equal(condition?.passing, 24);
      for (const [state, to] of rows)
        assert.equal(matches(condition, state), Boolean(to));
    },
  );
}

test("omits ambiguous pairs while keeping repeated passing pairs and the selected branch", () => {
  const rows = Array.from({ length: 12 }, (_, i) => {
    const x = "id" + i;
    const enabled = i % 2 === 0;
    return [
      [{ x, enabled: !enabled }, 0],
      [{ x, enabled }, 1],
    ];
  }).flat();
  rows.push([rows[3][0], 0], rows[1]);
  const condition = passingCondition(samples(...rows), failed, passed);
  assert.equal(condition?.passing, 12);
  for (const [state, to] of rows)
    assert.equal(matches(condition, state), Boolean(to) && state.x !== "id1");
});

test("a rounded JSON integer cannot become a guard accepting an exact ITF failure", () => {
  const rows = Array.from({ length: 24 }, (_, i) => {
    const x = i === 0 ? 9007199254740992 : "id" + i;
    const enabled = i % 2 === 0;
    return [
      [{ x, enabled: !enabled }, 0],
      [{ x, enabled }, 1],
    ];
  }).flat();
  rows.push([{ x: { "#bigint": "9007199254740992" }, enabled: true }, 0]);
  const condition = passingCondition(samples(...rows), failed, passed);
  assert.equal(condition, undefined);
});

for (const flags of [2, 3, 4, 5]) {
  test("recovers labels that require " + flags + " joint flags", () => {
    const rows = Array.from({ length: 24 }, (_, i) =>
      Array.from({ length: 1 << flags }, (_, bits) => {
        const state = {
          label: "id" + i,
          a: Boolean(bits & 1),
          b: Boolean(bits & 2),
        };
        if (flags >= 3) state.c = Boolean(bits & 4);
        if (flags >= 4) state.d = Boolean(bits & 8);
        if (flags >= 5) state.e = Boolean(bits & 16);
        return [state, Number(bits === (i + 1) % (1 << flags))];
      }),
    ).flat();
    const condition = passingCondition(samples(...rows), failed, passed);
    assert.equal(condition?.passing, 24);
    assert.ok(termsOf(condition).length <= maxConditionTerms);
    for (const [state, to] of rows)
      assert.equal(matches(condition, state), Boolean(to));
  });
}

for (const mode of ["standard", "wide"]) {
  test(
    mode + " prioritizes guards separating conflicts on the same label",
    () => {
      const rows = Array.from({ length: 24 }, (_, i) => {
        const noise = Object.fromEntries(
          Array.from({ length: 40 }, (_, k) => ["d" + k, i % 2 === 0]),
        );
        const state = {
          ...noise,
          label: "id" + i,
          x: i % 3 === 0,
          y: i % 5 === 0,
        };
        return [
          [{ ...state, x: !state.x }, 0],
          [state, 1],
          [{ ...state, y: !state.y }, 0],
        ];
      }).flat();
      const condition = passingCondition(
        samples(...rows),
        failed,
        passed,
        undefined,
        mode,
      );
      assert.equal(condition?.passing, 24);
      for (const [state, to] of rows)
        assert.equal(matches(condition, state), Boolean(to));
    },
  );
}

for (const mode of ["standard", "wide"]) {
  test(
    mode +
      " finds eight joint guards even after a repeated conflict fills the sample",
    () => {
      const passes = Array.from({ length: 24 }, (_, i) => ({
        ...Object.fromEntries(
          Array.from({ length: 40 }, (_, k) => ["d" + k, i % 2 === 0]),
        ),
        label: "id" + i,
        ...Object.fromEntries(
          Array.from({ length: 8 }, (_, k) => [
            "z" + k,
            Boolean((i + 1) & (1 << (k % 4))),
          ]),
        ),
      }));
      const rows = passes.flatMap((state) => [
        [{ ...state, z0: !state.z0 }, 0],
        [state, 1],
      ]);
      for (let i = 0; i < 256; i++) rows.push(rows[0]);
      for (let k = 1; k < 8; k++) {
        const name = "z" + k;
        for (const state of passes)
          rows.push([{ ...state, [name]: !state[name] }, 0]);
      }
      const condition = passingCondition(
        samples(...rows),
        failed,
        passed,
        undefined,
        mode,
      );
      assert.equal(condition?.passing, 24);
      assert.ok(termsOf(condition).length <= maxConditionTerms);
      for (const [state, to] of rows)
        assert.equal(matches(condition, state), Boolean(to));
    },
  );
}

for (const mode of ["standard", "wide"]) {
  test(
    mode + " distinguishes opposite guard sets sharing the same label",
    () => {
      const rows = [];
      for (const alternate of [false, true]) {
        for (let i = 0; i < 16; i++) {
          const state = {
            label: "id" + i,
            ...Object.fromEntries(
              Array.from({ length: 40 }, (_, j) => ["d" + j, i % 3 === 0]),
            ),
            ...Object.fromEntries(
              Array.from({ length: 14 }, (_, j) => [
                "z" + j,
                Boolean(i % 2) !== alternate,
              ]),
            ),
          };
          rows.push([{ ...state, z0: !state.z0 }, 0], [state, 1]);
          if (alternate)
            for (let j = 1; j < 14; j++)
              rows.push([{ ...state, ["z" + j]: !state["z" + j] }, 0]);
        }
      }
      const condition = passingCondition(
        samples(...rows),
        failed,
        passed,
        undefined,
        mode,
      );
      assert.equal(condition?.passing, 32);
      assert.ok(termsOf(condition).length <= maxConditionTerms);
      for (const [state, to] of rows)
        assert.equal(matches(condition, state), Boolean(to));
    },
  );
}
