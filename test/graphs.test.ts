import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { speak, tr } from "../shared/lang.ts";
import { buildTable } from "../shared/table.ts";
import { KINDS, SIGHT, type KindName, type Sight } from "../shared/sight.ts";
import { Store } from "../server/store.ts";
import { HEART, PARTS } from "../web/src/brain/anatomy.ts";
import { arrange, textWidth, valuesOf } from "../web/src/brain/arrange.ts";

const DAY = 864e5, NOW = new Date(2026, 5, 15, 12).getTime(), ALL = Object.keys(KINDS) as KindName[];
const px = (2 * 4.65 * Math.tan((27 * Math.PI) / 360)) / 900, room = { w: 1000 * px, h: 780 * px, px, grit: px }, small = { ...room, w: 390 * px };
const NAMES = ["Boat", "Garden", "A very long name that nobody reads to its end", "Radio", "Piano", "Bread", "Maps", "Chess", "Kites", "Clay", "Cinema", "Bees", "Stamps", "Fishing", "Lamps", "Sails", "Rope", "Tiles"];

/** Eighteen projects, the first the biggest, over 300 days. Nothing belongs to more than half of the entries. */
function record(end = NOW) {
  const s = new Store(":memory:"); let n = 0;
  const put = (days: number, folderId: number | null, thread: string, i: number) => { const source = i % 12 < 8 ? "chatgpt" : "claude"; s.add({ source, sourceId: `e${n++}`, threadId: s.thread(source, thread), speaker: i % 2 ? "ai" : "me", ts: end - days * DAY, folderId, text: `Entry number ${n}` }); };
  NAMES.forEach((name, k) => { const id = s.makeFolder(name); for (let i = 0; i < 40 - k * 2; i++) put(1 + k * 8 + ((i * 37) % 150), id, `t${k}-${i >> 2}`, i); });
  for (let i = 0; i < 200; i++) put(1 + ((i * 53) % 290), null, `u${i >> 2}`, i);
  const kites = s.findFolder("Kites")!.id; for (let i = 0; i < 9; i++) put(2 + i, kites, "new", i);
  return { d: s.brain(), f: s.folders(), s };
}
const say = (r: { d: ReturnType<typeof record>["d"]; f: ReturnType<typeof record>["f"] }, kind: KindName, more: Partial<Sight> = {}, at = NOW, where = room) => arrange(r.d, r.f, { ...SIGHT, on: true, mix: 1, kind, ...more }, null, where, at);

test("a graph says the same however it is drawn and however much is folded away", () => {
  const r = record();
  for (const kind of ALL) {
    const flat = say(r, kind, { flat: true }).answer, most = kindTail(kind, say(r, kind, { flat: false }).answer);
    assert.equal(most, flat, `${kind} in 2D and 3D`);
    if (kind !== "bars") assert.equal(say(r, kind, { flat: true, keep: 0 }).answer, flat, `${kind} with all of them`);
    // A small grid puts short stretches together, and says so.
    if (kind !== "grid" && kind !== "clusters") assert.equal(say(r, kind, { flat: true }, NOW, small).answer, flat, `${kind} in a small window`);
    assert.doesNotMatch(flat, /smaller|undefined|NaN|Infinity/, kind);
    assert.doesNotMatch(flat, /^Unsorted|Unsorted (is|has|grew|led|and)|and Unsorted/, `${kind} names what belongs nowhere as a winner`);
  }
});
/** Only the solid boxes stand out, so only there it is said. */
const kindTail = (kind: KindName, t: string) => (kind === "folders" ? t.replace(" The ones with something new stand out the furthest.", "") : t);

