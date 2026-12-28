import type { V } from "./bodies.ts";
import type { BodyName } from "../../../shared/look.ts";

/** One stop on the way down: a field of copies of a shape, `size` times as large as the shape you end at. */
export interface Stop { of: BodyName; size: number; apart: number; deep: number; far?: number }
/** How far it is from an organ to what it is made of. `deep` is how many times smaller that is, `real` how wide the window is there in metres. */
export interface Journey { deep: number; secs: number; real: number; stops: Stop[]; at?: [number, number] }

const down = (of: BodyName, real: number, apart: number, thick: number): Journey => ({ deep: 420, secs: 5, real, stops: [{ of, size: 1, apart, deep: thick }] });
/** Not the true sizes, which nobody could sit through, but small enough that an organ is a landscape next to a cell. */
export const JOURNEYS: Partial<Record<BodyName, Journey>> = {
  neuron: down("neuron", 1.2e-4, 2.1, 0.5), net: down("net", 3e-4, 2.2, 0.4), blood: down("blood", 3e-5, 2.2, 0.6), cell: down("cell", 2e-5, 2.25, 0.12),
  // These two are so small that you pass through a cell on the way.
  dna: { deep: 24000, secs: 7.6, real: 9e-9, stops: [{ of: "cell", size: 70, apart: 2.25, deep: 0.12 }, { of: "dna", size: 1, apart: 1.9, deep: 0.9, far: 26 }] },
  virus: { deep: 24000, secs: 7.6, real: 1.2e-7, stops: [{ of: "cell", size: 70, apart: 2.25, deep: 0.12 }, { of: "virus", size: 1, apart: 3.6, deep: 0.9, far: 40 }] },
  // What you can see with the naked eye is only a step away.
  eye: { deep: 7, secs: 2.8, real: 0.026, stops: [], at: [-0.25, 0.1] }, ear: { deep: 5, secs: 2.6, real: 0.045, stops: [], at: [0.45, -0.05] }, airways: { deep: 1.5, secs: 2, real: 0.24, stops: [] },
};
/** How wide the window is in metres while an organ fills it. */
export const WIDTH: Record<string, number> = { brain: 0.17, skull: 0.22, heart: 0.12, lungs: 0.28, liver: 0.21, thyroid: 0.055, gallbladder: 0.1, spine: 0.5, stomach: 0.25, gut: 0.32, kidneys: 0.12 };

/** One shape to draw over and over, and where each copy lies: across, up, towards you, how it is turned, how it is tipped, and a number of its own. */
export interface Tissue { specks: number; pos: Float32Array; face: Float32Array; hue: Uint8Array; copies: number; at: Float32Array; how: Float32Array; tint: Uint8Array }
const sheets = new Map<string, { at: Float32Array; how: Float32Array; copies: number }>();
/** How many copies lie in the first rings round the middle one. */
const rings = (k: number) => 1 + 3 * k * (k + 1);
/** Enough of the first copies to fill a circle this wide. */
export const around = (r: number, apart: number, copies: number) => Math.min(copies, rings(Math.ceil(r / (apart * 0.866)) + 1));
/** Where the copies lie, ring by ring from the middle, none of them quite in line. Made once for each kind. */
export function sheet(apart: number, deep: number, reach: number) {
  const key = `${apart} ${deep} ${reach}`, had = sheets.get(key); if (had) return had;
  let s = 7001; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const many = Math.ceil(reach / apart), copies = rings(many), at = new Float32Array(copies * 3), how = new Float32Array(copies * 3); let i = 3;
  for (let k = 1; k <= many; k++) for (let side = 0; side < 6; side++) {
    const a = (side * Math.PI) / 3, b = a + (2 * Math.PI) / 3, x = Math.cos(a) * k, y = Math.sin(a) * k, dx = Math.cos(b), dy = Math.sin(b), out = Math.min(k * apart, 9) * deep * 2;
    for (let j = 0; j < k; j++, i += 3) {
      at[i] = (x + dx * j + (rnd() - 0.5) * 0.3) * apart; at[i + 1] = (y + dy * j + (rnd() - 0.5) * 0.3) * apart; at[i + 2] = (rnd() - 0.5) * out;
      how[i] = rnd() * 2 * Math.PI; how[i + 1] = (rnd() - 0.5) * 1.5; how[i + 2] = rnd();
    }
  }
  const made = { at, how, copies }; sheets.set(key, made); return made;
}
/** How far the copies of a stop have to reach. */
export const reachOf = (j: Journey, s: Stop) => s.far ?? Math.min(400, (j.deep / s.size) * 1.2);
/** The specks of a shape in no order, so any number of the first ones shows all of it, and a sheet of copies from the middle outwards. */
export function field(d: { n: number; pos: ArrayLike<number>; face: ArrayLike<number> }, paint: ArrayLike<number> | null, o: { reach: number; apart: number; deep: number; most: number; colors: ArrayLike<number> }): Tissue {
  let s = 20260 + Math.round(o.apart * 100); const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const specks = Math.min(d.n, o.most), pos = new Float32Array(specks * 3), face = new Float32Array(specks * 3), hue = new Uint8Array(specks * 3), many = Math.floor(o.colors.length / 3);
  const pick = Uint32Array.from({ length: d.n }, (_, i) => i);
  for (let i = 0; i < specks; i++) {
    const j = i + Math.floor(rnd() * (d.n - i)), q = pick[j] * 3; pick[j] = pick[i];
    const c = paint ? q : many ? Math.floor(rnd() * many) * 3 : -1;
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = d.pos[q + k]; face[i * 3 + k] = d.face[q + k]; hue[i * 3 + k] = c < 0 ? 200 : (paint ?? o.colors)[c + k]; }
  }
  const { at, how, copies } = sheet(o.apart, o.deep, o.reach), tint = new Uint8Array(copies * 3);
  for (let i = 0; i < copies; i++) { const h = Math.floor(how[i * 3 + 2] * specks) * 3, k = i * 3; tint[k] = hue[h]; tint[k + 1] = hue[h + 1]; tint[k + 2] = hue[h + 2]; }
  return { specks, pos, face, hue, copies, at, how, tint };
}
/** How many specks a copy gets when it is drawn this large. The window then always holds about as many. */
export const room = (zoom: number, full: number) => full * (zoom / 0.5) ** 2;

/** The point of an organ that you go down to: on the skin, facing you, close to the middle of the window. */
export function spot(pos: ArrayLike<number>, n: number, to: (p: V) => V, at: [number, number] = [0, 0], only?: (i: number) => boolean): V {
  let best: V = [0, 0, 0], low = Infinity;
  for (let i = 0; i < n; i += 5) { if (only && !only(i)) continue; const p = to([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), c = Math.hypot(p[0] - at[0], p[1] - at[1]) * 2.2 - p[2]; if (c < low) { low = c; best = p; } }
  return best;
}

const UNITS: [number, string][] = [[1, "m"], [1e-2, "cm"], [1e-3, "mm"], [1e-6, "µm"], [1e-9, "nm"]];
/** A round length that is at most `most` metres, and how it is written. */
export function measure(most: number): { long: number; text: string } {
  const e = 10 ** Math.floor(Math.log10(most) + 1e-9), long = (most / e >= 5 ? 5 : most / e >= 2 ? 2 : 1) * e, [unit, name] = UNITS.find(([x]) => long >= x * 0.999) ?? UNITS[UNITS.length - 1];
  return { long, text: `${+(long / unit).toPrecision(2)} ${name}` };
}
