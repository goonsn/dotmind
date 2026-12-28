import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanLook } from "../shared/look.ts";
import { cleanSight, KINDS, type KindName } from "../shared/sight.ts";
import { arrange } from "../web/src/brain/arrange.ts";
import { bodyOf } from "../web/src/brain/bodies.ts";
import { gone, order, pairs } from "../web/src/brain/pour.ts";
import { around, between, field, HOPS, JOURNEYS, lasts, measure, room, seeds } from "../web/src/brain/tissue.ts";
import { bodyFor, made } from "../web/src/brain/work.ts";
import "./folds.ts";

const near = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) <= by * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

test("the dots of one shape are shared out over the next, and none is made up or lost", () => {
  const a = bodyOf("brain", 900, false).pos, b = bodyOf("brain", 400, true).pos;
  const rows = order(a), next = order(b);
  assert.deepEqual([...rows].sort((x, y) => x - y), Array.from(rows, (_, i) => i), "every dot stands in the order once");
  for (const [from, to] of [[rows, next], [next, rows]]) {
    const got = pairs(from, to), used = new Map<number, number>(); assert.equal(got.length, to.length);
    for (const i of got) { assert.ok(i < from.length); used.set(i, (used.get(i) ?? 0) + 1); }
    if (to.length >= from.length) { assert.equal(used.size, from.length, "nobody stays behind"); assert.ok(Math.max(...used.values()) <= Math.ceil(to.length / from.length)); } else assert.equal(used.size, to.length);
  }
  for (const turn of [0, 0.4, 1]) { assert.equal(gone(0, turn), 0); assert.equal(gone(1, turn), 1); }
});

test("every speck of an organ that faces you opens up where it is, and none of what comes out overlaps", () => {
  // A ball of specks, seen from the front and a little from the side.
  const n = 6000, pos = new Float32Array(n * 3), own = new Uint8Array(n * 3); for (let i = 0; i < n; i++) { const y = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; pos.set([r * Math.cos(a), y, r * Math.sin(a)], i * 3); own.set([i % 256, i >> 8, 7], i * 3); }
  const c = Math.cos(0.3), q = Math.sin(0.3), turn = (p: number[]) => [p[0] * c + p[2] * q, p[1], p[2] * c - p[0] * q] as [number, number, number], aim = turn([...pos.subarray(900, 903)]); const s = seeds({ n, pos, face: pos, own }, turn, turn, aim, { finest: 0, most: 5000 });
  assert.ok(s.n > 600 && s.gap > 0.01 && s.gap < 0.12, `${s.n} ${s.gap}`); assert.deepEqual([...s.at.subarray(0, 3)], [0, 0, 0], "the first is the one you go down to");
  for (let i = 0; i < s.n; i++) {
    const p = [0, 1, 2].map((k) => s.at[i * 3 + k] + (i ? aim[k] : 0)), id = s.tint[i * 3] + 256 * s.tint[i * 3 + 1];
    if (i) { const w = turn([...pos.subarray(id * 3, id * 3 + 3)]); for (let k = 0; k < 3; k++) near(p[k], w[k], 1e-4); assert.ok(p[2] > 0.09, "it faces you"); assert.ok(s.far[i] >= s.far[i - 1], "from the spot outwards"); }
    for (let j = 0; j < i; j++) assert.ok(Math.hypot(s.at[i * 3] - s.at[j * 3], s.at[i * 3 + 1] - s.at[j * 3 + 1]) >= s.gap * 0.999, "two lie too close");
  }
  for (const r of [0, 0.1, 0.5, 9]) { const m = around(s, r); assert.ok((m === s.n || s.far[m] > r) && (!m || s.far[m - 1] <= r), "nothing inside the window is left out"); }
  assert.equal(seeds({ n: 0, pos: [] }, turn, turn, aim, { finest: 0, most: 10 }).n, 0);
});

test("a cell is made of specks of the shape itself, each with a colour that was given", () => {
  const n = 500, pos = Float32Array.from({ length: n * 3 }, (_, i) => Math.sin(i)), face = Float32Array.from({ length: n * 3 }, (_, i) => Math.cos(i)), colors = [255, 0, 0, 0, 90, 200], mine = new Set(Array.from({ length: n }, (_, i) => pos[i * 3]));
  const f = field({ n, pos, face }, null, 300, colors);
  assert.equal(f.specks, 300); assert.equal(new Set(Array.from({ length: 300 }, (_, i) => f.pos[i * 3])).size, 300, "no speck twice");
  for (let i = 0; i < 300; i++) { assert.ok(mine.has(f.pos[i * 3])); assert.ok([255, 0].includes(f.hue[i * 3])); }
  near(room(0.5, 1000), 1000); near(room(1, 1000), 4000);
});

test("the way down is far for cells, short for what the eye can see, and the scale tells real sizes", () => {
  for (const [name, j] of Object.entries(JOURNEYS)) { assert.ok(j!.deep > 1 && j!.secs > 1 && j!.secs < 9, name); for (const s of j!.stops) assert.ok(s.apart > 1.5); }
  assert.ok(lasts(40) > 2.5 && lasts(40) < lasts(260) && lasts(260) < 5 && lasts(1e9) <= 7);
  assert.ok(between(1, 2, 9) === 0 && between(9, 2, 9) === 1 && Math.abs(between(Math.sqrt(18), 2, 9) - 0.5) < 1e-9);
  assert.ok(JOURNEYS.blood!.deep > 20 * JOURNEYS.eye!.deep); assert.ok(JOURNEYS.dna!.real < JOURNEYS.virus!.real && JOURNEYS.virus!.real < JOURNEYS.blood!.real && JOURNEYS.blood!.real < JOURNEYS.ear!.real);
  for (const [m, text] of [[0.12, "10 cm"], [0.0061, "5 mm"], [2.4e-5, "20 µm"], [9e-9, "5 nm"]] as const) { const got = measure(m); assert.equal(got.text, text); assert.ok(got.long <= m * 1.001); }
});

