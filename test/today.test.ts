import assert from "node:assert/strict";
import { test } from "node:test";
import { core } from "../server/core.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";
import { type Today, today } from "../server/today.ts";
import { cleanLook, parseLook } from "../shared/look.ts";
import { ago, dayOf, dated, lately, when } from "../shared/when.ts";

const DAY = 86_400_000, HOUR = 3600_000, at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const NOW = at(2026, 6, 16, 9);
const LONG = "The kiln was still warm this morning, so I left the last shelf of bowls in until after lunch";
let n = 0;
/** A record whose entries came in when they were said, unless told otherwise. */
function book() {
  const s = new Store(":memory:"), clay = s.makeFolder("Clay"), wool = s.makeFolder("Wool");
  const add = (ts: number, text: string, more: Record<string, any> = {}) => { const id = s.add({ source: "claude", sourceId: `m${++n}`, speaker: "me", ts, text, ...more } as any)!.id; s.run("UPDATE entries SET added = ? WHERE id = ?", more.added ?? ts, id); return id; };
  const talk = (ts: number, title: string, mine: number, folderId: number | null = clay, more = {}) => { const threadId = s.thread("claude", `t${++n}`, title); return { threadId, ids: Array.from({ length: mine * 2 }, (_, i) => add(ts + i * 60_000, `${title}, part ${i} of what was said`, { threadId, folderId, speaker: i % 2 ? "ai" : "me", ...more })) }; };
  /** Old and dull, so there are enough entries. */
  const fill = (many = 20, ts = NOW - 200 * DAY) => { for (let i = 0; i < many; i++) add(ts + i * 1000, `Short ${i}`, { speaker: "ai" }); };
  return { s, clay, wool, add, talk, fill, now: (since = NOW - 15 * HOUR, t = NOW) => today(s, since, t) };
}

test("a quiet day and a small record say nothing", () => {
  const b = book();
  b.talk(NOW - 2 * HOUR, "Bowls", 3);
  assert.equal(b.now(), null);
  const q = book(); q.fill(30); q.add(NOW - 40 * DAY, LONG);
  assert.equal(q.now(), null);
  q.add(NOW - 3 * DAY, "Bought more clay");
  assert.deepEqual([q.now()!.came.ids, q.now()!.here, q.now()!.old.length], [[], null, 1]);
});

test("one thing came in", () => {
  const b = book(); b.fill();
  const id = b.add(NOW - 3 * HOUR, "The glaze has crawled", { speaker: "ai", folderId: b.clay }), t = b.now()!;
  assert.deepEqual([t.came, t.here, t.notes.n, t.old], [{ ids: [id], from: [{ folderId: b.clay, n: 1 }], more: 0 }, null, 0, []]);
});

test("where you were is the newest conversation you said two things in", () => {
  const b = book(); b.fill();
  b.talk(NOW - 15 * DAY, "Too long ago", 4);
  const was = b.talk(NOW - 10 * HOUR, "Yellow leaves", 2);
  b.talk(NOW - 9 * HOUR, "Said once", 1);
  const more = b.talk(NOW - 8 * HOUR, "Through somebody", 3, b.clay, { author: "You, through Claude" });
  assert.ok(more.ids.length);
  const { here } = b.now()!;
  assert.deepEqual([here!.title, here!.thread, here!.ts, here!.ids.length], ["Yellow leaves", was.threadId, NOW - 10 * HOUR + 120_000, 2]);
});

test("an entry with a date that is still to come is not where you were", () => {
  const b = book(); b.fill();
  const was = b.talk(NOW - 10 * HOUR, "Yellow leaves", 2);
  b.talk(NOW + 400 * DAY, "Wrong clock", 3);
  assert.equal(b.now()!.here!.thread, was.threadId);
});

test("what came in goes by when it came, not when it was said, and names three projects", () => {
  const b = book(), four = b.s.makeFolder("Boats"); b.fill();
  b.talk(NOW - 300 * DAY, "An old one", 3, b.wool, { added: NOW - HOUR });
  b.talk(NOW - 5 * HOUR, "Last night", 2);
  b.add(NOW - 5 * HOUR, "Rope", { folderId: four });
  b.add(NOW - 5 * HOUR, "Nowhere yet"); b.add(NOW - 5 * HOUR, "Nowhere yet either");
  // Written in the window itself, and a conversation that is still going on.
  b.add(NOW - HOUR, "A thought of mine", { source: "written" });
  b.talk(NOW - 4 * 60_000, "Going on right now", 2);
  const { came } = b.now()!;
  assert.deepEqual([came.ids.length, came.from, came.more], [13, [{ folderId: b.wool, n: 6 }, { folderId: b.clay, n: 4 }, { folderId: four, n: 1 }], 1]);
});

