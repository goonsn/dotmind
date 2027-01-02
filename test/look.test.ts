import assert from "node:assert/strict";
import { test } from "node:test";
import { BODIES, PLAIN, PULSING, RANGES, THEMES, cleanLook, colour, drifting, legible, parseLook, worn } from "../shared/look.ts";
import { colorOf, contrast, shadesOf, soften, usePalette } from "../shared/palette.ts";
import { gather, groupNames, guessGroups } from "../shared/groups.ts";
import { KINDS, SIGHT, cleanSight, kindOf } from "../shared/sight.ts";
import { SPACES, guessSpaces } from "../shared/spaces.ts";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Ctx } from "../server/actions.ts";
import { noteLinks, catchUp } from "../server/importers.ts";
import { act, understand } from "../server/intent.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";
import { arrange, strings } from "../web/src/brain/arrange.ts";
import { BRAIN, PARTS, SPINE, spin } from "../web/src/brain/anatomy.ts";
import { havePointers, pointers } from "../web/src/pointer.ts";
import { flipped, windowsPointers } from "../server/pointers.ts";
import { inflateSync } from "node:zlib";
import { FULL, bodyOf, grownBody } from "../web/src/brain/bodies.ts";
import { closeUp } from "../web/src/brain/grown.ts";
import { bolts, strands } from "../web/src/brain/bolts.ts";
import { type Ground, filled, ground } from "../web/src/brain/ground.ts";
import { SCANNED, keep, needs, read, scanOf, scanned } from "../web/src/brain/scans.ts";
import { joined, tracts } from "../web/src/brain/tracts.ts";
import { charge, linesFor } from "../web/src/brain/charge.ts";
import { grow } from "../web/src/brain/tree.ts";
import { brainCloud } from "../web/src/brain/shape.ts";
import "./folds.ts";

test("grey words can be read on every page colour", () => {
  for (const bg of ["#000000", "#ffffff", "#777777", "#8a8a8a", "#ffd400", "#0000ff", "#c0c0c0"]) for (const least of [4.5, 5.5]) {
    const ink = contrast("#ffffff", bg) > contrast("#000000", bg) ? "#ffffff" : "#000000", got = contrast(legible(bg, ink, 0.56, least), bg);
    assert.ok(got >= Math.min(least, contrast(ink, bg)) - 0.01, `${bg} ${got}`);
  }
});

// The shapes that come from a file. The app fetches them when they are needed.
for (const name of SCANNED) { const file = readFileSync(join(import.meta.dirname, `../web/public/scans/${name}.bin`)); keep(name, read(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer)); }

const store = new Store(":memory:");
fillSample(store);
const data = store.brain(), folders = store.folders();
const room = { w: 2.4, h: 1.7, px: 1.7 / 640 };

test("every graph places every entry inside the page", () => {
  for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
    const a = arrange(data, folders, { ...SIGHT, on: true, kind }, null, room);
    assert.ok(a.pos.every(Number.isFinite) && a.lines.every(Number.isFinite), `${kind} has a broken number`);
    assert.ok(a.labels.every((l) => Number.isFinite(l.x + l.y)), `${kind} has a lost label`);
    assert.ok(a.on.reduce((n, v) => n + v, 0) > 0, `${kind} is empty`);
    // The grain that fills a shape belongs to entries that are in it. Every one is solid and can be walked round.
    assert.ok(a.grain.length > 3000 && a.grain.every(Number.isFinite) && a.grainFace.every(Number.isFinite), `${kind} has broken grain`);
    assert.ok(a.grain.length === a.grainOf.length * 3 && a.grainFace.length === a.grain.length, `${kind} lost a speck`);
    assert.ok(a.grainOf.every((i) => i < 0 || a.on[i]), `${kind} has grain that belongs to nothing`);
    assert.equal(a.deep, true, kind);
    // Forms turn by themselves. Answers stay where they are left, so they can be read.
    assert.equal(a.round, !!kindOf(kind).form, kind);
    assert.ok(a.pos.some((v, i) => i % 3 === 2 && Math.abs(v) > 0.02), `${kind} should be solid`);
    // An answer has a front and a back, and a body in between.
    if (!kindOf(kind).form) {
      assert.ok(a.solid.length > 0 && a.solid.every(Number.isFinite), `${kind} has no body`);
      const faces = new Set(a.grainFace.filter((_, i) => i % 3 === 2).map((v) => Math.sign(Math.round(v))));
      assert.ok(faces.has(1) && faces.has(-1), `${kind} has no front or no back`);
    }
    for (let i = 0; i < a.on.length; i++) if (a.on[i]) {
      assert.ok(Math.abs(a.pos[i * 3]) < 1.32, `${kind} runs off the side`);
      assert.ok(Math.abs(a.pos[i * 3 + 1]) < 0.98, `${kind} runs off the top or bottom`);
    }
    assert.ok(a.answer.length > 5, `${kind} says nothing`);
  }
});

