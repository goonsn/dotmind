import { CatmullRomCurve3, Vector3 } from "three";
import type { BodyName } from "../../../shared/look.ts";
import { brainCloud, growingBrain, noise, random } from "./shape.ts";
import { SCANNED, scanned } from "./scans.ts";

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
    const off = rnd() * 60, steps = Math.max(3, Math.ceil(left / 0.05)), pts: V[] = [from];
    for (let k = 1; k <= steps; k++) {
      a += (turn * (1 + 1.1 * noise(k * 0.22, off, 1)) * left) / steps; y -= (down * (1 + 1.3 * noise(k * 0.2, off, 9)) * left) / steps;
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


const nearby = new WeakMap<Body, Int32Array | null>();
/** The spot closest to each speck that takes a project's colour, or null if this body has none. */
export function nearest(b: Body): Int32Array | null {
  if (nearby.has(b)) return nearby.get(b)!;
  const { n, pos, kind } = b.dust, out = kind.some((k) => k % 2 > 0.5) ? new Int32Array(n).fill(-1) : null;
  if (out) {
    const cell = Math.max(0.06, b.gap * 1.5), at = (v: number) => Math.floor(v / cell) + 64, side = (v: number) => Math.max(0, Math.min(127, v)), key = (x: number, y: number, z: number) => (side(x) * 128 + side(y)) * 128 + side(z);
    // Every cell knows its first dot, and every dot the next one in its cell.
    const first = new Int32Array(128 ** 3).fill(-1), next = new Int32Array(b.n);
    for (let i = b.n - 1; i >= 0; i--) { const k = key(at(b.pos[i * 3]), at(b.pos[i * 3 + 1]), at(b.pos[i * 3 + 2])); next[i] = first[k]; first[k] = i; }
    for (let j = 0; j < n; j++) {
      if (kind[j] % 2 < 0.5) continue;
      const x = pos[j * 3], y = pos[j * 3 + 1], z = pos[j * 3 + 2];
      const X = at(x), Y = at(y), Z = at(z), fx = x / cell + 64 - X, fy = y / cell + 64 - Y, fz = z / cell + 64 - Z; let low = Infinity;
      const look = (k: number) => { for (let i = first[k]; i >= 0; i = next[i]) { const far = (b.pos[i * 3] - x) ** 2 + (b.pos[i * 3 + 1] - y) ** 2 + (b.pos[i * 3 + 2] - z) ** 2; if (far < low) { low = far; out[j] = i; } } };
      // How far away the closest wall of a cell is. Whatever is further than the best so far is left out.
      const wall = (f: number, a: number) => (a > 0 ? a - f : a < 0 ? f - a - 1 : 0);
      look(key(X, Y, Z));
      for (let r = 1; r < 12 && (r === 1 || low === Infinity); r++) for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) for (let d = -r; d <= r; d++) {
        if (Math.max(Math.abs(a), Math.abs(c), Math.abs(d)) < r) continue;
        if ((wall(fx, a) ** 2 + wall(fy, c) ** 2 + wall(fz, d) ** 2) * cell * cell < low) look(key(X + a, Y + c, Z + d));
      }
    }
  }
  nearby.set(b, out);
  return out;
}

/** The shapes that are worked out here. All others come from a file. */
const MAKE: Partial<Record<BodyName, (n: number) => Body>> = { brain: plain, spine: (n) => column(n, false), nerves: (n) => column(n, true), grown: (n) => grownBody(Math.round(n * 0.6), Math.round(n * 0.4)) };
const cache = new Map<string, Body>();
/** `more` is what a shape can have on top: the stem under the brain, or the whole back over the nervous system. */
export function bodyOf(name: BodyName, n: number, more = false): Body {
  more &&= name === "brain" || name === "nerves";
  const key = `${name}:${n}:${more}`;
  let b = cache.get(key);
  if (!b) {
    b = SCANNED.includes(name) ? scanned(name, n) : !more ? MAKE[name]!(n) : name === "brain" ? stemmed(n) : column(n, true, true);
    cache.set(key, b);
    if (cache.size > 8) cache.delete(cache.keys().next().value!);
  }
  return b;
}

// Shapes from a file are filled with the same tools.
export { type Rnd, type V, random, scatter };
