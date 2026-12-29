import assert from "node:assert/strict";
import { test } from "node:test";
import { paletteOf } from "../shared/palette.ts";
import type { Word } from "../web/src/brain/scene.ts";
import { type SizeName, SIZES, fits, margins, paint, pictureName, reread, summary } from "../web/src/painter.ts";

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();

test("the line says how much there is and from when to when", () => {
  assert.equal(summary([]), "");
  assert.equal(summary([day(2026, 3, 1)]), "1 thought");
  assert.equal(summary([day(2026, 3, 1), day(2026, 3, 1) + 1000]), "2 thoughts");
  assert.equal(summary([day(2026, 12, 29), ...Array(3711).fill(day(2024, 3, 12))]), "3,712 thoughts. 12 March 2024 to 29 December 2026.");
  assert.equal(pictureName(day(2026, 12, 29)), "My brain, 29 December 2026.png");
});

test("each size comes out in its own pixels", () => {
  const of = (k: SizeName) => { const { W, H } = fits(SIZES[k]); return [W, H]; };
  assert.deepEqual(of("Poster"), [3508, 4961]); assert.deepEqual(of("Computer"), [3840, 2160]);
  const small = fits(SIZES.Poster, Infinity, 8.7e6); assert.deepEqual([small.W, small.H], [2480, 3508]);
  assert.deepEqual(of("Phone"), [1440, 3120]); assert.deepEqual(of("Square"), [2160, 2160]);
});

test("a small graphics card gets the same shape, smaller", () => {
  for (const [side, all] of [[4096, Infinity], [2048, Infinity], [Infinity, 8.7e6], [1024, 1e6]]) for (const s of Object.values(SIZES)) {
    const f = fits(s, side, all);
    assert.ok(f.W <= side && f.H <= side && f.W * f.H <= all, `${f.W} by ${f.H}`);
    assert.ok(Math.abs(f.W / f.H - s.w / s.h) < 0.004);
  }
});

test("the shape gets 86% of the shorter side", () => {
  for (const s of Object.values(SIZES)) { const m = margins(s, false); assert.ok(Math.abs(Math.min(s.w - m.l - m.r, s.h - m.t - m.b) / Math.min(s.w, s.h) - 0.86) < 1e-9); assert.ok(margins(s, true).b > m.b); }
});

test("greys turn with the page and colours stay", () => {
  const to = reread({ bg: "#000000", ink: "#ffffff" }, { bg: "#ffffff", ink: "#000000" });
  assert.equal(to("rgb(255, 255, 255)"), "rgb(0, 0, 0)"); assert.equal(to("#000000"), "rgb(255, 255, 255)");
  assert.equal(to("rgb(170, 170, 170)"), "rgb(85, 85, 85)"); assert.equal(to("rgb(255, 40, 90)"), "rgb(255, 40, 90)");
  const same = reread({ bg: "#000000", ink: "#ffffff" }, { bg: "#000000", ink: "#ffffff" }); assert.equal(same("rgb(170, 170, 170)"), "rgb(170, 170, 170)");
});

test("the colours of a picture on another page leave the window's alone", () => {
  const dark = paletteOf("dotmind", {}, "#000000"), before = [0, 1, 2, 3, -1].map(dark), light = paletteOf("dotmind", {}, "#ffffff");
  light(0); assert.deepEqual([0, 1, 2, 3, -1].map(dark), before);
});

const word = (w: Partial<Word>) => ({ text: "a", x: 10, y: 20, w: 40, h: 16, ax: 0, turn: 0, kind: "", color: "#ffffff", seen: 1, ...w }) as Word;
test("words are painted at their size, a box with its frame, a turned one turned", () => {
  const said: string[] = [], c = new Proxy({}, { get: (_, k) => (...a: unknown[]) => { said.push(`${String(k)} ${a.map((x) => (typeof x === "number" ? +x.toFixed(2) : x)).join(" ")}`); }, set: (_, k, v) => { said.push(`${String(k)}=${v}`); return true; } }) as unknown as CanvasRenderingContext2D;
  paint(c, 2, [word({ text: "one" }), word({ text: "two", kind: "box", to: [100, 100] }), word({ text: "three", turn: 90, ax: 0.5 }), word({ text: "four", kind: "part", dot: "#ff0000" })], { ink: "#fff", bg: "#000", font: "Inter" });
  for (const x of ["setTransform 2 0 0 2 0 0", "fillText one 0 1", "strokeRect 0.5 -7.5 39 15", "fillText two 6 1", "lineTo 100 100", "rotate 1.57", "fillText three 0 1", "arc 4 0 3.5 0 7", "fillText four 13 1", "font=600 13px Inter"]) assert.ok(said.includes(x), x);
});
