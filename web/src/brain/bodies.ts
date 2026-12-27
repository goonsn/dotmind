import { CatmullRomCurve3, IcosahedronGeometry, Vector3 } from "three";
import type { BodyName } from "../../../shared/look.ts";
import { brainCloud, growingBrain, noise, random } from "./shape.ts";
import { ear, gut, hand, kidneys, liver, skullForm, stomach, thyroid } from "./organs.ts";
import { SCANNED, ready, scanned } from "./scans.ts";

type V = [number, number, number];
/** Thin fibres, cut into straight pieces. `m` holds the distance the pulse has travelled at both ends, then both widths. */
export interface Strands { n: number; a: Float32Array; b: Float32Array; m: Float32Array }
export interface Body {
  n: number; pos: Float32Array; shade: Float32Array; gap: number;
  /** How far the pulse travels before it reaches each dot, and the longest way there is. */
  along: Float32Array; reach: number;
  strands: Strands;
  /** Loose specks: place, distance travelled, size and brightness. `face` is the way each one faces, or zero if it shows from every side. `kind` 1 takes the colour of the project whose notes are there, 0 stays plain. */
  dust: { n: number; pos: Float32Array; speck: Float32Array; face: Float32Array; kind: Float32Array };
  /** A solid that hides whatever is behind it, as loose triangles. */
  core?: Float32Array;
  /** The stem or the spine from top to bottom, four numbers each: a place and how wide it is there. */
  trunk?: Float32Array;
  /** Where the folders' patches are measured, if that isn't where the dots are drawn. */
  lay: Float32Array | null;
  /** On a shape made from a real one: the way the skin faces under each dot, and how much light gets there. */
  lie?: Float32Array;
  /** The axis the shape is mirrored on, so both halves get the same colours. -1 for none. */
  mirror: number;
  /** It has gaps, so what connects its dots runs over it and not straight through. */
  gaps?: boolean;
  /** The specks they may run over, if that isn't all of them. */
  floor?: Float32Array;
  tall: number; wide: number; deep: number;
  /** In the body that grows: 0 is a place in the brain, 1 in the stem, the cord or its nerves, 2 in the bones. */
  zone?: Uint8Array;
  /** In a brain with room to grow the places come in the order they are taken, and this many of them draw its outline. */
  rim?: number;
  /** How many of the first specks only show while no lines are drawn. */
  spare?: number;
}

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const unit = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixV = (a: V, b: V, t: number): V => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
type Rnd = () => number;
const ball = (r: Rnd): V => { const u = r() * 2 - 1, a = r() * Math.PI * 2, q = Math.sqrt(1 - u * u); return [q * Math.cos(a), u, q * Math.sin(a)]; };
/** Evenly spread directions. */
const fib = (i: number, n: number): V => { const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, q = Math.sqrt(1 - y * y); return [q * Math.cos(a), y, q * Math.sin(a)]; };

/** One fibre, with the distance travelled at each of its points. */
class Line {
  p: V[]; d: number[]; w0: number; w1: number;
  constructor(p: V[], w0: number, w1: number, d0: number) {
    this.p = p; this.w0 = w0; this.w1 = w1;
    this.d = [d0];
    for (let i = 1; i < p.length; i++) this.d.push(this.d[i - 1] + len(sub(p[i], p[i - 1])));
  }
  get long() { return this.d[this.d.length - 1] - this.d[0]; }
  at(t: number) {
    const x = Math.max(0, Math.min(1, t)) * (this.p.length - 1), i = Math.min(this.p.length - 2, Math.floor(x)), f = x - i;
    return { p: mixV(this.p[i], this.p[i + 1], f), d: lerp(this.d[i], this.d[i + 1], f), w: lerp(this.w0, this.w1, t), dir: unit(sub(this.p[i + 1], this.p[i])) };
  }
  end() { return this.at(1); }
}
/** A trunk along a line, as wide as `wide` says. */
const trunkOf = (l: Line, wide: (t: number) => number, k = 40) => Float32Array.from(Array.from({ length: k + 1 }, (_, i) => [...l.at(i / k).p, wide(i / k)]).flat());
class Wires {
  all: Line[] = [];
  /** A smooth fibre through the points. */
  run(points: V[], w0: number, w1: number, d0: number, fine = 0.035): Line {
    let span = 0;
    for (let i = 1; i < points.length; i++) span += len(sub(points[i], points[i - 1]));
    const steps = Math.max(2, Math.ceil(span / fine));
    const l = new Line(new CatmullRomCurve3(points.map((p) => new Vector3(...p))).getPoints(steps).map((v) => [v.x, v.y, v.z] as V), w0, w1, d0);
    this.all.push(l);
    return l;
  }
  /** Side branches that keep leaving a fibre and splitting again. */
  sprout(l: Line, count: number, size: number, rnd: Rnd, again = 1, from = 0.08, hold: (p: V) => V = (p) => p) {
    for (let i = 0; i < count; i++) {
      const s = l.at(from + (1 - from) * ((i + 0.15 + 0.7 * rnd()) / count));
      const away = ball(rnd);
      const dir = unit(add(add([0, 0, 0], s.dir, 0.95), away, 0.95));
      const L = size * (0.55 + 0.75 * rnd());
      const pts: V[] = [s.p];
      let p = s.p, d = dir;
      for (let k = 0; k < 3; k++) { d = unit(add(add(d, ball(rnd), 0.42), s.dir, 0.22)); p = hold(add(p, d, L / 3)); pts.push(p); }
      const b = this.run(pts, s.w * 0.55, s.w * 0.22, s.d);
      if (again > 0) this.sprout(b, 2 + Math.floor(rnd() * 2), size * 0.55, rnd, again - 1, 0.25, hold);
    }
  }
  done(move: (p: V) => V = (p) => p): Strands {
    const n = this.all.reduce((s, l) => s + l.p.length - 1, 0);
    const a = new Float32Array(n * 3), b = new Float32Array(n * 3), m = new Float32Array(n * 4);
    let i = 0;
    for (const l of this.all) for (let k = 0; k + 1 < l.p.length; k++, i++) {
      const N = l.p.length - 1;
      a.set(move(l.p[k]), i * 3); b.set(move(l.p[k + 1]), i * 3);
      m.set([l.d[k], l.d[k + 1], lerp(l.w0, l.w1, k / N), lerp(l.w0, l.w1, (k + 1) / N)], i * 4);
    }
    return { n, a, b, m };
  }
}

/** Places n dots with even spacing. `draw` offers a point and its shade, or nothing. */
function scatter(n: number, seed: number, draw: (r: Rnd) => { p: V; s: number; /** How much more room it wants than the others. */ g?: number } | null, start = 7) {
  const rnd = random(seed);
  const pos = new Float32Array(n * 3), shade = new Float32Array(n);
  let gap = start / Math.sqrt(n);
  const cell = gap;
  const grid = new Map<number, number[]>();
  const key = (x: number, y: number, z: number) => (Math.floor(x / cell) + 512) * 1048576 + (Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512;
  const free = (p: V, wide: number) => {
    const far = (gap * wide) ** 2;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of grid.get(key(p[0] + a * cell, p[1] + b * cell, p[2] + c * cell)) ?? [])
      if ((pos[j * 3] - p[0]) ** 2 + (pos[j * 3 + 1] - p[1]) ** 2 + (pos[j * 3 + 2] - p[2]) ** 2 < far) return false;
    return true;
  };
  for (let i = 0, misses = 0; i < n;) {
    const got = draw(rnd);
    if (!got) continue;
    if (!free(got.p, got.g ?? 1)) { if (++misses > 22) { gap *= 0.98; misses = 0; } continue; }
    misses = 0;
    pos.set(got.p, i * 3);
    shade[i] = got.s;
    const at = key(...got.p), list = grid.get(at);
    if (list) list.push(i); else grid.set(at, [i]);
    i++;
  }
  return { pos, shade, gap };
}

// ---- solid shapes, as the distance to their skin ----

type Solid = (p: V) => number;
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const orb = (c: V, r: V): Solid => (p) => { const q: V = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]]; const k = len(q), g = Math.sqrt((q[0] / r[0]) ** 2 + (q[1] / r[1]) ** 2 + (q[2] / r[2]) ** 2); return g ? (k * (k - 1)) / g : -Math.min(...r); };
/** A tube along the points whose radius goes from r0 to r1. */
const tube = (pts: V[], r0: number, r1 = r0): Solid => (p) => {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ab = sub(pts[i + 1], pts[i]), ap = sub(p, pts[i]);
    const h = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)));
    best = Math.min(best, len(sub(ap, [ab[0] * h, ab[1] * h, ab[2] * h])) - lerp(r0, r1, (i + h) / (pts.length - 1)));
  }
  return best;
};
/** Skips the slow sum for points well outside the solid's box. */
const boxed = (pts: V[], r: number, f: Solid): Solid => {
  const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k])) - r), hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])) + r);
  return (p) => { const far = Math.hypot(...[0, 1, 2].map((k) => Math.max(0, lo[k] - p[k], p[k] - hi[k]))); return far > 0.1 ? far : f(p); };
};
const pipe = (pts: V[], r0: number, r1 = r0) => boxed(pts, Math.max(r0, r1), tube(pts, r0, r1));
const bent = (pts: V[], k = 16) => new CatmullRomCurve3(pts.map((p) => new Vector3(...p))).getPoints(k).map((v) => [v.x, v.y, v.z] as V);
const slope = (f: Solid, p: V): V => {
  const [x, y, z] = p, e = 0.004, a = f([x + e, y - e, z - e]), b = f([x - e, y - e, z + e]), c = f([x - e, y + e, z - e]), d = f([x + e, y + e, z + e]);
  return unit([a - b - c + d, c + d - a - b, b + d - a - c]);
};
const skin = (f: Solid, p: V, off = 0, times = 4): V => { for (let i = 0; i < times; i++) p = add(p, slope(f, p), off - f(p)); return p; };
/** Offers points spread evenly over a solid's skin. */
const onSkin = (f: Solid, lo: V, hi: V, band = 0.05) => (r: Rnd): V | null => {
  const p: V = [lerp(lo[0], hi[0], r()), lerp(lo[1], hi[1], r()), lerp(lo[2], hi[2], r())];
  return Math.abs(f(p)) > band ? null : skin(f, p, 0, 2);
};

// ---- finishing ----

const NONE: Strands = { n: 0, a: new Float32Array(), b: new Float32Array(), m: new Float32Array() };
/** Turns fibres into uneven strings of specks. */
function sprinkle(s: Strands): number[][] {
  const rnd = random(77), out: number[][] = [];
  for (let i = 0; i < s.n; i++) {
    const a: V = [s.a[i * 3], s.a[i * 3 + 1], s.a[i * 3 + 2]], b: V = [s.b[i * 3], s.b[i * 3 + 1], s.b[i * 3 + 2]], L = len(sub(b, a));
    for (let d = rnd() * 0.012; d < L; d += 0.007 + 0.011 * rnd()) {
      const f = d / L, w = lerp(s.m[i * 4 + 2], s.m[i * 4 + 3], f), many = Math.min(5, 1 + Math.floor(w / 0.012));
      for (let k = 0; k < many; k++) if (rnd() > 0.15) out.push([...add(mixV(a, b, f), ball(rnd), w * 0.45 * rnd() + 0.002), lerp(s.m[i * 4], s.m[i * 4 + 1], f), 0.5 + 0.6 * rnd() ** 2 + Math.min(0.4, w * 14), Math.min(1, 0.45 + w * 22) * (0.5 + 0.5 * rnd())]);
    }
  }
  return out;
}

function finish(c: { pos: Float32Array; shade: Float32Array; gap: number }, strands: Strands, travel: (p: V) => number, mirror = -1, lay: Float32Array | null = null, loose: number[][] = sprinkle(strands), core?: Float32Array, trunk?: Float32Array): Body {
  const n = c.shade.length;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const grow = (a: Float32Array) => { for (let i = 0; i < a.length; i++) { const k = i % 3; if (a[i] < lo[k]) lo[k] = a[i]; if (a[i] > hi[k]) hi[k] = a[i]; } };
  const specks = Float32Array.from(loose.flatMap((q) => [q[0], q[1], q[2]]));
  grow(c.pos); grow(strands.a); grow(strands.b); grow(specks);
  // Turning around its own middle keeps it in frame from every side.
  const mid = [mirror === 0 ? 0 : (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, mirror === 2 ? 0 : (lo[2] + hi[2]) / 2];
  const along = new Float32Array(n);
  let reach = 0;
  for (let i = 0; i < n; i++) { along[i] = travel([c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2]]); reach = Math.max(reach, along[i]); }
  for (let i = 0; i < strands.n; i++) reach = Math.max(reach, strands.m[i * 4 + 1]);
  if (trunk) for (let i = 0; i < trunk.length; i++) if (i % 4 < 3) trunk[i] -= mid[i % 4];
  let round = 0;
  for (const a of [c.pos, strands.a, strands.b, specks, ...(core ? [core] : [])]) for (let i = 0; i < a.length; i += 3) {
    for (let k = 0; k < 3; k++) a[i + k] -= mid[k];
    round = Math.max(round, Math.hypot(a[i], a[i + 2]));
  }
  return { n, pos: c.pos, shade: c.shade, gap: c.gap, along, reach, strands, dust: { n: loose.length, pos: specks, speck: Float32Array.from(loose.flatMap((q) => [q[3], q[4], q[5]])), face: Float32Array.from(loose.flatMap((q) => [q[6] ?? 0, q[7] ?? 0, q[8] ?? 0])), kind: Float32Array.from(loose.map((q) => q[9] ?? 0)) }, core, trunk, lay, mirror, tall: hi[1] - lo[1], wide: round * 2, deep: round };
}

// ---- the brain, alone or with what hangs from it ----

function plain(n: number): Body {
  const c = growingBrain(n);
  const along = Float32Array.from({ length: n }, (_, i) => Math.hypot(c.pos[i * 3] + 0.62, c.pos[i * 3 + 1] + 0.6, c.pos[i * 3 + 2] * 0.8));
  return { ...c, along, reach: 2.1, strands: NONE, dust: { n: 0, pos: new Float32Array(), speck: new Float32Array(), face: new Float32Array(), kind: new Float32Array() }, lay: null, mirror: 2, tall: 1.92 * 0.86 * 0.74, wide: 1.9, deep: 1 };
}

/** The brain with the stem it normally sits on. */
function stemmed(n: number): Body {
  const inStem = Math.round(n * 0.075), top = growingBrain(n - inStem);
  const mid = new Line(bent([[-0.14, -0.2, 0], [-0.23, -0.42, 0], [-0.3, -0.66, 0], [-0.34, -0.98, 0]], 40), 0, 0, 0);
  const wide = (t: number) => lerp(0.135, 0.068, t) + 0.045 * Math.exp(-(((t - 0.38) / 0.15) ** 2));
  const stem = scatter(inStem, 31, (r) => {
    const t = r(), s = mid.at(t), a = r() * Math.PI * 2, R = wide(t);
    return { p: [s.p[0] + R * Math.cos(a) * 1.05, s.p[1] + 0.03 * Math.cos(a), R * Math.sin(a)], s: 0.85 };
  }, 0.9);
  const pos = new Float32Array(n * 3), shade = new Float32Array(n);
  pos.set(top.pos); pos.set(stem.pos, top.n * 3); shade.set(top.shade); shade.set(stem.shade, top.n);
  const start: V = [-0.62, -0.6, 0], lay = pos.slice();
  return { ...finish({ pos, shade, gap: top.gap }, NONE, (p) => len(sub(p, start)), 2, lay, undefined, undefined, trunkOf(mid, wide)), rim: top.rim };
}

// ---- the trunk of the body, round on all sides ----

const EDGE = [[0.84, 0.135], [0.6, 0.15], [0.45, 0.2], [0.34, 0.34], [0.24, 0.58], [0.14, 0.82], [0.02, 0.98], [-0.12, 1.04], [-0.26, 1.0], [-0.42, 0.88], [-0.6, 0.79], [-0.8, 0.72], [-1.0, 0.66], [-1.2, 0.64], [-1.42, 0.67], [-1.62, 0.7], [-1.8, 0.66], [-1.95, 0.5]];
const half = (y: number, edge = EDGE) => { const i = Math.max(1, edge.findIndex((e) => e[0] <= y)), [a, b] = [edge[i - 1], edge[i]], t = Math.max(0, (a[0] - y) / (a[0] - b[0])); return lerp(a[1], b[1], t * t * (3 - 2 * t)); };
const soft = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** A place on the trunk's skin, or further in with a smaller `k`. `a` goes round it: 0 is the middle of the back, a quarter turn the side, half a turn the front. */
function torso(y: number, a: number, k = 1): V {
  const low = soft((0.5 - y) / 0.62), c = Math.cos(a), s = Math.sin(a), wide = half(y) * (1 + 0.02 * noise(y * 6, Math.sign(s) * 5, 2));
  const x = wide * Math.sign(s) * Math.abs(s) ** 0.94, deep = Math.sign(c) * Math.abs(c) ** 0.86, u = Math.abs(x);
  const bump = (cx: number, cy: number, w: number, h: number) => Math.exp(-(((u - cx) / w) ** 2) - ((y - cy) / h) ** 2);
  // Behind: a groove down the middle with a long muscle on each side, and shoulder blades. In front: a broad chest and a softer belly.
  const relief = c > 0
    ? low * (0.055 * Math.exp(-((x / 0.075) ** 2)) - 0.03 * bump(0.15, -0.65, 0.1, 0.6)) - 0.05 * bump(0.46, -0.2, 0.17, 0.24) + 0.03 * bump(0.3, -0.42, 0.07, 0.2)
    : 0.05 * bump(0.36, -0.2, 0.24, 0.17) - 0.022 * low * Math.exp(-((x / 0.05) ** 2)) - 0.035 * bump(0, -0.72, 0.5, 0.16);
  const reach = c > 0 ? lerp(0.13, 0.28, low) : lerp(0.12, 0.27, low) - 0.03 * soft((-0.5 - y) / 0.4);
  return [x * k, y, lerp(0.02, 0.08, low) - (deep * reach - relief * Math.min(1, Math.abs(c) * 2) + 0.01 * noise(x * 3, y * 3, c * 2)) * k];
}