test("the winners are the true ones", () => {
  const r = record(), { d, f } = r, name = (id: number) => f.find((x) => x.id === id)!.name, total = d.ids.length;
  const count = new Map<number, number>(), last = new Map<number, number>(), grew = new Map<number, number>();
  d.ts.forEach((t: number, i: number) => { const k = d.folder[i]; if (!k) return; count.set(k, (count.get(k) ?? 0) + 1); last.set(k, Math.max(last.get(k) ?? 0, t)); const ago = (NOW - t) / DAY; grew.set(k, (grew.get(k) ?? 0) + (ago < 30 ? 1 : ago < 60 ? -1 : 0)); });
  const best = (m: Map<number, number>, by = 1) => [...m].sort((x, y) => (y[1] - x[1]) * by)[0];
  const [big, n] = best(count), [up, by] = best(grew), [old, t] = best(last, -1);
  for (const flat of [true, false]) {
    assert.ok(say(r, "spheres", { flat }).answer.startsWith(`${name(big)} is the biggest planet, with ${n} entries, ${Math.round((100 * n) / total)}% of what is shown.`));
    assert.match(say(r, "ledger", { flat }).answer, new RegExp(`^${name(up)} grew the most over the last 30 days, by ${by} entr`));
    assert.match(say(r, "sparkline", { flat }).answer, new RegExp(`^${name(up)} grew the most over the last 30 days, by ${by} entr`));
    assert.match(say(r, "forgotten", { flat }).answer, new RegExp(`^${name(old)} has waited the longest: it last came up ${Math.round((NOW - t) / DAY)} days ago`));
  }
});

test("the last 30 days end today, not with the newest entry", () => {
  const r = record(), later = NOW + 90 * DAY;
  for (const kind of ["ledger", "lifelines", "balance", "candles"] as const) assert.match(say(r, kind, {}, later).answer, /[Nn]othing came in over the last 30 days/, kind);
  assert.match(say(r, "forgotten", {}, later).answer, /came up \d+ days ago/);
});

test("the calendar only counts the days it shows", () => {
  const s = new Store(":memory:"); let n = 0; const put = (ago: number) => s.add({ source: "written", sourceId: `c${n++}`, speaker: "me", ts: NOW - ago * DAY, text: `Day ${n}`, kind: "note" });
  for (let i = 0; i < 30; i++) put(1500); put(3); put(2); put(1);
  assert.match(say({ d: s.brain(), f: s.folders() }, "calendar").answer, /^In the last 24 months you were here on 3 of/);
});

test("a name that had to be cut can still be read in full, and no name leaves its room", () => {
  const r = record(), full = NAMES[2];
  for (const kind of ["bars", "ledger", "chord", "lanes", "sparkline"] as const) {
    const l = say(r, kind, { flat: true }, NOW, small).labels.find((x) => x.full === full || x.text === full);
    assert.ok(l?.full === full && l.text.includes("…"), kind);
    assert.ok(textWidth(l!.text) < 260, `${kind}: ${l!.text}`);
  }
});

test("what is folded together comes last and keeps no name from the ones that are shown", () => {
  const r = record(), l = say(r, "bars", { flat: true }).labels.filter((x) => x.ids && /[a-z]/i.test(x.text)).sort((p, q) => q.y - p.y);
  assert.match(l[l.length - 1].text, /smaller/); assert.ok(l[0].text.startsWith("Boat") || l[0].text.startsWith("Unsorted"));
  assert.equal(l.reduce((m, x) => m + x.ids!.length, 0), r.d.ids.length);
});

test("one entry, one project or one day is enough for every graph", () => {
  const one = new Store(":memory:"); one.add({ source: "written", sourceId: "a", speaker: "me", ts: NOW - DAY, text: "The only one", kind: "note" });
  const two = new Store(":memory:"), id = two.makeFolder("Boat"); for (let i = 0; i < 6; i++) two.add({ source: "claude", sourceId: `b${i}`, threadId: two.thread("claude", "t"), speaker: i % 2 ? "ai" : "me", ts: NOW - DAY + i * 6e4, folderId: id, text: `Part ${i}` });
  for (const s of [one, two]) for (const kind of ALL) for (const flat of [true, false]) {
    const a = say({ d: s.brain(), f: s.folders() }, kind, { flat });
    assert.ok(a.answer.length > 5 && !/undefined|NaN|Infinity|\b1 entries|\b1 days/.test(a.answer), `${kind}: ${a.answer}`);
    assert.ok(a.pos.every(Number.isFinite), `${kind} puts a dot nowhere`);
  }
});

test("one entry from a wrong clock doesn't empty the last 30 days", () => {
  const r = record(), kinds = ["ledger", "lifelines", "balance", "candles", "forgotten"] as const, right = kinds.map((kind) => say(r, kind).answer);
  r.s.add({ source: "written", sourceId: "far", speaker: "me", ts: NOW + 900 * DAY, text: "From a clock that is years ahead", kind: "note" });
  const d = r.s.brain(); kinds.forEach((kind, k) => { const now = say({ d, f: r.f }, kind).answer; assert.doesNotMatch(now, /[Nn]othing came in/, kind); if (kind === "forgotten") assert.equal(now, right[k]); });
});

