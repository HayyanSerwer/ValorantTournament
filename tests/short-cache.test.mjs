import test from "node:test";
import assert from "node:assert/strict";
import { shortCache } from "../lib/short-cache.mjs";

test("concurrent polls share one read, but the next window sees fresh data", async () => {
  let time = 0;
  let reads = 0;
  const cached = shortCache(() => ({ revision: ++reads }), 1000, () => time);
  const snapshots = await Promise.all(Array.from({ length: 100 }, () => cached()));
  assert.ok(snapshots.every((snapshot) => snapshot.revision === 1));
  time = 999;
  assert.equal((await cached()).revision, 1);
  time = 1000;
  assert.equal((await cached()).revision, 2);
  assert.equal(reads, 2);
});

test("a failed read does not poison later polls", async () => {
  let attempts = 0;
  const cached = shortCache(() => {
    if (++attempts === 1) throw new Error("Unavailable");
    return { revision: 1 };
  }, 1000);
  await assert.rejects(cached(), /Unavailable/);
  assert.deepEqual(await cached(), { revision: 1 });
});