// ---- bones ----

/** Something that dots can lie on. `at` offers a place and when it grows, from 0 to 1 within its part of the body. */
interface Bone { area: number; at: (r: Rnd) => [V, number] | null }
/** A long bone along the points. `thick` is how far down, how wide and how deep it is there. `up` measures the width upwards, for bones that lie across. */
function shaft(pts: V[], thick: [number, number, number][], from: number, to: number, up = false, pair = true): Bone {
  const l = new Line(bent(pts, 32), 0, 0, 0), size = thick.reduce((s, t) => s + t[1] + t[2], 0) / thick.length, ref: V = up ? [0, 1, 0] : [1, 0, 0];
  return { area: l.long * size * (pair ? 2 : 1), at: (r) => {
    const f = r(), a = r() * Math.PI * 2, i = Math.max(1, thick.findIndex((t) => t[0] >= f)), p = thick[i - 1], q = thick[i], u = (f - p[0]) / (q[0] - p[0] || 1), m = u * u * (3 - 2 * u), s = l.at(f);
    const along = s.dir[0] * ref[0] + s.dir[1] * ref[1], x = unit(add(ref, s.dir, -along)), z: V = [x[1] * s.dir[2] - x[2] * s.dir[1], x[2] * s.dir[0] - x[0] * s.dir[2], x[0] * s.dir[1] - x[1] * s.dir[0]];
    const v = add(add(s.p, x, Math.cos(a) * lerp(p[1], q[1], m)), z, Math.sin(a) * lerp(p[2], q[2], m));
    return [pair && r() < 0.5 ? [-v[0], v[1], v[2]] : v, lerp(from, to, f)];
  } };
}
/** Slim in the middle with a knob at each end, the way long bones are. */
const knobs = (mid: number, a: number, b = a, flat = 0.85): [number, number, number][] => ([[0, a * 0.35], [0.02, a * 0.8], [0.055, a], [0.11, lerp(mid, a, 0.55)], [0.24, mid], [0.74, mid], [0.88, lerp(mid, b, 0.5)], [0.945, b], [0.98, b * 0.8], [1, b * 0.35]] as const).map(([f, w]) => [f, w, w * flat]);
const even = (r: number, deep = r): [number, number, number][] => [[0, r * 0.3, deep * 0.3], [0.06, r, deep], [0.94, r, deep], [1, r * 0.3, deep * 0.3]];
/** A small round bone. */
const pebble = (c: V, r: V, from: number, pair = true): Bone => ({ area: (r[0] + r[1] + r[2]) * 0.45 * (pair ? 2 : 1), at: (rnd) => { const b = ball(rnd), v: V = [c[0] + b[0] * r[0], c[1] + b[1] * r[1], c[2] + b[2] * r[2]]; return [pair && rnd() < 0.5 ? [-v[0], v[1], v[2]] : v, from]; } });
/** A thin curved plate between two edges, denser along the first, so its rim shows. */
function plate(a: V[], b: V[], rim: number, bulge: V, from: number, to: number): Bone {
  const p = new Line(bent(a, 24), 0, 0, 0), q = new Line(bent(b, 24), 0, 0, 0);
  return { area: (p.long + q.long) * len(sub(p.at(0.5).p, q.at(0.5).p)) * 0.42, at: (r) => {
    const u = r(), how = r(), v = how < rim ? 0 : how < rim * 1.3 ? 1 : r(), m = add(add(mixV(p.at(u).p, q.at(u).p, v), bulge, Math.sin(v * Math.PI) * Math.sin(u * Math.PI)), ball(r), how < rim ? 0.016 : 0.005);
    return [r() < 0.5 ? [-m[0], m[1], m[2]] : m, lerp(from, to, u)];
  } };
}
/** How far back the spinal cord lies. The spine is built round it. */
const cordAt = (y: number) => { const k = [[0.92, -0.02], [0.6, -0.05], [0.3, -0.07], [-0.1, -0.12], [-0.5, -0.12], [-0.9, -0.07], [-1.6, -0.1]], i = Math.max(1, k.findIndex((q) => q[0] <= y)), [a, b] = [k[i - 1], k[i]]; return lerp(a[1], b[1], (a[0] - y) / (a[0] - b[0])); };

/** Spine, ribs, breastbone, collarbones and shoulder blades. */
function ribcage(): Bone[] {
  const all: Bone[] = [], joints: { y: number; w: number; h: number }[] = [];
  for (let i = 0; i < 7; i++) joints.push({ y: 0.7 - i * 0.062, w: 0.056 + i * 0.002, h: 0.043 });
  for (let i = 0; i < 12; i++) joints.push({ y: 0.262 - i * 0.103, w: 0.066 + i * 0.0025, h: 0.074 });
  for (let i = 0; i < 5; i++) joints.push({ y: -0.985 - i * 0.117, w: 0.1 + i * 0.004, h: 0.082 });
  joints.forEach(({ y, w, h }, i) => {
    const z = cordAt(y), t = (i / joints.length) * 0.42, back = i < 7 ? 0.1 : 0.15, sink = i > 6 && i < 17 ? 0.085 : 0.02;
    all.push(shaft([[0, y + h / 2, z + 0.055 + w * 0.8], [0, y - h / 2, z + 0.055 + w * 0.8]], [[0, w * 0.5, w * 0.4], [0.04, w, w * 0.8], [0.5, w * 0.82, w * 0.64], [0.96, w, w * 0.8], [1, w * 0.5, w * 0.4]], t, t + 0.02, false, false));
    all.push(shaft([[0, y, z - 0.055], [0, y - sink * 0.4, z - back * 0.7], [0, y - sink, z - back - 0.02]], even(0.012, 0.022), t, t + 0.03, false, false));
    all.push(shaft([[0.05, y, z + 0.03], [0.1, y + 0.008, z], [i > 18 ? 0.17 : 0.125, y + 0.012, z - 0.03]], even(0.014), t, t + 0.03, true));
  });
  const W = [0.25, 0.37, 0.46, 0.53, 0.58, 0.61, 0.63, 0.63, 0.61, 0.57, 0.5, 0.38];
  W.forEach((w, i) => {
    const y = joints[7 + i].y + 0.01, end = i < 10 ? 1 : i === 10 ? 0.6 : 0.42, drop = 0.16 + 0.027 * i, front = i < 7 ? lerp(0.1, -0.52, i / 6) : -0.52 - (i - 6) * 0.07, reach = 0.2 + 0.018 * Math.min(8, i), pts: V[] = [];
    for (let k = 0; k <= 14; k++) {
      const f = (k / 14) * end, a = 0.14 + 2.72 * f, x = w * Math.sin(a) ** 0.9, c = Math.cos(a), low = y + 0.02 * Math.sin(f * 6) - drop * soft(f / 0.78);
      // Up the front the rib turns to gristle and climbs to the breastbone, or to the rib above it.
      const inner = i < 7 ? 0.055 : 0.1 + (i - 6) * 0.055, climb = soft((f - 0.72) / 0.28);
      pts.push([lerp(x, inner, climb * (i < 7 ? 1 : 0.8)), lerp(low, front, climb), 0.07 - (c > 0 ? 0.27 + 0.012 * Math.min(6, i) : reach + 0.1) * c]);
    }
    all.push(shaft(pts, [[0, 0.018, 0.012], [0.05, 0.026, 0.014], [0.7, 0.029, 0.013], [0.95, 0.022, 0.013], [1, 0.012, 0.008]], 0.36 + i * 0.014, i < 10 ? 0.86 : 0.7, true));
  });
  all.push(shaft([[0, 0.17, 0.3], [0, 0.0, 0.36], [0, -0.3, 0.42], [0, -0.58, 0.41], [0, -0.68, 0.39]], [[0, 0.05, 0.012], [0.05, 0.085, 0.02], [0.2, 0.066, 0.02], [0.26, 0.045, 0.018], [0.6, 0.06, 0.018], [0.82, 0.045, 0.016], [0.88, 0.018, 0.012], [1, 0.006, 0.006]], 0.82, 0.92, false, false));
  all.push(shaft([[0.05, 0.17, 0.31], [0.24, 0.2, 0.31], [0.48, 0.25, 0.13], [0.68, 0.24, 0.0], [0.83, 0.2, 0.0]], [[0, 0.03, 0.03], [0.08, 0.036, 0.034], [0.3, 0.022, 0.024], [0.7, 0.024, 0.026], [0.95, 0.034, 0.022], [1, 0.012, 0.012]], 0.84, 0.96, true));
  all.push(plate([[0.7, 0.07, -0.13], [0.46, 0.15, -0.24], [0.27, 0.07, -0.3], [0.27, -0.16, -0.33], [0.35, -0.47, -0.32]], [[0.72, 0.03, -0.12], [0.66, -0.02, -0.16], [0.6, -0.1, -0.2], [0.52, -0.26, -0.26], [0.36, -0.48, -0.32]], 0.32, [0, 0, 0.03], 0.86, 1));
  all.push(shaft([[0.28, 0.0, -0.32], [0.5, 0.07, -0.31], [0.72, 0.17, -0.22], [0.86, 0.19, -0.06], [0.86, 0.18, 0.03]], [[0, 0.01, 0.01], [0.3, 0.02, 0.02], [0.75, 0.026, 0.03], [0.93, 0.04, 0.02], [1, 0.012, 0.012]], 0.88, 1, true));
  return all;
}
/** Both arms, down to the last joint of every finger. */
function arms(): Bone[] {
  const all: Bone[] = [
    pebble([0.8, 0.055, -0.035], [0.082, 0.085, 0.082], 0.02),
    shaft([[0.85, 0.1, -0.02], [0.875, -0.12, -0.02], [0.93, -0.5, -0.02], [0.985, -0.95, 0.0]], [[0, 0.03, 0.03], [0.05, 0.072, 0.07], [0.14, 0.055, 0.055], [0.3, 0.042, 0.042], [0.72, 0.039, 0.037], [0.88, 0.062, 0.036], [0.95, 0.092, 0.042], [0.99, 0.08, 0.04], [1, 0.03, 0.02]], 0, 0.42),
    shaft([[0.955, -0.92, -0.065], [0.96, -1.02, -0.035], [1.0, -1.35, 0.02], [1.045, -1.72, 0.1]], [[0, 0.03, 0.02], [0.05, 0.05, 0.038], [0.14, 0.042, 0.04], [0.3, 0.028, 0.028], [0.85, 0.021, 0.021], [0.96, 0.029, 0.029], [1, 0.01, 0.01]], 0.4, 0.74),
    shaft([[1.035, -1.0, 0.015], [1.075, -1.2, 0.05], [1.11, -1.46, 0.09], [1.115, -1.73, 0.13]], [[0, 0.03, 0.03], [0.05, 0.043, 0.043], [0.11, 0.028, 0.028], [0.3, 0.03, 0.026], [0.75, 0.031, 0.026], [0.93, 0.05, 0.036], [1, 0.03, 0.02]], 0.42, 0.74),
  ];
  // The hand hangs with its thumb to the front, so its fingers lie side by side from front to back.
  for (let k = 0; k < 8; k++) all.push(pebble([1.085 + (k % 2) * 0.016, -1.785 - Math.floor(k / 4) * 0.048, 0.07 + (k % 4) * 0.036 + Math.floor(k / 4) * 0.012], [0.02, 0.026, 0.021], 0.76));
  const long = [[0.2, 0.125, 0.072, 0.05], [0.205, 0.14, 0.088, 0.055], [0.19, 0.13, 0.082, 0.055], [0.175, 0.1, 0.058, 0.046]];
  long.forEach((parts, k) => {
    let y = -1.855, d = 0.78; const z0 = 0.205 - k * 0.042, lean = 0.055 - k * 0.05;
    parts.forEach((h, j) => { const at = (v: number): V => [1.1 + 0.02 * Math.sin((-1.85 - v) * 4) - 0.05 * Math.max(0, -2.1 - v) * 3, v, z0 + 0.035 + (-1.85 - v) * (0.18 + lean * 2)]; all.push(shaft([at(y), at(y - h / 2), at(y - h)], knobs(0.0115 - j * 0.0012, 0.02 - j * 0.0022, 0.019 - j * 0.0024), d, d + 0.05)); y -= h + 0.009; d += 0.055; });
  });
  let p: V = [1.085, -1.83, 0.235]; for (const [j, h] of [0.13, 0.1, 0.07].entries()) { const q = add(p, unit([-0.12, -0.86, 0.5 - j * 0.12]), h); all.push(shaft([p, mixV(p, q, 0.5), q], knobs(0.0135 - j * 0.0015, 0.023 - j * 0.003, 0.021 - j * 0.003), 0.8 + j * 0.055, 0.85 + j * 0.055)); p = add(q, unit(sub(q, p)), 0.009); }
  return all;
}
/** Hips, both legs and feet. */
function legs(): Bone[] {
  const all: Bone[] = [
    shaft([[0, -1.53, -0.03], [0, -1.68, -0.13], [0, -1.84, -0.2], [0, -1.98, -0.17]], [[0, 0.1, 0.05], [0.06, 0.155, 0.065], [0.35, 0.125, 0.05], [0.7, 0.06, 0.03], [0.9, 0.025, 0.018], [1, 0.008, 0.008]], 0, 0.1, false, false),
    plate([[0.13, -1.6, -0.24], [0.2, -1.42, -0.24], [0.36, -1.33, -0.13], [0.5, -1.4, 0.05], [0.5, -1.56, 0.19], [0.44, -1.66, 0.2]], [[0.14, -1.72, -0.22], [0.2, -1.78, -0.18], [0.28, -1.78, -0.08], [0.35, -1.75, 0.01], [0.39, -1.73, 0.09], [0.41, -1.71, 0.16]], 0.3, [0.05, 0, -0.04], 0.03, 0.16),
    shaft([[0.4, -1.72, 0.13], [0.25, -1.83, 0.23], [0.1, -1.86, 0.27], [0.03, -1.9, 0.27]], [[0, 0.05, 0.04], [0.4, 0.03, 0.026], [0.85, 0.042, 0.026], [1, 0.045, 0.024]], 0.12, 0.17, true),
    shaft([[0.35, -1.8, -0.06], [0.31, -1.97, -0.1], [0.25, -2.09, -0.06], [0.14, -2.03, 0.12], [0.05, -1.93, 0.25]], [[0, 0.055, 0.05], [0.3, 0.045, 0.045], [0.5, 0.048, 0.042], [0.75, 0.022, 0.02], [1, 0.028, 0.022]], 0.12, 0.18),
    pebble([0.4, -1.8, 0.05], [0.078, 0.078, 0.078], 0.16),
    shaft([[0.44, -1.82, 0.04], [0.5, -1.86, 0.025], [0.56, -1.9, 0.01]], even(0.045), 0.17, 0.2, true),
    shaft([[0.56, -1.84, 0.0], [0.555, -2.05, 0.02], [0.5, -2.5, 0.06], [0.42, -3.1, 0.04]], [[0, 0.03, 0.03], [0.04, 0.065, 0.06], [0.12, 0.06, 0.055], [0.26, 0.047, 0.047], [0.7, 0.046, 0.047], [0.86, 0.072, 0.056], [0.95, 0.11, 0.085], [0.99, 0.09, 0.07], [1, 0.04, 0.03]], 0.2, 0.52),
    pebble([0.42, -3.03, 0.165], [0.046, 0.055, 0.024], 0.52),
    shaft([[0.415, -3.15, 0.03], [0.41, -3.35, 0.045], [0.405, -3.8, 0.02], [0.4, -4.2, -0.02]], [[0, 0.06, 0.05], [0.035, 0.105, 0.075], [0.1, 0.075, 0.062], [0.26, 0.046, 0.048], [0.75, 0.034, 0.036], [0.93, 0.05, 0.046], [1, 0.035, 0.03]], 0.53, 0.84),
    shaft([[0.505, -3.24, -0.03], [0.5, -3.7, -0.04], [0.475, -4.25, -0.045]], [[0, 0.015, 0.015], [0.04, 0.03, 0.028], [0.12, 0.017, 0.017], [0.85, 0.016, 0.016], [0.95, 0.028, 0.024], [1, 0.01, 0.01]], 0.55, 0.84),
    shaft([[0.42, -4.3, -0.03], [0.425, -4.34, -0.12], [0.43, -4.38, -0.21]], [[0, 0.04, 0.035], [0.4, 0.045, 0.045], [0.85, 0.05, 0.056], [1, 0.025, 0.03]], 0.85, 0.87),
    pebble([0.42, -4.265, 0.02], [0.052, 0.036, 0.06], 0.85),
  ];
  for (let k = 0; k < 5; k++) all.push(pebble([0.37 + k * 0.03, -4.315 - k * 0.008, 0.11 - k * 0.008], [0.024, 0.027, 0.036], 0.88));
  for (let k = 0; k < 5; k++) {
    const x = 0.355 + k * 0.034, big = k ? 0 : 1, y = -4.33 - k * 0.012, end: V = [0.335 + k * 0.053, -4.405, 0.37 - k * k * 0.0065]; let p: V = [x, y, 0.155 - k * 0.012];
    all.push(shaft([p, add(mixV(p, end, 0.5), [0, 1, 0], 0.012), end], knobs(0.0135 + big * 0.007, 0.022 + big * 0.009), 0.89, 0.95));
    for (const [j, h] of (big ? [0.095, 0.07] : [0.06, 0.034, 0.03]).entries()) { const q = add(end, [0.04 * (k - 1), -0.08, 1], 0.012 + (big ? j * 0.106 : j * 0.066 - (j > 1 ? 0.018 : 0))), e = add(q, [0.04 * (k - 1), -0.05, 1], h); all.push(shaft([q, mixV(q, e, 0.5), e], knobs(0.0105 + big * 0.008 - j * 0.001, 0.0175 + big * 0.011 - j * 0.002), 0.95 + j * 0.015, 0.965 + j * 0.015)); }
  }
  return all;
}
/** The skull, thin enough to see the brain in it. It closes from the jaw up. */
function skull(): Bone[] {
  const twice = (f: Solid): Solid => (p) => f([Math.abs(p[0]), p[1], p[2]]);
  const eyes = twice(orb([0.115, 0.885, 0.4], [0.078, 0.068, 0.13])), nose = orb([0, 0.775, 0.42], [0.036, 0.058, 0.08]), hollow = orb([0, 1.03, 0.0], [0.27, 0.26, 0.35]);
  const cheek = twice(pipe(bent([[0.13, 0.8, 0.34], [0.225, 0.81, 0.27], [0.285, 0.845, 0.1], [0.28, 0.86, 0.02]], 10), 0.024, 0.016)), brow = twice(pipe(bent([[0.03, 0.95, 0.41], [0.12, 0.965, 0.4], [0.21, 0.92, 0.33]], 8), 0.026));
  const face = (p: V) => smin(orb([0, 0.8, 0.27], [0.15, 0.15, 0.13])(p), orb([0, 0.7, 0.32], [0.095, 0.06, 0.08])(p), 0.06);
  const head: Solid = (p) => Math.max(smin(smin(smin(orb([0, 1.03, 0.0], [0.325, 0.31, 0.42])(p), face(p), 0.12), cheek(p), 0.03), brow(p), 0.04), -eyes(p), -nose(p));
  const jaw = twice(pipe(bent([[0.262, 0.83, 0.06], [0.25, 0.7, 0.08], [0.225, 0.6, 0.13], [0.12, 0.555, 0.31], [0, 0.55, 0.385]], 16), 0.034, 0.04));
  const top = onSkin(head, [-0.36, 0.62, -0.46], [0.36, 1.37, 0.5]), low = onSkin(jaw, [-0.32, 0.49, 0.0], [0.32, 0.88, 0.45]);
  const all: Bone[] = [
    { area: 0.62, at: (r) => { const p = top(r); return !p || hollow(p) < 0 || (p[1] < 0.79 && p[2] < 0.12) ? null : [p, 0.25 + 0.75 * soft((p[1] - 0.62) / 0.74)]; } },
    { area: 0.13, at: (r) => { const p = low(r); return p && [p, 0.2 * soft((p[1] - 0.5) / 0.35)]; } },
  ];
  for (let k = 0; k < 7; k++) { const a = 0.12 + k * 0.19, x = 0.105 * Math.sin(a), z = 0.29 + 0.1 * Math.cos(a), w = 0.0125; all.push(shaft([[x, 0.665, z], [x, 0.632, z + 0.004]], even(w, w * 0.8), 0.3, 0.32)); all.push(shaft([[x * 0.97, 0.624, z - 0.002], [x * 0.97, 0.592, z]], even(w * 0.95, w * 0.8), 0.14, 0.18)); }
  return all;
}
const SKELETON = new Map<string, Bone[]>();
const bonesOf = (name: string, make: () => Bone[]) => { let b = SKELETON.get(name); if (!b) SKELETON.set(name, (b = make())); return b; };
/** Parts that are done stay as they are, so a new note only builds the part that is growing. */
const LAID = new Map<string, V[]>();
/** Lays dots on the bones that have grown so far. At 1 all of them are there. `room` is how far apart they start out, more or less. */
function ossify(name: string, make: () => Bone[], n: number, seed: number, till: number, room: number): V[] {
  const key = `${name}:${n}`, known = LAID.get(key); if (known) return known;
  const all = bonesOf(name, make);
  const sums: number[] = []; let sum = 0; for (const b of all) sums.push((sum += b.area));
  const c = scatter(n, seed, (r) => {
    const x = r() * sum, got = all[Math.max(0, sums.findIndex((s) => s >= x))].at(r);
    return !got || (till < 1 && r() > (till - got[1]) / 0.03 + 0.5) ? null : { p: got[0], s: 1 };
  }, room * Math.sqrt(sum));
  const out = Array.from({ length: n }, (_, i): V => [c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2]]);
  if (LAID.size > 11) LAID.delete(LAID.keys().next().value!);
  LAID.set(key, out);
  return out;
}

