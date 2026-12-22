import { test } from "node:test";
import assert from "node:assert/strict";
import { pickStates } from "../src/map-pick.ts";

for (const vertical of [false, true]) {
  test(
    "dense selection includes both boundaries and prefers visible violations " +
      (vertical ? "vertically" : "horizontally"),
    () => {
      const markers = [50, 40, 60, 100, 39, 61].map((cross) => ({
        x: vertical ? cross : 20,
        y: vertical ? 20 : cross,
        width: 4,
        height: 4,
      }));
      const hit = (failed) =>
        pickStates(
          [[4, 1, 0, 2, 5, 3]],
          markers,
          new Set(failed),
          vertical,
          0.5,
          0.5,
          vertical ? 25 : 10,
          vertical ? 10 : 25,
        );
      assert.deepEqual(hit([]), { ids: [1, 0, 2], nearest: 0 });
      assert.deepEqual(hit([0]), { ids: [0], nearest: 0 });
      assert.deepEqual(hit([1, 2]), hit([]));
      if (vertical) markers[1].x = 44;
      else markers[1].y = 44;
      assert.deepEqual(hit([1]), { ids: [1], nearest: 1 });
      assert.deepEqual(hit([0, 1]), { ids: [1, 0], nearest: 0 });
    },
  );
}
