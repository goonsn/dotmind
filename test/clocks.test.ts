import assert from "node:assert/strict";
import { test } from "node:test";
import { findPeriod } from "../shared/period.ts";
import { weekEnd, weekStart } from "../shared/table.ts";
import { chosen, moved } from "../web/src/weeks.ts";

test("days around the change of the clocks begin and end at midnight", () => {
  const was = process.env.TZ;
  try {
    process.env.TZ = "Europe/Berlin";
    const say = (t: number) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };
    const span = (text: string, now: number) => { const { from, to } = findPeriod(text, now)!.period as { from: number; to: number }; return [say(from), say(to + 1)]; };
    const autumn = +new Date(2026, 9, 26, 12), spring = +new Date(2026, 2, 30, 12);
    assert.deepEqual(span("yesterday", autumn), ["10/25 0:00", "10/26 0:00"]);
    assert.deepEqual(span("on 25 october", autumn), ["10/25 0:00", "10/26 0:00"]);
    assert.deepEqual(span("on 2026-10-25", autumn), ["10/25 0:00", "10/26 0:00"]);
    assert.deepEqual(span("last week", autumn), ["10/19 0:00", "10/26 0:00"]);
    assert.deepEqual(span("last week", spring), ["3/23 0:00", "3/30 0:00"]);
    assert.deepEqual(span("the last 3 days", spring), ["3/28 0:00", "3/31 0:00"]);
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});

const spanAt = (text: string, ...now: [number, number, number]) => {
  const p = findPeriod(text, +new Date(now[0], now[1] - 1, now[2], 12))!.period as { from: number; to: number };
  return [p.from, p.to].map((t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; });
};

test("days over the turn of the year belong to the latest turn that has begun", () => {
  const days = "28 december to 3 january";
  for (const now of [[2026, 12, 30], [2027, 1, 2], [2027, 2, 10]] as [number, number, number][]) assert.deepEqual(spanAt(days, ...now), ["2026-12-28", "2027-1-3"], now.join("-"));
  assert.deepEqual(spanAt(days, 2026, 12, 20), ["2025-12-28", "2026-1-3"]);
  assert.deepEqual(spanAt("28 december 2024 to 3 january", 2027, 1, 2), ["2024-12-28", "2025-1-3"]);
  assert.deepEqual(spanAt("28 december to 3 january 2025", 2027, 1, 2), ["2024-12-28", "2025-1-3"]);
  assert.deepEqual(spanAt("3 to 9 january", 2027, 1, 2), ["2026-1-3", "2026-1-9"]);
});

test("the last one of a month is not the month that is running", () => {
  assert.deepEqual(spanAt("last january", 2027, 1, 2), ["2026-1-1", "2026-1-31"]);
  assert.deepEqual(spanAt("last december", 2026, 12, 20), ["2025-12-1", "2025-12-31"]);
  assert.deepEqual(spanAt("last december", 2027, 1, 2), ["2026-12-1", "2026-12-31"]);
  assert.deepEqual(spanAt("in january", 2027, 1, 2), ["2027-1-1", "2027-1-31"]);
  assert.deepEqual(spanAt("last january 2025", 2027, 1, 2), ["2025-1-1", "2025-1-31"]);
});

test("months back from the end of a long month lose no days", () => {
  assert.deepEqual(spanAt("the past month", 2027, 3, 31), ["2027-2-28", "2027-3-31"]);
  assert.deepEqual(spanAt("the last 3 months", 2027, 5, 31), ["2027-2-28", "2027-5-31"]);
  assert.deepEqual(spanAt("the past year", 2028, 2, 29), ["2027-2-28", "2028-2-29"]);
  assert.deepEqual(spanAt("the past month", 2027, 3, 15), ["2027-2-15", "2027-3-15"]);
  assert.deepEqual(spanAt("1 month ago today", 2027, 3, 31), ["2027-2-28", "2027-2-28"]);
});

test("a week on the period strip ends on its Sunday at midnight, also when the clocks change", () => {
  const was = process.env.TZ;
  try {
    process.env.TZ = "Europe/Berlin";
    for (const [monday, next] of [[[2026, 2, 23], [2026, 2, 30]], [[2026, 9, 19], [2026, 9, 26]], [[2026, 5, 1], [2026, 5, 8]], [[2026, 11, 28], [2027, 0, 4]]]) {
      const [a, b] = [monday, next].map(([y, m, d]) => +new Date(y, m, d));
      assert.equal(weekEnd(a), b - 1); assert.equal(weekEnd(b - 1), b - 1);
      const weeks = [weekStart(a - 1), a, b, weekEnd(b) + 1];
      assert.deepEqual(chosen(weeks, { from: a, to: weekEnd(a) }), [1, 1]);
      assert.deepEqual(chosen(weeks, { from: b, to: weekEnd(b) }), [2, 2]);
    }
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});

test("the arrows reach every week of the strip, and a period outside of it chooses none", () => {
  const weeks: number[] = []; for (let t = weekStart(+new Date(2026, 5, 3)); weeks.length < 30; t = weekEnd(t) + 1) weeks.push(t);
  assert.deepEqual(moved(30, [29, 29], -1), [28, 28]); assert.deepEqual(moved(30, [28, 28], 1), [29, 29]); assert.deepEqual(moved(30, [29, 29], 1), [29, 29]);
  assert.deepEqual(moved(30, [0, 2], -1), [0, 2]); assert.deepEqual(moved(30, [0, 29], 1), [0, 29]); assert.deepEqual(moved(30, null, 1), [26, 29]);
  assert.equal(chosen(weeks, { from: weekEnd(weeks[29]) + 1, to: Infinity }), null);
  assert.equal(chosen(weeks, { from: 0, to: weeks[0] - 1 }), null);
  assert.deepEqual(chosen(weeks, { from: 0, to: Infinity }), [0, 29]);
});