/** How many entries fill each part: the brain, the stem with the spinal cord, and then the bones that are built from the rest. */
export const FULL = { brain: 10000, cord: 10000, trunk: 16000, arms: 9000, legs: 14000, skull: 7000 };
/** How many places a number of entries gets. In steps, so one more doesn't move all the others. */
const places = (n: number) => { const step = n < 500 ? 20 : n < 5000 ? 100 : 500; return Math.ceil(n / step) * step; };
/**
 * A body that grows with the record. Chats fill the brain and make it bigger. Notes fill the stem, then the spinal cord, which gets longer and
 * sends out nerves. What neither has room for builds a skeleton: the spine and the ribs, shoulders, the arms down
 * to the fingers, hips, legs and feet, and at last the skull. Nothing else is drawn: every dot is an entry.
 */
export function grownBody(chats: number, notes: number): Body {
  const inBrain = places(Math.min(chats, FULL.brain)), inCord = places(Math.min(notes, FULL.cord)), inBack = places(Math.max(0, chats - FULL.brain) + Math.max(0, notes - FULL.cord));
  const key = `grown:${inBrain}:${inCord}:${inBack}`, known = cache.get(key);
  if (known) return known;
  const n = inBrain + inCord + inBack, rnd = random(9), START = 0.5;
  // Every ten times as many make about the same step, so it already shows with a few and never runs out of room.
  const size = lerp(0.6, 1.06, Math.min(1, Math.log1p(inBrain / 120) / Math.log1p(FULL.brain / 120))), K = 0.37 * size;
  const long = Math.max(lerp(0.12, 1, Math.min(1, Math.log1p(inCord / 60) / Math.log1p(FULL.cord / 60))), inBack ? lerp(0.45, 1, Math.min(1, inBack / 3000)) : 0), full = Math.sqrt(inCord / FULL.cord);
  const HEAD: V = [0, 0.77 + K * 0.62, 0.03];
  const mid = new Line(bent([[0, 0.94, -0.02], [0, 0.6, -0.05], [0, 0.3, -0.07], [0, -0.1, -0.12], [0, -0.5, -0.12], [0, -0.9, -0.07], [0, -1.34, -0.09]], 120), 0, 0, START);
  const slim = lerp(0.72, 1, (size - 0.6) / 0.46) * lerp(0.62, 1, Math.min(1, inCord / 300));
  const wide = (t: number) => slim * (0.05 + 0.016 * full) * (1 - 0.35 * t) * Math.min(1, Math.max(0, (long - t) / 0.09) + 0.22) + slim * 0.022 * Math.exp(-((t / 0.11) ** 2));
  const pos = new Float32Array(n * 3), lay = new Float32Array(n * 3), shade = new Float32Array(n).fill(1), zone = new Uint8Array(n), far = new Float32Array(n);
  let i = 0;
  const put = (p: V, z: number, d: number) => { pos.set(p, i * 3); lay.set(p, i * 3); zone[i] = z; far[i++] = d; };

  const top = brainCloud(inBrain), crown: V = [0, HEAD[1] + K * 0.75, 0];
  for (let k = 0; k < top.n; k++) {
    const [x, y, z] = [top.pos[k * 3], top.pos[k * 3 + 1], top.pos[k * 3 + 2]], p: V = [z * K * 1.08, y * K * 1.05 + HEAD[1], x * K * 0.92 + HEAD[2]];
    put(p, 0, len(sub(p, crown)) * 0.8); lay.set([x, y, z], (i - 1) * 3); shade[i - 1] = top.shade[k];
  }

  // A pair of nerves leaves the cord at every joint. In the neck they run to the shoulders, further down round the sides.
  const w = new Wires(), roots: { l: Line; many: number }[] = [];
  const branch = (from: V, d: number, a: number, y: number, turn: number, down: number, left: number, thick: number) => {
    const off = rnd() * 60, steps = Math.max(3, Math.ceil(left / 0.05)), pts: V[] = [from]; let at = 0;
    for (let k = 1; k <= steps; k++) {
      a += (turn * (1 + 1.1 * noise(k * 0.22, off, 1)) * left) / steps; y -= (down * (1 + 1.3 * noise(k * 0.2, off, 9)) * left) / steps; at = k / steps;
      pts.push(mixV(from, torso(y < -1.1 ? -1.1 - 0.5 * (1 - Math.exp((y + 1.1) / 0.5)) : y, a, 0.6 + 0.1 * noise(k * 0.15, off, 5)), d < 0 ? 1 : soft((k * 0.05) / 0.3)));
    }
    const l = w.run(pts, thick, thick * 0.35, Math.abs(d), 0.02); roots.push({ l, many: l.long * (0.5 + thick * 80) });
    // It splits on the way, and the ends keep getting finer.
    if (left > 0.16) for (const f of left > 0.4 ? [0.42, 0.72] : [0.55]) { const s = l.at(f), g = (at: number) => at * (0.55 + 0.9 * rnd()); branch(s.p, -s.d, a - (turn * left) * (1 - f), y + down * left * (1 - f), g(turn) * (rnd() < 0.3 ? -0.4 : 1), g(down) + 0.35 * (rnd() - 0.3), left * (0.4 + 0.2 * rnd()), thick * 0.62); }
  };
  for (let t = 0.13, step = 0.062; t < long - 0.03; t += step * (0.8 + 0.4 * rnd())) for (const s of [-1, 1]) {
    const o = mid.at(t), neck = 1 - soft((t - 0.16) / 0.2), last = soft((t - 0.72) / 0.2), grow = Math.min(1, 0.05 + full * (0.7 + 0.5 * rnd())) * Math.min(1, (long - t) / 0.16 + 0.25);
    branch([o.p[0] + s * wide(t) * 0.6, o.p[1] + (rnd() - 0.5) * 0.03, o.p[2]], o.d, s * 0.12, o.p[1], s * lerp(lerp(1.9, 0.7, last), 1.7, neck), lerp(lerp(0.42, 0.6, last), 0.75, neck), 0.62 * grow * (1 - 0.35 * last), 0.007);
  }
  const strands = w.all.length, out = Math.round(inCord * (roots.length ? 0.62 * soft((inCord - 150) / 4000) : 0)), all = roots.reduce((x, r) => x + r.many, 0);
  // The cord itself, evenly filled from the stem down.
  const cord = scatter(inCord - out, 31, (r) => {
    const t = r() * long, s = mid.at(t), a = r() * Math.PI * 2, R = wide(t), q = r() < 0.6 ? 1 : Math.sqrt(r());
    return r() * 0.085 > R ? null : { p: [s.p[0] + R * q * Math.cos(a), s.p[1], s.p[2] + R * q * Math.sin(a) * 0.9], s: t };
  }, 0.7);
  for (let k = 0; k < cord.shade.length; k++) put([cord.pos[k * 3], cord.pos[k * 3 + 1], cord.pos[k * 3 + 2]], 1, mid.at(cord.shade[k]).d);
  for (let k = 0, sum = 0, r = 0; k < out; k++) {
    const goal = ((k + rnd()) / out) * all; while (r < strands - 1 && sum + roots[r].many < goal) sum += roots[r++].many;
    const q = roots[r].l.at(rnd() ** 1.25);
    put(add(q.p, ball(rnd), 0.012 * rnd()), 1, q.d);
  }

  // The bones, one part after the other. Once the whole skeleton is there, more only makes it denser.
  const from: V = [0, 0.6, -0.1], dense = Math.max(1, Math.floor((inBack / (FULL.trunk + FULL.arms + FULL.legs + FULL.skull)) * 8) / 8); let left = inBack;
  for (const [k, [name, room, make, apart]] of ([["trunk", FULL.trunk, ribcage, 1.06], ["arms", FULL.arms, arms, 0.62], ["legs", FULL.legs, legs, 0.71], ["skull", FULL.skull, skull, 0.95]] as const).entries()) {
    const many = k === 3 ? left : Math.min(left, Math.round(room * dense)); if (!many) break; left -= many;
    ossify(name, make, many, 71 + k, 0.02 + 0.98 * Math.min(1, many / room) ** 0.9, apart).forEach((p) => put(p, 2, START + len(sub(p, from)) * 0.8));
  }
  // Of the cord's own fibres only a few, for when the nerves are drawn as lines.
  for (let k = 0; k < 9; k++) { const a = k * 2.4, pts: V[] = []; for (let j = 0; j <= 20; j++) { const t = (j / 20) * long, s = mid.at(t), R = wide(t) * (k % 3 ? 0.85 : 0.4), b = a + 0.5 * noise(t * 5, k * 7, 0); pts.push([s.p[0] + R * Math.cos(b), s.p[1], s.p[2] + R * Math.sin(b) * 0.9]); } w.run(pts, 0.005, 0.003, START, 0.02); }
  const most = Math.max(inBrain, inCord * 0.8, Math.min(inBack, FULL.trunk) * 0.5, 400), trunk = new Line(Array.from({ length: 61 }, (_, k) => mid.at((k / 60) * long).p), 0, 0, START);
  const body = finish({ pos, shade, gap: (2.75 / Math.sqrt(most)) * 0.37 * 1.5 }, w.done(), () => 0, 0, lay, [], undefined, trunkOf(trunk, (t) => wide(t * long) * 1.15));
  body.along.set(far); body.reach = Math.max(body.reach, far.reduce((x, d) => Math.max(x, d), 0)); body.zone = zone;
  cache.set(key, body);
  if (cache.size > 8) cache.delete(cache.keys().next().value!);
  return body;
}