test("a flat line graph lies exactly over the dots that fill it", () => {
  for (const size of [room, { ...room, w: room.w * 0.35 }]) {
    const a = arrange(data, folders, { ...SIGHT, on: true, kind: "candles", flat: true }, null, size), line: number[] = [], fill = [...a.on].flatMap((on, i) => (on ? [a.pos[i * 3]] : []));
    a.inks.forEach((k, i) => { if (k === "up" || k === "down") line.push(a.lines[i * 6], a.lines[i * 6 + 3]); });
    const span = (l: number[]) => l.reduce(([p, q], v) => [Math.min(p, v), Math.max(q, v)], [9, -9]), [l0, l1] = span(line), [f0, f1] = span(fill);
    assert.ok(fill.length > 100 && Math.abs(l0 - f0) < 0.03 && Math.abs(l1 - f1) < 0.03, `line ${l0} to ${l1}, dots ${f0} to ${f1}`);
  }
});

test("flat clumps can open up when one comes closer, and still never touch", () => {
  const a = arrange(data, folders, { ...SIGHT, on: true, kind: "clusters", flat: true }, null, room), spots: { x: number; y: number; r: number }[] = [], groups = new Map<string, number[]>();
  assert.ok(a.fan && a.fan.every(Number.isFinite));
  // A dot and the way it takes point back to the middle of its clump.
  let by = 0; for (let i = 0; i < a.on.length; i++) by = Math.max(by, Math.hypot(a.fan[i * 2], a.fan[i * 2 + 1]));
  assert.ok(by > 0.005, "nothing moves out");
  const names = a.labels.filter((l) => l.ids && l.ids.length);
  for (const row of names) for (const column of names) if (row !== column) { const has = new Set(column.ids), both = row.ids!.filter((i) => has.has(i)); if (both.length && both.length < row.ids!.length && both.length < column.ids!.length) groups.set([...both].sort((p, q) => p - q).join(), both); }
  for (const ids of groups.values()) { const mid = [0, 1].map((c) => ids.reduce((n, i) => n + a.pos[i * 3 + c], 0) / ids.length); spots.push({ x: mid[0], y: mid[1], r: Math.max(...ids.map((i) => Math.hypot(a.pos[i * 3] + a.fan![i * 2] - mid[0], a.pos[i * 3 + 1] + a.fan![i * 2 + 1] - mid[1]))) }); }
  assert.ok(spots.length > 10, `${spots.length} clumps`);
  spots.forEach((p, i) => spots.slice(i + 1).forEach((q) => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > (p.r + q.r) * 0.92, "two clumps run into each other")));
  assert.equal(arrange(data, folders, { ...SIGHT, on: true, kind: "bars", flat: true }, null, room).fan, undefined);
});

test("every graph can also be drawn flat", () => {
  for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
    const a = arrange(data, folders, { ...SIGHT, on: true, kind, flat: true }, null, room), solid = arrange(data, folders, { ...SIGHT, on: true, kind }, null, room);
    for (const l of [a.pos, a.lines]) assert.ok(l.every(Number.isFinite), `${kind} has a broken number`);
    assert.ok(a.pos.every((v, i) => i % 3 !== 2 || Math.abs(v) < 0.01), `${kind} isn't flat`);
    assert.equal(a.round, false, `${kind} would turn`);
    assert.equal(a.on.reduce((n, v) => n + v, 0), solid.on.reduce((n, v) => n + v, 0), `${kind} shows other entries`);
    for (let i = 0; i < a.on.length; i++) if (a.on[i]) assert.ok(Math.abs(a.pos[i * 3]) < 1.25 && Math.abs(a.pos[i * 3 + 1]) < 0.9, `${kind} runs off the page`);
    assert.ok(a.labels.every((l) => Number.isFinite(l.x + l.y)) && a.answer.length > 5, `${kind} lost its words`);
  }
});

test("lightning from a name goes to dots all over the list, and every other one lights up along with them", () => {
  const pos = Array.from({ length: 9000 }, (_, i) => Math.sin(i * 12.9898) * (i % 3 === 2 ? 0 : 1)), at = (n: number) => Array.from({ length: n }, (_, i) => i);
  for (const n of [1, 2, 3, 50, 3000]) {
    const c = charge([[-1.2, 0, 0], [1.2, 0, 0]], at(n), pos, true), ends = new Set<string>();
    assert.equal(c.met.size, n); assert.equal(c.line.length / 6, c.run.length / 4);
    assert.ok(c.line.every(Number.isFinite) && c.run.every((v, k) => k % 4 > 1 || (v >= 0 && v <= 1)));
    for (let k = 0; k < c.line.length; k += 6) ends.add([...c.line.slice(k + 3, k + 5)].map((v) => v.toFixed(4)).join());
    assert.ok(ends.size >= Math.min(n, 7), `${n}: only ${ends.size} pieces`);
    if (n <= 7) for (const i of at(n)) assert.ok(ends.has([pos[i * 3], pos[i * 3 + 1]].map((v) => Math.fround(v).toFixed(4)).join()), `${n}: dot ${i} was missed`);
  }
  // A few bolts look like lightning, a hundred of them like a net.
  assert.ok(linesFor(5000) <= 20 && linesFor(40) < 12);
  // Dots that all lie on one spot, and none at all.
  assert.equal(charge([[0, 0, 0]], at(500), new Float32Array(1500).fill(0.4), false).met.size, 500);
  assert.equal(charge([[0, 0, 0]], [], pos, true).met.size, 0);
});

