import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanLook } from "../shared/look.ts";
import { strands } from "../web/src/brain/bolts.ts";
import { bodyOf } from "../web/src/brain/bodies.ts";
import { KNOTS, streams } from "../web/src/brain/streams.ts";
import { direct, tracts } from "../web/src/brain/tracts.ts";

const run = <T>(job: Generator<null, T>) => { let r = job.next(); while (!r.done) r = job.next(); return r.value as T; };

test("connections can be drawn as dots, strands or lightning, and nothing else", () => {
  for (const linkStyle of ["dots", "strands", "lightning"]) assert.equal(cleanLook({ linkStyle }).linkStyle, linkStyle);
  assert.equal(cleanLook({ linkStyle: "rope" }).linkStyle, cleanLook({}).linkStyle);
});

test("signals shoot through the stem, and now and then one goes along a connection", () => {
  const body = bodyOf("brain", 800, true), pairs = Array.from({ length: 600 }, (_, i) => (i * 37) % 800), made = strands(run(tracts(body.pos, pairs)));
  const go = (trunk?: Float32Array) => streams(body.pos, pairs, made, made.long.map((_, i) => i), trunk, 800, 2000);
  const s = go(body.trunk), ways = s.ways.length / 4 / KNOTS, plain = go(), trunk = body.trunk!;
  assert.ok(s.ways.every(Number.isFinite) && s.dots.every(Number.isFinite));
  assert.ok(plain.seed.length > 0 && plain.tone.every((v) => v === 0 || v === 3), "without a stem there are no tunnels");
  assert.ok(plain.tone.some((v) => v === 3) && plain.dots.some((v, i) => i % 3 === 2 && v === 0), "some connections send dots, others rest");
  const paces = new Set<number>(), heads = new Set<number>(), tunnels = new Set<number>(), quick: number[] = [], slow: number[] = [];
  for (let i = 0; i < s.seed.length; i++) {
    const w = s.dots[i * 3], beats = s.dots[i * 3 + 2], kind = Math.floor(s.tone[i]), stem = s.ways[w * KNOTS * 4 + 3] === 1;
    assert.ok(w >= 0 && w < ways && s.dots[i * 3 + 1] >= 0 && s.dots[i * 3 + 1] <= 1);
    assert.ok(Number.isInteger(beats), "a whole number of runs, so it never jumps"); assert.equal(kind === 1 || kind === 2, stem);
    assert.ok(s.ends[i * 2] < 800 && s.ends[i * 2 + 1] < 800);
    if (stem) { assert.ok(s.pass[i * 2 + 1] > 0 && s.pass[i * 2 + 1] < 1, "it gets through before the next one"); paces.add(s.pass[i * 2 + 1] / beats); (kind === 2 ? heads : tunnels).add(w); quick.push(beats); }
    else if (beats) { assert.ok(s.pass[i * 2 + 1] > 0 && s.pass[i * 2 + 1] < 1); slow.push(beats); }
  }
  assert.ok(paces.size > 10, "they have different paces");
  assert.deepEqual([...heads].sort(), [...tunnels].sort(), "one signal for every tunnel");
  assert.ok(Math.max(...slow) < Math.min(...quick), "they set out far less often than in the stem");
  // Every place on a way of the stem lies inside the stem.
  for (let k = 0; k < s.ways.length; k += 4) if (s.ways[k + 3] === 1) { let d = 9; for (let j = 0; j < trunk.length; j += 4) d = Math.min(d, Math.hypot(s.ways[k] - trunk[j], s.ways[k + 1] - trunk[j + 1], s.ways[k + 2] - trunk[j + 2]) / trunk[j + 3]); assert.ok(d < 1.1, String(d)); }
});

test("in the brain a connection goes straight from one entry to the other", () => {
  const body = bodyOf("brain", 300, true), pairs = Array.from({ length: 200 }, (_, i) => (i * 37) % 300), { line, from } = strands(direct(body.pos, pairs), true);
  for (let i = 0; i < 100; i++) {
    const a = body.pos.slice(pairs[i * 2] * 3, pairs[i * 2] * 3 + 3), b = body.pos.slice(pairs[i * 2 + 1] * 3, pairs[i * 2 + 1] * 3 + 3), far = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    for (let k = from[i]; k < from[i + 1]; k++) {
      const p = line.slice(k * 6 + 3, k * 6 + 6), way = Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) + Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]);
      assert.ok(way < far + 1e-4);
    }
  }
});
