import assert from "node:assert/strict";
import { test } from "node:test";
import type { BrainData } from "../shared/types.ts";
import { chapters, during, inside, plain, season, withEnds, yearOf } from "../web/src/year.ts";

const FOLDERS = [{ id: 1, name: "Synth" }, { id: 2, name: "Garden" }, { id: 3, name: "Chess" }];
type Row = { ts: number; folder?: number; speaker?: number; size?: number };
const brain = (rows: Row[]): BrainData => ({
  ids: rows.map((_, i) => i + 1), ts: rows.map((r) => r.ts), folder: rows.map((r) => r.folder ?? 0), speaker: rows.map((r) => r.speaker ?? 0),
  thread: rows.map(() => 0), source: rows.map(() => 0), tags: rows.map(() => 0), size: rows.map((r) => r.size ?? 80), sources: ["note"], tagNames: [],
});
const at = (m: number, d: number, h = 12, min = 0, y = 2026) => +new Date(y, m, d, h, min);
const NOW = at(11, 29), Y = yearOf(2026);
/** So many entries, spread over the year, a few minutes apart where they share a day. */
const spread = (n: number, folder = (i: number) => (i % 3 === 2 ? 2 : 1)) => brain(Array.from({ length: n }, (_, i) => { const x = Math.floor((i / n) * 360); return { ts: at(0, 1 + x, 8) + ((i * 37) % 700) * 60000, folder: folder(i) }; }));
const keys = (d: BrainData, now = NOW) => chapters(d, FOLDERS, Y, now).chapters.map((c) => c.key).join();
const said = (d: BrainData, key: string, now = NOW) => { const s = chapters(d, FOLDERS, Y, now).chapters.find((c) => c.key === key)!.shots[0]; return `${s.say} ${s.more ?? ""}`.trim(); };

test("with hardly anything there is one plain sentence", () => {
  assert.equal(said(brain([]), "all"), "There are no thoughts from 2026.");
  assert.equal(said(spread(1), "all"), "There is only 1 thought from 2026.");
  assert.equal(said(spread(19), "all"), "There are only 19 thoughts from 2026.");
  assert.equal(chapters(spread(19), FOLDERS, Y, NOW).chapters.length, 1);
  assert.equal(chapters(spread(19), FOLDERS, Y, NOW).chapters[0].shots[0].lit.length, 19);
});

test("a year has its chapters, and says how much a day that was", () => {
  assert.equal(keys(spread(2000)), "all,day,most,whole");
  assert.equal(said(spread(2000), "all"), "You kept 2,000 thoughts in 2026. That is 6 a day.");
  assert.equal(said(spread(50), "all"), "You kept 50 thoughts in 2026. That is 4 a month.");
  assert.match(said(spread(2000), "most"), /^Synth was on your mind most\. 1,334 thoughts, from 1 January to \d+ December\.$/);
  const t = performance.now(); assert.equal(chapters(spread(20000), FOLDERS, Y, NOW).ids.length, 20000); assert.ok(performance.now() - t < 400);
});

test("days before the record began don't count", () => {
  assert.equal(said(brain(Array.from({ length: 60 }, (_, i) => ({ ts: at(11, 20 + (i % 10), 9, i) }))), "all"), "You kept 60 thoughts in 2026. That is 6 a day.");
});

test("one project has no favourite, and one day is not the fullest", () => {
  assert.equal(keys(spread(2000, () => 1)), "all,day,whole");
  assert.equal(keys(brain(Array.from({ length: 30 }, (_, i) => ({ ts: at(4, 4, 10, i), folder: 1 })))), "all,whole");
  assert.equal(said(brain([...Array.from({ length: 30 }, (_, i) => ({ ts: at(4, 4, 10, i) })), { ts: at(0, 1, 1, 0, 2025) }]), "all"), "You kept 30 thoughts in 2026. All on 4 May.");
});

test("what was brought in all at once is not the fullest day", () => {
  const flood = Array.from({ length: 300 }, () => ({ ts: at(5, 5, 10, 3), folder: 2 })), busy = Array.from({ length: 12 }, (_, i) => ({ ts: at(2, 14, 9, i * 9), folder: i < 7 ? 1 : 2 }));
  assert.equal(said(brain([...flood, ...busy, { ts: at(3, 1) }]), "day"), "Your fullest day was 14 March. 12 thoughts, most about Synth.");
  assert.equal(said(brain([...flood, ...busy.map((b, i) => ({ ...b, folder: (i % 3) + 1 })), { ts: at(3, 1) }]), "day"), "Your fullest day was 14 March. 12 thoughts.");
});

