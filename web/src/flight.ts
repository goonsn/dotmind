import { sounds } from "./sounds.ts";

/** The dots in the air between the brain and a table. They are the same dots, so each one is only ever in one place. */
export interface Spot { x: number; y: number; r: number; c: string }
export type Spots = Map<number, Spot>;

/** The brain signs in here, so a table can ask where its dots are. */
export const brain: { spots: () => Spots; away: (on: boolean) => void; back: (secs: number) => void; tone: (color: string) => string } = { spots: () => new Map(), away: () => {}, back: () => {}, tone: (c) => c };
/** The same for one new entry that comes from where it was typed: what is new waits outside until it is let in, and where its place is by now. */
export const door: { expect: () => void; letIn: (id?: number) => void; spot: (id: number) => Spot | undefined; pulse: (id: number) => void; tie: (id: number | null, others?: number[]) => void; places: (ids: number[]) => { at: (number[] | undefined)[]; dots: Float32Array; front: number } | null } = { expect: () => {}, letIn: () => {}, spot: () => undefined, pulse: () => {}, tie: () => {}, places: () => null };
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let sky: HTMLCanvasElement | null = null, raf = 0, at: Spots = new Map(), stamps = new Map<number, number>();
export const setSky = (el: HTMLCanvasElement | null) => { sky = el; };
/** Where every dot is right now, in the air or landed. */
export const placed = () => at;
export const settle = (spots: Spots) => { at = spots; };
export function clear() { cancelAnimationFrame(raf); raf = 0; sky?.getContext("2d")!.clearRect(0, 0, sky.width, sky.height); }

const read = new Map<string, number[]>();
/** A colour as three numbers. */
export function parts(c: string): number[] {
  let v = read.get(c);
  if (!v) { if (read.size > 4000) read.clear(); read.set(c, v = c[0] === "#" ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.match(/[\d.]+/g)!.slice(0, 3).map(Number)); }
  return v;
}
/** A dot of the colour that lies `e` of the way between two. Steps too small to see share one. */
const SIDE = 24, CELL = 48; let sheet: HTMLCanvasElement | null = null;
/** All stamps are on one sheet, so thousands of dots are drawn in one go. Gives the place on it. */
function stamp(a: number[], b: number[], e: number) {
  const [r, g0, b0] = [0, 1, 2].map((k) => Math.min(255, Math.round((a[k] + (b[k] - a[k]) * e) / 16) * 16)), key = (r << 16) | (g0 << 8) | b0;
  let s = stamps.get(key);
  if (s === undefined) {
    if (!sheet) { sheet = document.createElement("canvas"); sheet.width = sheet.height = SIDE * CELL; }
    if (stamps.size >= SIDE * SIDE) { stamps.clear(); sheet.getContext("2d")!.clearRect(0, 0, SIDE * CELL, SIDE * CELL); }
    s = stamps.size;
    const g = sheet.getContext("2d")!;
    g.fillStyle = `rgb(${r},${g0},${b0})`; g.beginPath(); g.arc((s % SIDE) * CELL + 24, Math.floor(s / SIDE) * CELL + 24, 22, 0, 7); g.fill();
    stamps.set(key, s);
  }
  return s;
}
const put = (g: CanvasRenderingContext2D, s: number, x: number, y: number, d: number) => g.drawImage(sheet!, (s % SIDE) * CELL, Math.floor(s / SIDE) * CELL, CELL, CELL, x - d / 2, y - d / 2, d, d);
const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (2 - 2 * u) ** 3 / 2);
const chance = (id: number) => { const v = Math.sin(id * 12.9898) * 43758.5453; return v - Math.floor(v); };

/** Sends the dots from one place to another. `to` is asked again every frame, so they can land on something that moves. */
export function fly(o: { from: Spots; to: () => Spots; ms: number; spread: number; wait?: (id: number) => number; fade?: number; home?: boolean; heard?: boolean; land: () => void }) {
  if (!sky) { o.land(); return; }
  cancelAnimationFrame(raf);
  if (o.heard && o.from.size) sounds.play("dots", { secs: (o.ms + o.spread) / 1000 });
  const el = sky, g = el.getContext("2d")!, began = performance.now(), start = new Map(o.from);
  let landed = 0;
  const frame = (now: number) => {
    const dpr = devicePixelRatio || 1, W = Math.round(el.clientWidth * dpr), H = Math.round(el.clientHeight * dpr);
    if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalAlpha = landed && o.fade ? Math.max(0, 1 - (now - landed) / o.fade) : 1;
    const to = o.to(), next: Spots = new Map();
    let up = false;
    for (const [id, a] of start) {
      const b = to.get(id), luck = chance(id);
      if (!b) { next.set(id, a); if (!to.size) up = true; continue; }
      const u = Math.max(0, Math.min(1, (now - began - (o.wait?.(id) ?? luck) * o.spread) / o.ms)), e = ease(u);
      if (u < 1) up = true;
      // Each takes its own slightly bent way, and turns from the one colour and size into the other on it.
      const dx = b.x - a.x, dy = b.y - a.y, bend = Math.sin(Math.PI * e) * (luck - 0.5) * 0.34, r = a.r + (b.r - a.r) * e;
      // In the brain the connections carry the colour, so a dot keeps its own until they are there.
      const k = o.home ? e ** 4 : 1 - (1 - e) ** 3;
      const s = { x: a.x + dx * e - dy * bend, y: a.y + dy * e + dx * bend, r, c: k < 0.5 ? a.c : b.c };
      next.set(id, s); if (r <= 0) continue;
      const d = (r * 48) / 22;
      put(g, stamp(parts(a.c), parts(b.c), k), s.x, s.y, d);
    }
    // The ones that were not there before come up where they belong.
    for (const [id, b] of to) if (!start.has(id)) { const u = ease(Math.max(0, Math.min(1, (now - began - o.ms * 0.5) / (o.ms * 0.5)))), d = (b.r * u * 48) / 22; next.set(id, b); if (u) put(g, stamp(parts(b.c), parts(b.c), 1), b.x, b.y, d); }
    at = next;
    if (up && now - began < 8000) { raf = requestAnimationFrame(frame); return; }
    // What they land on is drawn a moment before the air is cleared.
    if (!landed) { landed = now; o.land(); }
    if (now - landed < Math.max(40, o.fade ?? 0)) raf = requestAnimationFrame(frame); else clear();
  };
  raf = requestAnimationFrame(frame);
}