/** The brain from behind, a loose column of dots with small wings at every joint, and faint strings to the shoulders and round the ribs. */
function column(n: number, wires: boolean, skinned = false): Body {
  const rnd = random(9), w = new Wires();
  const K = wires ? 0.37 : 0.52, FOOT = wires ? -1.34 : -0.98, HEAD: V = [0, 0.77 + K * 0.62, 0.03];
  const START = 0.5;
  const mid = new Line(bent([[0, 0.92, -0.02], [0, 0.6, -0.05], [0, 0.3, -0.07], [0, -0.1, -0.12], [0, -0.5, -0.12], [0, -0.9, -0.07], [0, FOOT, -0.09]], 120), 0, 0, START);
  const wide = (t: number) => (wires ? 0.056 : 0.05) * (1 - 0.35 * t) * (t > 0.7 ? 1 - 0.62 * Math.min(1, (t - 0.7) / 0.12) : 1) + 0.03 * Math.exp(-t * 26);
  // Every joint is a little wider and denser than the stretch between.
  const joints: number[] = [];
  for (let t = 0.1, step = 0.031; t < 0.99; t += step, step += 0.0016) joints.push(t);
  const near = (t: number) => joints.reduce((b, j) => Math.max(b, Math.exp(-(((t - j) / 0.0065) ** 2))), 0);

  const dust: number[][] = [];
  const speck = (p: V, d: number, size: number, light: number) => dust.push([p[0], p[1], p[2], d, size, light]);
  const inside = (t: number, k = 1) => { const s = mid.at(t), a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * wide(t) * k * (0.72 + 0.5 * near(t)); return { p: [s.p[0] + r * Math.cos(a), s.p[1] + (rnd() - 0.5) * 0.01, s.p[2] + r * Math.sin(a) * 0.8] as V, d: s.d }; };
  for (let i = 0; i < 5200; i++) {
    const t = rnd();
    if (rnd() > 0.5 + 0.5 * near(t)) continue;
    const s = inside(t);
    speck(s.p, s.d, 0.55 + 0.7 * rnd() ** 2, 0.35 + 0.65 * rnd());
  }
  for (const t of joints) for (const s of [-1, 1]) {
    const o = mid.at(t), R = wide(t), out = R * 1.3 + 0.03;
    for (let i = 0; i < 15; i++) { const f = i / 14; speck([o.p[0] + s * (R * 0.25 + f * out), o.p[1] - 0.034 * f ** 1.3 + (rnd() - 0.5) * 0.004, o.p[2] - 0.02 * (1 - f)], o.d + f * 0.05, 0.75 + 0.35 * rnd(), 1 - 0.45 * f); }
  }

  if (wires) {
    const dAt = (y: number) => { const i = mid.p.findIndex((p) => p[1] <= y); return mid.d[i < 0 ? mid.d.length - 1 : i]; };
    /** A string of uneven dots. `gone` leaves the end sparser. */
    const string = (pts: V[], d0: number, light: number, sparse = 1) => {
      const l = w.run(pts, 0.006, 0.003, d0);
      for (let d = 0; d < l.long;) {
        const f = d / l.long, q = l.at(f);
        if (rnd() > 0.12 + 0.3 * f * sparse) speck(add(q.p, ball(rnd), 0.0045 * rnd()), q.d, 0.5 + 0.75 * rnd() ** 2, light * (0.45 + 0.55 * rnd()));
        if (rnd() < 0.16) speck(add(q.p, ball(rnd), 0.016 * rnd()), q.d, 0.45, light * 0.45);
        d += 0.0065 + 0.011 * rnd() * (1 + f * sparse);
      }
      return l;
    };
    for (const s of [-1, 1]) {
      const j = (k: number) => (rnd() - 0.5) * k;
      // Broad across the shoulders and the ribs, a little fuller at the neck.
      const broad = (y: number) => 1.28 + 0.5 * Math.max(0, Math.min(1, (0.5 - y) / 0.3));
      const side = (pts: number[][]) => pts.map((p, i): V => [(p[0] * broad(p[1]) + (i ? j(0.014) : 0)) * s, p[1] + (i ? j(0.012) : 0), p[2] * 1.35]);
      // Down both sides of the neck and out over the shoulder, where they fade.
      string(side([[0.13, 0.8, 0.02], [0.115, 0.62, 0], [0.12, 0.44, -0.02], [0.22, 0.29, -0.05], [0.4, 0.16, -0.05], [0.55, 0.06, -0.01], [0.6, -0.06, 0.02]]), 0.42, 0.95);
      string(side([[0.085, 0.79, 0.04], [0.08, 0.6, 0.02], [0.1, 0.42, 0], [0.19, 0.26, -0.04], [0.33, 0.13, -0.07], [0.45, 0, -0.06], [0.5, -0.16, -0.03]]), 0.44, 0.9);
      string(side([[0.1, 0.5, -0.03], [0.14, 0.34, -0.05], [0.27, 0.22, -0.06], [0.44, 0.13, -0.04], [0.56, -0.01, 0.01], [0.61, -0.18, 0.04]]), 0.74, 0.8);
      string(side([[0.12, 0.38, -0.03], [0.17, 0.22, -0.05], [0.19, 0.04, -0.07], [0.18, -0.14, -0.08]]), 0.85, 0.75);
      string(side([[0.17, 0.3, -0.05], [0.24, 0.14, -0.08], [0.25, -0.02, -0.1], [0.3, -0.13, -0.09], [0.38, -0.12, -0.06]]), 0.95, 0.65);
      string(side([[0.25, 0.24, -0.06], [0.34, 0.08, -0.08], [0.38, -0.1, -0.08], [0.44, -0.24, -0.04], [0.43, -0.4, 0]]), 1.05, 0.7);
      string(side([[0.3, 0.2, -0.05], [0.42, 0.06, -0.06], [0.49, -0.1, -0.04], [0.53, -0.28, 0.01], [0.5, -0.45, 0.05]]), 1.08, 0.7);
      // Small hooks where the neck starts.
      for (const y of [0.66, 0.6]) string([[0.02 * s, y, -0.05], [0.06 * s, y + 0.012, -0.05], [0.1 * s, y + 0.035, -0.02]], dAt(y), 0.9, 0);
      // The ribs: faint arcs that leave the back and come down the sides.
      for (let i = 0; i < 9; i++) {
        const y = 0.02 - i * 0.118, r = 0.5 * Math.sin(1.05 + i * 0.105) * (1 - i * 0.045), drop = 0.26 + 0.012 * i;
        string(side([[0.07, y, -0.1], [r * 0.5, y + 0.012, -0.15], [r * 0.82, y - drop * 0.3, -0.08], [r, y - drop * 0.72, 0.02], [r * 0.97, y - drop * 1.12, 0.1]]), dAt(y) + 0.1, 0.64 - i * 0.012);
      }
      // Short strands low in the back.
      for (let i = 0; i < 3; i++) string(side([[0.07, -0.86 - i * 0.12, -0.08], [0.14 - i * 0.01, -0.93 - i * 0.12, -0.08], [0.2 - i * 0.03, -1.05 - i * 0.1, -0.05]]), dAt(-0.86 - i * 0.12) + 0.08, 0.5);
    }
  }

  const spare = dust.length;
  // The same back in lines: a cord of long fibres that spreads out at the end, with a pair of nerves at every joint.
  const FIBRES = 16;
  for (let i = 0; i < FIBRES; i++) {
    const a0 = (i / FIBRES) * Math.PI * 2, q = i % 3 ? 0.86 : 0.4, till = i % 4 ? 0.9 + 0.1 * rnd() : 0.72 + 0.12 * rnd(), pts: V[] = [], off = rnd() * 40;
    for (let k = 0; k <= 24; k++) { const t = (k / 24) * till, s = mid.at(t), R = wide(t) * q * (1 + 1.6 * Math.max(0, t - 0.86)), a = a0 + 0.5 * noise(t * 5, off, 0); pts.push([s.p[0] + R * Math.cos(a), s.p[1], s.p[2] + R * Math.sin(a) * 0.8]); }
    w.run(pts, 0.0055, 0.003, START, 0.014);
  }
  for (const t of joints) for (const s of [-1, 1]) {
    const o = mid.at(t), R = wide(t), out = R * 1.3 + 0.03;
    for (const lift of [0, 0.012]) w.run([0, 0.35, 0.7, 1].map((f): V => [o.p[0] + s * (R * 0.2 + f * out), o.p[1] + lift * (1 - f) - 0.034 * f ** 1.3, o.p[2] - 0.02 * (1 - f)]), 0.008, 0.003, o.d, 0.015);
  }

  // The brain faces away from you here and keeps the patches it has on its own. A few entries run on down the column.
  const down = Math.round(n * 0.09), over = skinned ? Math.min(Math.round(n * 0.52), n - down - 1) : 0, top = growingBrain(n - down - over);
  const pos = new Float32Array(n * 3), lay = new Float32Array(n * 3), shade = new Float32Array(n).fill(0.9), at = new Float32Array(down), reach: [number, number][] = [];
  lay.set(top.pos); shade.set(top.shade);
  // From behind it is one round head: the cleft on top is filled in and the sides are full.
  const head = (x: number, y: number, z: number): V => { const cleft = y > 0 ? 0.17 * Math.exp(-((z / 0.2) ** 2)) * Math.min(1, y * 2.2) : 0; return [z * K * 1.12 + HEAD[0], (y + cleft) * K * 1.08 + HEAD[1], x * K * 0.86 + HEAD[2]]; };
  for (let i = 0; i < top.n; i++) pos.set(head(top.pos[i * 3], top.pos[i * 3 + 1], top.pos[i * 3 + 2]), i * 3);
  const crown: V = [0, HEAD[1] + K * 0.75, 0];
  // Pale specks between the entries, thickest low on the head where the column starts.
  const fill = brainCloud(3400);
  for (let i = 0; i < fill.n; i++) {
    const y = fill.pos[i * 3 + 1], low = Math.max(0, Math.min(1, (0.15 - y) / 0.6));
    if (rnd() > 0.35 + 0.65 * low) continue;
    const p = add(head(fill.pos[i * 3], y, fill.pos[i * 3 + 2]), ball(rnd), 0.012 * rnd());
    speck(p, len(sub(p, crown)) * 0.8, 0.5 + 0.55 * rnd(), 0.3 + 0.5 * low * rnd());
  }
  for (let i = 0; i < down; i++) {
    const s = inside(((i + rnd()) / down) ** 1.15 * 0.98, 0.85), from = Math.floor(rnd() * top.n) * 3;
    pos.set(s.p, (top.n + i) * 3); at[i] = s.d;
    lay.set([top.pos[from], top.pos[from + 1], top.pos[from + 2]], (top.n + i) * 3);
  }
  if (skinned) {
    // The back itself, from the neck to the waist. It lies just over the nerves and fills the space between them.
    const EDGE = [[0.6, 0.15], [0.45, 0.2], [0.34, 0.34], [0.24, 0.58], [0.14, 0.82], [0.02, 0.98], [-0.12, 1.04], [-0.26, 1.0], [-0.42, 0.88], [-0.6, 0.79], [-0.8, 0.72], [-1.0, 0.66], [-1.2, 0.64], [-1.42, 0.67]];
    const half = (y: number) => { const i = Math.max(1, EDGE.findIndex((e) => e[0] <= y)), [a, b] = [EDGE[i - 1], EDGE[i]], t = (a[0] - y) / (a[0] - b[0]); return lerp(a[1], b[1], t * t * (3 - 2 * t)); };
    const bump = (x: number, y: number, cx: number, cy: number, w: number, h: number) => Math.exp(-(((Math.abs(x) - cx) / w) ** 2) - ((y - cy) / h) ** 2);
    /** How deep the back lies: a groove down the middle with a long muscle on each side, shoulder blades, and sides that curve away. */
    const deep = (x: number, y: number) => {
      const s = Math.min(1, Math.abs(x) / half(y)), low = Math.max(0, Math.min(1, (0.45 - y) / 0.35));
      return -0.1 - 0.09 * low + (0.1 + 0.19 * low) * s ** 2.6 + 0.05 * low * Math.exp(-((x / 0.07) ** 2)) - 0.03 * low * bump(x, y, 0.15, -0.65, 0.09, 0.6) - 0.055 * bump(x, y, 0.46, -0.2, 0.17, 0.24) + 0.03 * bump(x, y, 0.3, -0.42, 0.07, 0.2) + 0.012 * noise(x * 3, y * 3, 4);
    };
    const offer = (r: Rnd): V | null => {
      const y = lerp(-1.4, 0.56, r()), x = (r() * 2 - 1) * 1.06, w = half(y) * (1 + 0.03 * noise(y * 6, Math.sign(x) * 5, 2));
      // It thins out at the waist and towards the sides, so nothing looks cut off.
      const foot = -1.24 + 0.16 * (x / w) ** 2 + 0.13 * noise(x * 7, 3, 1) + 0.1 * noise(x * 23, 7, 1);
      if (Math.abs(x) > w || y < foot || r() > (y - foot) / 0.3 + 0.15 || r() > (1 - Math.abs(x) / w) / 0.07 + 0.25) return null;
      return [x, y, deep(x, y)];
    };
    const from: V = [0, 0.6, -0.1], far = (p: V) => START + len(sub(p, from)) * 0.8;
    const c = scatter(over, 71, (r) => { const p = offer(r); return p && { p, s: 1 }; }, 2);
    for (let i = 0; i < over; i++) {
      const p: V = [c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2]], k = top.n + down + i;
      pos.set(p, k * 3); reach.push([k, far(p)]);
      // Laid flat over the brain's own patches, so every project keeps one stretch of the back.
      lay.set([p[0] * 0.8, 0.16 + (p[1] + 0.42) * 0.5, 0.42], k * 3);
    }
    // Fine specks in the colour of the notes beside them, lit from one side to bring out the shape.
    for (const q of scatter(13000, 72, (r) => { const p = offer(r); return p && { p, s: 1 }; }, 0.8).pos.reduce<V[]>((l, v, i) => { if (i % 3) l[l.length - 1].push(v); else l.push([v] as unknown as V); return l; }, [])) {
      const e = 0.012, f = unit([(deep(q[0] + e, q[1]) - deep(q[0] - e, q[1])) / (2 * e), (deep(q[0], q[1] + e) - deep(q[0], q[1] - e)) / (2 * e), -1]), lit = Math.max(0, f[0] * -0.16 + f[1] * 0.42 - f[2] * 0.88), low = Math.max(0, Math.min(1, (q[1] + 1.3) / 0.5));
      dust.push([q[0], q[1], q[2], far(q), 0.55 + 0.35 * rnd(), (0.2 + 0.95 * lit ** 3 * (0.7 + 0.6 * rnd())) * (0.3 + 0.7 * low), 0, 0, 0, 1]);
    }
  }
  const body = finish({ pos, shade, gap: top.gap * K * 1.5 }, w.done(), (p) => len(sub(p, crown)) * 0.8, 0, lay, dust, undefined, trunkOf(mid, (t) => wide(t) * 1.15));
  body.spare = spare; body.rim = top.rim;
  body.along.set(at, top.n);
  for (const [k, d] of reach) body.along[k] = d;
  return body;
}

// ---- organs ----

/** One speck of a surface: place, distance travelled, size, brightness, and the way it faces. */
const speck = (p: V, d: number, size: number, bright: number, face?: V): number[] => [p[0], p[1], p[2], d, size, bright, ...(face ?? [])];
/** Covers a solid's skin with evenly spaced specks. Those on the far side stay hidden, so it reads as solid. */
function coat(f: Solid, offer: (r: Rnd) => V | null, n: number, seed: number, travel: (p: V) => number, look: (p: V, face: V) => number, start = 1.7): number[][] {
  const faces: V[] = [], c = scatter(n, seed, (r) => { const p = offer(r); return p && look(p, [0, 0, 1]) > 0 ? { p, s: 1 } : null; }, start), rnd = random(seed);
  for (let i = 0; i < n; i++) faces.push(slope(f, [c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2]]));
  return faces.map((face, i) => { const p: V = [c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2]]; return speck(p, travel(p), 0.6 + 0.35 * rnd(), look(p, face) * (0.8 + 0.4 * rnd()), face); });
}
/** A ring of specks, such as the open end of a vessel. */
function ring(c: V, x: V, y: V, r: number, n: number, d: number, bright: number, face?: V): number[][] {
  return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return speck(add(add(c, x, r * Math.cos(a)), y, r * Math.sin(a)), d, 0.8, bright, face); });
}

function heart(n: number): Body {
  // Two full chambers that end in one round, blunt tip, with the smaller chambers sitting on top.
  const muscle: Solid = (p) => {
    let d = smin(orb([0.13, -0.07, -0.01], [0.49, 0.5, 0.46])(p), orb([0.25, -0.43, 0.06], [0.32, 0.31, 0.31])(p), 0.24);
    d = smin(d, tube([[-0.21, 0.03, 0.13], [0.1, -0.36, 0.17]], 0.36, 0.25)(p), 0.1);
    d = smin(d, orb([-0.43, 0.29, 0.0], [0.25, 0.28, 0.26])(p), 0.09);
    d = smin(d, orb([0.27, 0.37, -0.12], [0.29, 0.21, 0.26])(p), 0.09);
    return smin(d, orb([0.4, 0.27, 0.14], [0.15, 0.13, 0.15])(p), 0.07) + 0.012 * noise(p[0] * 5, p[1] * 5, p[2] * 5);
  };
  const vessels = [
    pipe(bent([[-0.07, 0.25, 0.06], [-0.12, 0.6, 0.1], [0.02, 0.85, 0.0], [0.24, 0.79, -0.14], [0.31, 0.45, -0.24]], 12), 0.145, 0.115),
    pipe(bent([[0.1, 0.22, 0.24], [0.11, 0.49, 0.24], [0.24, 0.64, 0.07], [0.52, 0.64, -0.08]], 10), 0.135, 0.09),
    pipe([[-0.42, 0.35, 0], [-0.38, 1.0, -0.02]], 0.105, 0.1),
    pipe([[-0.06, 0.85, 0.02], [-0.13, 1.2, 0.03]], 0.06), pipe([[0.05, 0.92, -0.02], [0.05, 1.2, -0.02]], 0.05), pipe([[0.18, 0.88, -0.08], [0.24, 1.2, -0.08]], 0.05),
  ];
  const all: Solid = (p) => vessels.reduce((d, v) => smin(d, v(p), 0.05), muscle(p));
  // The vessels thin out towards their ends, so nothing looks cut off.
  const kept = (p: V) => {
    const left = p[0] > 0.3 && p[1] > 0.5 ? (0.56 - p[0]) / 0.2 : p[0] < -0.25 ? (0.92 - p[1]) / 0.34 : (1.12 - p[1]) / 0.3;
    return Math.max(0, Math.min(1, left));
  };
  const travel = (p: V) => 0.3 + Math.max(0, 0.45 - p[1]) * 1.05 + Math.max(0, p[1] - 0.45) * 0.5;
  const w = new Wires(), rnd = random(21);
  const lay = (p: V) => skin(all, p, 0.006, 2);
  const path = (pts: V[], w0: number, twigs: number, size: number) => { const l = w.run(bent(pts, 22).map((p) => skin(all, p, 0.006)), w0, w0 * 0.3, 0.5); w.sprout(l, twigs, size, rnd, 1, 0.08, lay); };
  path([[0.13, 0.26, 0.42], [0.2, 0.05, 0.5], [0.3, -0.3, 0.42], [0.34, -0.68, 0.22]], 0.026, 15, 0.36);
  path([[-0.12, 0.3, 0.45], [-0.4, 0.08, 0.45], [-0.5, -0.12, 0.2], [-0.3, -0.42, 0], [0.05, -0.62, -0.1]], 0.024, 13, 0.32);
  path([[0.14, 0.24, 0.4], [0.46, 0.14, 0.2], [0.54, -0.04, -0.05], [0.46, -0.3, -0.25]], 0.022, 11, 0.32);
  path([[-0.5, 0.1, -0.1], [-0.2, 0.0, -0.46], [0.1, -0.2, -0.46], [0.3, -0.62, -0.1]], 0.018, 9, 0.3);
  const offer = onSkin(all, [-0.75, -0.8, -0.55], [0.68, 1.2, 0.6]);
  // The fibres of the muscle wind around it.
  const grain = (p: V) => p[1] > 0.42 ? 0.62 : 0.56 + 0.2 * Math.sin(30 * (p[1] + 0.32 * Math.atan2(p[2], p[0] - 0.1)) + 3 * noise(p[0] * 3, p[1] * 3, p[2] * 3));
  const dust = coat(all, offer, 7000, 5, travel, (p) => (grain(p) + 0.22) * kept(p), 1.35);
  const strands = w.done();
  const c = scatter(n, 3, (r) => { const p = offer(r); return p && r() < kept(p) ** 1.5 ? { p, s: 0.9 } : null; }, 5);
  return finish(c, strands, travel, -1, null, [...dust, ...facing(sprinkle(strands), all)]);
}
/** Gives strings that lie on a solid the way its skin faces, so the far side stays hidden. */
const facing = (loose: number[][], f: Solid) => loose.map((q) => [q[0], q[1], q[2], q[3], q[4], Math.min(1.2, q[5] * 1.35), ...slope(f, [q[0], q[1], q[2]])]);

