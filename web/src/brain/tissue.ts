import type { V } from "./bodies.ts";
import type { BodyName } from "../../../shared/look.ts";

/** One stop on the way down: `apart` is how far its copies stay from each other, in units of their own size. */
export interface Stop { of: BodyName; apart: number }
/** How far it is from an organ to what it is made of. `deep` is about how many times smaller that is, `real` how wide the window is there in metres. */
export interface Journey {
  deep: number; secs: number; real: number; stops: Stop[]; at?: [number, number];
  /** Where it really lies, in the model of what holds it, and which point of its own belongs there. It grows out of that place from the first moment. */
  place?: V; core?: V;
  /** How what holds it turns on the way, so the place faces you. */
  face?: [number, number];
  /** What you leave grows this much faster, so it is out of the way, and how wide the window is there. */
  rush?: number; wide?: number;
  /** The middles of the cells in the network. The one at `place` turns into the nerve cell, speck by speck. */
  spots?: V[]; at0?: number;
}

const down = (of: BodyName, real: number, apart: number): Journey => ({ deep: 180, secs: 4.4, real, stops: [{ of, apart }] });
/** Not the true sizes, which nobody could sit through. Every speck of an organ turns out to be a cell, so how far it is depends on how close its specks are. */
export const JOURNEYS: Partial<Record<BodyName, Journey>> = {
  neuron: down("neuron", 1.2e-4, 2.1), net: down("net", 3e-4, 2.2), blood: down("blood", 3e-5, 2.2), cell: down("cell", 2e-5, 2.25),
  // These two are so small that you pass through a cell on the way.
  dna: { deep: 15000, secs: 7, real: 9e-9, stops: [{ of: "cell", apart: 2.25 }, { of: "dna", apart: 2.1 }] },
  virus: { deep: 15000, secs: 7, real: 1.2e-7, stops: [{ of: "cell", apart: 2.25 }, { of: "virus", apart: 2.6 }], at: [0.45, -0.1] },
  // What you can see with the naked eye is only a step away.
  eye: { deep: 7.3, secs: 2.9, real: 0.026, stops: [], place: [-0.283, -0.06, 0.63], core: [0, 0, 0.626], face: [0.04, 0.2] }, ear: { deep: 10, secs: 3.2, real: 0.022, stops: [], place: [0.37, -0.26, -0.04], face: [0.06, -1.25] }, airways: { deep: 1.5, secs: 2, real: 0.24, stops: [] },
};
/** From one small thing straight into another. A cell of the network is as large as the nerve cell that opens there. */
export const HOPS: Record<string, Journey> = { "net>neuron": { deep: 1.59, secs: 2.7, real: 1.2e-4, wide: 3e-4, stops: [], place: [0.234, -0.074, 0.306], core: [-0.466, 0.172, -0.062], rush: 2, at0: 4, spots: [[-0.768, 0.459, 0.13], [-0.082, 0.696, -0.294], [0.741, 0.507, 0.189], [-0.467, -0.371, -0.198], [0.237, -0.075, 0.316], [0.943, -0.429, -0.122], [0.175, -0.747, -0.052]] } };
/** How long a way down takes. It always goes about as fast, only the longest ones hurry a little. */
export const lasts = (deep: number) => Math.min(7, 0.4 + Math.log(deep) / 1.28);
/** How wide the window is in metres while an organ fills it. */
export const WIDTH: Record<string, number> = { brain: 0.17, skull: 0.22, heart: 0.12, lungs: 0.28, liver: 0.21, thyroid: 0.055, gallbladder: 0.1, spine: 0.5, stomach: 0.25, gut: 0.32, kidneys: 0.12 };

/** The specks of what you leave that open up into what comes: where they are as you look at it, from the spot you go down to outwards, and how bright and of what colour they were. */
export interface Seeds { n: number; at: Float32Array; far: Float32Array; how: Float32Array; tint: Uint8Array; glow: Float32Array; /** How far they are apart at least. */ gap: number }
const noise = (s: number) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
/**
 * Picks the specks that can be seen from the front, each at least a gap from the next, so that what grows out of them never overlaps.
 * `to` turns a point the way it is looked at, and `aim` is the spot, turned like that.
 */
