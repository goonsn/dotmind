import type { Word } from "./brain/scene.ts";
import { place, tr } from "../../shared/lang.ts";

/** What a picture is drawn with. `as` gives a colour of the window as it is in a picture on another page. */
export interface Theme { ink: string; bg: string; font: string; as?: (color: string) => string }

/** Draws the words that belong to a picture, over what is there already. `S` is how many of its pixels one of the window's takes. */
export function paint(c: CanvasRenderingContext2D, S: number, words: Word[], { ink, bg, font, as }: Theme) {
  c.setTransform(S, 0, 0, S, 0, 0); c.textBaseline = "middle"; c.textAlign = "left";
  for (const w of words) if (w.to) { c.globalAlpha = 0.45 * w.seen; c.strokeStyle = ink; c.lineWidth = 1; c.beginPath(); c.moveTo(w.x + w.w / 2, w.y + w.h / 2); c.lineTo(...w.to); c.stroke(); }
  for (const w of words) {
    const kind = w.kind.split(" ")[0], big = kind === "big", color = as && !w.own ? as(w.color) : w.color;
    c.save(); c.globalAlpha = w.seen; c.font = `${big || !kind || w.dot ? 600 : 500} ${big ? 34 : kind && !w.dot ? 12 : 13}px ${font}`;
    c.translate(w.x, w.y); if (w.turn) { c.rotate((w.turn * Math.PI) / 180); c.translate(-w.ax * w.w, 0); } else c.translate(0, w.h / 2);
    // Only the part of a name that nothing stands in front of.
    if (kind === "box") { c.fillStyle = bg; c.fillRect(0, -w.h / 2, w.w, w.h); c.strokeStyle = color; c.lineWidth = 1; c.strokeRect(0.5, -w.h / 2 + 0.5, w.w - 1, w.h - 1); }
    else { c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = bg; c.strokeText(w.text, w.dot ? 13 : 0, 1); }
    if (w.dot) { c.fillStyle = w.dot; c.beginPath(); c.arc(4, 0, 3.5, 0, 7); c.fill(); }
    c.fillStyle = color; c.fillText(w.text, w.dot ? 13 : kind === "box" ? 6 : 0, 1); c.restore();
  }
  c.globalAlpha = 1; c.textBaseline = "alphabetic";
}

type Page = { bg: string; ink: string };
const nums = (c: string): number[] => (c[0] === "#" ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((x) => +x * (c.startsWith("color(") ? 255 : 1)));
/** Greys of the window as they are on another page: as far from it as they were. A colour stays what it is. */
export function reread(from: Page, to: Page) {
  const [a, b, c, d] = [from.bg, from.ink, to.bg, to.ink].map(nums);
  return (color: string) => {
    const v = nums(color); if (v.length < 3 || Math.max(...v) - Math.min(...v) > 24) return color;
    const mid = (l: number[]) => (l[0] + l[1] + l[2]) / 3, k = Math.max(0, Math.min(1, (mid(v) - mid(a)) / (mid(b) - mid(a) || 1)));
    return `rgb(${c.map((x, i) => Math.round(x + (d[i] - x) * k)).join(", ")})`;
  };
}

/** The sizes a picture can have: how large it is laid out, and how many pixels each of those gets. */
export const SIZES = {
  Poster: { w: 827, h: 1169.5, dpr: 4.2423 },
  Computer: { w: 1280, h: 720, dpr: 3 },
  Phone: { w: 480, h: 1040, dpr: 3 },
  Square: { w: 720, h: 720, dpr: 3 },
} as const;
export type SizeName = keyof typeof SIZES;
export interface Size { w: number; h: number; dpr: number }

/** The largest of the same shape that a graphics card can draw, with no side over `side` and no more than `all` pixels. */
export function fits(s: Size, side = Infinity, all = Infinity): Size & { W: number; H: number } {
  const dpr = Math.min(s.dpr, side / s.w, side / s.h, Math.sqrt(all / (s.w * s.h)));
  const [W, H] = [s.w * dpr, s.h * dpr].map(Math.round), over = W > side || H > side || W * H > all;
  return { w: s.w, h: s.h, dpr, W: over ? Math.floor(s.w * dpr) : W, H: over ? Math.floor(s.h * dpr) : H };
}
/** The room the shape gets: it fills 86% of the shorter side, and the line at the bottom has its own. */
export function margins({ w, h }: { w: number; h: number }, line: boolean) {
  const m = Math.min(w, h) * 0.07;
  return { l: m, r: m, t: m + (line ? 12 : 0), b: m + (line ? 30 : 0) };
}

const long = (t: number) => new Date(t).toLocaleDateString(place("en-GB"), { day: "numeric", month: "long", year: "numeric" });
/** How much there is and from when to when. One day says no more than how much. */
export function summary(ts: number[]) {
  if (!ts.length) return "";
  let lo = Infinity, hi = -Infinity;
  for (const t of ts) { if (t < lo) lo = t; if (t > hi) hi = t; }
  const n = `${ts.length.toLocaleString(place("en"))} ${ts.length === 1 ? tr("thought") : tr("thoughts")}`, a = long(lo), b = long(hi);
  return a === b ? n : tr("{0}. {1} to {2}.", n, a, b);
}
export const pictureName = (now = Date.now()) => `My brain, ${long(now)}.png`;
