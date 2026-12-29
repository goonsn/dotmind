import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "./folds.ts";
import { bodyOf, folds } from "../web/src/brain/bodies.ts";
import { fetchScan, keep, read, ready, UNREAD } from "../web/src/brain/scans.ts";
import { within } from "../web/src/brain/streams.ts";

const file = readFileSync(new URL("../web/public/scans/backbone.bin", import.meta.url));
keep("backbone", read(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer));

test("every entry in the stem of a brain is known to be in it, down to the tip", () => {
  for (const n of [200, 1800]) {
    const b = bodyOf("brain", n, true), stem = Math.round(n * 0.075), found = new Set(within(b.pos, n, b.trunk!).map((x) => x.e));
    for (let i = n - stem; i < n; i++) assert.ok(found.has(i), `${n}: ${i}`);
  }
});

test("the folds of a small brain fade as it fills", () => {
  const light = (n: number) => folds(n).reduce((s, f) => s + f[3], 0);
  assert.ok(light(1) > 0 && light(1) >= light(150) && light(150) > light(700) && light(700) > light(1499));
  assert.equal(light(1500), 0);
  assert.ok(bodyOf("brain", 200, false).dust.n > 1000);
  assert.equal(bodyOf("brain", 200, true).dust.still, 0, "they are not something an entry lies on");
});

test("the spine has vertebrae, and nearly half of the entries lie on them", () => {
  for (const n of [200, 1000]) {
    const b = bodyOf("spine", n), low = Array.from({ length: n }, (_, i) => b.pos[i * 3 + 1]).filter((y) => y < 0.4).length;
    assert.ok(low > n * 0.3 && low < n * 0.5, `${n}: ${low}`);
    assert.ok(b.dust.kind.reduce((s, k) => s + (k >= 2 ? 1 : 0), 0) > 50000);
    assert.ok(b.pos.every(Number.isFinite) && b.lay!.every(Number.isFinite) && b.lie!.every(Number.isFinite));
  }
});

test("a shape that can't be read is asked for again, and can be asked for later", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let asked = 0, works = false; const was = globalThis.fetch, heart = readFileSync(new URL("../web/public/scans/heart.bin", import.meta.url));
  globalThis.fetch = (async () => { asked++; return works ? new Response(heart) : new Response("", { status: 500 }); }) as typeof fetch;
  try {
    const go = async (p: Promise<void>) => { let done = false; const end = p.then(() => null, (e: Error) => e).then((e) => { done = true; return e; }); while (!done) { await new Promise((r) => setImmediate(r)); t.mock.timers.tick(10000); } return end; };
    const e = await go(fetchScan("heart")); assert.ok(e?.message.endsWith(UNREAD)); assert.equal(asked, 4); assert.ok(!ready("heart"));
    works = true; assert.equal(await go(fetchScan("heart")), null); assert.ok(ready("heart"));
  } finally { globalThis.fetch = was; }
});