test("notes that may be out of date are counted and the first is named", () => {
  const b = book(); b.fill();
  const own = b.add(NOW - 60 * DAY, "Celadon glaze needs reduction firing", { folderId: b.clay });
  b.s.saveNote({ title: "Celadon glaze", lines: [{ text: "Celadon glaze needs reduction firing.", cites: [own] }], folderId: b.clay, by: "You" } as any);
  b.s.run("UPDATE notes SET updated = ?, reviewed = ?", NOW - 50 * DAY, NOW - 50 * DAY);
  for (let i = 0; i < 4; i++) b.add(NOW - (i + 1) * DAY, `The celadon glaze in the reduction firing ran on shelf ${i}`, { folderId: b.clay });
  assert.deepEqual(b.now()!.notes, { n: 1, title: "Celadon glaze" });
});

test("on this day: a year ago first, then an earlier month, then any, and only your own plain words", () => {
  const b = book(); b.fill(); b.add(NOW - DAY, "Here again");
  const any = b.add(at(2026, 2, 3), `${LONG}, once`), month = b.add(at(2026, 3, 16), `${LONG}, in spring`), two = b.add(at(2024, 6, 16), `${LONG}, long ago`), one = b.add(at(2025, 6, 16, 23, 59), `${LONG}, last year`);
  b.add(at(2025, 6, 16), `${LONG}, says the assistant`, { speaker: "ai" }); b.add(at(2025, 6, 16), "Too short"); b.add(at(2025, 6, 16), `${LONG}. `.repeat(4));
  b.add(at(2025, 6, 16), `Why does this function throw an error when the list of bowls and shelves is empty again?`); b.add(at(2025, 6, 16), `${LONG} and a file`, { kind: "file" }); b.add(NOW - 20 * DAY, `${LONG}, lately`);
  const { old } = b.now()!;
  assert.deepEqual(old.map((o) => [o.id, o.same]), [[one, true], [two, true], [month, true], [any, false]]);
  assert.ok(old.every((o) => o.text.length <= 110));
});

test("the same all day, another one tomorrow, and no conversation twice in a week", () => {
  const b = book(); b.fill();
  for (let t = 0; t < 12; t++) { const threadId = b.s.thread("claude", `w${t}`, `Talk ${t}`); for (let i = 0; i < 5; i++) b.add(at(2026, 1, 3) + t * DAY + i * HOUR, `${LONG}, talk ${t} and part ${i}`, { threadId }); }
  const monday = at(2026, 6, 22, 0, 1), talkOf = (id: number) => b.s.entry(id)!.threadId, first = (t: number) => { b.add(t - HOUR, `Up early ${t}`); return b.now(t - HOUR, t)!.old; };
  const week = Array.from({ length: 7 }, (_, i) => first(monday + i * DAY + 9 * HOUR));
  assert.equal(new Set(week.map((o) => talkOf(o[0].id))).size, 7);
  for (const o of week) assert.equal(new Set(o.map((x) => talkOf(x.id))).size, o.length);
  assert.deepEqual(first(monday + 23 * HOUR).map((o) => o.id), week[0].map((o) => o.id));
});

test("nothing private and nothing that isn't yours is ever in it", () => {
  const b = book(); b.fill(); b.add(NOW - DAY, "Here again");
  const hid = b.add(at(2025, 6, 16), `${LONG}, hidden`), t = b.talk(NOW - 5 * HOUR, "Secret talk", 3), other = b.talk(NOW - 6 * HOUR, "Another person", 3);
  assert.ok(b.now()!.here && b.now()!.old.length);
  for (const id of [hid, ...t.ids]) b.s.setPrivate(id, true);
  b.s.run("UPDATE threads SET mine = 0 WHERE id = ?", other.threadId); (b.s as any).brainCache = null;
  const now = b.now()!;
  assert.deepEqual([now.here, now.came.ids, now.old], [null, [], []]);
  assert.doesNotMatch(JSON.stringify(now), /hidden|Secret|Another person/);
});

