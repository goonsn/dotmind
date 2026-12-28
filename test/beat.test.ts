import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanLook, drifting, PLAIN } from "../shared/look.ts";
import { pumped } from "../web/src/brain/pump.ts";
import { toned, until } from "../web/src/brain/thud.ts";

type V = [number, number, number];
// Only places in the heart itself: a corner of the box round it is empty.
const HEART = { x: 0, y: 0, z: 0, w: 1 }, beat = (force: number, t: number) => ({ x: force, y: 1, z: t }), spots: V[] = [];
for (let x = -0.6; x <= 0.61; x += 0.3) for (let y = -0.9; y <= 0.91; y += 0.3) for (let z = -0.6; z <= 0.61; z += 0.3) spots.push([x, y, z]);
const far = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test("a heart that does not beat leaves everything where it is", () => {
  for (const p of spots) assert.ok(far(pumped(p, HEART, beat(0, 0.3)), p) < 1e-6);
});
test("no part of the heart keeps still through a whole beat", () => {
  for (const p of spots) {
    if (Math.hypot(p[0], p[1], p[2]) > 0.8) continue;
    let most = 0; for (let t = 0; t < 1; t += 0.02) most = Math.max(most, far(pumped(p, HEART, beat(1, t)), p));
    assert.ok(most > 0.004, `${p} moved ${most}`);
  }
});
test("what lies close together stays together, so connections never come off their dots", () => {
  for (const p of spots) for (let t = 0; t < 1; t += 0.05) {
    const q: V = [p[0] + 0.004, p[1] - 0.004, p[2] + 0.004];
    assert.ok(far(pumped(p, HEART, beat(1, t)), pumped(q, HEART, beat(1, t))) < 0.03);
  }
});
test("colours travel in the palettes that hold every colour, and only there", () => {
  assert.ok(drifting(PLAIN)); assert.ok(drifting({ ...PLAIN, palette: "neon" }));
  assert.ok(!drifting({ ...PLAIN, palette: "ocean" })); assert.ok(!drifting({ ...PLAIN, drift: false })); assert.ok(!drifting({ ...PLAIN, one: "#2255ff" }));
});
test("an older look gets the usual number of connections, and a wrong number is held in range", () => {
  assert.equal(cleanLook({ body: "brain" }).linkMany, PLAIN.linkMany); assert.equal(cleanLook({ linkMany: 9 }).linkMany, 1);
});
test("the two sounds of a beat start and end in silence, never clip, and the second is higher, shorter and softer", () => {
  const all = ([0, 1] as const).map((k) => toned(k, 48000)), peak = (s: Float32Array) => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (const s of all) { assert.ok(Math.abs(s[0]) < 0.02 && Math.abs(s.at(-1)!) < 0.001); assert.ok(peak(s) <= 0.96 && s.every(Number.isFinite)); for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i] - s[i - 1]) < 0.1); }
  const turns = (s: Float32Array) => { let n = 0; for (let i = 1; i < 9600; i++) if (s[i] >= 0 !== s[i - 1] >= 0) n++; return n; };
  assert.ok(all[1].length < all[0].length && peak(all[1]) < peak(all[0]) && turns(all[1]) > turns(all[0]));
});
test("the next sound is always ahead, also over the end of a beat", () => {
  assert.ok(Math.abs(until(0.16, 0.9, 1) - 0.26) < 1e-9); assert.ok(Math.abs(until(0.46, 0.4, 1) - 0.06) < 1e-9); assert.equal(until(0.2, 0.2, 1), 0);
});
test("an older look hears its heart, and turning the sound off is kept", () => {
  assert.equal(cleanLook({ body: "heart" }).heartSound, true); assert.equal(cleanLook({ heartSound: false }).heartSound, false); assert.equal(cleanLook({ heartLoud: 7 }).heartLoud, 1);
});
