import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanLook } from "../shared/look.ts";
import { cleanSight, KINDS, type KindName } from "../shared/sight.ts";
import { arrange } from "../web/src/brain/arrange.ts";
import { bodyOf } from "../web/src/brain/bodies.ts";
import { gone, order, pairs } from "../web/src/brain/pour.ts";
import { around, field, JOURNEYS, measure, reachOf, room, sheet } from "../web/src/brain/tissue.ts";
import { bodyFor, made } from "../web/src/brain/work.ts";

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

test("a sheet of cells is filled from the middle, evenly, and enough of it is drawn", () => {
  const s = sheet(2, 0.5, 60), far = (i: number) => Math.hypot(s.at[i * 3], s.at[i * 3 + 1]);
  assert.equal(far(0), 0); assert.ok(s.at.every(Number.isFinite) && s.how.every(Number.isFinite));
  for (const r of [3, 10, 30]) { const n = around(r, 2, s.copies); for (let i = n; i < s.copies; i++) assert.ok(far(i) > r, "nothing inside the window is left out"); }
  const cells = Array.from({ length: s.copies }, (_, i) => i).filter((i) => far(i) < 40);
  near(cells.length / (Math.PI * 40 ** 2), 1 / (2 * 2 * 0.866), 0.06);
});

test("a cell is made of specks of the shape itself, each with a colour that was given", () => {
  const n = 500, pos = Float32Array.from({ length: n * 3 }, (_, i) => Math.sin(i)), face = Float32Array.from({ length: n * 3 }, (_, i) => Math.cos(i)), colors = [255, 0, 0, 0, 90, 200], mine = new Set(Array.from({ length: n }, (_, i) => pos[i * 3]));
  const f = field({ n, pos, face }, null, { reach: 20, apart: 2, deep: 0.3, most: 300, colors });
  assert.equal(f.specks, 300); assert.equal(new Set(Array.from({ length: 300 }, (_, i) => f.pos[i * 3])).size, 300, "no speck twice");
  for (let i = 0; i < 300; i++) { assert.ok(mine.has(f.pos[i * 3])); assert.ok([255, 0].includes(f.hue[i * 3])); }
  assert.equal(f.at.length, f.copies * 3); near(room(0.5, 1000), 1000); near(room(1, 1000), 4000);
});

test("the way down is far for cells, short for what the eye can see, and the scale tells real sizes", () => {
  for (const [name, j] of Object.entries(JOURNEYS)) { assert.ok(j!.deep > 1 && j!.secs > 1 && j!.secs < 9, name); for (const s of j!.stops) assert.ok(reachOf(j!, s) > 0 && s.size < j!.deep); }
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