test("graphs cope with nothing, and with a single entry", () => {
  const one = new Store(":memory:");
  const run = () => { for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) { const a = arrange(one.brain(), one.folders(), { ...SIGHT, on: true, kind }, null, room), b = arrange(one.brain(), one.folders(), { ...SIGHT, on: true, kind, flat: true }, null, room); assert.ok(a.pos.every(Number.isFinite) && b.pos.every(Number.isFinite) && b.lines.every(Number.isFinite), kind); } };
  run();
  one.add({ source: "written", sourceId: "1", speaker: "me", author: "You", ts: Date.now(), text: "Only this" } as any);
  assert.equal(one.brain().ids.length, 1);
  run();
});

test("a tree has a limb for every project, however many there are", () => {
  for (const sizes of [[1], [3000], [900, 40, 1], Array.from({ length: 40 }, (_, i) => 1 + i * i)]) {
    const t = grow(sizes);
    assert.equal(t.crowns.length, sizes.length);
    assert.ok(t.sites.every((s) => s.length > 0), `${sizes.length} limbs, one of them without a twig`);
    assert.ok(t.wood.every((w, i) => w.from < i && w.r > 0 && [...w.p, w.r].every(Number.isFinite)));
    assert.deepEqual(grow(sizes).wood.length, t.wood.length);
  }
});

test("lightning starts and ends on its dots, and strikes the same way every time", () => {
  const at = Float32Array.from({ length: 300 }, (_, i) => Math.sin(i * 12.9898) * 0.8), pairs = Array.from({ length: 160 }, (_, i) => (i * 37) % 100);
  const make = () => { const run = (function* () { return yield* bolts(yield* tracts(at, pairs)); })(); let r = run.next(); while (!r.done) r = run.next(); return r.value; };
  const b = make(), n = pairs.length / 2;
  assert.equal(b.from[n], b.of.length); assert.equal(b.line.length, b.of.length * 6);
  assert.ok(b.line.every(Number.isFinite) && b.force.every((f) => f >= 0 && f <= 1));
  const same = (x: number, dot: number) => { for (let c = 0; c < 3; c++) assert.ok(Math.abs(b.line[x + c] - at[dot * 3 + c]) < 1e-5); };
  for (let i = 0; i < n; i++) {
    same(b.from[i] * 6, pairs[i * 2]);
    let last = b.from[i]; for (let k = b.from[i]; k < b.from[i + 1]; k++) if (b.force[k * 2] === 1) last = k;
    same(last * 6 + 3, pairs[i * 2 + 1]);
  }
  assert.deepEqual(make().line, b.line);
});

test("folding two projects together leaves one group fewer", () => {
  const plain = arrange(data, folders, { ...SIGHT, on: true, kind: "bars" }, null, room);
  const merge = folders.filter((f) => f.count).slice(0, 2).map((f) => `folder:${f.id}`);
  const folded = arrange(data, folders, { ...SIGHT, on: true, kind: "bars", merge }, null, room);
  assert.equal(folded.on.reduce((a, b) => a + b, 0), plain.on.reduce((a, b) => a + b, 0));
  assert.ok(folded.labels.length <= plain.labels.length);
});

test("every body has room for any number of entries", () => {
  for (const name of Object.keys(BODIES) as (keyof typeof BODIES)[]) for (const n of [900, 2800]) {
    const b = bodyOf(name, n);
    assert.ok(b.n >= n && b.pos.length === b.n * 3, name);
    for (const a of [b.pos, b.along, b.strands.a, b.strands.b, b.dust.pos, b.dust.speck]) assert.ok(a.every(Number.isFinite), name);
    assert.ok(b.reach > 0 && b.tall > 0 && b.wide > 0, name);
  }
});

test("the nervous system is broad, has a head, and stays off without its shape", () => {
  const b = bodyOf("nerves", 1600);
  assert.ok(b.wide > b.tall * 0.6, "too slim");
  assert.ok(b.dust.n > 3000);
  assert.equal(bodyOf("brain", 1600).dust.n, 0);
});