function lungs(n: number): Body {
  const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
  // Height, outer edge, inner edge and depth. A narrow top leans inwards, and the outer edge keeps widening down to a thin rim.
  const SHAPE = [[0.873, 0.3, 0.23, 0.02], [0.802, 0.43, 0.165, 0.12], [0.649, 0.58, 0.12, 0.21], [0.425, 0.73, 0.1, 0.3], [0.142, 0.85, 0.115, 0.36], [-0.177, 0.93, 0.15, 0.39], [-0.496, 0.97, 0.15, 0.41], [-0.779, 0.965, 0.15, 0.4], [-1.18, 0.88, 0.15, 0.37]];
  const at = (y: number, k: number) => {
    let i = 0; while (i < SHAPE.length - 2 && y < SHAPE[i + 1][0]) i++;
    const t = Math.min(1, (SHAPE[i][0] - y) / (SHAPE[i][0] - SHAPE[i + 1][0]));
    const a = SHAPE[Math.max(0, i - 1)][k], b = SHAPE[i][k], c = SHAPE[i + 1][k], d = SHAPE[Math.min(SHAPE.length - 1, i + 2)][k];
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  };
  const side = (s: number) => {
    const wide = 1.01;
    // Both lungs have the same shallow hollow for the heart, and sit on a dome that is higher in the middle and at the front.
    const heart = orb([-0.06, -0.31, 0.2], [0.31, 0.4, 0.8]);
    const floor = orb([0.38, -1.28, 0.1], [0.74, 0.64, 0.78]);
    const section: Solid = (q) => {
      const y = Math.min(q[1], 0.873), out = at(y, 1), inn = at(y, 2), cx = inn + 0.36 * (out - inn), w = out - cx, k = Math.hypot((q[0] - cx) / w, (q[2] + 0.04) / at(y, 3));
      return Math.max((k - 1) * w, q[1] - 0.873);
    };
    const place = (p: V): V => [(p[0] * s) / wide, p[1], p[2]];
    const solid: Solid = (p) => {
      const q = place(p);
      let d = section(q) * 0.85;
      d = smax(d, at(Math.min(q[1], 0.873), 2) - q[0], 0.05);
      d = smax(d, -heart(q), 0.09);
      d = smax(d, -floor(q), 0.13);
      return d + 0.024 * noise(p[0] * 3.4 + s, p[1] * 3.4, p[2] * 3.4) + 0.006 * noise(p[0] * 11, p[1] * 11, p[2] * 11);
    };
    /** How far a point is from the edge that runs around the base. */
    const rim = (p: V) => { const q = place(p); return Math.abs(section(q) * 0.85 + floor(q)); };
    return { solid, rim };
  };
  const L = side(1), R = side(-1);
  const both: Solid = (p) => (p[0] > 0 ? L : R).solid(p);
  /** How far a point is from the nearest crease between two lobes. */
  const crease = (p: V) => {
    const wave = 0.05 * Math.sin(p[0] * 5 + p[2] * 4), slant = Math.abs(p[1] + 0.14 - p[2] * 0.95 + wave) * 0.75;
    return p[0] < 0 && p[2] > -0.05 ? Math.min(slant, Math.abs(p[1] - 0.1 + p[2] * 0.1 + wave * 0.8)) : slant;
  };
  const travel = (p: V) => 0.62 + len(sub(p, [0, 0.16, 0])) * 1.15;
  const w = new Wires(), rnd = random(12);
  // The windpipe is short: a few soft, uneven rings on a thin wall that splits into the two main branches.
  const windpipe: number[][] = [];
  const airway = (pts: V[], rings: number, r0: number, r1: number, from: number) => {
    const l = new Line(bent(pts, 24), 0, 0, from);
    for (let i = 0; i < rings; i++) {
      const s = l.at((i + 0.5) / rings), side = unit(cross(s.dir, [0, 0, 1])), out = cross(side, s.dir), r = lerp(r0, r1, (i + 0.5) / rings) * (1 + 0.05 * (rnd() - 0.5)), lean = 0.012 * (rnd() - 0.5);
      for (let k = 0; k < 46; k++) {
        if (rnd() < 0.3) continue;
        const a = -0.3 * Math.PI + (k / 45) * 1.6 * Math.PI, face = unit(add(add([0, 0, 0], side, Math.cos(a)), out, Math.sin(a) * (out[2] < 0 ? -1 : 1)));
        windpipe.push(speck(add(add(add(s.p, face, r), s.dir, lean * Math.cos(a) + 0.013 * (rnd() - 0.5)), ball(rnd), 0.003), s.d, 0.65 + 0.35 * rnd(), 0.72 + 0.4 * rnd(), face));
      }
      for (let k = 0; k < 44; k++) { const e = l.at((i + rnd()) / rings), a = rnd() * Math.PI * 2, face = unit(add(add([0, 0, 0], side, Math.cos(a)), out, Math.sin(a))); windpipe.push(speck(add(e.p, face, r * 0.97), e.d, 0.55, 0.6, face)); }
    }
  };
  airway([[0.004, 0.96, 0.03], [-0.004, 0.65, 0.01], [0, 0.36, 0]], 7, 0.066, 0.072, 0);
  for (const s of [1, -1]) airway([[s * 0.02, 0.36, 0], [s * 0.13, 0.25, -0.01], [s * 0.28, 0.14, -0.02]], 5, 0.058, 0.044, 0.56);
  // The airways reach every part of the lung: points spread evenly inside it are joined, nearest first, into one tree.
  for (const [s, f] of [[1, L.solid], [-1, R.solid]] as [number, Solid][]) {
    const main = w.run([[s * 0.2, 0.2, -0.01], [s * 0.25, 0.165, -0.015], [s * 0.3, 0.125, -0.02]], 0.04, 0.036, 0.78).end();
    const inside = scatter(330, 40 + s, (r) => { const p: V = [s * (0.1 + 0.9 * r()), -1.12 + 2 * r(), (r() - 0.5) * 0.84]; return f(p) < -0.035 ? { p, s: 1 } : null; }, 5);
    const nodes: { p: V; up: number; far: number; load: number }[] = [{ p: main.p, up: -1, far: 0, load: 0 }];
    const ends = Array.from({ length: 330 }, (_, i): V => [inside.pos[i * 3], inside.pos[i * 3 + 1], inside.pos[i * 3 + 2]]).sort((a, b) => len(sub(a, main.p)) - len(sub(b, main.p)));
    for (const p of ends) {
      let up = 0, best = Infinity;
      nodes.forEach((q, i) => { const cost = len(sub(p, q.p)) + 0.3 * q.far; if (cost < best) { best = cost; up = i; } });
      nodes.push({ p, up, far: nodes[up].far + len(sub(p, nodes[up].p)), load: 0 });
    }
    for (let i = nodes.length - 1; i > 0; i--) { nodes[i].load++; nodes[nodes[i].up].load += nodes[i].load; }
    const lines: { p: V; dir: V; d: number }[] = [main];
    const fat = (load: number) => Math.max(0.0045, 0.034 * (load / nodes[0].load) ** 0.45);
    nodes.forEach((q, i) => {
      if (!i) return;
      const from = lines[q.up], far = len(sub(q.p, from.p));
      const bend = add(add(mixV(from.p, q.p, 0.5), from.dir, far * 0.16), ball(rnd), far * 0.07);
      lines[i] = w.run(bent([from.p, bend, q.p], 5), fat(nodes[q.up].load > q.load * 3 ? q.load : (q.load + nodes[q.up].load) / 2), fat(q.load), from.d).end();
    });
  }
  const offer = onSkin(both, [-1.06, -1.12, -0.5], [1, 0.93, 0.5]);
  const dust = coat(both, offer, 7600, 9, travel, (p) => { const c = crease(p); return c < 0.03 ? 0 : 0.74 + 0.2 * noise(p[0] * 9, p[1] * 9, p[2] * 9); });
  // Fine lines along the creases and around the base close the shape.
  const fine = (dist: (p: V) => number, count: number, seed: number) => coat(both, (r) => {
    let p: V = [2.06 * r() - 1.06, -1.12 + 1.8 * r(), r() - 0.5];
    if (dist(p) > 0.03 || Math.abs(both(p)) > 0.1) return null;
    p = skin(both, p, 0, 3);
    return dist(p) < 0.007 && Math.abs(both(p)) < 0.01 ? p : null;
  }, count, seed, travel, () => 0.95, 0.3);
  dust.push(...fine(crease, 620, 14), ...fine((p) => (p[0] > 0 ? L : R).rim(p), 620, 15));
  const strands = w.done();
  const c = scatter(n, 8, (r) => { const p = offer(r); return !p || crease(p) < 0.03 ? null : { p, s: 0.85 }; }, 5);
  const b = finish(c, strands, travel, 0, null, [...dust, ...windpipe, ...sprinkle(strands).map((q) => [...q.slice(0, 4), q[4] * 1.12, q[5] * 1.9])]);
  // The nearer lung looks larger as it turns, so it needs some room.
  return { ...b, tall: b.tall * 1.07 };
}

function eye(n: number): Body {
  const w = new Wires(), rnd = random(14);
  const R = 0.8, IRIS = 0.47, PUPIL = 0.19;
  const front = Math.sqrt(R * R - IRIS * IRIS), at = (q: number, a: number): V => [q * Math.cos(a), q * Math.sin(a), front - 0.05 + 0.05 * (q / IRIS) ** 2];
  const root: V[] = [[-0.13, 0.02, -0.76], [-0.16, 0.0, -0.92], [-0.21, -0.03, -1.05], [-0.28, -0.05, -1.18], [-0.35, -0.08, -1.31]];
  for (let i = 0; i < 26; i++) { const a = i * 2.39996, r = 0.1 * Math.sqrt((i + 0.5) / 26); w.run(root.map((p, k): V => { const q = r * (1 + 0.16 * Math.max(0, k - 2) ** 1.5); return add(p, [q * Math.cos(a), q * Math.sin(a), 0]); }), 0.01, 0.0015, 1.55); }
  // Vessels spread from where the nerve leaves, hugging the ball until they thin out near the iris.
  const hug = (p: V): V => { const u = unit(p); return [u[0] * R, u[1] * R, u[2] * R]; };
  for (let i = 0; i < 11; i++) {
    const a = i * 0.571 + 0.2, pts: V[] = [];
    for (let k = 0; k <= 7; k++) { const t = 0.12 + k * 0.31; pts.push(hug([Math.sin(t) * Math.cos(a + 0.1 * k), Math.sin(t) * Math.sin(a + 0.1 * k), -Math.cos(t)])); }
    w.sprout(w.run(pts, 0.014, 0.004, 0), 9, 0.3, rnd, 1, 0.15, hug);
  }
  for (const l of w.all) l.d = l.p.map((p) => 0.8 - p[2]);
  const strands = w.done(), F: V = [0, 0, 1], dust: number[][] = [];
  // Seen from the front, the ball hides everything behind it.
  // The nerve thins out into the dark, so nothing ends in a cut.
  const ebb = (z: number) => Math.max(0, Math.min(1, 1 - (-0.86 - z) / 0.42)) ** 1.3;
  for (const q of sprinkle(strands)) { if (rnd() > ebb(q[2])) continue; const u = unit([q[0], q[1], q[2]]); if (Math.hypot(q[0], q[1]) > IRIS + 0.03 || q[2] < 0) dust.push([...q, ...(Math.hypot(q[0], q[1], q[2]) > R + 0.02 ? ([0, 0, 0] as V) : u)]); }
  const white = scatter(4200, 5, (r) => { const u = ball(r); return u[2] > 0 && Math.hypot(u[0], u[1]) * R < IRIS + 0.03 ? null : { p: [u[0] * R, u[1] * R, u[2] * R], s: 1 }; }, 1.7);
  for (let i = 0; i < 4200; i++) { const p: V = [white.pos[i * 3], white.pos[i * 3 + 1], white.pos[i * 3 + 2]]; dust.push(speck(p, 0.8 - p[2], 0.7, 0.62 + 0.15 * rnd(), unit(p))); }
  // The iris: fine threads running out from the pupil, a wavy inner ring and a dark-edged rim.
  for (let i = 0; i < 230; i++) {
    const a = (i / 230) * Math.PI * 2, bright = 0.55 + 0.5 * rnd(), bend = 0.05 * (rnd() - 0.5), from = PUPIL + 0.012 + 0.03 * rnd() ** 2, to = IRIS - 0.03 - 0.05 * rnd() ** 2;
    for (let q = from; q < to; q += 0.0085 + 0.005 * rnd()) dust.push(speck(at(q, a + bend * Math.sin((q - PUPIL) * 14)), 0.3 + (IRIS - q), 0.62, bright * (0.8 + 0.35 * rnd()), F));
    const c = PUPIL + 0.075 + 0.014 * Math.sin(a * 11) + 0.008 * Math.sin(a * 23);
    for (let k = 0; k < 2; k++) dust.push(speck(at(c + 0.012 * rnd(), a + 0.02 * rnd()), 0.5, 0.8, 1.15, F));
  }
  for (const [r, m, b] of [[PUPIL, 210, 1.3], [PUPIL + 0.008, 210, 1], [IRIS, 380, 1.3], [IRIS + 0.012, 380, 1.1], [IRIS - 0.014, 330, 0.9]]) for (let i = 0; i < m; i++) dust.push(speck(at(r, (i / m) * Math.PI * 2), 0.3 + IRIS - r, 0.85, b, F));
  // Light caught on the wet front of the eye.
  for (let i = 0; i < 150; i++) { const x = rnd() * 2 - 1, y = rnd() * 2 - 1; if (Math.hypot(x, y) < 1) dust.push(speck([-0.115 + 0.062 * x - 0.02 * y, 0.135 + 0.05 * y, front + 0.12], 0.3, 1.25, 1.7, F)); }
  // Most of the record sits in the iris, in rings, so the pupil always stands out.
  // Behind the middle there are fewer and fewer of them, and the last ones follow the vessels to the nerve.
  const vein = around(w.all, 1.1);
  const c = scatter(n, 6, (r) => {
    const part = r();
    if (part > 0.9) { const p = vein(r); return p[2] > -0.05 || r() > ebb(p[2]) ? null : { p, s: 0.7 }; }
    if (part < 0.36) { const q = Math.sqrt(lerp((PUPIL + 0.045) ** 2, (IRIS - 0.035) ** 2, r())); return { p: at(q, r() * Math.PI * 2), s: 1 }; }
    const u = ball(r), q = Math.hypot(u[0], u[1]) * R;
    const t = Math.max(0, (0.12 - u[2]) / 1.12), some = (1 - t) ** 2.1;
    return r() > some || (u[2] > 0 && q < IRIS + 0.07) ? null : { p: [u[0] * R, u[1] * R, u[2] * R], s: 0.7, g: Math.min(3.4, 1 / Math.sqrt(some)) };
  }, 5);
  return finish(steady(c), strands, (p) => 0.8 - p[2], -1, null, dust);
}

// ---- cells ----

/** Dots around a set of fibres, thicker near the start. */
const around = (lines: Line[], fat: number) => {
  const ends: number[] = []; let sum = 0;
  for (const l of lines) ends.push(sum += l.long);
  return (r: Rnd): V => {
    const at = r() * sum, l = lines[ends.findIndex((e) => e >= at)] ?? lines[0], s = l.at(r());
    return add(s.p, ball(r), Math.max(0.004, s.w * fat));
  };
};