test("a shape worked out in the background is the same shape", () => {
  const want = { name: "brain", n: 700, more: true } as const, run = made(want); let r = run.next(); while (!r.done) r = run.next();
  assert.deepEqual(r.value.body.pos, bodyFor(want).pos); if (r.value.near) assert.ok(r.value.near.every((i) => i >= -1 && i < 700));
});

test("the real heartbeat can be switched off, and its pace stays within reason", () => {
  assert.equal(cleanLook({}).heartbeat, true); assert.equal(cleanLook({ heartbeat: false }).heartbeat, false); assert.equal(cleanLook({ heartbeat: "yes" as never }).heartbeat, true);
  assert.equal(cleanLook({ heartRate: 900 }).heartRate, 150); assert.equal(cleanLook({ heartRate: 1 }).heartRate, 35); assert.equal(cleanLook({ heartRate: 80 }).heartRate, 80);
});

test("planets, shells, clusters and folders hold every entry, flat or not, and planets never overlap", () => {
  const n = 1200, folders = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: `Project ${i + 1}`, color: i })), day = 864e5, now = Date.UTC(2026, 11, 1);
  const folder = Array.from({ length: n }, (_, i) => (i % 17 === 0 ? 0 : 1 + Math.floor(8 * ((i * 0.618) % 1) ** 2)));
  const data = { ids: Array.from({ length: n }, (_, i) => i + 1), folder, ts: Array.from({ length: n }, (_, i) => now - ((i * 7919) % 400) * day), speaker: folder.map((_, i) => i % 2), thread: folder.map((_, i) => 1 + (i >> 3)), source: folder.map((_, i) => i % 3), tags: folder.map(() => 0), size: folder.map(() => 80), sources: ["claude", "chatgpt", "notes"], tagNames: [] } as never;
  for (const kind of ["spheres", "shells", "clusters", "folders"] as KindName[]) for (const flat of [false, true]) {
    assert.ok(kind in KINDS); const a = arrange(data, folders as never, cleanSight({ on: true, mix: 1, kind, flat } as never), null, { w: 2.4, h: 1.6, px: 0.0025 });
    assert.equal(a.on.reduce((s, v) => s + v, 0), n, `${kind} ${flat ? "flat" : "deep"} leaves someone out`); assert.ok(a.pos.every(Number.isFinite));
    if (flat) for (let i = 0; i < n; i++) assert.ok(Math.abs(a.pos[i * 3 + 2]) < 0.05, "flat is flat");
    if (kind === "clusters") {
      // One row for each project, one column for each month, and no ball reaches into the next.
      const balls = new Map<string, number[]>(); for (let i = 0; i < n; i++) { const t = new Date(now - ((i * 7919) % 400) * day), key = `${folder[i]} ${t.getFullYear()} ${t.getMonth()}`; balls.set(key, [...(balls.get(key) ?? []), i]); }
      const at = [...balls].map(([key, own]) => { const span = (k: number) => { const v = own.map((i) => a.pos[i * 3 + k]); return [Math.min(...v), Math.max(...v)]; }; return { row: key.split(" ")[0], month: key.slice(key.indexOf(" ")), x: span(0), y: span(1) }; }), apart = (p: number[], q: number[]) => p[1] < q[0] || q[1] < p[0];
      at.forEach((p, i) => at.slice(i + 1).forEach((q) => { if (p.month !== q.month) assert.ok(apart(p.x, q.x), `${flat ? "flat" : "deep"}: two months share a column`); if (p.row !== q.row) assert.ok(apart(p.y, q.y), `${flat ? "flat" : "deep"}: two projects share a row`); }));
      assert.equal(new Set(a.labels.filter((l) => l.a === -1).map((l) => Math.round(l.y * 1000))).size, 9, "every project has a row with its name");
      if (flat) assert.equal(a.lines.length, 0, "nothing is drawn round the balls");
    }
    if (kind !== "spheres" || !flat) continue;
    // Every disc by its middle and its reach.
    const discs = folders.map((f) => { const own = folder.flatMap((v, i) => (v === f.id ? [i] : [])), x = own.reduce((s, i) => s + a.pos[i * 3], 0) / own.length, y = own.reduce((s, i) => s + a.pos[i * 3 + 1], 0) / own.length; return { x, y, r: Math.max(...own.map((i) => Math.hypot(a.pos[i * 3] - x, a.pos[i * 3 + 1] - y))) }; });
    discs.forEach((p, i) => discs.slice(i + 1).forEach((q) => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > (p.r + q.r) * 0.95, "two planets lie on top of each other")));
  }
});
test("the eye and the ear lie inside the head, and a nerve cell inside its network", () => {
  for (const j of [JOURNEYS.eye!, JOURNEYS.ear!, HOPS["net>neuron"]]) { assert.ok(j.place && Math.hypot(...j.place) < 1 && j.stops.length === 0); assert.ok(j.deep > 1 && j.secs >= 1 && j.secs < 4); }
  assert.ok(JOURNEYS.eye!.place![2] > 0.4, "the eye is at the front"); assert.ok(Math.abs(JOURNEYS.ear!.place![0]) > 0.2, "the ear is at the side");
});
test("the eye follows the mouse unless that is turned off", () => { assert.equal(cleanLook({ body: "eye", mixed: true }).follow, true); assert.equal(cleanLook({ follow: false }).follow, false); assert.equal(cleanLook({ follow: "no" }).follow, true); });
