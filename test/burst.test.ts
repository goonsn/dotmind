import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ARMS, BRAIN, HEART, LEFT_HAND, opened, PARTS, RIBS, RIGHT_HAND, shut, TWIST } from "../web/src/brain/anatomy.ts";
import { grownBody } from "../web/src/brain/bodies.ts";
import { AWAY, Burst, OPENED } from "../web/src/brain/burst.ts";
import { keep, read, SCANNED } from "../web/src/brain/scans.ts";
import "./folds.ts";

for (const n of SCANNED) { const f = readFileSync(new URL(`../web/public/scans/${n}.bin`, import.meta.url)); keep(n, read(f.buffer.slice(f.byteOffset, f.byteOffset + f.length))); }
const body = grownBody(5000, 360, true), open = () => { const b = new Burst(); b.settleIn(body.parts!); b.on = true; b.step(9, true, true, -1); return b; };

test("every part has a place to go to, and all of them fit in the picture", () => {
  assert.ok(AWAY.every((v) => v?.length === 3)); const b = open(), zone = body.dust.zone!;
  for (let i = 0; i < body.dust.n; i += 7) {
    const [x, y, z] = body.dust.pos.subarray(i * 3, i * 3 + 3), o = b.of(zone[i], x, y, z), c = Math.cos(OPENED.front), s = Math.sin(OPENED.front);
    assert.ok(Math.abs((x + o[0]) * c + (z + o[2]) * s) <= OPENED.wide / 2 + 0.05 && Math.abs(y + o[1]) <= OPENED.tall / 2 + 0.05, `${PARTS[zone[i]].key} ${x + o[0]} ${y + o[1]}`);
  }
});
test("taken apart, no part covers another", () => {
  const b = open(), zone = body.dust.zone!, cells = new Map<number, Set<number>>(), own = new Map<number, number>(), both = new Map<string, number>(), c = Math.cos(OPENED.front), s = Math.sin(OPENED.front);
  for (let i = 0; i < body.dust.n; i++) {
    const [x, y, z] = body.dust.pos.subarray(i * 3, i * 3 + 3), o = b.of(zone[i], x, y, z), at = Math.round(((x + o[0]) * c + (z + o[2]) * s) / 0.05) * 10000 + Math.round((y + o[1]) / 0.05);
    (cells.get(at) ?? cells.set(at, new Set()).get(at)!).add(zone[i]);
  }
  for (const set of cells.values()) for (const p of set) { own.set(p, (own.get(p) ?? 0) + 1); for (const q of set) if (p < q) both.set(`${p} ${q}`, (both.get(`${p} ${q}`) ?? 0) + 1); }
  for (const [k, n] of both) { const [p, q] = k.split(" ").map(Number); assert.ok(n / Math.min(own.get(p)!, own.get(q)!) < 0.05, `${PARTS[p].key} and ${PARTS[q].key}: ${n}`); }
});
test("taken apart, everything keeps its true size, so the heart out there still fits in the ribs", () => {
  const b = open(), far = (zone: number, p: number[], q: number[]) => { const o = b.of(zone, p[0], p[1], p[2]), u = b.of(zone, q[0], q[1], q[2]); return Math.hypot(...p.map((v, k) => v + o[k] - q[k] - u[k])); };
  PARTS.forEach((p, z) => assert.ok(Math.abs(far(z, [0.1, 0.9, 0.05], [0.3, 1.4, -0.1]) - Math.hypot(0.2, 0.5, 0.15)) < 1e-9, p.key));
});
test("putting it together again brings every part back to its place, also from halfway", () => {
  const b = new Burst(); b.settleIn(body.parts!); b.on = true; for (let i = 0; i < 40; i++) b.step(1 / 60, false, true, -1);
  assert.ok(b.clock > 0.2 && b.clock < 0.6); b.on = false; for (let i = 0; i < 110; i++) b.step(1 / 60, false, true, -1);
  PARTS.forEach((_, z) => assert.deepEqual(b.of(z, 0.3, 0.4, 0.1).map((v) => v + 0), [0, 0, 0]));
});
test("it draws in, goes off past its place and comes to rest in it, however fast the pictures come", () => {
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
    const b = new Burst(); b.settleIn(body.parts!); b.on = true; let low = 0, high = 0, flung = 0, wild = 0; const far = AWAY[15][0];
    for (let t = 0; t < 1.6; t += dt) { b.step(dt, false, true, -1); const k = b.now[15].x / far; low = Math.min(low, k); high = Math.max(high, k); flung = Math.max(flung, b.fling); wild = Math.max(wild, b.wild); }
    assert.ok(low < -0.03 && low > -0.15 && high > 1.08 && high < 1.35 && flung > 0.3 && flung < 0.8 && wild === 1, `${dt}: ${low} ${high} ${flung}`);
    assert.ok(!b.moving && Math.abs(b.now[15].x - far) < 1e-6 && b.fling === 0 && b.kick === 0 && b.wild === 0 && b.tumble.every((v) => v.w === 0), `${dt} never rests`);
  }
});
test("with little motion wanted nothing flies", () => {
  const b = new Burst(); b.settleIn(body.parts!); b.on = true; b.step(1 / 60, true, true, -1);
  assert.ok(!b.moving && b.fling === 0 && b.kick === 0 && b.now[15].x === AWAY[15][0]);
});
test("every organ and bone keeps its own proportions in the body", () => {
  const own = PARTS.flatMap((p) => ("model" in p && p.model ? [{ key: p.key, s: p.model.scale }] : [])); assert.ok(own.length > 8);
  for (const { key, s } of own) assert.ok(Math.max(...s) - Math.min(...s) < 1e-9, `${key} is stretched`);
});
test("the organ that is opened goes home, and the others stay out", () => {
  const b = open(); for (let i = 0; i < 90; i++) b.step(1 / 60, false, true, 12);
  assert.ok(Math.hypot(...b.of(12, 0.3, 0.4, 0.1)) < 1e-6 && Math.hypot(...b.of(13, 0.3, 0.4, 0.1)) > 0.5);
});
/** Taken apart and come to rest. */
const rested = () => { const b = open(); for (let i = 0; i < 120; i++) b.step(1 / 60, false, true, -1); return b; };
type P = [number, number, number];
/** Takes a part near its middle and pulls it this far, in half a second. */
const pull = (b: Burst, z: number, by: P, off: P = [0.05, 0.04, 0]) => {
  const o = b.now[z], m = b.mids[z], p: P = [m.x + o.x + off[0], m.y + o.y + off[1], m.z + o.z + off[2]], to = (k: number): P => [p[0] + by[0] * k, p[1] + by[1] * k, p[2] + by[2] * k];
  b.take(z, p, [0, 0, 1]); for (let i = 1; i <= 30; i++) { b.drag(to(i / 30)); b.step(1 / 60, false, true, -1); } return to(1);
};
const far = (b: Burst, z: number) => Math.hypot(...(b.pulled[z] ?? [0, 0, 0]));
test("a part comes along under the hand, leans a little, and the others stay", () => {
  for (const z of [HEART, BRAIN, RIBS]) {
    const b = rested(), was = b.now.map((o) => o.x), p = pull(b, z, [1.6, -0.7, 0.2]); assert.ok(b.swinging && b.tumble[z].w > 0.01 && b.tumble[z].w <= (25 * Math.PI) / 180 + 1e-9, PARTS[z].key);
    for (let i = 0; i < 60; i++) b.step(1 / 60, false, true, -1);
    // Held still it is right under the hand again and stands straight.
    const m = b.mids[z], o = b.now[z]; assert.ok(Math.hypot(m.x + o.x + 0.05 - p[0], m.y + o.y + 0.04 - p[1], m.z + o.z - p[2]) < 1e-3 && b.tumble[z].w < 1e-3);
    b.now.forEach((q, i) => { if (i !== z) assert.equal(q.x, was[i]); });
  }
});
test("let go, it swings home: a little past its place once, and there within a second and a half", () => {
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) for (const z of [HEART, BRAIN]) for (const flick of [0, 1, -1]) {
    const b = rested(); pull(b, z, [1.8, 0.5, 0]); if (flick) { const q = b.held!.at.clone(); for (let i = 1; i <= 3; i++) { b.drag([q.x + flick * 0.3 * i, q.y, q.z]); b.step(1 / 60, false, true, -1); } }
    b.letGo(); const from = b.pulled[z]!, l = Math.hypot(...from); let past = 0, out = 0, knocks = 0;
    for (let t = 0; t < 1.5; t += dt) { b.step(dt, false, true, -1); const k = (b.pulled[z] ?? [0, 0, 0]).reduce((s, v, i) => s + v * from[i], 0) / l / l; past = Math.min(past, k); out = Math.max(out, k); if (b.landed) { knocks++; b.landed = 0; } }
    assert.ok(past >= -0.06 && past < -0.01 && out < 1.25 && far(b, z) < 0.002 && knocks === 1, `${dt} ${PARTS[z].key} ${flick}: ${past} ${out} ${far(b, z)} ${knocks}`);
    b.step(1, false, true, -1); assert.ok(!b.swinging && b.now[z].x === AWAY[z][0] && b.tumble[z].w === 0);
  }
});
test("a short way home is not heard", () => { const b = rested(); pull(b, HEART, [0.3, 0, 0]); b.letGo(); b.step(2, false, true, -1); assert.equal(b.landed, 0); });
test("put together while one is held, everything goes home", () => {
  const b = rested(); pull(b, HEART, [1.2, 0.4, 0]); b.on = false; for (let i = 0; i < 150; i++) { b.drag([3, 3, 3]); b.step(1 / 60, false, true, -1); }
  assert.ok(!b.held && !b.moving && b.landed === 0); PARTS.forEach((_, z) => assert.deepEqual(b.of(z, 0.3, 0.4, 0.1).map((v) => v + 0), [0, 0, 0]));
});
test("two in turn: the first goes on home while the second is held, and one can be caught on its way", () => {
  const b = rested(); pull(b, HEART, [1.4, 0, 0]); b.letGo(); pull(b, BRAIN, [-0.8, 0.2, 0]); for (let i = 0; i < 70; i++) b.step(1 / 60, false, true, -1);
  assert.ok(far(b, HEART) < 0.002 && far(b, BRAIN) > 0.7);
  b.letGo(); for (let i = 0; i < 8; i++) b.step(1 / 60, false, true, -1); const m = b.mids[BRAIN], o = b.now[BRAIN], was = o.x; assert.ok(far(b, BRAIN) > 0.1);
  b.take(BRAIN, [m.x + o.x + 0.2, m.y + o.y, m.z + o.z], [0, 0, 1]); b.step(1 / 60, false, true, -1); assert.ok(Math.abs(b.now[BRAIN].x - was) < 0.06, "it doesn't jump into the hand");
});
test("a long pause flings nothing", () => {
  const b = rested(); pull(b, HEART, [1.4, 0, 0]); for (let i = 0; i < 40; i++) b.step(1 / 60, false, true, -1); const was = b.now[HEART].x; b.step(3, false, true, -1); assert.ok(Math.abs(b.now[HEART].x - was) < 1e-3);
  b.letGo(); b.step(3, false, true, -1); assert.ok(far(b, HEART) < 0.002);
});
test("both arms come along as in a mirror, and never turn", () => {
  const b = rested(), m = b.mids[ARMS]; b.take(ARMS, [-(AWAY[ARMS][0] + 0.5), m.y, m.z], [0, 0, 1]); for (let i = 0; i < 40; i++) { b.drag([-(AWAY[ARMS][0] + 0.9), m.y + 0.3, m.z]); b.step(1 / 60, false, true, -1); }
  const l = b.of(ARMS, 0.6, 0, 0), r = b.of(ARMS, -0.6, 0, 0); assert.ok(Math.abs(l[0] - AWAY[ARMS][0] - 0.4) < 1e-3 && Math.abs(r[0] + l[0]) < 1e-9 && Math.abs(l[1] - 0.3) < 1e-3 && r[1] === l[1] && b.tumble[ARMS].w === 0);
});
test("another shape or an opened part leaves nothing in the hand, and with little motion it is back at once", () => {
  const b = rested(); pull(b, HEART, [1, 0, 0]); b.reset(); assert.ok(!b.held && !b.swinging && b.pulled.every((p) => !p) && b.now[HEART].x === 0);
  const c = rested(); c.take(HEART, [1, 1, 0], [0, 0, 1]); c.drag([1.5, 1, 0]); c.step(1 / 60, true, true, -1); assert.ok(Math.abs(far(c, HEART) - 0.5) < 1e-9); c.letGo(); c.step(1 / 60, true, true, -1); assert.ok(!c.swinging && far(c, HEART) === 0);
  const d = rested(); pull(d, HEART, [1, 0, 0]); d.letGo(); for (let i = 0; i < 90; i++) d.step(1 / 60, false, true, HEART); assert.ok(Math.hypot(...d.of(HEART, 0.3, 0.4, 0.1)) < 1e-6);
});
test("both bones of a forearm are the arm's, and a hand ends at its wrist", () => {
  const z = body.dust.zone!, low = (part: number) => { let y = Infinity, top = -Infinity; for (let i = 0; i < body.dust.n; i++) if (z[i] === part) { y = Math.min(y, body.dust.pos[i * 3 + 1]); top = Math.max(top, body.dust.pos[i * 3 + 1]); } return [y, top]; };
  for (const hand of [LEFT_HAND, RIGHT_HAND]) assert.ok(low(hand)[1] < low(ARMS)[0] + 0.05, "nothing of a hand reaches up the arm");
  const t = body.turns!; let some = 0; assert.equal(t.dust.length, body.dust.n); assert.equal(t.at.length, body.n); assert.equal(t.core.length, body.core!.length / 3);
  t.dust.forEach((on, i) => { if (on) { some++; assert.equal(z[i], ARMS); } }); assert.ok(some > 500); t.at.forEach((on, i) => { if (on) assert.equal(body.zone![i], ARMS); });
});
test("a hand that was opened goes back to where it was", () => {
  for (const hand of [LEFT_HAND, RIGHT_HAND]) for (const p of [[0.6, 0.2, 0.1], [-0.4, 0.9, -0.2]] as [number, number, number][]) shut(opened(p, TWIST[hand]), TWIST[hand]).forEach((v, i) => assert.ok(Math.abs(v - p[i]) < 1e-6));
});