test("the days are the device's days, on both sides of midnight and in every time zone", () => {
  const was = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    for (const zone of ["Pacific/Auckland", "America/Los_Angeles", "Asia/Kolkata", "UTC"]) {
      process.env.TZ = zone; new Date().getTimezoneOffset();
      const late = at(2026, 6, 16, 23, 59), early = at(2026, 6, 17, 0, 1);
      assert.deepEqual([dayOf(early) - dayOf(late), new Date(late).getDate()], [1, 16], zone);
      const b = book(); b.fill(); b.add(NOW - DAY, "Here again");
      const x = b.add(at(2025, 6, 16, 23, 30), `${LONG}, late`), y = b.add(at(2025, 6, 17, 0, 30), `${LONG}, early`);
      assert.deepEqual([b.now(0, late)!.old[0], b.now(0, early)!.old[0]].map((o) => [o.id, o.same]), [[x, true], [y, true]], zone);
    }
  } finally { process.env.TZ = was; }
});

test("moments in plain words", () => {
  assert.equal(dated(at(2026, 12, 29)), "Tuesday, 29 December");
  assert.deepEqual([at(2026, 6, 16, 7), at(2026, 6, 15, 22), at(2026, 6, 15, 9), at(2026, 6, 12), at(2026, 6, 3), at(2024, 6, 3)].map((t) => lately(t, NOW)), ["this morning", "yesterday evening", "yesterday morning", "Friday", "3 June", "3 June 2024"]);
  assert.deepEqual([NOW - 60_000, at(2026, 6, 16, 8), at(2026, 6, 16, 1, 5), at(2026, 6, 15, 23, 40), at(2026, 6, 15, 14, 10), at(2026, 6, 12, 14), at(2026, 6, 3)].map((t) => when(t, NOW)), ["just now", "today at 08:00", "last night at 01:05", "last night at 23:40", "yesterday at 14:10", "on Friday at 14:00", "on 3 June"]);
  assert.deepEqual([at(2025, 6, 16), at(2024, 6, 10), at(2026, 3, 16), at(2026, 5, 14), at(2025, 6, 17)].map((t) => ago(t, NOW)), ["a year ago", "2 years ago", "3 months ago", "a month ago", "11 months ago"]);
});

test("the sample shows its own day, and the window's own record is asked anew", () => {
  const mine = new Store(":memory:"), sample = new Store(":memory:"); fillSample(sample);
  const since = String(Date.now() - 12 * HOUR);
  let on = sample; const c = core({ store: () => on, mine, send: () => {} }), ask = () => c.routes["GET /api/today"]({ since }) as Today | null, t = ask()!;
  assert.ok(t.here!.title && t.came.ids.length && t.came.ids.length < 100 && t.old.length > 3);
  assert.equal(ask(), t);
  on = mine; assert.equal(ask(), null);
});

test("the switch is on for a look from before, which keeps everything else, and off stays off", () => {
  const old = { ...cleanLook({ body: "heart", dotSize: 1.4, mixed: false, own: { "2": "#123456" } }) } as any; delete old.today;
  assert.deepEqual(parseLook(JSON.stringify(old)), { ...old, today: true });
  assert.equal(parseLook(JSON.stringify({ ...old, today: false })).today, false);
});

test("20,000 entries take less than 60 ms, also when none of them is worth showing", () => { for (const wordy of [true, false]) {
  const s = new Store(":memory:"), folders = Array.from({ length: 40 }, (_, i) => s.makeFolder(`Project ${i}`));
  s.tx(() => { for (let i = 0; i < 20_000; i++) { const threadId = s.thread("claude", `b${i >> 3}`, `Talk ${i >> 3}`); s.add({ source: "claude", sourceId: `b${i}`, threadId, speaker: i % 2 ? "ai" : "me", ts: NOW - (20_000 - i) * HOUR * 0.4, folderId: folders[(i >> 3) % 40], text: `${LONG}, ${wordy ? "" : "with an error "}number ${i}` } as any); } });
  s.brain(); s.notes();
  const took = [1, 2, 3, 4, 5].map(() => { const t = performance.now(), r = today(s, 0, NOW)!; assert.equal(r.came.ids.length, 20_000); return performance.now() - t; });
  assert.ok(Math.min(...took) < (process.env.CI ? 1000 : 60), `${took}`);
} });