function neuron(n: number): Body {
  const w = new Wires(), rnd = random(17);
  const C: V = [-0.62, 0.1, 0];
  const soma: Solid = (p) => orb(C, [0.2, 0.19, 0.18])(p) + 0.018 * noise(p[0] * 9, p[1] * 9, p[2] * 9);
  const tree = (from: { p: V; d: number }, dir: V, size: number, wide: number, deep: number) => {
    let p = from.p, d = dir; const pts: V[] = [p];
    for (let k = 0; k < 4; k++) { d = unit(add(d, ball(rnd), 0.3)); p = add(p, d, size / 4); pts.push(p); }
    const l = w.run(pts, wide, wide * 0.6, from.d), e = l.end();
    if (deep) for (const s of [-1, 1]) tree(e, unit(add(e.dir, ball(rnd), 0.75 + 0.1 * s)), size * (0.68 + 0.16 * rnd()), wide * 0.6, deep - 1);
    if (deep > 1) tree(l.at(0.5), unit(add(e.dir, ball(rnd), 0.95)), size * 0.6, wide * 0.42, deep - 2);
  };
  for (const d of [[-1, 0.25, 0.2], [-0.7, 0.9, -0.2], [-0.1, 1, 0.35], [-0.85, -0.55, 0.3], [-0.3, -1, -0.25], [0.45, 0.85, -0.45], [0.2, -0.9, 0.5], [-0.7, 0.1, -0.9]] as V[]) { const u = unit(d); tree({ p: add(C, u, 0.13), d: 0.12 }, u, 0.36, 0.05, 3); }
  const twig = w.all.slice();
  const axon = w.run([add(C, [0.12, 0, 0]), [-0.2, 0.0, 0.02], [0.2, -0.07, -0.02], [0.6, 0.03, 0.02], [1.02, -0.03, 0]], 0.024, 0.018, 0.12);
  // Sheaths around the long fibre, with bare gaps between.
  const sheaths = Array.from({ length: 6 }, (_, i) => 0.17 + i * 0.137);
  const tips: V[] = [], before = w.all.length;
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, e = axon.end(), far: V = [1.4 + 0.12 * rnd(), -0.03 + 0.38 * Math.sin(a) * (0.5 + 0.5 * rnd()), 0.34 * Math.cos(a)];
    const l = w.run([e.p, add(e.p, [0.12, (far[1] + 0.03) * 0.3, far[2] * 0.3]), far], 0.014, 0.008, e.d);
    tips.push(far);
    const m = l.at(0.55), more: V = add(m.p, [0.16, (rnd() - 0.5) * 0.24, (rnd() - 0.5) * 0.24]);
    w.run([m.p, add(m.p, [0.07, 0.01, 0]), more], 0.01, 0.006, m.d); tips.push(more);
  }
  const fibre = around([...twig, ...w.all.slice(before)], 0.8);
  const shell = onSkin(soma, [-0.86, -0.12, -0.22], [-0.38, 0.33, 0.22], 0.03);
  const c = scatter(n, 4, (r) => {
    const k = r();
    if (k < 0.14) { const p = shell(r); return p && { p, s: 1 }; }
    if (k < 0.17) return { p: add(C, ball(r), 0.075), s: 1 };
    if (k < 0.5) {
      const u = r(), s = axon.at(sheaths[Math.floor(r() * 6)] + u * 0.112), e = ball(r), fat = 0.062 * Math.sqrt(Math.max(0.05, 1 - (2 * u - 1) ** 6));
      const side = unit(sub(e, [s.dir[0] * (e[0] * s.dir[0] + e[1] * s.dir[1] + e[2] * s.dir[2]), s.dir[1] * (e[0] * s.dir[0] + e[1] * s.dir[1] + e[2] * s.dir[2]), s.dir[2] * (e[0] * s.dir[0] + e[1] * s.dir[1] + e[2] * s.dir[2])]));
      return { p: add(s.p, side, fat), s: 1 };
    }
    if (k < 0.58) return { p: add(tips[Math.floor(r() * tips.length)], ball(r), 0.032), s: 1 };
    return { p: fibre(r), s: 0.8 };
  }, 3);
  return finish(c, w.done(), (p) => Math.max(0, len(sub(p, C)) * 1.02));
}

function net(n: number): Body {
  const w = new Wires(), rnd = random(40);
  const at: V[] = [];
  let far = 0.62;
  while (at.length < 15) {
    const u = ball(rnd), k = Math.cbrt(rnd()), p: V = [u[0] * 1.15 * k, u[1] * 0.78 * k, u[2] * 0.8 * k];
    if (at.every((q) => len(sub(p, q)) > far)) at.push(p); else far *= 0.9995;
  }
  at.sort((a, b) => a[0] - b[0]);
  const from = at[0], d = (p: V) => len(sub(p, from)) * 1.05;
  const linked = new Set<string>();
  at.forEach((p, i) => {
    const near = at.map((q, j) => ({ q, j, l: len(sub(p, q)) })).filter((x) => x.j !== i).sort((a, b) => a.l - b.l).slice(0, 4);
    for (const { q, j, l } of near) {
      const key = [Math.min(i, j), Math.max(i, j)].join();
      if (linked.has(key)) continue;
      linked.add(key);
      const [a, b] = d(p) < d(q) ? [p, q] : [q, p];
      const line = w.run([a, add(mixV(a, b, 0.33), ball(rnd), l * 0.12), add(mixV(a, b, 0.67), ball(rnd), l * 0.12), b], 0.014, 0.01, d(a));
      w.sprout(line, 5, 0.13, rnd, 1, 0.12);
    }
    for (let k = 0; k < 7; k++) { const u = unit(add(fib(k, 7), ball(rnd), 0.5)); const l = w.run([add(p, u, 0.05), add(add(p, u, 0.14), ball(rnd), 0.03), add(add(p, u, 0.26), ball(rnd), 0.07)], 0.018, 0.004, d(p)); w.sprout(l, 4, 0.12, rnd, 1, 0.3); }
  });
  const fibre = around(w.all, 0.7);
  const c = scatter(n, 2, (r) => {
    if (r() < 0.5) { const p = at[Math.floor(r() * at.length)]; return { p: add(p, ball(r), r() < 0.7 ? 0.105 : 0.055), s: 1 }; }
    return { p: fibre(r), s: 0.8 };
  }, 3);
  return finish(c, w.done(), d);
}

/**
 * A cell with its front cut away. Inside lie the nucleus with its thread and dense core, a long folded sheet dotted with
 * specks, a stack of curved sacs, power stations cut open along their length, two small barrels and loose bubbles.
 * It is modelled looking into the opening: x to the right, y up, z out towards the eye.
 */
function cell(n: number): Body {
  const rnd = random(23), CUT = 0.1, WALL = 0.045, dust: number[][] = [], fill: number[] = [];
  const Z = unit([-0.52, 0.24, 0.82]), X = unit(cross([0, 1, 0], Z)), Y = cross(Z, X);
  const turn = (p: V): V => add(add(add([0, 0, 0], X, p[0]), Y, p[1]), Z, p[2]);
  const travel = (p: V) => len(p), even = (i: number): [number, number] => [(0.5 + i * 0.7548776662) % 1, (0.5 + i * 0.5698402909) % 1];
  // Every part is remembered with its middle, so that a part as a whole takes the colour of one project.
  const parts: { c: V; tight: number; weight: number; at: V[] }[] = [], part = (c: V, tight: number, weight: number) => { parts.push({ c, tight, weight, at: [] }); return parts.length - 1; };
  const put = (p: V, size: number, bright: number, face: V | null, of = -1) => { const q = turn(p), f: V = face ? turn(face) : [0, 0, 0]; dust.push([...q, travel(q), size, bright, ...f, of >= 0 ? 1 : 0]); };
  const home = (of: number, p: V, face: V | null) => { parts[of].at.push(face ? add(p, face, 0.007) : p); };
  const tri = (...v: V[]) => { for (const p of v) fill.push(...turn(p)); };
  const both = (a: V, b: V, c: V, d: V) => { tri(a, b, c, a, c, d); tri(a, c, b, a, d, c); };
  const globe = (k: number) => new IcosahedronGeometry(1, k).getAttribute("position").array as ArrayLike<number>;
  const solid = (k: number, spot: (u: V) => V, keep: (p: V) => boolean = () => true) => { const g = globe(k); for (let i = 0; i < g.length; i += 9) { const t = [0, 3, 6].map((j) => spot(unit([g[i + j], g[i + j + 1], g[i + j + 2]]))); if (t.every(keep)) tri(...t); } };

  // The wall: not quite round, with shallow folds.
  const wall: Solid = (p) => (len([p[0] / 1.14, p[1] / 0.98, p[2] / 0.86]) - 1) * 0.96 + 0.075 * noise(p[0] * 1.5 + 4, p[1] * 1.5, p[2] * 1.5) + 0.02 * noise(p[0] * 5, p[1] * 5, p[2] * 5 + 9);
  const reach = (f: (r: number) => number) => { let lo = 0.4, hi = 1.5; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; } return lo; };
  const out = (u: V, off = 0): V => add([0, 0, 0], u, reach((r) => wall(add([0, 0, 0], u, r))) + off);
  const edge = (a: number, off = 0): V => { const r = reach((q) => wall([q * Math.cos(a), q * Math.sin(a), CUT])) + off; return [r * Math.cos(a), r * Math.sin(a), CUT]; };
  const outside = part([0, 0, 0], 1, 0.2);
  for (let i = 0; i < 26000; i++) {
    const u = unit(add(fib(i, 26000), ball(rnd), 0.009)), p = out(u); if (p[2] > CUT - 0.004) continue;
    const face = slope(wall, p), dent = noise(p[0] * 5, p[1] * 5, p[2] * 5 + 9), grain = noise(p[0] * 13, p[1] * 13, p[2] * 13);
    put(p, 0.75 + 0.3 * rnd(), Math.max(0.16, 0.56 - 1.1 * dent + 0.5 * grain), face, outside);
  }
  for (let i = 0; i < 5200; i++) { const p = out(fib(i, 5200), -WALL); if (p[2] < CUT - 0.004) { const f = slope(wall, p); put(p, 0.6, 0.32 + 0.12 * rnd(), [-f[0], -f[1], -f[2]]); } }
  // A bowl: where a triangle crosses the cut it is drawn up to the edge, and in front of that there is nothing.
  { const g = globe(24); for (let i = 0; i < g.length; i += 9) { const t = [0, 3, 6].map((j) => out(unit([g[i + j], g[i + j + 1], g[i + j + 2]]), -WALL / 2)); if (!t.some((p) => p[2] < CUT - 0.01)) continue; const [a, b, c] = t.map((p) => (p[2] < CUT - 0.008 ? p : add(edge(Math.atan2(p[1], p[0]), -WALL / 2), [0, 0, 1], -0.008))); tri(a, b, c, a, c, b); } }
  // The cut edge: two rows of heads with their tails between them.
  for (let i = 0; i < 620; i++) {
    const a = (i / 620) * Math.PI * 2;
    for (const off of [0, -WALL]) { put(edge(a, off), 1.05, 1.15, null); put(edge(a + 0.005, off + (off ? 0.006 : -0.006)), 0.8, 0.75, null); }
    for (const k of [0.3, 0.43, 0.57, 0.7]) put(edge(a, -WALL * k), 0.45, 0.4, null);
  }
  // Short fingers on the outside, in patches.
  for (let i = 0; i < 420; i++) {
    const u = unit(add(fib(i, 420), ball(rnd), 0.05)), p = out(u); if (p[2] > CUT - 0.05 || noise(u[0] * 1.7 + 8, u[1] * 1.7, u[2] * 1.7) < 0.04) continue;
    const f = slope(wall, p), lean = unit(add(f, ball(rnd), 0.35)), x = unit(cross(Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], f)), y = cross(f, x), long = 0.05 + 0.055 * rnd(), r = 0.012;
    for (let k = 0; k < 46; k++) {
      const [s, b] = even(k), t = s * 1.12, w = t > 1 ? Math.sqrt(Math.max(0, 1 - ((t - 1) / 0.12) ** 2)) : 1, side = add(add([0, 0, 0], x, Math.cos(b * 6.283) * w), y, Math.sin(b * 6.283) * w), face = unit(add(side, f, t > 1 ? 1 : 0.1));
      const q = add(add(p, mixV(f, lean, Math.min(1, t)), long * t), side, r); put(q, 0.8, 0.75 + 0.6 * t, face, outside); if (t > 0.8) home(outside, q, face);
    }
  }
  for (let i = 0; i < 900; i++) { const p = out(ball(rnd)); if (p[2] < CUT - 0.03) home(outside, p, slope(wall, p)); }

  // The nucleus, with a window in it.
  const N: V = [-0.24, 0.07, -0.07], INNER = 0.37, eye = unit([0.42, 0.16, 0.9]), WIDE = 0.4, core = part(N, 0.3, 0.17), thread = part(add(N, [0.02, 0, 0.05]), 0.2, 0.09);
  const dot3 = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], ball1 = (u: V, r = INNER): V => add(N, u, r * (1 + 0.05 * noise(u[0] * 1.8, u[1] * 1.8 + 5, u[2] * 1.8)));
  const pores = Array.from({ length: 84 }, (_, i) => unit(add(fib(i, 84), ball(rnd), 0.06)));
  for (let i = 0; i < 6200; i++) {
    const u = fib(i, 6200); if (dot3(u, eye) > WIDE) continue;
    const near = pores.reduce((m, q) => Math.min(m, len(sub(q, u))), 9); if (near < 0.045) continue;
    const p = ball1(u); put(p, 0.8, near < 0.085 ? 1.3 : 0.62 + 0.25 * rnd(), u, core); if (near > 0.1 && i % 3 === 0) home(core, p, u);
  }
  for (let i = 0; i < 1500; i++) { const u = fib(i, 1500); if (dot3(u, eye) < WIDE) put(ball1(u, INNER - 0.03), 0.55, 0.3, [-u[0], -u[1], -u[2]], core); }
  solid(9, (u) => ball1(u, INNER - 0.015), (p) => dot3(unit(sub(p, N)), eye) < WIDE + 0.01);
  { const x = unit(cross([0, 1, 0], eye)), y = cross(eye, x), k = Math.sqrt(1 - WIDE * WIDE); for (let i = 0; i < 330; i++) { const a = (i / 330) * 6.2832, u = add(add(add([0, 0, 0], eye, WIDE), x, k * Math.cos(a)), y, k * Math.sin(a)); put(ball1(u), 1, 1.2, null, core); put(ball1(u, INNER - 0.028), 0.85, 0.9, null, core); if (i % 3 === 0) put(ball1(u, INNER - 0.014), 0.45, 0.45, null, core); } }
  const heart: V = add(N, [-0.05, -0.05, 0.06]), rough = (u: V) => 0.115 * (1 + 0.16 * noise(u[0] * 4, u[1] * 4, u[2] * 4));
  for (let i = 0; i < 1100; i++) { const u = fib(i, 1100), r = rough(u); put(add(heart, u, r), 0.8, 0.35 + 5.5 * Math.max(0, r - 0.107) + 0.35 * rnd(), u, thread); if (u[2] > -0.2) home(thread, add(heart, u, r), u); }
  solid(4, (u) => add(heart, u, rough(u) - 0.012));
  // The thread is one long string, wound in loops and beaded all the way.
  for (let s = 0; s < 11; s++) {
    let p = add(N, ball(rnd), 0.2), d = ball(rnd); const way: V[] = [];
    for (let k = 0; k < 13; k++) { d = unit(add(d, ball(rnd), 0.9)); let q = add(p, d, 0.085); const o = sub(q, N); if (len(o) > 0.295) q = add(N, unit(o), 0.295); const h = sub(q, heart); if (len(h) < 0.15) q = add(heart, unit(h), 0.15); if (dot3(unit(sub(q, N)), eye) > 0.4 && len(sub(q, N)) > 0.27) q = add(N, unit(sub(q, N)), 0.24); way.push(q); p = q; }
    const line = bent(way, 150);
    line.forEach((q, i) => { const j = line[Math.min(149, i + 1)], t = unit(sub(j, q)), x = unit(cross(Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], t)), y = cross(t, x); for (const h of [0, Math.PI]) { const a = i * 0.75 + h, f = add(add([0, 0, 0], x, Math.cos(a)), y, Math.sin(a)); put(add(q, f, 0.0095), 0.75, 0.62 + 0.5 * Math.max(0, f[2]), null, thread); } if (i % 5 === 0) home(thread, q, null); });
  }

  /** A flat sac that follows a line across the opening and hangs down into the cell. */
  const sac = (way: V[], thick: (u: number) => number, deep: (u: number) => number, many: number, of: number) => {
    const run = [0]; for (let i = 1; i < way.length; i++) run.push(run[i - 1] + len(sub(way[i], way[i - 1])));
    const long = run[way.length - 1], find = (u: number) => { const d = u * long; let lo = 0, hi = way.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (run[m] <= d) lo = m; else hi = m; } const t = unit(sub(way[hi], way[lo])); return { c: mixV(way[lo], way[hi], (d - run[lo]) / (run[hi] - run[lo] || 1)), side: unit([t[1], -t[0], 0]) }; };
    const lay = (u: number, s: number, sign: number, size: number, bright: number) => { const { c, side } = find(u), w = Math.sqrt(Math.max(0, 1 - s * s)) * sign, t = thick(u), d = deep(u), p = add(add(c, side, t * w), [0, 0, 1], d * (s - 1)), face = unit(add([side[0] * w / t, side[1] * w / t, 0], [0, 0, 1], s / d)); put(p, size, bright, face, of); return [p, face] as const; };
    for (let i = 0; i < many; i++) { const [u, v] = even(i), [p, f] = lay(u, v * 1.96 - 0.98, i % 2 ? 1 : -1, 0.6, 0.2 + 0.42 * v ** 1.5); if (i % 4 === 0 && v > 0.55) home(of, p, f); }
    // The lip that faces you is the brightest part.
    for (let i = 0, m = Math.round(long / 0.0052); i < m; i++) { const [p, f] = lay((i + 0.3 * rnd()) / m, 0.93, i % 2 ? 1 : -1, 0.9, 1.15); if (i % 2) home(of, p, f); }
    for (let i = 0; i + 1 < way.length; i++) { const d = deep(i / way.length), a = way[i], b = way[i + 1]; both(add(a, [0, 0, 1], -0.012), add(b, [0, 0, 1], -0.012), add(b, [0, 0, 1], -2 * d), add(a, [0, 0, 1], -2 * d)); }
    return find;
  };
  // One long sheet, folded back and forth around the nucleus. The specks on it are where things get made.
  const folds: V[] = [], sheet = part([-0.62, -0.2, 0], 0.3, 0.2), ROWS = 5;
  for (let k = 0; k < ROWS; k++) for (let i = 0; i <= 90; i++) {
    const t = k % 2 ? 1 - i / 90 : i / 90, a = lerp(1.5 + 0.07 * k, 5.05 - 0.13 * k, t), r = 0.45 + 0.056 * k + 0.011 * Math.sin(a * 11 + k * 2) + 0.03 * noise(a * 1.3, k * 0.35, 3);
    folds.push([N[0] + r * Math.cos(a), N[1] + r * Math.sin(a) * 0.98, CUT - 0.01 + 0.035 * noise(a * 2, k * 0.5, 8)]);
  }
  const along = sac(folds, () => 0.0105, () => 0.15, 15000, sheet);
  for (let i = 0; i < 1500; i++) { const { c, side } = along((i + rnd()) / 1500), s = i % 2 ? 1 : -1; put(add(add(c, side, s * (0.017 + 0.003 * rnd())), [0, 0, 1], -0.004 - 0.12 * rnd() ** 2.2), 0.85, 0.8, null); }

  // The stack that packs things up.
  const G: V = [0.5, 0.4, 0], tip = 0.72, stack = part(G, 0.03, 0.12), pit: V = [G[0] - 0.36 * Math.cos(tip), G[1] - 0.36 * Math.sin(tip), 0], ends: V[] = [];
  for (let k = 0; k < 6; k++) {
    const r = 0.24 + 0.047 * k, wide = 0.74 - 0.035 * Math.abs(k - 2.2) * k ** 0.5 - 0.05 * rnd(), way = Array.from({ length: 40 }, (_, i): V => { const a = tip + lerp(-wide, wide, i / 39), q = r + 0.012 * noise(i * 0.12, k * 3, 5); return [pit[0] + q * Math.cos(a), pit[1] + q * Math.sin(a), CUT + 0.05 - 0.018 * Math.abs(k - 2.5)]; });
    sac(way, (u) => 0.0115 + 0.013 * Math.abs(2 * u - 1) ** 7, () => 0.1, 1150, stack); ends.push(way[0], way[39]);
  }

  // Power stations. Most are cut along their length, so the folds inside them show.
  const pods: { c: V; r: number }[] = [];
  const pod = (x: number, y: number, a: number, long: number, r: number, open: boolean, z = CUT - 0.02) => {
    const c: V = [x, y, z], tilt = 0.16 * (rnd() - 0.5), u = unit([Math.cos(a), Math.sin(a), tilt]), s = unit(cross([0, 0, 1], u)), f = cross(u, s), h = long / 2 - r, bow = 0.16 * (rnd() < 0.5 ? 1 : -1), of = part(c, 0.12, 0.021 * (long / 0.3)), UP = r * 0.22;
    const spot = (t: number, v: number, w: number): V => add(add(add(c, u, t), s, v + bow * (t * t / long - long * 0.08)), f, w), girth = (t: number) => { const e = Math.max(0, Math.abs(t) - h); return Math.sqrt(Math.max(0, r * r - e * e)) * (1 + 0.05 * Math.sin(t * 30 + x * 9)); };
    pods.push({ c, r: long * 0.5 });
    for (let i = 0; i < 1500; i++) {
      const [q, v] = even(i), t = (q * 2 - 1) * (h + r * 0.999), g = girth(t), b = v * 6.2832, w = Math.sin(b) * g; if (open && w > UP) continue;
      const e = Math.sign(t) * Math.max(0, Math.abs(t) - h), face = unit(add(add(add([0, 0, 0], u, e), s, Math.cos(b) * g), f, w)), p = spot(t, Math.cos(b) * g, w); put(p, 0.75, 0.5 + 0.3 * rnd() + 0.25 * Math.max(0, face[2]), face, of); if (i % 3 === 0 && w > -0.3 * r) home(of, p, face);
    }
    if (open) {
      const half = (t: number, off: number) => Math.sqrt(Math.max(0, (girth(t) - off) ** 2 - UP * UP)), end = h + Math.sqrt(r * r - UP * UP);
      for (let i = 0; i < 240; i++) for (const off of [0, 0.013]) { const a1 = (i / 240) * 6.2832, l = end - off, t = Math.cos(a1) * l, k = Math.sign(Math.sin(a1)) * half(Math.sign(t) * Math.min(Math.abs(t), h + r - off - 0.0005), off); const p = spot(t, k, UP); put(p, off ? 0.7 : 1, off ? 0.8 : 1.2, null, of); if (i % 2 && !off) home(of, p, null); }
      // Shelves reach in from both sides by turns.
      const m = Math.round((long - r) / 0.03);
      for (let j = 0; j < m; j++) {
        const t = lerp(-end + 0.03, end - 0.03, (j + 0.5) / m), side = j % 2 ? 1 : -1, w = half(t, 0.013), far = -(0.45 + 0.3 * rnd()) * w;
        for (let i = 0; i < 34; i++) {
          const q = (i + 0.5) / 34, back = q > 0.5, k = back ? (1 - q) * 2 : q * 2, v = lerp(w, far, Math.min(1, k * 1.03)), gap = 0.0065 * (k > 0.93 ? 0.4 : 1), bend = 0.006 * Math.sin(k * 5 + j);
          for (const [down, light, size] of [[0, 1.05, 0.8], [0.3, 0.55, 0.6], [0.62, 0.32, 0.55]]) put(spot(t + (back ? gap : -gap) + bend, side * v, UP - down * r), size, light, null, of);
          if (i % 6 === 0) home(of, spot(t + bend, side * v, UP), null);
        }
      }
    }
    // What fills it, flat on top where it is cut.
    const T = 12, B = 12, lid = open ? UP - 0.75 * r : 9, dot = (i: number, j: number) => { const t = lerp(-h - r, h + r, i / T) * 0.95, g = girth(t) * 0.9, b = (j / B) * 6.2832; return spot(t, Math.cos(b) * g, Math.min(lid, Math.sin(b) * g)); };
    for (let i = 0; i < T; i++) for (let j = 0; j < B; j++) both(dot(i, j), dot(i + 1, j), dot(i + 1, j + 1), dot(i, j + 1));
  };
  pod(0.66, -0.06, 0.55, 0.4, 0.083, true); pod(0.3, -0.27, -0.95, 0.36, 0.08, true); pod(0.62, -0.47, 0.85, 0.36, 0.08, true); pod(0.22, -0.74, 0.12, 0.38, 0.078, true); pod(-0.33, 0.77, 0.12, 0.38, 0.072, true); pod(0.94, 0.13, 1.35, 0.27, 0.062, false);
  pod(0.42, 0.06, 1.2, 0.24, 0.062, false, CUT - 0.12); pod(0.42, -0.6, 0.2, 0.24, 0.06, false, CUT - 0.2); pod(0.84, -0.26, 1.2, 0.24, 0.06, false, CUT - 0.13);

  // Two barrels at right angles, each of nine rods.
  const hub: V = [0.13, 0.55, CUT + 0.01];
  for (const [c, u] of [[hub, unit([0.75, 0.5, 0.45])], [add(hub, [0.1, 0.1, -0.02]), unit([-0.55, 0.8, 0.2])]] as [V, V][]) {
    const x = unit(cross([0, 0, 1], u)), y = cross(u, x);
    for (let k = 0; k < 9; k++) for (const [r, d] of [[0.04, 0], [0.034, 0.13], [0.028, 0.26]]) for (let i = 0; i < 15; i++) { const a = (k / 9) * 6.2832 + d, f = add(add([0, 0, 0], x, Math.cos(a)), y, Math.sin(a)); put(add(add(c, f, r), u, (i / 14 - 0.5) * 0.115), 0.7, r > 0.035 ? 1.2 : 0.7, r > 0.035 ? f : null); }
  }

  // Bubbles, full or cut open with grains inside.
  const bubbles: { c: V; r: number }[] = ends.map((p, i) => ({ c: add(p, unit(sub(p, G)), 0.035 + 0.012 * (i % 3)), r: 0.015 + 0.006 * rnd() }));
  for (let tries = 0; tries < 9000 && bubbles.length < 60; tries++) {
    const r = 0.018 + 0.042 * rnd() ** 2, a = rnd() * 6.2832, q = Math.sqrt(rnd()), c: V = [1.05 * q * Math.cos(a), 0.92 * q * Math.sin(a), CUT - 0.02 - 0.16 * rnd()], o = sub(c, N), turned = (Math.atan2(o[1], o[0]) + 6.2832) % 6.2832, flat = Math.hypot(o[0], o[1]);
    if (wall(c) > -WALL - r - 0.02 || flat < INNER + r + 0.03 || (turned > 1.35 && turned < 5.2 && flat < 0.71 + r) || Math.hypot(c[0] - hub[0] - 0.05, c[1] - hub[1] - 0.05) < 0.15 + r || Math.hypot(c[0] - G[0], c[1] - G[1]) < 0.25 + r) continue;
    if (pods.some((p) => Math.hypot(p.c[0] - c[0], p.c[1] - c[1]) < p.r + r) || bubbles.some((p) => Math.hypot(p.c[0] - c[0], p.c[1] - c[1]) < p.r + r + 0.02)) continue;
    bubbles.push({ c, r });
  }
  for (const { c, r } of bubbles) {
    const of = part(c, 0.1, 0.11 * (r / 0.03) ** 2 / bubbles.length), open = r > 0.036, m = Math.round(60 + r * r * 170000);
    for (let i = 0; i < m; i++) { const u = fib(i, m); if (open && u[2] > 0.35) continue; const p = add(c, u, r); put(p, 0.7, 0.7 + 0.35 * Math.max(0, u[2]), u, of); if (u[2] > -0.2) home(of, p, u); }
    if (open) { for (let i = 0; i < 70; i++) { const a = (i / 70) * 6.2832; put(add(c, [Math.cos(a) * 0.937, Math.sin(a) * 0.937, 0.35], r), 0.9, 1.15, null, of); } for (let i = 0; i < 46; i++) { const u = ball(rnd); put(add(c, [u[0], u[1], Math.min(0.2, u[2])], r * 0.7 * Math.sqrt(rnd())), 0.8, 0.8, null, of); } }
    solid(1, (u) => add(c, [u[0], u[1], open ? Math.min(-0.55, u[2]) : u[2]], r * 0.88));
  }
  // Fine grain floating in all of it.
  for (let i = 0; i < 2600; i++) { const a = rnd() * 6.2832, q = Math.sqrt(rnd()), p: V = [1.12 * q * Math.cos(a), 0.98 * q * Math.sin(a), CUT - 0.45 * rnd() ** 1.4]; if (wall(p) < -WALL - 0.02 && len(sub(p, N)) > INNER + 0.03) put(p, 0.5, 0.34 + 0.3 * rnd(), null); }

  // Fibres run from the barrels to the wall and hold it in shape.
  const w = new Wires();
  for (let i = 0; i < 40; i++) { const a = i * 2.39996, z = -0.05 - 0.45 * rnd(), end = out(unit([Math.cos(a), Math.sin(a), z]), -WALL), m = add(mixV(hub, end, 0.5), [0, 0, 1], -0.16 - 0.1 * rnd()); w.run([hub, add(m, ball(rnd), 0.06), end].map((p) => turn(p as V)), 0.006, 0.004, 0); }
  const strands = w.done(), sum = parts.reduce((s, p) => s + p.weight, 0);
  const c = scatter(n, 7, (r) => { let k = r() * sum, i = 0; while (i < parts.length - 1 && (k -= parts[i].weight) > 0) i++; const at = parts[i].at; return at.length ? { p: turn(at[Math.floor(r() * at.length)]), s: i } : null; }, 3);
  // Colours are dealt out by part and not by place, so each part has its own.
  const lay = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const p = parts[c.shade[i]], mid = turn(p.c); for (let k = 0; k < 3; k++) lay[i * 3 + k] = mid[k] + (c.pos[i * 3 + k] - mid[k]) * p.tight; c.shade[i] = 1; }
  return finish(steady(c), strands, travel, -1, lay, [...dust, ...sprinkle(strands)], Float32Array.from(fill));
}
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Crowded parts must not shrink every dot in the shape. */
const steady = <C extends { gap: number }>(c: C): C => ({ ...c, gap: Math.max(c.gap, 0.034) });

