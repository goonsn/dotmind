import { CatmullRomCurve3, Vector3 } from "three";
import type { BodyName } from "../../../shared/look.ts";
import { brainCloud, growingBrain, noise, random } from "./shape.ts";
import { FULL, grownBody, type Part } from "./grown.ts";
import { inks, scanOf, SCANNED, scanned } from "./scans.ts";
import { CANAL } from "./anatomy.ts";
import { keepOrder } from "./pour.ts";

type V = [number, number, number];
/** Thin fibres, cut into straight pieces. `m` holds the distance the pulse has travelled at both ends, then both widths. */
export interface Strands { n: number; a: Float32Array; b: Float32Array; m: Float32Array }
export interface Body {
  n: number; pos: Float32Array; shade: Float32Array; gap: number;
  /** How far the pulse travels before it reaches each dot, and the longest way there is. */
  along: Float32Array; reach: number;
  strands: Strands;
  /** Loose specks: place, distance travelled, size and brightness. `face` is the way each one faces, or zero if it shows from every side. `kind` 1 takes the colour of the project whose notes are there, 0 stays plain. */
  dust: { n: number; pos: Float32Array; speck: Float32Array; face: Float32Array; kind: Float32Array; zone?: Uint8Array; /** From here on the specks only show what is still to come, so no entry lies under them. */ still?: number };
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
  /** In the body that grows: which of its parts a place belongs to, as numbered in anatomy.ts. */
  zone?: Uint8Array;
  /** Which places, specks and corners of the hiding surface lie on the outer bone of a forearm, which turns with its hand. */
  turns?: { at: Uint8Array; dust: Uint8Array; core: Uint8Array };
  /** On the skeleton and the eye: which bone each place, speck and corner of the hiding surface belongs to, as numbered in limbs.ts. */
  bones?: { at: Uint8Array; dust: Uint8Array; core: Uint8Array };
  /** Its parts, each with its piece of the hiding surface, and where the middle was before all was moved there. */
  parts?: Part[]; cores?: { zone: number; from: number; to: number }[]; heart?: V;
  /** In a brain with room to grow the places come in the order they are taken, and this many of them draw its outline. */
  rim?: number;
  /** The places of the stem a brain has inside a body, from and to. */
  stalk?: [number, number];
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

/** The folds of a whole brain, faint enough to tell from entries, and fainter the more of those there are: a place and how light it is. */
export function folds(n: number): [x: number, y: number, z: number, light: number][] {
  const all = brainCloud(FULL.brain), faint = 1 - soft((n - 150) / 1350), out: [number, number, number, number][] = [];
  for (let k = 0; k < all.n; k++) if (Math.abs(all.shade[k] - 0.3) > 1e-3) out.push([all.pos[k * 3], all.pos[k * 3 + 1], all.pos[k * 3 + 2], faint * (0.025 + 0.11 * all.shade[k] ** 2)]);
  return out;
}
/** A handful of entries can't draw a brain either. */
const beside = (n: number, start: V) => (n < 1500 ? folds(n) : []).map(([x, y, z, light]) => { const far = Math.hypot(x, y, z) || 1; return [x, y, z, len(sub([x, y, z], start)), 0.55, light * 3.4, x / far, y / far, z / far, 2]; });

function plain(n: number): Body {
  const c = growingBrain(n);
  const along = Float32Array.from({ length: n }, (_, i) => Math.hypot(c.pos[i * 3] + 0.62, c.pos[i * 3 + 1] + 0.6, c.pos[i * 3 + 2] * 0.8)), pale = beside(n, [-0.62, -0.6, 0]), part = (from: number, to: number) => Float32Array.from(pale.flatMap((q) => q.slice(from, to)));
  return { ...c, along, reach: 2.1, strands: NONE, dust: { still: 0, n: pale.length, pos: part(0, 3), speck: part(3, 6), face: part(6, 9), kind: part(9, 10) }, lay: null, mirror: 2, tall: 1.5, wide: 1.9, deep: 1 };
}

/** The brain with the stem it normally sits on. */
function stemmed(n: number): Body {
  const inStem = Math.round(n * 0.075), top = growingBrain(n - inStem);
  const mid = new Line(bent([[0.13, -0.24, 0], [0.05, -0.46, 0], [-0.08, -0.69, 0], [-0.2, -0.93, 0], [-0.27, -1.14, 0]], 40), 0, 0, 0);
  // A short neck, the round bulge of the pons, and then ever slimmer down to a tip.
  const wide = (t: number) => (lerp(0.115, 0.08, t) + 0.062 * Math.exp(-(((t - 0.3) / 0.14) ** 2))) * (1 - 0.86 * soft((t - 0.62) / 0.4));
  const stem = scatter(inStem, 31, (r) => {
    const t = r(), s = mid.at(t), a = r() * Math.PI * 2, R = wide(t);
    return r() * 0.17 > R ? null : { p: [s.p[0] + R * Math.cos(a) * 1.05, s.p[1] + 0.03 * Math.cos(a), R * Math.sin(a)], s: 0.85 };
  }, 0.9);
  const pos = new Float32Array(n * 3), shade = new Float32Array(n);
  pos.set(top.pos); pos.set(stem.pos, top.n * 3); shade.set(top.shade); shade.set(stem.shade, top.n);
  const start: V = [-0.62, -0.6, 0], lay = pos.slice();
  const body = finish({ pos, shade, gap: top.gap }, NONE, (p) => len(sub(p, start)), 2, lay, beside(n, start), undefined, trunkOf(mid, wide));
  body.dust.still = 0;
  return { ...body, rim: top.rim };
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

/** The brain on a real backbone, which holds nearly half of the entries. The cord runs down inside it. */
function backed(n: number): Body {
  const s = scanOf("backbone")!, { room, tint, bright } = inks("backbone"), rnd = random(9), START = 0.5, K = 0.5, UP = -0.27, HEAD: V = [0, 1.15, 0.08];
  const down = Math.round(n * 0.45), top = growingBrain(n - down), from: number[] = [], spot = (i: number, off = 0): V => [s.pos[i * 3] + s.face[i * 3] * off, s.pos[i * 3 + 1] + UP + s.face[i * 3 + 1] * off, s.pos[i * 3 + 2] + s.face[i * 3 + 2] * off];
  const canal = CANAL.map(([y, z]): V => [0, (y - 1132.13) / 332.65 + UP, (z - 54.7) / 332.65]), mid = new Line(bent([[0, HEAD[1] - 0.12, 0.06], ...canal], 160), 0, 0, START), wide = (t: number) => 0.024 * (1 - 0.7 * soft((t - 0.72) / 0.28)) + 0.03 * Math.exp(-t * 26);
  const bones = scatter(down, 31, (r) => { const i = Math.floor(r() * s.n); if (r() > room(i)) return null; from.push(i); return { p: spot(i, 0.006), s: 1 }; }, 2.4);
  const near = new Map(from.map((i) => { const p = spot(i, 0.006); return [Math.fround(p[0]) + 9 * Math.fround(p[1]), i]; }));
  // On the spine the brain sits level, in its own proportions, and its halves lie close together.
  const NOD = 0.19, cos = Math.cos(NOD), sin = Math.sin(NOD), head = (x: number, y: number, z: number): V => [(z - Math.sign(z) * 0.022 * Math.exp(-((z / 0.12) ** 2))) * K * 1.06, (y * cos - x * sin) * K * 1.06 + HEAD[1], (x * cos + y * sin) * K * 1.06 + HEAD[2]];
  const pos = new Float32Array(n * 3), lay = new Float32Array(n * 3), lie = new Float32Array(n * 4), shade = new Float32Array(n).fill(0.9), crown: V = [0, HEAD[1] + K * 0.75, 0];
  lay.set(top.pos); shade.set(top.shade);
  for (let i = 0; i < top.n; i++) pos.set(head(top.pos[i * 3], top.pos[i * 3 + 1], top.pos[i * 3 + 2]), i * 3);
  const way = (y: number) => START + (HEAD[1] - 0.12 - y);
  for (let k = 0; k < down; k++) {
    const p: V = [bones.pos[k * 3], bones.pos[k * 3 + 1], bones.pos[k * 3 + 2]], i = near.get(p[0] + 9 * p[1]) ?? 0, w = top.n + k, t = (1.05 + UP - p[1]) / 2.1;
    pos.set(p, w * 3); lie.set([s.face[i * 3], s.face[i * 3 + 1], s.face[i * 3 + 2], Math.max(0.15, s.tone[i])], w * 4);
    // Laid along the brain from front to back, so every project keeps one stretch of the spine.
    lay.set([lerp(0.85, -0.85, t), 0.3 * Math.sin(Math.PI * t) + 0.1, p[0] * 2.4], w * 3);
  }
  const dust: number[][] = [];
  for (let i = 0; i < 5200; i++) { const t = rnd(), o = mid.at(t), a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * wide(t); dust.push([o.p[0] + r * Math.cos(a), o.p[1] + (rnd() - 0.5) * 0.01, o.p[2] + r * Math.sin(a), o.d, 0.5 + 0.5 * rnd() ** 2, 0.35 + 0.65 * rnd()]); }
  const spare = dust.length, w = new Wires();
  for (let i = 0; i < s.n; i++) { const p = spot(i); dust.push([p[0], p[1], p[2], way(p[1]), 0.55 + 0.35 * rnd(), s.tone[i] * bright(i), s.face[i * 3], s.face[i * 3 + 1], s.face[i * 3 + 2], rnd() < tint(i) ? 3 : 2]); }
  for (const [x, y, z, light] of folds(n - down)) { const far = Math.hypot(x, y, z) || 1, p = head(x * 0.98, y * 0.98, z * 0.98); dust.push([p[0], p[1], p[2], len(sub(p, crown)) * 0.8, 0.3, Math.max(0.16, light * 1.9), z / far, y / far, x / far, 2]); }
  for (let i = 0; i < 16; i++) {
    const a0 = (i / 16) * Math.PI * 2, q = i % 3 ? 0.86 : 0.4, till = i % 4 ? 0.9 + 0.1 * rnd() : 0.72 + 0.12 * rnd(), off = rnd() * 40, pts: V[] = [];
    for (let k = 0; k <= 40; k++) { const t = (k / 40) * till, o = mid.at(t), a = a0 + 0.5 * noise(t * 5, off, 0); pts.push([o.p[0] + wide(t) * q * Math.cos(a), o.p[1], o.p[2] + wide(t) * q * Math.sin(a)]); }
    w.run(pts, 0.0055, 0.003, START, 0.014);
  }
  const body = finish({ pos, shade, gap: top.gap * K * 1.5 }, w.done(), (p) => (p[1] > HEAD[1] - 0.25 ? len(sub(p, crown)) * 0.8 : way(p[1])), 0, lay, dust, undefined, trunkOf(mid, (t) => wide(t) * 1.15));
  body.lie = lie; body.spare = spare; body.rim = top.rim;
  body.dust.zone = new Uint8Array(body.dust.n).fill(1);
  return body;
}

/** The brain from behind, a loose column of dots with small wings at every joint, and faint strings to the shoulders and round the ribs. */
function column(n: number, skinned = false): Body {
  const rnd = random(9), w = new Wires();
  const K = 0.37, FOOT = -1.34, HEAD: V = [0, 0.77 + K * 0.62, 0.03];
  const START = 0.5;
  const mid = new Line(bent([[0, 0.92, -0.02], [0, 0.6, -0.05], [0, 0.3, -0.07], [0, -0.1, -0.12], [0, -0.5, -0.12], [0, -0.9, -0.07], [0, FOOT, -0.09]], 120), 0, 0, START);
  const wide = (t: number) => 0.056 * (1 - 0.35 * t) * (t > 0.7 ? 1 - 0.62 * Math.min(1, (t - 0.7) / 0.12) : 1) + 0.03 * Math.exp(-t * 26);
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

  {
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
  // On its own the brain looks up a little. On the spine it sits level, in its own proportions, and its halves lie close together.
  const NOD = 0.19, cos = Math.cos(NOD), sin = Math.sin(NOD);
  const head = (x: number, y: number, z: number): V => [(z - Math.sign(z) * 0.022 * Math.exp(-((z / 0.12) ** 2))) * K * 1.06 + HEAD[0], (y * cos - x * sin) * K * 1.06 + HEAD[1], (x * cos + y * sin) * K * 1.06 + HEAD[2]];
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
  const { n, pos, kind, zone } = b.dust, out = kind.some((k) => k % 2 > 0.5) ? new Int32Array(n).fill(-1) : null;
  // In the grown body a speck only looks at its own part, so a rib never takes the colour of the lung behind it.
  if (out && zone && b.parts) {
    const dots = b.parts.map(() => [] as number[]), specks = b.parts.map(() => [] as number[]), at = new Map(b.parts.map((p, i) => [p.zone, i]));
    b.zone!.forEach((z, i) => dots[at.get(z)!]?.push(i)); for (let j = 0; j < n; j++) if (kind[j] % 2 > 0.5) specks[at.get(zone[j])!].push(j);
    b.parts.forEach((p, i) => { if (specks[i].length && dots[i].length) closest(b.pos, dots[i], pos, specks[i], Math.max(p.tall, p.wide, 0.1) * Math.max(0.03, 1.4 / Math.sqrt(dots[i].length)), out); });
  } else if (out) closest(b.pos, Array.from({ length: b.n }, (_, i) => i), pos, Array.from({ length: n }, (_, j) => j).filter((j) => kind[j] % 2 > 0.5), Math.max(0.06, b.gap * 1.5), out);
  nearby.set(b, out);
  return out;
}
/** For each speck the closest dot. Space is cut into cells, and the search goes outwards from the speck's own. */
export function closest(dot: Float32Array, dots: number[], pos: Float32Array, specks: number[], cell: number, out: Int32Array) { finder(dot, dots, pos, cell, out)(specks); }
/** The same, but the specks may come a few at a time. */
export function finder(dot: Float32Array, dots: number[], pos: Float32Array, cell: number, out: Int32Array) {
  const mid = [0, 0, 0]; for (const i of dots) for (let k = 0; k < 3; k++) mid[k] += dot[i * 3 + k] / dots.length;
  const at = (v: number) => Math.floor(v / cell) + 64, side = (v: number) => Math.max(0, Math.min(127, v)), key = (x: number, y: number, z: number) => (side(x) * 128 + side(y)) * 128 + side(z);
  // Every cell knows its first dot, and every dot the next one in its cell.
  const first = new Int32Array(128 ** 3).fill(-1), next = new Int32Array(dot.length / 3);
  for (let q = dots.length - 1; q >= 0; q--) { const i = dots[q], k = key(at(dot[i * 3] - mid[0]), at(dot[i * 3 + 1] - mid[1]), at(dot[i * 3 + 2] - mid[2])); next[i] = first[k]; first[k] = i; }
  return (specks: Iterable<number>) => { for (const j of specks) {
    const x = pos[j * 3] - mid[0], y = pos[j * 3 + 1] - mid[1], z = pos[j * 3 + 2] - mid[2];
    const X = at(x), Y = at(y), Z = at(z), fx = x / cell + 64 - X, fy = y / cell + 64 - Y, fz = z / cell + 64 - Z; let low = Infinity;
    const look = (k: number) => { for (let i = first[k]; i >= 0; i = next[i]) { const far = (dot[i * 3] - mid[0] - x) ** 2 + (dot[i * 3 + 1] - mid[1] - y) ** 2 + (dot[i * 3 + 2] - mid[2] - z) ** 2; if (far < low) { low = far; out[j] = i; } } };
    // How far away the closest wall of a cell is. Whatever is further than the best so far is left out.
    const wall = (f: number, a: number) => (a > 0 ? a - f : a < 0 ? f - a - 1 : 0);
    look(key(X, Y, Z));
    for (let r = 1; r < 12 && (r === 1 || low === Infinity); r++) for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) for (let d = -r; d <= r; d++) {
      if (Math.max(Math.abs(a), Math.abs(c), Math.abs(d)) < r) continue;
      if ((wall(fx, a) ** 2 + wall(fy, c) ** 2 + wall(fz, d) ** 2) * cell * cell < low) look(key(X + a, Y + c, Z + d));
    }
  }
  };
}

/** The shapes that are worked out here. All others come from a file. */
const MAKE: Partial<Record<BodyName, (n: number) => Body>> = { brain: plain, spine: backed, nerves: column, grown: (n) => grownBody(Math.round(n * 0.6), Math.round(n * 0.4)) };
const cache = new Map<string, Body>(), keyOf = (name: BodyName, n: number, more: boolean) => `${name}:${n}:${more && (name === "brain" || name === "nerves")}`;
/** How many shapes are kept. The thread that makes them has already handed them over. */
const KEPT = typeof window === "undefined" ? 2 : 14;
/** A shape, if it has been made already. */
export const known = (name: BodyName, n: number, more: boolean) => cache.get(keyOf(name, n, more));
const store = (key: string, b: Body) => { cache.set(key, b); if (cache.size > KEPT) cache.delete(cache.keys().next().value!); };
/** What was worked out along with a body goes where it is looked for. */
export function keepWith(m: { body: Body; near: Int32Array | null; rows: Uint32Array | null }) { nearby.set(m.body, m.near); if (m.rows) keepOrder(m.body.dust.pos, m.rows); }
/** Takes in a shape that was made in another thread. */
export function keepBody(name: BodyName, n: number, more: boolean, m: { body: Body; near: Int32Array | null; rows: Uint32Array | null }) { store(keyOf(name, n, more), m.body); keepWith(m); }
/** `more` is what a shape can have on top: the stem under the brain, or the whole back over the nervous system. */
export function bodyOf(name: BodyName, n: number, more = false): Body {
  more &&= name === "brain" || name === "nerves";
  const key = keyOf(name, n, more);
  let b = cache.get(key);
  if (!b) {
    b = SCANNED.includes(name) ? scanned(name, n) : !more ? MAKE[name]!(n) : name === "brain" ? stemmed(n) : column(n, true);
    store(key, b);
  }
  return b;
}

// Shapes from a file are filled with the same tools.
export { add, ball, bent, len, lerp, Line, mixV, type Rnd, random, scatter, soft, sub, trunkOf, type V, Wires };
export { FULL, grownBody } from "./grown.ts";