test("what waits in Forgotten stands apart, also on a phone", () => {
  const r = record();
  for (const [w, h] of [[384, 660], [384, 330], [478, 760], [1200, 900]]) {
    const at = say(r, "forgotten", { flat: true }, NOW + 20 * DAY, { ...room, w: w * px, h: h * px }), dots = new Map<number, { x: number; y: number; r: number }>(), key = (l: { ids?: number[] }) => l.ids![0];
    for (const l of at.labels) {
      if (!l.ids?.length || dots.has(key(l))) continue;
      const own = l.ids.filter((i) => at.on[i]); if (!own.length) continue;
      const xs = own.map((i) => at.pos[i * 3]), ys = own.map((i) => at.pos[i * 3 + 1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
      dots.set(key(l), { x, y, r: Math.max(...own.map((_, k) => Math.hypot(xs[k] - x, ys[k] - y))) });
    }
    const all = [...dots.entries()]; assert.ok(all.length >= 3, `${all.length} at ${w}x${h}`);
    all.forEach(([p, a], i) => all.slice(i + 1).forEach(([q, b]) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r, `${p} and ${q} at ${w}x${h}`)));
  }
});

test("a graph with very many parts can still be drawn", () => {
  const r = record();
  for (const kind of ["chord", "wheel", "bars", "transitions"] as const) for (const flat of [true, false]) {
    const a = say(r, kind, { flat, keep: 0, then: "day" });
    assert.ok(a.pos.every(Number.isFinite) && a.lines.every(Number.isFinite), kind);
    if (kind !== "chord") continue;
    // The pieces go round once, one after the other.
    const turn = a.labels.filter((l) => l.ids?.length && l.kind !== "box").map((l) => (Math.atan2(l.x, l.y) + 2 * Math.PI) % (2 * Math.PI)); assert.ok(turn.length > 90);
    turn.slice(1).forEach((v, k) => assert.ok(v > turn[k], `${k}: ${turn[k]} then ${v}`));
  }
});

test("the rows of a solid grid stand far enough apart to be read", () => {
  const a = say(record(), "grid", { flat: false }, NOW, { ...room, w: 478 * px, h: 760 * px }), [yaw, pitch] = a.face;
  const y = a.labels.filter((l) => l.row).map((l) => { const w = -l.x * Math.sin(yaw) + l.z * Math.cos(yaw); return ((l.y * Math.cos(pitch) - w * Math.sin(pitch)) * 5.1) / (5.1 - l.y * Math.sin(pitch) - w * Math.cos(pitch)) / px; }).sort((p, q) => p - q);
  assert.ok(y.length > 10 && a.lean! > 0); y.slice(1).forEach((v, k) => assert.ok(v - y[k] > 20, `${v - y[k]}`));
});

/** A small record, and the same room for every graph of it. */
function little(fill: (s: Store, boat: number, garden: number) => void) {
  const s = new Store(":memory:"), px = (2 * 4.65 * Math.tan((27 * Math.PI) / 360)) / 900;
  fill(s, s.makeFolder("Boat"), s.makeFolder("Garden"));
  const d = s.brain(), fo = s.folders();
  return { d, fo, draw: (o: Partial<Sight>) => arrange(d, fo, { ...SIGHT, on: true, mix: 1, flat: true, counts: true, ...o } as Sight, null, { w: 1000 * px, h: 780 * px, px, grit: px }, Math.max(...d.ts)) };
}

test("the first source, you and Monday count like all the others", () => {
  const { d, draw } = little((s, boat, garden) => { for (let i = 0; i < 90; i++) s.add({ source: i % 3 ? "chatgpt" : "claude", sourceId: `e${i}`, speaker: i % 3 ? "me" : "ai", ts: Date.UTC(2026, 3, 1, 9) + i * 86_400_000, folderId: i % 2 ? boat : garden, text: `Entry ${i}` }); });
  for (const kind of ["ranks", "chord"] as const) for (const then of ["source", "speaker", "weekday"] as const) for (const flat of [true, false]) {
    const names = draw({ kind, then, flat }).labels.filter((l) => l.ids && l.kind !== "soft").length, want = then === "weekday" ? 7 : 2;
    assert.ok(names >= want, `${kind} by ${then}: ${names} of ${want}`);
  }
  assert.equal(d.sources.length, 2);
});

test("an entry with two tags is counted under both", () => {
  const { d, fo, draw } = little((s, boat) => { for (let i = 0; i < 20; i++) s.add({ source: "written", sourceId: `e${i}`, speaker: "me", ts: Date.UTC(2026, 3, 1, 9) + i * 86_400_000, folderId: boat, text: `Entry ${i}` }); });
  d.tags = d.tags.map((_, i) => (i < 12 ? 3 : i < 15 ? 1 : 0));
  const [one, two] = d.tagNames, table = buildTable(d, fo, "tag", "folder"), has = (l: string[], name: string, n: number) => assert.ok(l.some((t) => t.toLowerCase().startsWith(name.toLowerCase()) && t.endsWith(`, ${n}`)), `${name} ${n}: ${l.join(" | ")}`);
  assert.deepEqual(table.rows.map((_, i) => table.cells[i].flat().length).sort((a, b) => b - a).slice(0, 3), [15, 12]);
  for (const kind of ["bars", "lanes", "lifelines", "grid", "horizon", "ranks"] as const) { const l = draw({ kind, ...(kind === "grid" ? { first: "tag" } : { then: "tag" }) }).labels.filter((x) => x.kind !== "soft").map((x) => x.text); has(l, one, 15); has(l, two, 12); }
  assert.deepEqual(valuesOf(d, fo, d.ids.map((_, i) => i), "tag").map((v) => v.n).sort((a, b) => b - a), [15, 12, 5]);
  // Where everything is shared out, every entry still has one place.
  const a = draw({ kind: "flow", then: "tag" }); assert.equal(a.on.reduce((x, y) => x + y, 0), 20);
});

test("a week begins on Monday also where the clock changes at midnight", () => {
  const code = `import { weekStart } from "./shared/table.ts"; let bad = 0; for (let i = 0; i < 800; i++) for (const h of [0, 1, 9, 23]) { const t = new Date(2026, 0, 1 + i, h).getTime(), w = new Date(weekStart(t)); if (w.getDay() !== 1 || weekStart(w.getTime()) !== w.getTime() || weekStart(new Date(w.getFullYear(), w.getMonth(), w.getDate() + 6, 23).getTime()) !== w.getTime()) bad++; } console.log(bad);`;
  for (const TZ of ["America/Santiago", "Africa/Cairo", "Asia/Beirut", "Europe/Berlin", "Asia/Taipei"]) assert.equal(execFileSync(process.execPath, ["--input-type=module-typescript", "-e", code], { cwd: new URL("..", import.meta.url), env: { ...process.env, TZ }, encoding: "utf8" }).trim(), "0", TZ);
});

test("graphs, and the parts of the body, speak the language that was picked", () => {
  const { draw } = little((s, boat, garden) => { for (let i = 0; i < 60; i++) s.add({ source: i % 3 ? "chatgpt" : "claude", sourceId: `e${i}`, speaker: "me", ts: Date.UTC(2026, 3, 1, 9) + i * 86_400_000, folderId: i % 4 ? boat : garden, text: `Entry ${i}` }); });
  speak("de", JSON.parse(readFileSync(new URL("../web/public/words/de.json", import.meta.url), "utf8")));
  try {
    const said = (["flow", "forgotten", "bars"] as const).flatMap((kind) => draw({ kind, then: kind === "bars" ? "weekday" : "" }).labels.map((l) => l.text));
    for (const t of ["von", "nach", "heute"]) assert.ok(said.includes(t), t);
    for (const t of ["from", "to", "today", "half"]) assert.ok(!said.includes(t), t);
    for (const p of PARTS) assert.notEqual(tr(p.name), undefined);
    assert.equal(tr(PARTS[HEART].name), "Herz"); assert.equal(PARTS[HEART].name, "Heart");
  } finally { speak("en", {}); }
});

test("a stream of hundreds of bands over many years is there in a moment", () => {
  const { draw } = little((s, boat, garden) => { for (let i = 0; i < 300; i++) s.add({ source: "written", sourceId: `e${i}`, speaker: "me", ts: NOW - i * 20 * DAY, folderId: i % 2 ? boat : garden, text: `Entry ${i}` }); });
  const t = performance.now(), a = draw({ kind: "stream", then: "day", flat: false });
  assert.equal(a.on.reduce((x, y) => x + y, 0), 300); assert.ok([...a.pos].every(Number.isFinite));
  // It took over twenty seconds. The limit is wide, for a busy computer.
  assert.ok(performance.now() - t < 9000);
});