/** The real proportions: one turn is 3.4 times as tall as the backbone is far from the middle, ten and a half pairs to a turn, one wide groove and one narrow. */
function dna(n: number): Body {
  const PAIRS = 19, TURN = (Math.PI * 2) / 10.5, RISE = 0.1295, HALF = 1.2, H = PAIRS * RISE, lean = 0.2;
  const at = (r: number, a: number, y: number): V => [r * Math.cos(a), y, r * Math.sin(a)];
  const up1 = at(0.4, HALF - TURN / 2, RISE / 2), low = at(0.4, HALF + TURN / 2, -RISE / 2), sugar = at(0.338, HALF, 0);
  // One link of the backbone: half a phosphate, a sugar, half the next phosphate.
  const chain: Solid[] = [orb(up1, [0.064, 0.064, 0.064]), orb(low, [0.064, 0.064, 0.064]), orb(sugar, [0.05, 0.046, 0.05]), tube([up1, at(0.375, HALF - TURN * 0.24, RISE * 0.2), sugar], 0.036, 0.032), tube([sugar, at(0.385, HALF + TURN * 0.24, -RISE * 0.2), low], 0.032, 0.036)];
  for (const [p, a, y] of [[up1, HALF - TURN / 2, RISE / 2], [low, HALF + TURN / 2, -RISE / 2]] as [V, number, number][]) for (const k of [-1, 1]) chain.push(orb(add(mixV(p, at(0.452, a, y), 0.9), [-Math.sin(a), 1.1, Math.cos(a)], 0.034 * k), [0.03, 0.03, 0.03]));
  const back: Solid = (p) => chain.reduce((d, q) => smin(d, q(p), 0.014), Infinity);
  /** A flat six-sided plate, a little hollow in the middle like the ring it is. */
  const plate = (x: number, z: number, r: number): Solid => (p) => {
    const u = p[0] - x, v = p[2] - z, side = Math.max(Math.abs(u), Math.abs(u * 0.5 + v * 0.866), Math.abs(u * 0.5 - v * 0.866)) - r + 0.014;
    const thick = Math.abs(p[1]) - 0.027 + 0.011 * Math.exp(-(u * u + v * v) / (r * r * 0.28)) + 0.014;
    return Math.hypot(Math.max(side, 0), Math.max(thick, 0)) + Math.min(Math.max(side, thick), 0) - 0.014;
  };
  const stem = (z: number): Solid => tube([sugar, at(0.3, HALF, 0), [0.06, 0, z]], 0.022, 0.02), knob = (x: number, z: number): Solid => orb([x, 0, z], [0.026, 0.022, 0.026]);
  // A note on the tip of a knob would seem to float.
  const onKnob = (q: number[]) => Math.abs(q[0] - 0.01) > 0.068;
  const big = [plate(0.015, 0.078, 0.074), plate(0.04, 0.186, 0.058), stem(0.21)], small = [plate(0.015, 0.142, 0.074), stem(0.17)];
  // A, G, T and C, told apart by what sticks out of them.
  const bases = [[...big, knob(-0.075, 0.04)], [...big, knob(-0.075, 0.04), knob(0.092, 0.03)], [...small, knob(-0.075, 0.1), knob(0.09, 0.09), knob(-0.075, 0.19)], [...small, knob(-0.075, 0.1), knob(0.09, 0.09)]]
    .map((parts): Solid => (p) => { const q: V = [p[0], p[1] * 0.99 - p[0] * 0.16, p[2]]; return parts.reduce((d, f) => smin(d, f(q), 0.01), Infinity); });
  const turned = (p: V, k: number): V => { const a = TURN * k, c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[2] * s, p[1] + RISE * k, p[2] * c - p[0] * s]; };
  const open = (f: Solid, p: V, face: V, far: number) => Math.max(0, Math.min(1, f(add(p, face, far)) / far));
  const near = onSkin(back, [-0.1, -0.16, 0.12], [0.42, 0.16, 0.5], 0.03);
  // At the end of a strand the last phosphate is whole, so it closes off round.
  const linkOf = (from: number, to: number, many: number) => coat(back, (r) => { const p = near(r); if (!p) return null; const a = (Math.atan2(p[2], p[0]) - HALF) / TURN; return a >= from && a <= to ? p : null; }, many, 31, () => 0, (p, face) => 0.34 + 0.95 * open(back, p, face, 0.034) ** 1.6, 0.72);
  const link = linkOf(-0.5, 0.5, 900), top = linkOf(-9, 0.5, 1080), foot = linkOf(-0.5, 9, 1080);
  const kinds = bases.map((f, k) => {
    // The plates above and below keep the light out of the gaps.
    const all: Solid = (p) => Math.min(f(p), back(p), f(turned(p, 1)), f(turned(p, -1)));
    return coat(f, onSkin(f, [-0.13, -0.07, -0.03], [0.15, 0.07, 0.31], 0.02), k < 2 ? 760 : 560, 40 + k, () => 0, (p, face) => (back(p) < 0.004 ? 0 : 0.3 + 0.95 * open(all, p, face, 0.05) ** 1.5), 0.6);
  });

  const mid = (y: number): V => [0.055 * Math.sin(y * 2.3 + 0.5), y, 0.04 * Math.cos(y * 2)];
  const world = (p: V): V => [p[0] * Math.cos(lean) + p[1] * Math.sin(lean), p[1] * Math.cos(lean) - p[0] * Math.sin(lean), p[2]];
  const travel = (p: V) => H / 2 - (p[1] * Math.cos(lean) + p[0] * Math.sin(lean));
  const dust: number[][] = [], fill: number[] = [], rnd = random(8), sides: V[] = [], flats: V[] = [];
  const round = new IcosahedronGeometry(1, 1).getAttribute("position").array as ArrayLike<number>;
  const slab = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 4, 1], [1, 4, 5], [1, 5, 2], [2, 5, 6], [2, 6, 3], [3, 6, 7], [3, 7, 0], [0, 7, 4]].flat();
  for (let i = 0; i < PAIRS; i++) {
    const y = H / 2 - (i + 0.5) * RISE, a = i * TURN, m = mid(y), up = unit(sub(mid(y + 0.01), mid(y - 0.01)));
    const x0 = unit(cross(up, [0, 0, 1])), z0 = cross(x0, up), d = add(add([0, 0, 0], x0, Math.cos(a)), z0, Math.sin(a)), e = add(add([0, 0, 0], x0, -Math.sin(a)), z0, Math.cos(a));
    const pair = Math.floor(rnd() * 2), first = rnd() < 0.5;
    for (const s of [1, -1]) {
      // The second strand is the first one turned over, so the two run opposite ways.
      const to = (p: ArrayLike<number>, o = 0): V => add(add(add([0, 0, 0], d, p[o]), up, p[o + 1] * s), e, p[o + 2] * s), put = (p: V): V => world(add(m, to(p)));
      const kind = (s > 0) === first ? pair : pair + 2;
      const lay = (specks: number[][], keep: V[]) => { for (const q of specks) { const p = put([q[0], q[1], q[2]]), f = world(to(q, 6)); dust.push([...p, travel(p), q[4] * 0.95, q[5], ...f, 1]); if (keep !== flats || !onKnob(q)) keep.push(add(p, f, 0.008)); } };
      lay(i === (s > 0 ? 0 : PAIRS - 1) ? top : i === (s > 0 ? PAIRS - 1 : 0) ? foot : link, sides); lay(kinds[kind], flats);
      // What fills it, a little inside its skin.
      for (const [c, r] of [[up1, 0.052], [low, 0.052], [sugar, 0.038], [mixV(up1, sugar, 0.5), 0.026], [mixV(low, sugar, 0.5), 0.026]] as [V, number][]) for (let k = 0; k < round.length; k += 3) fill.push(...put([c[0] + round[k] * r, c[1] + round[k + 1] * r, c[2] + round[k + 2] * r]));
      const box = (x: number, z: number, r: number) => { const at8 = [-1, 1].flatMap((h) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]): V => put([x + u * r, h * 0.008 + (x + u * r) * 0.16, z + v * r]))); for (const k of slab) fill.push(...at8[k]); };
      if (kind < 2) { box(0.015, 0.078, 0.058); box(0.04, 0.186, 0.044); } else box(0.015, 0.142, 0.058);
    }
  }
  const c = scatter(n, 5, (r) => { const from = r() < 0.72 ? sides : flats; return { p: from[Math.floor(r() * from.length)], s: from === sides ? 1 : 0.75 }; }, 3);
  return finish(steady(c), NONE, travel, -1, null, dust, Float32Array.from(fill));
}