test("the back holds notes only when it is switched on", () => {
  const across = (more: boolean) => { const b = bodyOf("nerves", 2000, more); let k = 0; for (let i = 0; i < b.n; i++) if (Math.abs(b.pos[i * 3]) > 0.3 && b.pos[i * 3 + 1] < 0.6) k++; return k; }; // below the head
  assert.equal(PLAIN.back, true);
  assert.ok(across(true) > 400);
  assert.equal(across(false), 0);
});

test("the growing body has a place for every entry, and gets bigger part by part", () => {
  const count = (chats: number, notes: number, whole = false) => { const b = grownBody(chats, notes, whole), z = PARTS.map(() => 0); b.zone!.forEach((k) => z[k]++); assert.equal(b.pos.length, b.n * 3); assert.ok(b.pos.every(Number.isFinite) && b.along.every(Number.isFinite)); return { z, b, later: z.reduce((s, k, i) => s + (i > SPINE ? k : 0), 0) }; };
  for (const [chats, notes] of [[1, 0], [0, 1], [40, 7], [3000, 400], [12000, 90], [90, 12000], [30000, 26000]]) {
    const { z, later } = count(chats, notes);
    assert.ok(z[BRAIN] >= Math.min(chats, FULL.brain) && z[SPINE] >= Math.min(notes, FULL.cord), "too little room");
    assert.ok(z[BRAIN] + z[SPINE] + later >= chats + notes);
    assert.equal(later > 0, chats > FULL.brain || notes > FULL.cord, "the bones only start when something is full");
  }
  const tall = [[400, 40], [4000, 2000], [10000, 10000], [40000, 40000]].map(([c, m]) => count(c, m).b.tall);
  for (let i = 1; i < tall.length; i++) assert.ok(tall[i] > tall[i - 1]);
  const { b, z } = count(40000, 40000), lo = Math.min(...[0, 1].map((s) => b.pos.reduce((m, v, i) => (i % 3 === 1 && (b.pos[i - 1] < 0 ? 0 : 1) === s ? Math.min(m, v) : m), 9)));
  assert.ok(lo < -b.tall * 0.45, "no feet");
  assert.ok(z.every((k) => k > 0), "a part is missing");
});

test("the whole body can be there from the first note on, with something in every part", () => {
  for (const [chats, notes] of [[1, 0], [30, 9], [5000, 360], [30000, 9000]]) {
    const b = grownBody(chats, notes, true), z = PARTS.map(() => 0); b.zone!.forEach((k) => z[k]++);
    assert.equal(b.parts!.length, PARTS.length); assert.ok(z.every((k) => k > 0) && b.n >= chats + notes, `${chats} and ${notes}`);
    for (const p of b.parts!) assert.ok(p.tall > 0 && p.wide > 0 && p.mid.every(Number.isFinite), p.name);
  }
  assert.equal(cleanLook({ whole: true }).whole, true); assert.equal(PLAIN.whole, false);
});

test("a part seen from close by is where it was in the body, and a hand at rest shows its palm to the thigh", () => {
  const b = grownBody(5000, 360, true);
  for (const p of b.parts!) {
    const c = closeUp(p, b); if (!PARTS[p.zone].model) { assert.equal(c, null); continue; }
    const lo = [9, 9, 9], hi = [-9, -9, -9], see = (a: ArrayLike<number>, k: number) => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a[k * 3 + i]); hi[i] = Math.max(hi[i], a[k * 3 + i]); } };
    for (let k = 0; k < c!.n; k++) see(c!.pos, k);
    let out = 0, all = 0; b.zone!.forEach((z, i) => { if (z !== p.zone) return; all++; for (let k = 0; k < 3; k++) if (b.pos[i * 3 + k] < lo[k] - 0.03 || b.pos[i * 3 + k] > hi[k] + 0.03) { out++; break; } });
    assert.ok(out < all * 0.05, `${p.name}: ${out} of ${all} lie outside`);
  }
  // Turned by its twist, a hand is broad from the front. At rest it is narrow there.
  for (const p of b.parts!.filter((q) => q.twist)) {
    const c = closeUp(p, b)!, t = p.twist!, wide = (by: number) => { const x: number[] = []; for (let k = 0; k < c.n; k += 7) { const q = [0, 1, 2].map((i) => c.pos[k * 3 + i] - t.at[i]) as [number, number, number]; if (q[1] < -0.1) x.push(spin(q, t.dir, by)[0]); } x.sort((m, n) => m - n); return x[Math.floor(x.length * 0.98)] - x[Math.floor(x.length * 0.02)]; };
    assert.ok(wide(t.by) > wide(0) * 1.3, `${p.name}: ${wide(0)} to ${wide(t.by)}`);
  }
});

