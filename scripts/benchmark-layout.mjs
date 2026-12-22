import { layers } from "../src/map-layout.ts";
const n = 262144;
const space = {
  roots: [0],
  nodes: Array.from({ length: n }, (_, i) => ({
    depth: Math.floor(Math.log2(i + 1)),
  })),
  edges: Array.from({ length: n - 1 }, (_, i) => ({ from: i >> 1, to: i + 1 })),
};
globalThis.graph = space;
global.gc();
const before = process.memoryUsage();
globalThis.layout = layers(space, false, 180, 80, true);
global.gc();
const after = process.memoryUsage();
console.log(
  (after.heapUsed -
    before.heapUsed +
    after.arrayBuffers -
    before.arrayBuffers) /
    1048576,
);