function blood(n: number): Body {
  // A few large cells drifting past, each tipped so its rim and its dish can both be seen.
  const all: [V, V, number][] = [
    [[-0.96, 0.5, 0.0], [0.5, 0.35, 0.79], 0.42], [[-0.12, 0.46, 0.28], [-0.32, 0.55, 0.77], 0.47], [[0.72, 0.74, -0.25], [0.1, 0.86, 0.5], 0.36],
    [[-0.66, -0.34, 0.32], [0.18, 0.62, 0.76], 0.45], [[0.28, -0.4, 0.18], [0.55, -0.3, 0.78], 0.46], [[1.04, 0.02, -0.08], [-0.6, 0.3, 0.74], 0.41],
    [[-0.22, -0.98, -0.2], [-0.2, 0.93, 0.32], 0.36], [[0.92, -0.86, 0.1], [0.2, 0.55, 0.81], 0.38], [[-1.3, -0.1, -0.45], [0.95, 0.1, 0.3], 0.32],
  ];
  const discs = all.map(([c, k, r]) => { const z = unit(k), x = unit(cross(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z)); return { c, z, x, y: cross(z, x), r }; });
  type Disc = (typeof discs)[number];
  // Thick at the rim and dished in the middle.
  const half = (q: number) => Math.sqrt(Math.max(0, 1 - q * q)) * (0.13 + 1.0 * q * q - 0.42 * q ** 4);
  const at = (o: Disc, q: number, a: number, s: number): V => add(add(add(o.c, o.x, q * Math.cos(a) * o.r), o.y, q * Math.sin(a) * o.r), o.z, half(q) * o.r * s);
  const face = (o: Disc, q: number, a: number, s: number): V => { const e = 0.006, k = (half(Math.min(1, q + e)) - half(Math.max(0, q - e))) / (Math.min(1, q + e) - Math.max(0, q - e)); return unit(add(add(add([0, 0, 0], o.x, -k * Math.cos(a)), o.y, -k * Math.sin(a)), o.z, s)); };
  const travel = (p: V) => (p[0] + 1.4) * 0.8, rnd = random(77), dust: number[][] = [], fill: number[] = [], many = 2600;
  for (const o of discs) for (const s of [-1, 1]) for (let i = 0; i < many; i++) {
    // The rim catches the light and the slope into the dish stays dark.
    const q = Math.min(0.999, Math.sqrt((i + 0.5) / many)), a = i * 2.39996, lit = q > 0.52 ? 0.72 + 0.5 * Math.exp(-(((q - 0.74) / 0.12) ** 2)) + (q > 0.95 ? 0.35 : 0) : q > 0.3 ? 0.44 : 0.62;
    const p = at(o, q, a, s);
    dust.push([...speck(p, travel(p), 1.0, lit * (1.55 + 0.3 * rnd()), face(o, q, a, s)), 1]);
  }
  // What fills each cell, a little inside its skin, so the far side and the cells behind stay hidden.
  for (const o of discs) for (const s of [-1, 1]) for (let i = 0; i < 12; i++) for (let j = 0; j < 40; j++) {
    const spot = (a: number, b: number): V => { const q = Math.sin((a / 12) * Math.PI / 2), t = (b / 40) * Math.PI * 2, r = q * o.r * 0.975; return add(add(add(o.c, o.x, r * Math.cos(t)), o.y, r * Math.sin(t)), o.z, half(q) * o.r * s * 0.9); };
    const a = spot(i, j), b = spot(i + 1, j), c = spot(i + 1, j + 1), d = spot(i, j + 1);
    for (const v of s > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) fill.push(...v);
  }
  // Platelets drift between them.
  for (let i = 0; i < 14; i++) { const u = fib(i, 14), c: V = [u[0] * 1.15, u[1] * 0.98, u[2] * 0.75], r = 0.035 + 0.02 * rnd(); if (discs.every((o) => len(sub(o.c, c)) > o.r + 0.06)) for (let k = 0; k < 60; k++) { const v = fib(k, 60), p = add(c, v, r * (1 + 0.3 * noise(v[0] * 3 + i, v[1] * 3, v[2] * 3))); dust.push(speck(p, travel(p), 0.65, 0.8, v)); } }
  const c = scatter(n, 9, (r) => {
    // The record sits on the rims, so each cell shows as a ring of colour.
    const o = discs[Math.floor(r() * discs.length)], q = r() < 0.85 ? Math.sqrt(lerp(0.3, 0.97, r())) : Math.sqrt(r() * 0.3), a = r() * Math.PI * 2;
    return { p: at(o, q, a, r() < 0.5 ? -1 : 1), s: 0.5 + 0.5 * q };
  }, 5);
  return finish(steady(c), NONE, travel, -1, null, dust, Float32Array.from(fill));
}

/** After the well-known picture of a coronavirus: a rough plain ball with folds, blunt clubs with three lobes, and small bumps in pairs. The notes are the clubs, so the clubs take the colours of the projects. */
function virus(n: number): Body {
  const rnd = random(13), travel = (p: V) => len(p), dust: number[][] = [];
  const shell: Solid = (p) => {
    const a = noise(p[0] * 2.1 + 3, p[1] * 2.1 + 7, p[2] * 2.1), fold = Math.exp(-((noise(p[0] * 2.4 + 20, p[1] * 2.4, p[2] * 2.4) / 0.07) ** 2)) * Math.max(0, Math.min(1, 0.5 + 2.4 * noise(p[0] * 1.6, p[1] * 1.6 + 40, p[2] * 1.6)));
    return len([p[0] / 1.03, p[1] / 0.98, p[2]]) - 0.6 - 0.075 * a + 0.075 * fold - 0.03 * Math.abs(noise(p[0] * 13, p[1] * 13, p[2] * 13)) - 0.012 * noise(p[0] * 27, p[1] * 27, p[2] * 27);
  };
  const top = (u: V, off = 0): V => { let lo = 0.35, hi = 0.85; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (shell(add([0, 0, 0], u, m)) < off) lo = m; else hi = m; } return add([0, 0, 0], u, lo); };
  /** Bright on what stands out, dark in the gaps. */
  const open = (f: Solid, p: V, face: V, far: number) => Math.max(0, Math.min(1, f(add(p, face, far)) / far));
  dust.push(...coat(shell, (r) => top(ball(r)), 17000, 3, travel, (p, face) => 0.3 + 0.62 * open(shell, p, face, 0.035) ** 1.4, 1.05));

  // A few clubs, each modelled once and then planted many times with its own size, turn and lean.
  const knot = new IcosahedronGeometry(1, 4).getAttribute("position").array as ArrayLike<number>, fill: number[] = [];
  const clubs = Array.from({ length: 6 }, (_, k) => {
    const r = random(50 + k), parts: Solid[] = [tube([[0, -0.03, 0], [0.006, 0.05, 0], [0, 0.12, 0.004]], 0.03, 0.056), orb([0, 0.135, 0], [0.062, 0.05, 0.062])];
    for (let j = 0; j < 3; j++) {
      const a = (j / 3) * Math.PI * 2 + 0.5 * (r() - 0.5), out = 0.08 + 0.028 * r(), high = 0.165 + 0.045 * r(), c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(a + 1.05), s2 = Math.sin(a + 1.05);
      parts.push(tube([[0.03 * c, 0.115, 0.03 * s], [out * 0.8 * c, high - 0.025, out * 0.8 * s], [out * 1.12 * c, high + 0.012, out * 1.12 * s]], 0.036, 0.024));
      parts.push(orb([0.052 * c2, 0.105 + 0.02 * r(), 0.052 * s2], [0.036, 0.042, 0.036]));
    }
    const f: Solid = (p) => parts.reduce((d, q) => smin(d, q(p), 0.016), Infinity) + 0.011 * noise(p[0] * 24 + k * 9, p[1] * 24, p[2] * 24) + 0.006 * noise(p[0] * 52, p[1] * 52 + k * 9, p[2] * 52);
    const specks = coat(f, onSkin(f, [-0.15, -0.01, -0.15], [0.15, 0.25, 0.15], 0.03), 1000, 70 + k, () => 0, (p, face) => 0.3 + 1.15 * open(f, p, face, 0.034) ** 1.8, 0.72);
    // What fills it, a little inside its skin.
    const solid = Array.from({ length: knot.length / 3 }, (_, i) => { const u: V = [knot[i * 3], knot[i * 3 + 1], knot[i * 3 + 2]]; let d = 0.02; while (d < 0.2 && f(add([0, 0.125, 0], u, d)) < -0.012) d += 0.004; return add([0, 0.125, 0], u, d - 0.004); });
    return { specks, solid };
  });
  const skin1: V[] = [];
  const plant = ({ specks, solid }: (typeof clubs)[number], root: V, up: V, size: number, turn: number) => {
    const x0 = unit(cross(Math.abs(up[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], up)), z0 = cross(up, x0), x = add(add([0, 0, 0], x0, Math.cos(turn)), z0, Math.sin(turn)), z = cross(up, x);
    const to = (a: number, b: number, c: number): V => add(add(add([0, 0, 0], x, a), up, b), z, c);
    for (const q of specks) { const p = add(root, to(q[0], q[1], q[2]), size), f = to(q[6], q[7], q[8]); dust.push([...p, travel(p), q[4] * 0.95, q[5], ...f, 1]); if (q[1] > 0.04) skin1.push(add(p, f, 0.006)); }
    for (const q of solid) fill.push(...add(root, to(q[0], q[1], q[2]), size));
  };
  const used: V[] = [];
  for (let tries = 0; used.length < 46 && tries < 6000; tries++) {
    const u = ball(rnd);
    if (used.some((v) => len(sub(u, v)) < 0.42 + 0.08 * rnd() - tries * 0.00002)) continue;
    used.push(u);
    const up = unit(add(add(u, slope(shell, top(u)), 0.35), ball(rnd), 0.22)), size = 0.92 + 0.28 * rnd(), root = add(top(u), up, -0.01);
    plant(clubs[Math.floor(rnd() * clubs.length)], root, up, size, rnd() * 6.28);
  }
  // Small bumps between them, mostly two by two.
  const bump = (at: V, r: number, many: number) => {
    const knob: Solid = (p) => len(sub(p, at)) - r + 0.007 * noise(p[0] * 40, p[1] * 40, p[2] * 40), out = unit(at);
    for (let i = 0; i < many; i++) { const v = fib(i, many); if (v[0] * out[0] + v[1] * out[1] + v[2] * out[2] < -0.35) continue; const p = skin(knob, add(at, v, r), 0, 3), face = slope(knob, p); dust.push([...p, travel(p), 0.75, 1.1, ...face, 0]); }
  };
  for (let i = 0, tries = 0; i < 40 && tries < 4000; tries++) {
    const u = ball(rnd), side = unit(cross(u, ball(rnd))), other = unit(add(u, side, 0.125));
    if (used.some((v) => len(sub(u, v)) < 0.17 || len(sub(other, v)) < 0.17)) continue;
    used.push(u); i++;
    if (i % 8 === 0) { bump(top(u), 0.027, 80); continue; }
    bump(top(u), 0.021 + 0.007 * rnd(), 60); if (i % 5) bump(top(other), 0.021 + 0.007 * rnd(), 60);
  }
  const c = scatter(n, 13, (r) => ({ p: skin1[Math.floor(r() * skin1.length)], s: 1 }), 3);
  // A ball a little smaller than the skin hides what is behind it.
  const round = new IcosahedronGeometry(1, 28).getAttribute("position").array as ArrayLike<number>, core = new Float32Array(round.length + fill.length);
  for (let i = 0; i < round.length; i += 3) core.set(top(unit([round[i], round[i + 1], round[i + 2]]), -0.028), i);
  core.set(fill, round.length);
  return finish(steady(c), NONE, travel, -1, null, dust, core);
}

const nearby = new WeakMap<Body, Int32Array | null>();
/** The spot closest to each speck that takes a project's colour, or null if this body has none. */
export function nearest(b: Body): Int32Array | null {
  if (nearby.has(b)) return nearby.get(b)!;
  const { n, pos, kind } = b.dust, out = kind.some((k) => k % 2 > 0.5) ? new Int32Array(n).fill(-1) : null;
  if (out) {
    const cell = Math.max(0.06, b.gap * 1.5), at = (v: number) => Math.floor(v / cell) + 64, grid = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (x * 128 + y) * 128 + z;
    for (let i = 0; i < b.n; i++) { const k = key(at(b.pos[i * 3]), at(b.pos[i * 3 + 1]), at(b.pos[i * 3 + 2])), l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
    for (let j = 0; j < n; j++) {
      if (kind[j] % 2 < 0.5) continue;
      const x = pos[j * 3], y = pos[j * 3 + 1], z = pos[j * 3 + 2];
      let low = Infinity;
      for (let r = 1; r < 12 && low === Infinity; r++) for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) for (let d = -r; d <= r; d++) for (const i of grid.get(key(at(x) + a, at(y) + c, at(z) + d)) ?? []) {
        const far = (b.pos[i * 3] - x) ** 2 + (b.pos[i * 3 + 1] - y) ** 2 + (b.pos[i * 3 + 2] - z) ** 2;
        if (far < low) { low = far; out[j] = i; }
      }
    }
  }
  nearby.set(b, out);
  return out;
}

const MAKE: Record<BodyName, (n: number) => Body> = { brain: plain, spine: (n) => column(n, false), nerves: (n) => column(n, true), grown: (n) => grownBody(Math.round(n * 0.6), Math.round(n * 0.4)), heart, lungs, eye, thyroid, kidneys, stomach, liver, gut, ear, skull: skullForm, hand, neuron, net, cell, dna, blood, virus };
const cache = new Map<string, Body>();
/** `more` is what a shape can have on top: the stem under the brain, or the whole back over the nervous system. */
export function bodyOf(name: BodyName, n: number, more = false): Body {
  more &&= name === "brain" || name === "nerves";
  const key = `${name}:${n}:${more}`;
  let b = cache.get(key);
  if (!b) {
    b = SCANNED.includes(name) && ready(name) ? scanned(name, n) : !more ? MAKE[name](n) : name === "brain" ? stemmed(n) : column(n, true, true);
    cache.set(key, b);
    if (cache.size > 8) cache.delete(cache.keys().next().value!);
  }
  return b;
}

// The organs in their own file are made with the same tools.
export { type Rnd, type Solid, type V, Line, Wires, add, ball, bent, cross, finish, len, lerp, mixV, onSkin, orb, random, scatter, skin, slope, smin, soft, speck, sprinkle, sub, tube, unit };
