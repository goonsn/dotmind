import assert from "node:assert/strict";
import { test } from "node:test";
import { place, shown, talkOf } from "../shared/trail.ts";
import type { BrainData } from "../shared/types.ts";
(globalThis as any).window ??= {};
(globalThis as any).localStorage ??= { getItem: () => null };
(globalThis as any).document ??= { documentElement: { classList: { add() {} } }, addEventListener() {} };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).getComputedStyle ??= () => ({ overflowX: "visible" });
const { SLACK, goes, pull, wayOf } = await import("../web/src/pull.ts");

/** An element that only knows who listens to it, and a finger on it. */
function sheet(o: Partial<Parameters<typeof pull>[1]> = {}, own = false) {
  const on = new Map<string, (e: any) => void>(), said: [string, number, number?][] = [];
  const el: any = { scrollWidth: 0, clientWidth: 0, closest: () => (own ? el : null), addEventListener: (n: string, f: any) => on.set(n, f), removeEventListener: (n: string) => on.delete(n) };
  const off = pull(el, { axis: "y", move: (by) => said.push(["move", by]), end: (by, speed) => said.push(["end", by, speed]), ...o });
  let t = 0, prevented = 0;
  const send = (name: string, points: [number, number][], ms = 10, cancelable = true) => { t += ms; on.get(name)?.({ touches: points.map(([clientX, clientY]) => ({ clientX, clientY })), target: el, timeStamp: t, cancelable, preventDefault: () => prevented++ }); };
  return { said, off, on, send, kept: () => prevented };
}
const last = <T>(l: T[]) => l[l.length - 1];

test("a finger has to mean it, and says which way", () => {
  assert.equal(wayOf("y", 0, SLACK - 1), 0);
  assert.deepEqual([wayOf("y", 2, 20), wayOf("y", 2, -20), wayOf("y", 20, 4)], [1, -1, "other"]);
  assert.deepEqual([wayOf("x", 20, 4), wayOf("x", -20, 4), wayOf("x", 12, 10)], [1, -1, "other"]);
});

test("a third of the way or a throw closes it, and thrown back it stays", () => {
  assert.equal(goes(100, 0, 600), false);
  assert.equal(goes(201, 0, 600), true);
  assert.equal(goes(60, 0.9, 600), true);
  assert.equal(goes(10, 2, 600), false);
  assert.equal(goes(60, -0.9, 600), false);
  assert.equal(goes(400, -0.9, 600), false);
  assert.equal(goes(-201, -0.1, 600), true);
});

test("it goes along from where it was taken, half way and back too", () => {
  const s = sheet();
  s.send("touchstart", [[100, 100]]); s.send("touchmove", [[100, 104]]);
  assert.deepEqual(s.said, []);
  for (const y of [110, 200, 300, 150]) s.send("touchmove", [[100, y]]);
  assert.deepEqual(s.said, [["move", 0], ["move", 90], ["move", 190], ["move", 40]]);
  s.send("touchend", [], 200);
  assert.deepEqual(last(s.said), ["end", 40, 0]);
});

test("a throw is told by how fast it was at the end", () => {
  const s = sheet();
  s.send("touchstart", [[0, 0]]);
  for (const y of [10, 30, 50, 70]) s.send("touchmove", [[0, y]], 10);
  s.send("touchend", [], 5);
  assert.deepEqual(last(s.said), ["end", 60, 2]);
  assert.ok(s.kept() >= 5);
});

test("sideways, a page that scrolls, a slider and a second finger leave it alone", () => {
  const side = sheet();
  side.send("touchstart", [[0, 0]]); side.send("touchmove", [[30, 4]]); side.send("touchmove", [[30, 200]]); side.send("touchend", []);
  assert.deepEqual(side.said, []);
  const far = sheet({ may: () => false });
  far.send("touchstart", [[0, 0]]); far.send("touchmove", [[0, 40]]); far.send("touchend", []);
  assert.deepEqual([far.said, far.kept()], [[], 0]);
  const moving = sheet();
  moving.send("touchstart", [[0, 0]]); moving.send("touchmove", [[0, 40]], 10, false); moving.send("touchend", []);
  assert.deepEqual(moving.said, []);
  const slider = sheet({}, true);
  slider.send("touchstart", [[0, 0]]); slider.send("touchmove", [[0, 40]]);
  assert.deepEqual(slider.said, []);
  const free = sheet({ free: () => true }, true);
  free.send("touchstart", [[0, 0]]); free.send("touchmove", [[0, 40]]);
  assert.equal(free.said.length, 1);
  const two = sheet();
  two.send("touchstart", [[0, 0]]); two.send("touchmove", [[0, 40]]); two.send("touchmove", [[0, 90]]); two.send("touchstart", [[0, 90], [50, 50]]);
  assert.deepEqual(last(two.said), ["end", 0, 0]);
  two.send("touchmove", [[0, 200], [50, 50]]); two.send("touchend", []);
  assert.equal(two.said.length, 3);
});

test("nothing listens any more once it is gone", () => {
  const s = sheet(); assert.equal(s.on.size, 4);
  s.off(); assert.equal(s.on.size, 0);
});

const data = (rows: [id: number, ts: number, folder: number, thread: number][]): BrainData => ({ ids: rows.map((r) => r[0]), ts: rows.map((r) => r[1]), folder: rows.map((r) => r[2]), thread: rows.map((r) => r[3]), speaker: rows.map(() => 0), source: rows.map(() => 0), tags: rows.map(() => 0), size: rows.map(() => 1), sources: ["x"], tagNames: [] });
const d = data([[1, 100, 1, 7], [2, 300, 2, 0], [3, 200, 1, 7], [4, 300, 1, 7], [5, 50, 2, 8]]);

test("the next one is the next one shown, newest first, and a conversation goes as it was said", () => {
  assert.deepEqual(shown(d, {}), [4, 2, 3, 1, 5]);
  assert.deepEqual(shown(d, { folders: [1] }), [4, 3, 1]);
  assert.deepEqual(shown(d, { ids: [5, 2] }), [2, 5]);
  assert.deepEqual(shown(d, {}, 200), [3, 1, 5]);
  // On the timeline a conversation reads down, and one that goes on another day is there twice.
  const h = 3_600_000, t = new Date(2026, 4, 5).getTime(), days = data([[1, t + h, 1, 7], [2, t + 2 * h, 1, 7], [3, t + 3 * h, 1, 0], [4, t + 25 * h, 1, 7], [5, t + 26 * h, 1, 7], [6, t + 4 * h, 1, 8]]);
  assert.deepEqual(shown(days, {}, 0, true), [4, 5, 6, 3, 1, 2]);
  assert.deepEqual([talkOf(d, 3), talkOf(d, 2), talkOf(d, 99)], [[1, 3, 4], [], []]);
});

test("one that is erased or filed elsewhere while it is open keeps its place", () => {
  const was = place([4, 2, 3, 1, 5], 3)!;
  assert.deepEqual(was.at, 2);
  assert.deepEqual(place([4, 2, 1, 5], 3, was), { ids: [4, 2, 3, 1, 5], at: 2 });
  assert.deepEqual(place([2, 5], 3, was), { ids: [2, 3, 5], at: 1 });
  assert.equal(place([2, 5], 9, was), null);
  assert.equal(place([], 3, was), null);
  const all = Array.from({ length: 50_000 }, (_, i) => [i + 1, (i * 7919) % 50_000, i % 9, i % 400] as [number, number, number, number]), t = performance.now();
  assert.equal(shown(data(all), {}).length, 50_000);
  assert.ok(performance.now() - t < 4000);
});
