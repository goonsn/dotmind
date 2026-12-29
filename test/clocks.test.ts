import assert from "node:assert/strict";
import { test } from "node:test";
import { findPeriod } from "../shared/period.ts";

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