export function seeds(d: { n: number; pos: ArrayLike<number>; face?: ArrayLike<number> | null; own?: ArrayLike<number> | null }, to: (p: V) => V, turn: (p: V) => V, aim: V, o: { finest: number; most: number; only?: (i: number) => boolean }): Seeds {
  const rnd = noise(7001), at: number[] = [], who: number[] = [], glow: number[] = [];
  for (let i = 0; i < d.n; i++) {
    if (o.only && !o.only(i)) continue; const q = i * 3; let lit = 0.7;
    if (d.face) { const f = turn([d.face[q], d.face[q + 1], d.face[q + 2]]), l = Math.hypot(...f); if (l > 0.3) { if (f[2] / l < 0.1) continue; lit = Math.min(1, 0.42 + (0.9 * Math.max(0, -0.62 * f[0] + 0.62 * f[1] + 0.48 * f[2])) / l); } }
    const p = to([d.pos[q], d.pos[q + 1], d.pos[q + 2]]); at.push(p[0] - aim[0], p[1] - aim[1], p[2] - aim[2]); who.push(i); glow.push(lit);
  }
  const all = who.length, off = Float32Array.from(who, (_, i) => Math.hypot(at[i * 3], at[i * 3 + 1])), near = Float32Array.from(off).sort(), some = Math.min(all - 1, Math.max(12, Math.min(500, all >> 4)));
  // How close they are is measured round the spot, where you come closest.
  const gap = Math.max(o.finest, all > 12 ? 1.15 * near[some] * Math.sqrt(Math.PI / some) : 0.05), side = gap / Math.SQRT2, cells = new Map<number, number>(), key = (x: number, y: number) => (Math.floor(x / side) + 5000) * 10007 + Math.floor(y / side) + 5000;
  let first = 0; for (let i = 1; i < all; i++) if (off[i] < off[first]) first = i;
  const order = Uint32Array.from({ length: all }, (_, i) => i); for (let i = all - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), v = order[i]; order[i] = order[j]; order[j] = v; }
  const kept: number[] = [], put = (i: number) => {
    const x = at[i * 3], y = at[i * 3 + 1];
    for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) { const j = cells.get(key(x + u * side, y + v * side)); if (j !== undefined && Math.hypot(at[j * 3] - x, at[j * 3 + 1] - y) < gap) return; }
    cells.set(key(x, y), i); kept.push(i);
  };
  if (all) { at[first * 3] = at[first * 3 + 1] = at[first * 3 + 2] = 0; off[first] = 0; put(first); for (const i of order) put(i); }
  kept.sort((a, b) => off[a] - off[b]); kept.length = Math.min(kept.length, o.most); const n = kept.length;
  const out: Seeds = { n, at: new Float32Array(n * 3), far: new Float32Array(n), how: new Float32Array(n * 3), tint: new Uint8Array(n * 3).fill(200), glow: new Float32Array(n), gap };
  kept.forEach((i, k) => { for (let c = 0; c < 3; c++) { out.at[k * 3 + c] = at[i * 3 + c]; if (d.own) out.tint[k * 3 + c] = d.own[who[i] * 3 + c]; } out.far[k] = off[i]; out.glow[k] = glow[i]; if (k) { out.how[k * 3] = rnd() * 2 * Math.PI; out.how[k * 3 + 1] = (rnd() - 0.5) * 1.5; out.how[k * 3 + 2] = rnd(); } });
  return out;
}
/** How many of them are this close to the spot. */
export const around = (s: Seeds, r: number) => { let a = 0, b = s.n; while (a < b) { const m = (a + b) >> 1; if (s.far[m] <= r) a = m + 1; else b = m; } return a; };

/** One shape to draw over and over. */
export interface Tissue { specks: number; pos: Float32Array; face: Float32Array; hue: Uint8Array }
/** The specks of a shape in no order, so any number of the first ones shows all of it. */
export function field(d: { n: number; pos: ArrayLike<number>; face: ArrayLike<number> }, paint: ArrayLike<number> | null, most: number, colors: ArrayLike<number>): Tissue {
  const rnd = noise(20480), specks = Math.min(d.n, most), pos = new Float32Array(specks * 3), face = new Float32Array(specks * 3), hue = new Uint8Array(specks * 3), many = Math.floor(colors.length / 3);
  const pick = Uint32Array.from({ length: d.n }, (_, i) => i);
  for (let i = 0; i < specks; i++) {
    const j = i + Math.floor(rnd() * (d.n - i)), q = pick[j] * 3; pick[j] = pick[i];
    const c = paint ? q : many ? Math.floor(rnd() * many) * 3 : -1;
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = d.pos[q + k]; face[i * 3 + k] = d.face[q + k]; hue[i * 3 + k] = c < 0 ? 200 : (paint ?? colors)[c + k]; }
  }
  return { specks, pos, face, hue };
}
/** How many specks a copy gets when it is drawn this large. The window then always holds about as many. */
export const room = (zoom: number, full: number) => full * (zoom / 0.5) ** 2;

/** From 0 to 1 while something grows from `a` to `b` times its size, gently at both ends. */
export const between = (x: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, Math.log(x / a) / Math.log(b / a))); return t * t * (3 - 2 * t); };

/** The point of an organ that you go down to: on the skin, facing you, close to the middle of the window. */
export function spot(pos: ArrayLike<number>, n: number, to: (p: V) => V, at: [number, number] = [0, 0], only?: (i: number) => boolean, front = 1): V {
  let best: V = [0, 0, 0], low = Infinity;
  for (let i = 0; i < n; i += 5) { if (only && !only(i)) continue; const p = to([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), c = Math.hypot(p[0] - at[0], p[1] - at[1]) * 2.2 - p[2] * front; if (c < low) { low = c; best = p; } }
  return best;
}

const UNITS: [number, string][] = [[1, "m"], [1e-2, "cm"], [1e-3, "mm"], [1e-6, "µm"], [1e-9, "nm"]];
/** A round length that is at most `most` metres, and how it is written. */
export function measure(most: number): { long: number; text: string } {
  const e = 10 ** Math.floor(Math.log10(most) + 1e-9), long = (most / e >= 5 ? 5 : most / e >= 2 ? 2 : 1) * e, [unit, name] = UNITS.find(([x]) => long >= x * 0.999) ?? UNITS[UNITS.length - 1];
  return { long, text: `${+(long / unit).toPrecision(2)} ${name}` };
}