test("strings never point at a dot that isn't there", () => {
  const all = strings(data);
  assert.ok(all.length > data.ids.length / 2);
  for (const [a, b] of all) assert.ok(a !== b && a < data.ids.length && b < data.ids.length && a >= 0 && b >= 0);
});

test("a look from before 0.7 takes on the new connections once and keeps the rest", () => {
  const old = parseLook(JSON.stringify({ body: "nerves", palette: "ice", stem: false, links: false, linkStyle: "lightning", names: true, spin: 2 }));
  assert.deepEqual([old.stem, old.links, old.linkStyle, old.mixed], [true, true, "dots", true]);
  assert.deepEqual([old.body, old.palette, old.names, old.spin], ["nerves", "ice", true, 2]);
  const chosen = parseLook(JSON.stringify({ ...old, stem: false, links: false, linkStyle: "lightning", mixed: false }));
  assert.deepEqual([chosen.stem, chosen.links, chosen.linkStyle, chosen.mixed], [false, false, "lightning", false]);
});

test("a broken or hostile look falls back instead of breaking the window", () => {
  assert.deepEqual(parseLook("{nope"), PLAIN);
  const l = cleanLook({ body: "constructor", page: "url(javascript:1)", spin: 1e9, dotSize: "x", nerveFaint: -4, stem: "yes" });
  assert.equal(l.body, PLAIN.body);
  assert.equal(l.page, PLAIN.page);
  assert.ok(l.spin <= RANGES.spin[1]);
  assert.equal(l.dotSize, PLAIN.dotSize);
  assert.equal(l.nerveFaint, 0);
  assert.equal(typeof l.stem, "boolean");
  assert.equal(cleanSight({ kind: "__proto__", merge: [1, "folder:2"] }).kind, SIGHT.kind);
  for (const t of Object.values(THEMES)) assert.deepEqual(cleanLook({ ...PLAIN, ...t }), { ...PLAIN, ...t });
  assert.equal(colour("dark blue"), "#081330");
  assert.equal(colour("#ABCDEF")?.toLowerCase(), "#abcdef");
});

test("spaces sort projects by their names and leave the rest alone", () => {
  const f = (id: number, name: string) => ({ id, name, color: 0, count: 1, aliases: [] }) as any;
  const m = guessSpaces([f(1, "Tax return"), f(2, "Capri mods"), f(3, "Zzyzx")]);
  assert.ok(m.money.includes(1) && m.build.includes(2));
  assert.ok(!Object.values(m).flat().includes(3));
  assert.equal(new Set(SPACES.map((s) => s.color)).size, SPACES.length);
});

test("the look and the graphs answer to plain words", () => {
  const say = (text: string) => {
    const c: Ctx = { store, actor: "You", view: { screen: "brain", filter: {} } }, out: any[] = [];
    act(understand(text, c), c, (_, __, run) => { const r = run(); out.push(r); return r; });
    return out.at(-1);
  };
  assert.equal(say("show the nervous system").look.body, "nerves");
  assert.equal(say("brain stem on").look.stem, true);
  const bare = say("notes on the back off").look;
  assert.deepEqual([bare.back, bare.body], [false, "nerves"]);
  assert.equal(say("back notes on").look.back, true);
  assert.equal(say("make the background dark blue").look.page, "#081330");
  assert.equal(say("connections on").look.links, true);
  assert.equal(say("show the names").look.names, true);
  assert.equal(say("names off").look.names, false);
  assert.equal(say("show candles").sight.kind, "candles");
  assert.equal(say("show me the thyroid gland").look.body, "thyroid");
  assert.equal(say("show me the gall bladder").look.body, "gallbladder");
  assert.equal(say("show the guts").look.body, "gut");
  assert.equal(say("show the skull").look.body, "skull");
});

