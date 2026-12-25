import assert from "node:assert/strict";
import test from "node:test";
import { alike } from "../server/alike.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";

test("connections join entries about the same thing, never two of one conversation, and each pair once", async () => {
  const store = new Store(":memory:");
  fillSample(store);
  const d = store.brain(), at = new Map(d.ids.map((id, i) => [id, i])), pairs = await alike(store), seen = new Set<string>();
  assert.ok(pairs.length > 20, `only ${pairs.length} pairs`);
  for (const [a, b] of pairs) {
    const i = at.get(a)!, j = at.get(b)!, key = [a, b].sort((x, y) => x - y).join();
    assert.ok(i !== undefined && j !== undefined && a !== b);
    assert.ok(!d.thread[i] || d.thread[i] !== d.thread[j]);
    assert.ok(!seen.has(key)); seen.add(key);
  }
});
