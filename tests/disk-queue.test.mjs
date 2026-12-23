import { test } from "node:test";
import assert from "node:assert/strict";
import { DiskQueue } from "../src/disk-queue.ts";

function memoryFile() {
  const data = new Uint8Array(5 * 1024 * 1024);
  return {
    read(buffer, { at }) {
      const n = Math.min(3001, buffer.length);
      buffer.set(data.subarray(at, at + n));
      return n;
    },
    write(buffer, { at }) {
      const n = Math.min(4001, buffer.length);
      data.set(buffer.subarray(0, n), at);
      return n;
    },
  };
}

test("colliding keys keep their first parent across short reads, writes and oversized records", () => {
  const q = new DiskQueue(memoryFile());
  const a = q.intern("s04084", "始点", -1);
  const big = "a".repeat(1024 * 1024);
  const b = q.intern("spacer", big, a.offset);
  const c = q.intern("s01098", "終点", b.offset);
  assert.equal(c.fresh, true);
  const bytes = q.bytes;
  assert.deepEqual(q.intern("s04084", "ignored", c.offset), {
    offset: a.offset,
    fresh: false,
  });
  assert.equal(q.bytes, bytes);
  assert.deepEqual(q.path(c.offset), ["始点", big, "終点"]);
  assert.deepEqual(q.shift(), { offset: a.offset, payload: "始点" });
  assert.deepEqual(q.shift(), { offset: b.offset, payload: big });
  assert.deepEqual(q.shift(), { offset: c.offset, payload: "終点" });
  assert.equal(q.shift(), undefined);
  q.intern("more", "next", c.offset);
  assert.equal(q.shift().payload, "next");
});

test("FIFO and exact deduplication hold across queue pages", () => {
  const q = new DiskQueue(memoryFile());
  const key = (i) => "字".repeat(80) + i;
  for (let i = 0; i < 12000; i++) {
    const result = q.intern(key(i), String(i), -1);
    assert.equal(result.fresh, true);
    if (i % 2) assert.equal(q.shift().payload, String(i >> 1));
  }
  for (let i = 6000; i < 12000; i++) {
    const { payload, offset } = q.shift();
    assert.equal(payload, String(i));
    assert.deepEqual(q.intern(key(i), "", offset), { offset, fresh: false });
  }
  assert.equal(q.shift(), undefined);
});

test("a stalled write fails the search instead of silently losing states", () => {
  const q = new DiskQueue({ write: () => 0 });
  assert.throws(() => q.intern("a", "a".repeat(1024 * 1024), -1), /storage/);
});