test("an Obsidian vault comes in by project, once, and is never written to", async () => {
  const dir = mkdtempSync(join(tmpdir(), "vault-"));
  try {
    const note = (path: string, text: string) => { mkdirSync(join(dir, path, ".."), { recursive: true }); writeFileSync(join(dir, path), text); };
    note("Projects/Kite shop.md", "---\ntags: [a]\n---\nSee [[Tail lengths|tails]] first.");
    note("Parts/Kite shop/Tail lengths.md", "Eight times the height.");
    note("Recipes/Soup.md", "Leek and potato.");
    note(".obsidian/app.json", "{}");
    const s = new Store(":memory:");
    s.setSetting("follow", JSON.stringify([{ path: dir, whose: "me" }]));
    assert.equal(await catchUp(s), 3);
    assert.equal(await catchUp(s), 0);
    const names = s.folders().filter((f) => f.count).map((f) => `${f.name} ${f.count}`).sort();
    assert.deepEqual(names, ["Kite shop 2", "Recipes 1"]);
    assert.match(s.search("tails first")[0].text, /See tails first\./);
    const files = s.files(), at = (name: string) => files.find((f) => f.path.endsWith(name))!.id, links = noteLinks(files);
    assert.deepEqual([links.get(at("Kite shop.md")), links.get(at("Tail lengths.md")), links.get(at("Soup.md"))], [[at("Tail lengths.md")], [at("Kite shop.md")], undefined]);
    assert.match(readFileSync(join(dir, "Projects/Kite shop.md"), "utf8"), /\[\[Tail lengths\|tails\]\]/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("softer colours keep their brightness, and hand-picked ones stay exact", () => {
  const strong = "#ff5a4e", soft = soften(strong, 0.4), spread = (c: string) => { const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return Math.max(...v) - Math.min(...v); };
  assert.ok(spread(soft) < spread(strong) * 0.5);
  assert.equal(soften(strong, 1), strong);
  usePalette("dotmind", { 0: strong }, "#000000", 0);
  assert.equal(colorOf(0), strong);
  assert.ok(spread(colorOf(1)) < 3);
  usePalette("dotmind", {}, "#000000");
});

const ORGANS = ["thyroid", "kidneys", "stomach", "liver", "gallbladder", "gut", "ear", "skull", "hand", "foot", "skeleton", "airways"] as const;
test("on a light page the pointers are the usual ones with black and white swapped", () => {
  // A small .cur file with one white dot that has a black edge, half see-through.
  const cur = Buffer.alloc(22 + 40 + 32 * 32 * 4); cur.set([0, 0, 2, 0, 1, 0, 32, 32], 0); cur.writeUInt16LE(6, 10); cur.writeUInt16LE(3, 12); cur.writeUInt32LE(22, 18);
  cur.writeUInt32LE(40, 22); cur.writeInt32LE(32, 26); cur.writeInt32LE(64, 30); cur.writeUInt16LE(32, 36); cur.set([255, 255, 255, 255, 0, 0, 0, 128], 62 + 31 * 32 * 4);
  const p = flipped(cur)!; assert.deepEqual([p.x, p.y, p.at.length, p.at[0][0]], [6, 3, 1, 1]);
  const file = Buffer.from(p.at[0][1].split(",")[1], "base64"), at = file.indexOf("IDAT"), px = inflateSync(file.subarray(at + 4, at + 4 + file.readUInt32BE(at - 4)));
  assert.deepEqual([...px.subarray(1, 9)], [0, 0, 0, 255, 255, 255, 255, 128]);
  const names = (s: string) => [...s.matchAll(/--p-(\w+):/g)].map((m) => m[1]);
  assert.ok(!pointers(true).includes("url("), "without the ones of the computer nothing changes");
  havePointers({ arrow: p, hand: p, slide: p }); const dark = pointers(false), light = pointers(true); havePointers({});
  assert.deepEqual(names(light), names(dark)); assert.ok(!dark.includes("url("));
  for (const one of light.split(/;(?=--p-)/)) assert.match(one, /image-set\(url\("data:image\/png;base64,[^"]+"\) 1x\) \d+ \d+, [a-z-]+$/);
  const css = readFileSync(join(import.meta.dirname, "../web/src/style.css"), "utf8"); for (const [, k] of css.matchAll(/var\(--p-(\w+)\)/g)) assert.ok(names(dark).includes(k), k);
  if (process.platform === "win32") assert.deepEqual(Object.keys(windowsPointers()).sort(), ["arrow", "hand", "slide"]);
});
test("the picker has a picture of every shape", () => {
  const file = readFileSync(join(import.meta.dirname, "../web/public/shapes.png")), wide = file.readUInt32BE(16), high = file.readUInt32BE(20);
  assert.equal(wide, high * Object.keys(BODIES).length);
  assert.match(readFileSync(join(import.meta.dirname, "../web/src/style.css"), "utf8"), new RegExp(`100% / ${Object.keys(BODIES).length - 1}\\).* ${Object.keys(BODIES).length}00% 100%`));
});
test("what connects two notes stays on an organ with gaps", () => {
  for (const name of ["gut", "hand", "kidneys", "net", "blood", "lungs"] as const) {
    const b = bodyOf(name, 900), pairs: number[] = []; assert.ok(b.gaps);
    for (let i = 0; i < 60; i++) pairs.push(i * 7, 899 - i * 6);
    const stray = (t: { line: Float32Array }) => { let out = 0; for (let i = 0; i < t.line.length; i += 6) { let near = Infinity; const x = t.line[i], y = t.line[i + 1], z = t.line[i + 2], d = b.dust.pos; for (let k = 0; k < d.length; k += 3) { const p = x - d[k], q = y - d[k + 1], r = z - d[k + 2], s = p * p + q * q + r * r; if (s < near) near = s; } if (near > 0.09 ** 2) out++; } return out / (t.line.length / 6); };
    const run = (g?: Ground) => { const job = tracts(b.pos, pairs, g); let r = job.next(); while (!r.done) r = job.next(); return r.value; };
    const kept = stray(strands(run(ground(b.dust.pos)), true)), free = stray(strands(run()));
    assert.ok(kept < 0.06 && kept < free / 3, `${name}: ${kept} of the way is off it, ${free} without`);
  }
});

test("a straight strand stays inside a body, and never crosses the air between two parts", () => {
  const lungs = bodyOf("lungs", 900), clear = filled(lungs.dust.pos), side = (left: boolean) => { let best = 0; for (let i = 0; i < 900; i++) if (Math.abs(lungs.pos[i * 3 + 1] + 0.3) < 0.12 && (left ? -1 : 1) * lungs.pos[i * 3] > (left ? -1 : 1) * lungs.pos[best * 3]) best = i; return best; };
  assert.equal(clear(lungs.pos, side(true), side(false)), false, "it goes from lung to lung through the air");
  const heart = bodyOf("heart", 900), inside = filled(heart.dust.pos); let ok = 0; for (let i = 0; i < 300; i++) if (inside(heart.pos, i, 899 - i)) ok++;
  assert.ok(ok > 150, `only ${ok} of 300 ways through the heart are free`);
  const run = (pairs: number[]) => { const job = tracts(heart.pos, pairs); let r = job.next(); while (!r.done) r = job.next(); return r.value; }, one = run([1, 400]), two = run([5, 300, 6, 301]), both = joined(one, two);
  assert.equal(both.line.length, one.line.length + two.line.length); assert.equal(both.along.length, one.along.length + two.along.length); assert.equal(both.pieces, one.pieces);
});

test("on the thyroid all entries and connections stay on the gland", () => {
  for (const name of ["thyroid", "ear"] as const) {
    const b = scanned(name, 900); assert.equal(b.n, 900); assert.ok(b.core && b.pos.every(Number.isFinite) && b.lie!.every(Number.isFinite));
    if (name === "ear") { assert.equal(b.floor, undefined); continue; }
    const far = (x: number, y: number, z: number) => { let near = Infinity; for (let k = 0; k < b.floor!.length; k += 3) near = Math.min(near, Math.hypot(x - b.floor![k], y - b.floor![k + 1], z - b.floor![k + 2])); return near; };
    for (let i = 0; i < b.n; i += 5) assert.ok(far(b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]) < 0.01);
    assert.ok(b.floor!.length < b.dust.pos.length);
  }
});

test("only shapes with a beat pulse, and solid ones hide their far side", () => {
  for (const still of ["virus", "blood", "cell", "dna", "lungs", "eye", "brain", ...ORGANS] as const) assert.ok(!PULSING.includes(still));
  for (const name of ["heart", "lungs", "eye", "cell", "blood", "virus", ...ORGANS] as const) {
    const b = bodyOf(name, 900);
    assert.equal(b.dust.face.length, b.dust.n * 3);
    assert.ok(b.dust.face.every(Number.isFinite) && b.dust.pos.every(Number.isFinite));
    assert.ok(b.dust.n > 3000);
  }
});

test("shades of one colour stay that colour and can be told apart", () => {
  const all = shadesOf("#2f8bff"), rgbOf = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  assert.equal(new Set(all).size, 20);
  for (const c of all) { const [r, , b] = rgbOf(c); assert.ok(b > r, c); }
  const first = all.slice(0, 5);
  for (const a of first) for (const b of first) if (a !== b) assert.ok(Math.hypot(...rgbOf(a).map((v, i) => v - rgbOf(b)[i])) > 45, `${a} ${b}`);
  for (const c of shadesOf("#808080")) { const [r, g, b] = rgbOf(c); assert.ok(r === g && g === b); }
  const look = cleanLook({ one: "#2f8bff", own: { 0: "#ff0000" } }, PLAIN);
  assert.equal(look.one, "#2f8bff");
  assert.equal(cleanLook({ one: "blue; }" }, PLAIN).one, "");
  // Switching it off brings every other colour back.
  assert.equal(worn(look).mark, "#2f8bff"); assert.deepEqual(worn({ ...look, one: "" }).own, look.own);
});

test("big folders are five, can be renamed and take in every project", () => {
  const folders = ["Minecraft mods", "Rust CLI", "Cooking", "Homework", "Ideas", "Zzz"].map((name, i) => ({ id: i + 10, name, color: 7, aliases: [], count: 2 }));
  const map = guessGroups(folders, new Map()), brain = { ids: [1, 2, 3, 4, 5, 6, 7], folder: [10, 11, 12, 13, 14, 15, 0] } as any;
  const is = gather(brain, folders, map);
  assert.equal(groupNames(map).length, 5);
  assert.deepEqual(is.folders.map((f) => f.name).sort(), ["Apps and making", "Games and shows", "Life and home", "Notes and the rest", "School and work"]);
  assert.equal(is.folders.reduce((n, f) => n + f.count, 0), 12);
  assert.equal(is.brain.folder[6], 0); assert.ok(is.brain.folder.slice(0, 6).every((f) => f > 0));
  const own = { ...map, 15: "Secret plans", "as:Games and shows": "Play" }, then = gather(brain, folders, own);
  assert.ok(then.folders.some((f) => f.name === "Play") && then.folders.some((f) => f.name === "Secret plans"));
  assert.equal(then.folders.find((f) => f.name === "Play")!.color, is.folders.find((f) => f.name === "Games and shows")!.color);
});

test("the colours only travel while they are the standard ones", () => {
  const plain = parseLook("{}");
  assert.equal(plain.drift, true);
  assert.equal(drifting(plain), true);
  for (const change of [{ drift: false }, { one: "#3a8fe8" }, { palette: "blue" }, { own: { 1: "#ffffff" } }]) assert.equal(drifting({ ...plain, ...change } as any), false, JSON.stringify(change));
  assert.equal(parseLook('{"drift":false,"mixed":true}').drift, false);
});

test("the brain is a real one: round at the back, the small brain under it, both halves alike", () => {
  const { n, pos, part } = brainCloud(12000), big: number[][] = [], small: number[][] = []; let left = 0;
  for (let i = 0; i < n; i++) { (part[i] ? small : big).push([pos[i * 3], pos[i * 3 + 1]]); if (pos[i * 3 + 2] < 0) left++; }
  const mid = (l: number[][], k: number) => l.reduce((s, p) => s + p[k], 0) / l.length;
  assert.ok(small.length > n * 0.05 && small.length < n * 0.3, `${small.length} in the small brain`);
  assert.ok(mid(small, 0) < mid(big, 0) - 0.2 && mid(small, 1) < mid(big, 1) - 0.3, "it lies at the back, underneath");
  assert.ok(Math.abs(left / n - 0.5) < 0.04, "one half got more than the other");
  // Every shape with a brain in it waits for the file. The others don't.
  for (const name of ["brain", "nerves", "grown"] as const) assert.deepEqual(needs(name), ["folds"]);
  assert.deepEqual(needs("spine"), ["folds", "backbone"]);
  assert.deepEqual(needs("heart"), ["heart"]);
});

test("the brain grows from its outline, by itself and in the nervous system", () => {
  for (const [name, more] of [["brain", false], ["brain", true], ["spine", false], ["nerves", false], ["nerves", true]] as const) for (const n of [1, 60, 900, 5360]) {
    const b = bodyOf(name, n, more);
    assert.equal(b.n, n, name); assert.equal(b.pos.length, n * 3, name); assert.ok(b.pos.every(Number.isFinite), name);
    assert.ok(b.rim! <= (n > 3200 ? 700 : 400) && b.rim! > 0, `${name} has no outline`);
    if (n < 5000) continue;
    // The outline reaches everywhere; what grows after it stays at the back at first.
    const front = name === "nerves" || name === "spine" ? 2 : 0, all = Array.from({ length: b.rim! }, (_, i) => b.pos[i * 3 + front]), low = Math.min(...all), high = Math.max(...all), tail = [];
    for (let i = b.rim!; i < n; i++) if (b.shade[i] !== undefined && b.pos[i * 3 + 1] > (name === "nerves" ? 0.85 : name === "spine" ? 0.9 : 0)) tail.push((b.pos[i * 3 + front] - low) / (high - low));
    assert.ok(tail.filter((f) => f < 0.5).length > tail.length * 0.6, `${name} doesn't start at the back`);
  }
});

test("an entry moves and faces with the bone it lies on, also where two bones are equally far to the side", () => {
  const s = scanOf("skeleton")!, b = scanned("skeleton", 20000), key = (x: number, y: number, z: number) => [x, y, z].map(Math.fround).join(), at = new Map<string, Set<string>>();
  const own = (bone: number, x: number, y: number, z: number) => `${bone} ${Math.fround(x)} ${Math.fround(y)} ${Math.fround(z)}`;
  for (let i = 0; i < s.n; i++) { const f = [0, 1, 2].map((k) => s.face[i * 3 + k]), k = key(...(f.map((v, k) => s.pos[i * 3 + k] + v * 0.006) as [number, number, number])); (at.get(k) ?? at.set(k, new Set()).get(k)!).add(own(s.bone![i], f[0], f[1], f[2])); }
  let wrong = 0; for (let j = 0; j < b.n; j++) if (!at.get(key(b.pos[j * 3], b.pos[j * 3 + 1], b.pos[j * 3 + 2]))?.has(own(b.bones!.at[j], b.lie![j * 4], b.lie![j * 4 + 1], b.lie![j * 4 + 2]))) wrong++;
  assert.equal(wrong, 0);
});