test("today and yesterday are called that", () => {
  assert.match(said(brain([...Array.from({ length: 30 }, (_, i) => ({ ts: at(0, 3 + i), folder: 1 })), { ts: at(11, 28), folder: 1 }, { ts: at(2, 2), folder: 2 }]), "most"), /31 thoughts, from 3 January to yesterday\./);
});

test("the year ends at midnight, wherever you are, and leap years have their day", () => {
  const was = process.env.TZ;
  try {
    for (const zone of ["Pacific/Auckland", "America/Los_Angeles", "UTC"]) {
      process.env.TZ = zone;
      const y = yearOf(2028), end = +new Date(2029, 0, 1);
      assert.equal(inside({ ts: [y.from - 1, y.from, end - 1, end] }, y), 2);
      const d = brain([...Array.from({ length: 30 }, (_, i) => ({ ts: +new Date(2028, 1, 29, 0, i) })), { ts: +new Date(2028, 11, 31, 23, 59) }, { ts: end }]), c = chapters(d, FOLDERS, y, end + 5);
      assert.equal(c.ids.length, 31); assert.equal(c.chapters[1].shots[0].say, "Your fullest day was 29 February.");
    }
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});

test("the button is there from 26 December to the end of January", () => {
  assert.deepEqual([at(11, 25), at(11, 26), at(11, 31, 23), at(0, 1, 0), at(0, 31, 23), at(1, 1, 0)].map(season), [null, 2026, 2026, 2025, 2025, null]);
});

test("any stretch of time reads well", () => {
  assert.deepEqual(["2026", "Summer 2026", "since 4 May 2026", "March to May 2026", "last 3 weeks", "14 March 2026", "the week of 4 May 2026", "the first half of 2026"].map(during),
    ["in 2026", "in summer 2026", "since 4 May 2026", "from March to May 2026", "last 3 weeks", "on 14 March 2026", "in the week of 4 May 2026", "in the first half of 2026"]);
});

test("only a few plain words of your own are shown", () => {
  const me = (text: string, more = {}) => plain({ text, speaker: "me", ...more }), good = "The filter sounds warmer when the second oscillator is a little flat.";
  assert.equal(me(`- ${good}\n`), good);
  for (const bad of ["Too short to say much.", "word ".repeat(40), "const a = 1; and then some more words that go on here", "Look at https://example.com for the second part of it", "It is in src/web/main.ts and needs a second look today", "Write to someone@example.com about the rent of the flat", "```\nsome code that is long enough to count as well\n```"]) assert.equal(me(bad), "", bad);
  assert.equal(me(good, { private: true }), ""); assert.equal(me(good, { speaker: "ai" }), ""); assert.equal(plain(null), "");
});

test("the first and last words come before the whole year, and only where there are any", () => {
  const { chapters: list, ends } = chapters(spread(2000), FOLDERS, Y, NOW), a = { id: ends.first[0], text: "a".repeat(50) }, b = { id: ends.last[0], text: "b".repeat(160) };
  assert.deepEqual([a.id, b.id], [chapters(spread(2000), FOLDERS, Y, NOW).ids[0], 2000]);
  assert.equal(withEnds(list, null, b), list);
  assert.equal(withEnds(list, a, a).find((c) => c.key === "ends")!.shots.length, 1);
  const c = withEnds(list, a, b); assert.deepEqual(c.map((x) => x.key), ["all", "day", "most", "ends", "whole"]); assert.ok(c[3].shots[1].secs > 8);
});

test("the camera moves in every chapter, and goes close in most of them", () => {
  const list = Array.from({ length: 60 }, (_, i) => ({ ts: at(1 + (i % 6), 1 + (i % 9)) + i * 7e6, folder: (i % 3) + 1 })), c = chapters(brain(list), FOLDERS, yearOf(2026), +new Date(2026, 11, 28)).chapters;
  for (const x of c) for (const shot of x.shots) { assert.ok(shot.go.length > 0); assert.ok(shot.go.every((s) => s.near >= 1 && s.secs > 0)); assert.ok(shot.go.reduce((n, s) => n + s.secs + (s.stay ?? 0), 0) <= shot.secs + 0.01, x.key); }
  assert.ok(c.filter((x) => x.shots.some((s) => s.go.some((g) => g.near > 2))).length >= 3);
  // The dots may still be flying in from another shape: it stays back until they are there.
  assert.ok(c[0].shots[0].go[0].near < 1.2 && c[0].shots[0].go[0].secs >= 2);
});
