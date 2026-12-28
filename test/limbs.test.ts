import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as THREE from "three";
import { HOLDS, Limbs, STILL, lid, limbUni, zoneOf } from "../web/src/brain/limbs.ts";
import { dayOf, days, rush } from "../web/src/brain/pace.ts";
import { sprout } from "../web/src/brain/sprout.ts";

const far = (a: THREE.Vector3, b: THREE.Vector3) => a.distanceTo(b);
const run = (l: Limbs, secs: number) => { for (let t = 0; t < secs; t += 1 / 60) l.bones(1 / 60); };

test("a hand goes where it is pulled, keeps its length and comes back", () => {
  const l = new Limbs(limbUni()); l.bones(0.016); const hand = HOLDS.findIndex((h) => h.name === "Left hand"), elbow = HOLDS.findIndex((h) => h.name === "Left elbow"), home = l.spot(hand), low = far(home, l.spot(elbow));
  assert.ok(far(home, new THREE.Vector3(...HOLDS[hand].at)) < 1e-6);
  const to = home.clone().add(new THREE.Vector3(0.12, 0.5, 0.25)); l.held = hand; l.drag(to); run(l, 1.5);
  assert.ok(far(l.spot(hand), to) < 0.03, String(far(l.spot(hand), to))); assert.ok(Math.abs(far(l.spot(hand), l.spot(elbow)) - low) < 0.03);
  l.held = -1; run(l, 8); assert.ok(!l.moving); assert.ok(far(l.spot(hand), home) < 1e-6);
});
test("only what is held moves, and nothing goes further than a joint does", () => {
  for (let i = 0; i < HOLDS.length; i++) {
    const l = new Limbs(limbUni()); l.bones(0.016); const was = HOLDS.map((_, j) => l.spot(j)); l.held = i; l.drag(new THREE.Vector3(3, 4, -5)); run(l, 1);
    HOLDS.forEach((h, j) => { const same = h.bone === HOLDS[i].bone || (h.bone !== 14 && HOLDS[i].bone !== 14 && Math.floor(h.bone / 7) === Math.floor(HOLDS[i].bone / 7) && h.bone % 7 > 2 === HOLDS[i].bone % 7 > 2); if (!same) assert.ok(far(l.spot(j), was[j]) < 1e-6, `${HOLDS[i].name} moved ${h.name}`); assert.ok(Number.isFinite(l.spot(j).x)); });
    if (HOLDS[i].name === "Head") assert.ok(far(l.spot(i), was[i]) < 0.12);
  }
});
test("the ball of the eye turns so far and no further, and a blink opens again", () => {
  const u = limbUni(), l = new Limbs(u); for (let i = 0; i < 120; i++) l.eye(1 / 60, 1000 + i, new THREE.Vector3(1, 0, 0), true, 1);
  const ahead = new THREE.Vector3(0, 0, 1).transformDirection(u.uJoint.value[0]); assert.ok(Math.abs(ahead.angleTo(new THREE.Vector3(0, 0, 1)) - 0.6) < 0.01); assert.ok(ahead.x > 0.5);
  assert.ok(u.uLid.value.y < 0.65); for (let i = 0; i < 240; i++) l.eye(1 / 60, 1200, null, true, 0); assert.ok(u.uLid.value.y > 1.5);
  assert.equal(lid(0), 0); assert.equal(lid(110), 1); assert.equal(lid(300), 0); l.still(); assert.deepEqual([u.uBall.value.w, u.uLid.value.x, u.uLid.value.y], [0, 0, 1]);
});
test("the files of the eye and the skeleton say what belongs to which bone", () => {
  for (const [name, bones] of [["eye", 1], ["skeleton", 15]] as const) {
    const b = readFileSync(`web/public/scans/${name}.bin`), n = b.readUInt32LE(0) || 0; assert.ok(b.length > n); const seen = new Set(b.subarray(b.length - 4000)); assert.ok([...seen].every((x) => x < bones || x === STILL), name);
  }
  assert.equal(zoneOf(STILL), -2); assert.equal(zoneOf(3), -13);
});
test("a full day makes the heart faster, an ordinary one doesn't", () => {
  const at = (d: number) => new Date(2026, 4, d, 12).getTime(), ts = [at(1), at(1), at(2), at(2), ...Array(12).fill(at(3)), at(4)], d = days(ts, dayOf);
  assert.equal(d.many.get(dayOf(at(3))), 12); assert.equal(d.usual, 2); assert.equal(rush(2, 2), 1); assert.ok(rush(12, 2) > 1.5); assert.ok(rush(1e6, 2) <= 1.7); assert.equal(rush(0, 2), 0.9); assert.equal(rush(5, 0), 1);
});
test("every speck of the nerve cell comes out of the one cell of the network", () => {
  const net = Float32Array.from({ length: 900 }, (_, i) => Math.sin(i * 12.9) * 0.2 + (i % 3 === 0 ? (i % 6 ? 1 : -1) : 0)), cell = Float32Array.from({ length: 3000 }, (_, i) => Math.sin(i * 7.7)), s = sprout(net, cell, [[1, 0, 0], [-1, 0, 0]], 0, [0, 0, 0]);
  const mine = s.own.reduce((a, b) => a + b, 0); assert.ok(mine > 100 && mine < 200); assert.ok(s.from.every((i) => s.own[i] === 1)); assert.equal(s.first.reduce((a, b) => a + b, 0), mine); assert.equal(new Set(s.from).size, mine);
});
