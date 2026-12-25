import assert from "node:assert/strict";
import { test } from "node:test";
import { moment, share } from "../web/src/past-time.ts";
import { tracts } from "../web/src/brain/tracts.ts";

test("time runs from the first entry to the last, and busy weeks get more of it", () => {
  const DAY = 86400000, days = [0, 1, 2, 3, 200, 201, ...Array.from({ length: 94 }, (_, i) => 300 + i / 94)].map((d) => d * DAY);
  assert.equal(moment(days, 1), days.at(-1));
  assert.ok(moment(days, 0) <= days[0]);
  let was = -Infinity;
  for (let x = 0; x <= 1; x += 0.01) { const t = moment(days, x); assert.ok(t >= was); was = t; }
  // The last day holds nearly everything, so it takes about half the film.
  assert.ok(1 - share(days, 299 * DAY) > 0.5);
  assert.ok(Math.abs(share(days, moment(days, 0.3)) - 0.3) < 0.02);
  assert.equal(share([5], 5), 1);
});

test("a connection keeps both ends on its dots, however it bends", () => {
  const at = Float32Array.from({ length: 300 }, (_, i) => Math.sin(i * 12.9898) * 0.9), pairs = Array.from({ length: 400 }, (_, i) => (i * 37) % 100);
  const job = tracts(at, pairs); let r = job.next(); while (!r.done) r = job.next();
  const { line, pieces } = r.value!;
  assert.ok(line.every(Number.isFinite));
  for (let i = 0; i < 200; i++) for (let c = 0; c < 3; c++) {
    assert.equal(line[i * pieces * 6 + c], at[pairs[i * 2] * 3 + c]);
    assert.equal(line[((i + 1) * pieces - 1) * 6 + 3 + c], at[pairs[i * 2 + 1] * 3 + c]);
  }
});
