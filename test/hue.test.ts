import test from "node:test";
import assert from "node:assert/strict";
import { turned } from "../web/src/brain/hue.ts";

const green = [0.2, 0.7, 0.4], grey = [0.5, 0.5, 0.5];
const wide = (c: readonly number[]) => Math.max(...c) - Math.min(...c);

test("a colour that isn't turned stays exactly as it was", () => assert.deepEqual(turned(green, 1.2, 0.4, 0), green));
test("grey stays grey", () => assert.deepEqual(turned(grey, 2, 1, 1), grey));
test("a turned colour is another colour, still on the screen and about as strong", () => {
  const c = turned(green, 1.5, 0, 1);
  assert.ok(c.some((v, i) => Math.abs(v - green[i]) > 0.1));
  assert.ok(c.every((v) => v >= 0 && v <= 1));
  assert.ok(wide(c) > 0.2 && wide(c) < 0.95);
});
