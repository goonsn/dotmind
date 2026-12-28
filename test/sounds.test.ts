import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cleanLook } from "../shared/look.ts";
import { FUSE } from "../web/src/brain/burst.ts";
import { JOURNEYS, lasts } from "../web/src/brain/tissue.ts";
import { pace, SOUNDS } from "../web/src/sounds.ts";

test("every sound lies in the file, and none runs into the next", () => {
  const f = readFileSync(new URL("../web/public/sounds.ogg", import.meta.url)), last = f.lastIndexOf("OggS"), secs = Number(f.readBigInt64LE(last + 6)) / 48000;
  const all = Object.values(SOUNDS); assert.equal(f.toString("latin1", 0, 4), "OggS");
  all.forEach((s, i) => { assert.ok(s.at + s.long <= (all[i + 1]?.at ?? secs + 0.02)); if ("round" in s) assert.ok(s.round[0] > 0 && s.round[1] > s.round[0] && s.round[1] < s.long); });
  assert.ok(secs - all.at(-1)!.at - all.at(-1)!.long < 0.2);
});
test("the sound of a way down ends with it, and keeps to a pitch that fits", () => {
  for (const j of Object.values(JOURNEYS)) {
    const secs = j!.stops.length ? lasts(j!.deep) : j!.secs, p = pace(SOUNDS.down, secs);
    assert.ok(p >= 0.6 && p <= 1.8); assert.ok(Math.abs(SOUNDS.down.lasts / p - secs) < 0.35, `${secs}`);
  }
  assert.equal(pace(SOUNDS.apart, 9), 1); assert.equal(pace(SOUNDS.dots), 1); assert.equal(FUSE, 0.2);
});
test("an older look hears the sounds, and turning them off is kept", () => {
  const l = cleanLook({ body: "brain", mixed: true }); assert.equal(l.sounds, true); assert.equal(l.soundLoud, 0.6);
  assert.equal(cleanLook({ sounds: false }).sounds, false); assert.equal(cleanLook({ soundLoud: 9 }).soundLoud, 1); assert.equal(cleanLook({ sounds: "off" }).sounds, true);
});
test("the sounds of going in, across and out end with the move", () => {
  for (const [name, secs] of [["into", 1.55], ["across", 0.85], ["out", 1.3]] as const) { const p = pace(SOUNDS[name], secs); assert.ok(p >= 0.6 && p <= 1.8); assert.ok(Math.abs(SOUNDS[name].lasts / p - secs) < 0.2, name); }
});
