import { noise } from "./shape.ts";
import { type Axis, axisFor, keysFor, weekStart } from "../../../shared/table.ts";
import { type KindName, type Order, type Sight, kindOf } from "../../../shared/sight.ts";
import type { BrainData, Dim, Folder } from "../../../shared/types.ts";
import { random } from "./shape.ts";
import { grow } from "./tree.ts";
import { flat } from "./flat.ts";

/** Which way the text runs from its point: -1 leftwards, 0 centred, 1 rightwards. `up` moves it above (1) or below (-1). */
export interface Label { text: string; x: number; y: number; z: number; /** How far it stands out from the middle of a slab, on whichever side is looked at. */ out: number; /** Turned, in degrees. */ turn: number; a: -1 | 0 | 1; up: -1 | 0 | 1; kind: "" | "box" | "soft" | "big"; rank: number; ids?: number[]; /** Its colour, when that is not the one of all text. */ ink?: Ink }
export type Ink = "ink" | "up" | "down" | number;
/** Lines that belong together, by where they stand among the thin lines, and the entries they join. */
export interface Way { from: number; to: number; label: string; ink: Ink; ends: { label: string; ids: number[] }[] }
export interface Arrangement {
  ways: Way[];
  pos: Float32Array; on: Uint8Array;
  /** Which way each dot leaves its clump when one comes closer, as far as there is room. Two numbers a dot, where there are clumps. */
  fan?: Float32Array;
  /** Dot size in the same units as the positions. */
  dot: number;
  labels: Label[];
  /** Thin lines: six numbers a piece, with a strength and an ink for each. */
  lines: number[]; strength: number[]; inks: Ink[];
  /** Smooth fills that fade downwards: a slice each, as left, right, bottom, and the top at either side. */
  /** Solid balls that hide what is behind them: middle and size. */
  balls: number[];
  /** Corners of triangles that hide what is behind them, for solids that are not round. */
  solid: number[];
  /** Fine coloured grain that fills the shapes: a point, the way its face looks (or nothing), and the entry whose colour it takes (-1 rising, -2 falling, -3 ink). */
  grain: number[] | Float32Array; grainFace: number[] | Float32Array; grainOf: number[] | Int32Array;
  /** How it first stands, turned and tipped. */
  face: [number, number];
  /** Good from every side, so it can keep turning by itself. A chart stands still until it is turned. */
  round: boolean; deep: boolean;
  w: number; h: number;
  ask: string; answer: string;
}
export interface Room { w: number; h: number; /** Size of one pixel. */ px: number; /** What the grain of a chart is measured in, when that is finer than a pixel. */ grit?: number }

const DAY = 86400000;
const TIME = new Set<Dim>(["year", "month", "week", "day"]);
const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const num = (n: number) => n.toLocaleString("en");
const some = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const entries = (n: number) => some(n, "entry", "entries");
const share = (n: number, all: number) => { const p = (100 * n) / (all || 1); return p && p < 1 ? "under 1%" : `${Math.round(p)}%`; };
const date = (t: number, year = true) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
const dayOf = (t: number) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
const dayAt = (k: number) => { const d = new Date(k * DAY); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(); };
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

type At = [number, number, number];
interface Skin { face?: (u: number, v: number) => At; fine?: number; only?: number; /** Half of how thick it is. */ thick?: number; /** Its outline, when that is not simply `at`, and into how many steps it is cut both ways. */ mesh?: (u: number, v: number) => At; cells?: [number, number] }
export interface Group { key: string; label: string; ids: number[]; color?: number }

/** Where dots, thin lines and labels are put down. */
export class Board {
  pos: Float32Array; on: Uint8Array;
  labels: Label[] = []; lines: number[] = []; strength: number[] = []; inks: Ink[] = []; balls: number[] = []; solid: number[] = []; ways: Way[] = [];
  private gaps: [number, number][] = [];
  rnd = random(3);
  w: number; h: number; px: number; grit: number; scatter: boolean; deep: boolean;
  constructor(n: number, room: Room, scatter: boolean, deep: boolean, form: boolean) {
    this.pos = new Float32Array(n * 3); this.on = new Uint8Array(n);
    this.w = room.w; this.h = room.h; this.px = room.px; this.grit = form ? room.px : room.grit ?? room.px; this.scatter = scatter; this.deep = deep;
  }
  /** Half of how thick flat shapes are, and how far forward they stand. Forms that are solid by themselves have 0. */
  thick = 0; mid = 0; twin = true;
  /** Drawn as on paper: no thickness, thin lines, and no dot that isn't an entry. */
  flat = false;
  put(i: number, x: number, y: number, z = 0) { this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.on[i] = 1; }
  grain: number[] = []; grainFace: number[] = []; grainOf: number[] = [];
  /** Fills any surface with its entries and with fine grain. `at` turns two numbers from 0 to 1 into a place, evenly by area; entries run along the first. */
  fill(ids: number[], area: number, at: (u: number, v: number) => At, o: Skin = {}) {
    const n = ids.length, lift = this.thick && !o.face ? this.mid + (o.thick ?? this.thick) + 0.002 : 0; if (!n) return;
    if (o.only === undefined) {
      this.room(area, n);
      const s = this.rnd();
      ids.forEach((i, k) => { const j = this.scatter ? (this.rnd() - 0.5) * 0.9 : 0; const p = at((k + 0.5 + j) / n, (k * 0.6180339887 + s + (this.scatter ? this.rnd() * 0.12 : 0)) % 1); this.put(i, p[0], p[1], p[2] + lift); });
    }
    if (!this.flat) this.wash(ids, area, at, o);
  }
  wash(ids: number[], area: number, at: (u: number, v: number) => At, o: Skin = {}) {
    if (this.thick && !o.face) {
      // A flat shape becomes a slab: a front, a back, walls all round, and a body that hides what is behind it.
      const t = o.thick ?? this.thick, z = this.mid, fine = o.fine ?? 4.6, n = ids.length, [nu, nv] = o.cells ?? [1, 1];
      for (const m of [1, -1]) this.wash(ids, area, (u, v) => { const p = at(u, v); return [p[0], p[1], z + m * t]; }, { fine: m > 0 ? fine : fine * 1.25, only: o.only, face: () => [0, 0, m] });
      this.hull(o.mesh ?? at, nu, nv, t, (u) => o.only ?? ids[Math.min(n - 1, Math.floor(u * n))], Math.min(3.8, fine));
      return;
    }
    const m = Math.min(40000, Math.round(area / (this.grit * (o.fine ?? 4.6) * 0.62) ** 2)), n = ids.length;
    for (let j = 0; j < m; j++) {
      const u = (j + this.rnd()) / m, v = this.rnd();
      this.grain.push(...at(u, v)); this.grainFace.push(...(o.face ? o.face(u, v) : [0, 0, 0] as At)); this.grainOf.push(o.only ?? ids[Math.min(n - 1, Math.floor(u * n))]);
    }
  }
  /** The body of a slab and the grain on its walls. `mesh` is its outline, cut into `nu` by `nv`. */
  hull(mesh: (u: number, v: number) => At, nu: number, nv: number, t: number, own: (u: number) => number, fine: number) {
    if (this.flat) return;
    const z = this.mid, P = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => mesh(i / nu, j / nv))), thin = 0.35 * this.px, off = (a: At, e: At) => Math.hypot(a[0] - e[0], a[1] - e[1]);
    const quad = (a: At, e: At, za: number, ze: number) => this.solid.push(a[0], a[1], za, e[0], e[1], za, e[0], e[1], ze, a[0], a[1], za, e[0], e[1], ze, a[0], a[1], ze);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = P[i][j], e = P[i + 1][j], f = P[i + 1][j + 1], g = P[i][j + 1];
      if (off(a, g) + off(e, f) < thin) continue;
      for (const m of [z + t, z - t]) this.solid.push(a[0], a[1], m, e[0], e[1], m, f[0], f[1], m, a[0], a[1], m, f[0], f[1], m, g[0], g[1], m);
    }
    const wall = (a: At, e: At, inner: At, u0: number, u1: number) => {
      const l = off(a, e); if (l < 1e-5) return;
      let nx = (e[1] - a[1]) / l, ny = (a[0] - e[0]) / l; if (nx * (inner[0] - a[0]) + ny * (inner[1] - a[1]) > 0) { nx = -nx; ny = -ny; }
      quad(a, e, z - t, z + t);
      this.walls.push({ a, e, nx, ny, z, t, want: Math.min(9000, (l * 2 * t) / (this.grit * fine * 0.62) ** 2), own: (f) => own(lerp(u0, u1, f)) });
    };
    // Where a shape closes on itself, like a disc, there is no wall.
    const closed = (a: At[], e: At[]) => a.every((p, k) => off(p, e[k]) < 1e-6), lo = P.map((r) => r[0]), hi = P.map((r) => r[nv]);
    if (!closed(lo, hi)) for (let i = 0; i < nu; i++) { if (off(lo[i], hi[i]) + off(lo[i + 1], hi[i + 1]) < 2 * thin) continue; wall(lo[i], lo[i + 1], P[i][1], i / nu, (i + 1) / nu); wall(hi[i], hi[i + 1], P[i][nv - 1], i / nu, (i + 1) / nu); }
    if (!closed(P[0], P[nu])) for (let j = 0; j < nv; j++) { wall(P[0][j], P[0][j + 1], P[1][j], 0, 0); wall(P[nu][j], P[nu][j + 1], P[nu - 1][j], 1, 1); }
  }
  walls: { a: At; e: At; nx: number; ny: number; z: number; t: number; want: number; own: (f: number) => number }[] = [];
  /** Puts the grain on every wall. They share one amount, so a graph of a thousand ribbons is no heavier than one of ten. */
  plaster() {
    // Where two pieces touch, the walls between them can never be seen. Where layers of one shape end together, the thickest wall is the outside.
    type Wall = (typeof this.walls)[0];
    const same = new Map<string, Wall[]>(), spot = (p: At, z: number) => `${Math.round(p[0] / this.px)},${Math.round(p[1] / this.px)},${Math.round(z * 500)}`;
    for (const w of this.walls) { const p = spot(w.a, w.z), q = spot(w.e, w.z), key = p < q ? `${p}|${q}` : `${q}|${p}`, l = same.get(key); if (l) l.push(w); else same.set(key, [w]); }
    this.walls = [...same.values()].flatMap((l) => {
      if (l.length === 1) return l;
      const out = l.reduce((m, w) => (w.t > m.t ? w : m));
      return l.some((w) => w.nx * out.nx + w.ny * out.ny < 0 && w.t > out.t - 1e-6) ? [] : [out];
    });
    const most = (0.6 * this.w * this.h) / this.grit ** 2, share = Math.min(1, most / (sum(this.walls.map((w) => w.want)) || 1));
    for (const w of this.walls) for (let c = Math.floor(w.want * share + this.rnd()); c > 0; c--) { const f = this.rnd(); this.grain.push(lerp(w.a[0], w.e[0], f), lerp(w.a[1], w.e[1], f), w.z + (this.rnd() * 2 - 1) * w.t); this.grainFace.push(w.nx, w.ny, 0); this.grainOf.push(w.own(f)); }
    this.walls = [];
  }
  /** Moves and scales everything so that it fills the space from the side it first shows. */
  fit([yaw, pitch]: [number, number], about = false) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), far = 5.1;
    const reach = (k: number, dy: number) => {
      let x0 = 0, x1 = 0, y0 = 9, y1 = -9;
      const see = (x: number, y: number, z: number) => { x *= k; y = (y - dy) * k; z *= k; const u = x * cy + z * sy, w = -x * sy + z * cy, side = about ? Math.hypot(x, z) : Math.abs(x) * 0.98, v = y * cp - w * sp, q = far / (far - y * sp - w * cp); x0 = Math.min(x0, u * q, -side); x1 = Math.max(x1, u * q, side); y0 = Math.min(y0, v * q); y1 = Math.max(y1, v * q); };
      for (let i = 0; i < this.on.length; i++) if (this.on[i]) see(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
      for (const a of [this.lines, this.solid]) for (let i = 0; i < a.length; i += 3) see(a[i], a[i + 1], a[i + 2]);
      for (const l of this.labels) if (l.kind === "box" || l.a) see(l.x, l.y, l.z + l.out);
      for (const l of this.labels) if (l.turn) { const q = (l.turn * Math.PI) / 180, long = (l.text.length * 6.6 + 6) * this.px; see(l.x + (Math.cos(q) * long) / k, l.y - (Math.sin(q) * long) / k, l.z + l.out); } else if (l.a) { const u = (l.x * cy + (l.z + l.out) * sy) * k + l.a * (l.text.length * 6.9 + 12) * this.px * 1.09; x0 = Math.min(x0, u); x1 = Math.max(x1, u); }
      return { w: this.flat ? x1 - x0 : 2 * Math.max(-x0, x1), h: y1 - y0, mid: (y0 + y1) / 2, side: (x0 + x1) / 2 };
    };
    let k = 1, dy = 0;
    for (let pass = 0; pass < 3; pass++) { const q = reach(k, dy); dy += q.mid / cp / k; k *= Math.min((this.w * 0.97) / q.w, (this.h * 0.94 - 30 * this.px) / q.h) * (this.flat ? 1.03 : 1.09); }
    // On paper the middle is the middle of all there is, names and all.
    if (this.flat) { const { side } = reach(k, dy); for (const a of [this.pos, this.lines, this.grain]) for (let i = 0; i < a.length; i += 3) a[i] -= side / k; for (const l of this.labels) l.x -= side / k; }
    for (const a of [this.pos, this.lines, this.grain, this.solid]) for (let i = 0; i < a.length; i += 3) { a[i] *= k; a[i + 1] = (a[i + 1] - dy) * k; a[i + 2] *= k; }
    for (const l of this.labels) { l.x *= k; l.y = (l.y - dy) * k; l.z *= k; l.out *= k; }
    for (let i = 0; i < this.balls.length; i += 4) { this.balls[i] *= k; this.balls[i + 1] = (this.balls[i + 1] - dy) * k; this.balls[i + 2] *= k; this.balls[i + 3] *= k; }
  }
  /** Fills between two curves, evenly however thick it gets, and returns the area. */
  band(ids: number[], x0: number, x1: number, lo: (t: number) => number, hi: (t: number) => number, o: Skin & { wash?: boolean } = {}) {
    const N = 160, run = [0];
    for (let i = 0; i < N; i++) run.push(run[i] + Math.max(1e-7, hi((i + 0.5) / N) - lo((i + 0.5) / N)));
    const all = run[N], area = (all / N) * (x1 - x0);
    const at = (u: number, v: number): At => {
      const w = u * all; let a = 0, e = N; while (e - a > 1) { const m = (a + e) >> 1; if (run[m] <= w) a = m; else e = m; }
      const t = Math.min(1, Math.max(0, (a + (w - run[a]) / (run[a + 1] - run[a])) / N));
      return [lerp(x0, x1, t), lerp(lo(t), hi(t), v), 0];
    };
    const cut: Skin = { cells: [160, 1], mesh: (t, v) => [lerp(x0, x1, t), lerp(lo(t), hi(t), v), 0], ...o };
    if (o.wash) this.wash(ids, area, at, cut); else this.fill(ids, area, at, cut);
    return area;
  }
  /** A stroke made of dots: thickest along its middle, thinning out to both sides. A weaker stroke has fewer dots. */
  pen(a: At, e: At, s = 0.8, ink: Ink = "ink", thick = this.thick) {
    if (this.flat) { this.seg(a, e, Math.min(1, s * 0.6), ink); return; }
    if (thick) { for (const m of [1, -1]) this.pen([a[0], a[1], a[2] + this.mid + m * (thick + 0.001)], [e[0], e[1], e[2] + this.mid + m * (thick + 0.001)], m > 0 ? s : s * 0.7, ink, 0); return; }
    const d = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], l = Math.hypot(...d), many = Math.floor((l / this.grit) * 1.15 * s + this.rnd()), of = ink === "up" ? -1 : ink === "down" ? -2 : -3;
    for (let j = 0; j < many; j++) {
      const f = this.rnd(), off = ((this.rnd() + this.rnd() + this.rnd()) / 1.5 - 1) * 2.1 * this.grit;
      this.grain.push(a[0] + d[0] * f - (d[1] / l) * off, a[1] + d[1] * f + (d[0] / l) * off, a[2] + d[2] * f); this.grainFace.push(0, 0, 0); this.grainOf.push(of);
    }
  }
  strand(f: (t: number) => At, steps: number, s = 0.8, ink: Ink = "ink", thick = this.thick) { let p = f(0); for (let i = 1; i <= steps; i++) { const q = f(i / steps); this.pen(p, q, s, ink, thick); p = q; } }
  edge(x0: number, x1: number, f: (t: number) => number, s = 0.8, ink: Ink = "ink", steps = 220, thick = this.thick) { this.strand((t) => [lerp(x0, x1, t), f(t), 0], steps, s, ink, thick); }
  block(ids: number[], x: number, y: number, w: number, h: number, o: Skin & { tall?: boolean; /** Without its outline on paper. */ bare?: true } = {}) {
    if (this.flat && !o.bare && Math.min(w, h) > 5 * this.px) { this.frame(x, y, w, h, 0.32); const m = 2.5 * this.px; x += m; y += m; w -= 2 * m; h -= 2 * m; }
    this.fill(ids, w * h, (u, v) => (o.tall ? [x + v * w, y + u * h, 0] : [x + u * w, y + v * h, 0]), o); }
  /** The outside of a box: entries and grain on its faces, thin lines on its edges. */
  crate(ids: number[], c: At, d: At, s = 0.6, floor = false) {
    const [x, y, z] = c, [w, h, e] = d;
    const faces: [number, (a: number, b: number) => At, At][] = [
      [w * e, (a, b) => [x + a * w, y + h, z + b * e], [0, 1, 0]], [w * h, (a, b) => [x + a * w, y + b * h, z + e], [0, 0, 1]], [e * h, (a, b) => [x + w, y + b * h, z + a * e], [1, 0, 0]],
      [w * h, (a, b) => [x + a * w, y + b * h, z], [0, 0, -1]], [e * h, (a, b) => [x, y + b * h, z + a * e], [-1, 0, 0]], [floor ? 0 : w * e, (a, b) => [x + a * w, y, z + b * e], [0, -1, 0]],
    ];
    const area = sum(faces.map((f) => f[0]));
    const which = (u: number) => { let q = u * area; for (const f of faces) { if (q <= f[0] && f[0]) return { f, t: q / f[0] }; q -= f[0]; } return { f: faces[0], t: 0.5 }; };
    this.fill(ids, area, (u, v) => { const { f, t } = which(u); return f[1](t, v); }, { face: (u) => which(u).f[2] });
    this.cage(c, d, s);
    // The inside of a tower is closed, so only its near faces show.
    if (floor && !this.flat) { const m = 0.0025, p = (i: number): At => [x + (i & 1 ? w - m : m), y + (i & 2 ? h - m : 0), z + (i & 4 ? e - m : m)]; for (const q of [[2, 3, 7, 6], [4, 5, 7, 6], [1, 5, 7, 3], [0, 1, 3, 2], [0, 4, 6, 2]]) { const [a, f, g, k] = q.map(p); this.solid.push(...a, ...f, ...g, ...a, ...g, ...k); } }
  }
  cage([x, y, z]: At, [w, h, e]: At, s = 0.6, ink: Ink = "ink") {
    const p = (i: number): At => [x + (i & 1 ? w : 0), y + (i & 2 ? h : 0), z + (i & 4 ? e : 0)];
    for (const [a, q] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) this.seg(p(a), p(q), s, ink);
  }
  /** A thin line. Beside slabs the strong ones run along the front and the back, and the faint ones between the two. */
  seg(a: At, e: At, s = 0.3, ink: Ink = "ink") {
    for (const m of this.thick && this.twin && s >= 0.6 && !a[2] && !e[2] ? [1, -1] : [0]) { const z = this.mid + m * this.thick; this.lines.push(a[0], a[1], a[2] + z, e[0], e[1], e[2] + z); this.strength.push(s); this.inks.push(ink); }
  }
  trail(f: (t: number) => At, steps: number, s = 0.3, ink: Ink = "ink") { let p = f(0); for (let i = 1; i <= steps; i++) { const q = f(i / steps); this.seg(p, q, s, ink); p = q; } }
  /** A planet with a surface of its own. The specks lie on its skin, and its far side stays hidden. */
  world(ids: number[], c: At, r: number, look: number, o: { fine?: number } = {}) {
    const n = ids.length; if (!n) return;
    if (this.flat) return this.disc(ids, c, r);
    const rnd = this.rnd, dir = (): At => { const y = 1 - 2 * rnd(), q = Math.sqrt(1 - y * y), a = rnd() * TAU; return [q * Math.cos(a), y, q * Math.sin(a)]; };
    const turn = rnd() * TAU, ct = Math.cos(turn), st = Math.sin(turn), lean = (rnd() - 0.5) * 0.9, roll = (rnd() - 0.5) * 0.5, cl = Math.cos(lean), sl = Math.sin(lean), cr = Math.cos(roll), sr = Math.sin(roll);
    const tip = ([x, y, z]: At): At => { const a = x * cl - y * sl, e = x * sl + y * cl; return [a, e * cr - z * sr, e * sr + z * cr]; };
    const put = (p: At, l: number): At => [c[0] + p[0] * l, c[1] + p[1] * l, c[2] + p[2] * l];
    this.balls.push(...c, r * 0.955);
    for (const i of ids) { const p = tip(dir()); this.put(i, ...put(p, r * 1.015)); }
    const m = Math.min(60000, Math.max(80, Math.round((12 * Math.PI * r * r) / (this.grit * (o.fine ?? 2.5) * 0.62) ** 2)));
    const speck = (p: At, face: At, of: number) => { this.grain.push(...p); this.grainFace.push(...face); this.grainOf.push(of); };
    const g = globe(look, m);
    for (let j = 0; j < m; j++) {
      if (!g.kind[j]) continue;
      const x = g.at[j * 3], z = g.at[j * 3 + 2], p = tip([x * ct - z * st, g.at[j * 3 + 1], x * st + z * ct]);
      speck(put(p, r * (1 + g.up[j])), [p[0] * 1.25, p[1] * 1.25, p[2] * 1.25], g.kind[j] === 2 ? -3 : ids[j % n]);
    }
    // A thin haze round the edge.
    for (let j = 0; j < m * 0.05; j++) speck(put(dir(), r * (1.01 + 0.14 * rnd() ** 2)), [0, 0, 0], ids[j % n]);
    if (look % WORLDS === 0) for (let j = 0; j < m * 0.42; j++) {
      const a = rnd() * TAU, q = 1.38 + 0.78 * rnd(); if ((q > 1.74 && q < 1.82) || rnd() > 0.45 + 0.55 * Math.sin(q * 46) ** 2) continue;
      speck(put(tip([q * Math.cos(a), 0.012 * (rnd() - 0.5), q * Math.sin(a)]), r), [0, 0, 0], rnd() < 0.12 ? -3 : ids[j % n]);
    }
  }
  private way(): At { const y = 1 - 2 * this.rnd(), q = Math.sqrt(1 - y * y), a = this.rnd() * TAU; return [q * Math.cos(a), y, q * Math.sin(a)]; }
  private many(area: number, fine: number, most: number) { return Math.min(most, Math.max(24, Math.round(area / (this.grit * fine * 0.62) ** 2))); }
  private speck(p: At, face: At, of: number) { this.grain.push(p[0], p[1], p[2]); this.grainFace.push(face[0], face[1], face[2]); this.grainOf.push(of); }
  /** A small solid ball in the light, with faint clouds in its skin. */
  pearl(ids: number[], c: At, r: number) {
    const n = ids.length; if (!n) return;
    if (this.flat) return this.disc(ids, c, r);
    const o = this.rnd() * 90, on = (p: At, l: number): At => [c[0] + p[0] * l, c[1] + p[1] * l, c[2] + p[2] * l];
    this.balls.push(...c, r * 0.95);
    for (const i of ids) this.put(i, ...on(this.way(), r * 1.015));
    for (let j = this.many(4 * Math.PI * r * r, 1.25, 20000); j > 0; j--) { const p = this.way(); if (this.rnd() < 0.72 + 1.1 * noise(p[0] * 2.6 + o, p[1] * 2.6, p[2] * 2.6)) this.speck(on(p, r), [p[0] * 1.12, p[1] * 1.12, p[2] * 1.12], ids[j % n]); }
  }
  /** A star: thick with light in the middle and thinning out all round. */
  star(ids: number[], c: At, r: number) {
    const n = ids.length; if (!n) return;
    if (this.flat) return this.disc(ids, c, r);
    const on = (l: number): At => { const p = this.way(); return [c[0] + p[0] * l, c[1] + p[1] * l, c[2] + p[2] * l]; };
    this.balls.push(...c, r * 0.9);
    for (const i of ids) this.put(i, ...on(r * (1.01 + 0.5 * this.rnd() ** 5)));
    const m = this.many(4 * Math.PI * r * r, 1.9, 26000);
    for (let j = 0; j < m; j++) this.speck(on(r), [0, 0, 0], -3);
    for (let j = 0; j < m * 0.55; j++) this.speck(on(r * (1 + 0.75 * this.rnd() ** 3.2)), [0, 0, 0], -3);
  }
  /** A ball with a piece cut out of it. The oldest entries lie at the core, and every layer round it is a later stretch. */
  opened(ids: number[], c: At, r: number, seed = 0) {
    const n = ids.length; if (!n) return;
    if (this.flat) return this.disc(ids, c, r);
    // The missing piece faces you, a little to the upper right, and never quite the same way.
    const unit = (p: At): At => { const l = Math.hypot(...p); return [p[0] / l, p[1] / l, p[2] / l]; }, cross = (a: At, e: At): At => [a[1] * e[2] - a[2] * e[1], a[2] * e[0] - a[0] * e[2], a[0] * e[1] - a[1] * e[0]];
    const out = unit([0.2 + 0.12 * Math.sin(seed * 2.4), 0.22 + 0.1 * Math.cos(seed * 1.7), 1]), side = unit(cross([0, 1, 0], out)), top = cross(out, side), roll = 0.52 + 0.24 * Math.sin(seed * 3.1);
    const axis = [0, 1, 2].map((k): At => { const a = roll + (k * TAU) / 3, u = Math.cos(a) * Math.SQRT2, v = Math.sin(a) * Math.SQRT2; return unit([out[0] + side[0] * u + top[0] * v, out[1] + side[1] * u + top[1] * v, out[2] + side[2] * u + top[2] * v]); });
    const dot = (a: At, e: At) => a[0] * e[0] + a[1] * e[1] + a[2] * e[2], gone = (p: At) => axis.every((a) => dot(p, a) > 0), on = (p: At, l: number): At => [c[0] + p[0] * l, c[1] + p[1] * l, c[2] + p[2] * l];
    const skin = (): At => { let p = this.way(); while (gone(p)) p = this.way(); return p; };
    // A spot on one of the three cut faces, `q` of the way from the core to the skin.
    const cutAt = (k: number, q: number, lift = 0): At => { const a = this.rnd() * Math.PI / 2, u = axis[(k + 1) % 3], v = axis[(k + 2) % 3], w = axis[k], x = Math.cos(a) * q * r, y = Math.sin(a) * q * r; return [0, 1, 2].map((z) => c[z] + u[z] * x + v[z] * y + w[z] * lift) as At; };
    const layers = Math.max(2, Math.min(5, Math.round(1 + Math.log10(n) * 1.5))), core = 0.34, edge = (k: number) => core + (1 - core) * Math.pow(k / layers, 0.85);
    ids.forEach((i, k) => {
      const f = (k + 0.5) / n;
      if (f < 0.1) { this.put(i, ...on(this.way(), r * core * 1.03)); return; }
      if (f > 0.55) { this.put(i, ...on(skin(), r * 1.015)); return; }
      const t = ((f - 0.1) / 0.45) * layers, l = Math.floor(t); this.put(i, ...cutAt(k % 3, lerp(edge(l) + 0.02, edge(l + 1) - 0.02, Math.sqrt(t - l)), r * 0.012));
    });
    const hull = this.many(3.5 * Math.PI * r * r, 1.55, 42000), o = seed * 13.7;
    // The skin is folded like bark: thick on the ridges, thin in the furrows.
    for (let j = 0; j < hull; j++) { const p = skin(), bend = noise(p[0] * 1.7 + o, p[1] * 1.7, p[2] * 1.7), ridge = 1 - Math.abs(noise(p[0] * 4 + o + bend * 1.6, p[1] * 4 + bend, p[2] * 4)) * 2.6; if (this.rnd() < 0.42 + 0.75 * Math.max(0, ridge)) this.speck(on(p, r), [p[0] * 1.12, p[1] * 1.12, p[2] * 1.12], ids[Math.floor(n * (0.55 + 0.45 * this.rnd()))]); }
    const flat = this.many(0.75 * Math.PI * r * r, 1.3, 32000);
    for (let j = 0; j < flat; j++) {
      const q = Math.sqrt(lerp(core * core, 1, this.rnd())); let l = 0; while (l < layers - 1 && q > edge(l + 1)) l++;
      const into = (q - edge(l)) / (edge(l + 1) - edge(l)), rim = into > 0.88 || q > 0.965; if (!rim && this.rnd() > (l % 2 ? 0.3 : 0.95) * (0.5 + 0.5 * into)) continue;
      const k = j % 3, a = axis[k]; this.speck(cutAt(k, q), [a[0] * 1.12, a[1] * 1.12, a[2] * 1.12], rim ? -3 : ids[Math.floor(n * 0.55 * ((l + this.rnd()) / layers))]);
    }
    this.balls.push(...c, r * core * 0.95);
    // The core glows into the gap.
    for (let j = this.many(4 * Math.PI * (r * core) ** 2, 1.4, 9000); j > 0; j--) { const p = this.way(); this.speck(on(p, r * core), [p[0] * 1.12, p[1] * 1.12, p[2] * 1.12], j % 5 < 2 ? ids[Math.floor(n * 0.1 * this.rnd())] : -3); if (j % 3 === 0 && gone(p)) this.speck(on(p, r * (core + 0.34 * this.rnd() ** 2.6)), [0, 0, 0], j % 2 ? -3 : ids[0]); }
    // What hides the far side: the ball without its missing piece, and the three faces of the cut.
    const S = 7, tri = (x: At, y: At, z: At) => this.solid.push(...x, ...y, ...z);
    for (let m = 1; m < 8; m++) {
      const [u, v, w] = axis.map((a, k): At => (m & (1 << k) ? [-a[0], -a[1], -a[2]] : a)), spot = (i: number, j: number): At => { const e = S - i - j; return on(unit([0, 1, 2].map((z) => u[z] * i + v[z] * j + w[z] * e) as At), r * 0.965); };
      for (let i = 0; i < S; i++) for (let j = 0; j < S - i; j++) { tri(spot(i, j), spot(i + 1, j), spot(i, j + 1)); if (i + j < S - 1) tri(spot(i + 1, j), spot(i + 1, j + 1), spot(i, j + 1)); }
    }
    for (let k = 0; k < 3; k++) { const u = axis[(k + 1) % 3], v = axis[(k + 2) % 3], a = axis[k], at = (t: number): At => [0, 1, 2].map((z) => c[z] - a[z] * r * 0.012 + (u[z] * Math.cos(t) + v[z] * Math.sin(t)) * r * 0.965) as At, mid = on(a, -r * 0.012); for (let i = 0; i < 12; i++) tri(mid, at((i / 12) * Math.PI / 2), at(((i + 1) / 12) * Math.PI / 2)); }
  }
  /** A circle of entries, the oldest in the middle, wound outwards like the seeds of a sunflower. */
  disc(ids: number[], [x, y]: At, r: number) {
    const n = ids.length, in0 = Math.max(0.5 * r, r - 4 * this.px); if (!n) return;
    this.room(Math.PI * r * r, n);
    ids.forEach((i, k) => { const q = in0 * Math.sqrt((k + 0.5) / n), a = k * 2.39996323 + x * 9; this.put(i, x + q * Math.cos(a), y + q * Math.sin(a)); });
    this.trail((t) => [x + r * Math.sin(t * TAU), y + r * Math.cos(t * TAU), 0], Math.max(24, Math.min(96, Math.round((r / this.px) * 0.8))), 0.6, this.wear(ids));
  }
  /** A loose heap of dots without an edge. The more there are, the wider it gets, and every heap is as dense as the next. */
  heaps: number[][] = []; spread = 0;
  /** How far the dots of every clump can move out before two clumps touch, once all is in its place. */
  fan(by: number) {
    const out = new Float32Array(this.on.length * 2);
    for (const ids of this.heaps) {
      let x = 0, y = 0; for (const i of ids) { x += this.pos[i * 3] / ids.length; y += this.pos[i * 3 + 1] / ids.length; }
      for (const i of ids) { out[i * 2] = (this.pos[i * 3] - x) * by; out[i * 2 + 1] = (this.pos[i * 3 + 1] - y) * by; }
    }
    return out;
  }
  heap(ids: number[], [x, y]: At, r: number) {
    const n = ids.length, gap = r * Math.sqrt(Math.PI / n); if (!n) return;
    this.room(Math.PI * r * r, n); this.full = 1; this.heaps.push(ids);
    ids.forEach((i, k) => { const q = r * Math.sqrt((k + 0.5) / n), a = k * 2.39996323 + x * 9 + y * 5; this.put(i, x + q * Math.cos(a) + (this.rnd() - 0.5) * gap * 0.5, y + q * Math.sin(a) + (this.rnd() - 0.5) * gap * 0.5); });
  }
  /** How much of the room between them flat dots take up. */
  full = 0.6;
  /** The colour of a group, by its entries. */
  wear: (ids: number[]) => Ink = () => "ink";
  /** Presses everything onto the page. Seen from above, what lay at the back is at the top. */
  press(above: boolean) {
    for (const a of [this.pos, this.lines, this.grain]) for (let i = 0; i < a.length; i += 3) { if (above) a[i + 1] = -a[i + 2]; a[i + 2] = 0; }
    for (const l of this.labels) { if (above) l.y = -l.z; l.z = l.out = 0; }
    this.grainFace.fill(0); this.balls = []; this.solid = []; this.walls = [];
  }
  room(area: number, n: number) { if (n) this.gaps.push([Math.sqrt(Math.max(1e-9, area) / n), n]); }
  line(x0: number, y0: number, x1: number, y1: number, s = 0.3, ink: Ink = "ink", z = 0) { this.seg([x0, y0, z], [x1, y1, z], s, ink); }
  path(p: [number, number][], s = 0.3, ink: Ink = "ink") { for (let i = 1; i < p.length; i++) this.line(...p[i - 1], ...p[i], s, ink); }
  plot(f: (t: number) => [number, number], steps: number, s = 0.3, ink: Ink = "ink") { this.path(Array.from({ length: steps + 1 }, (_, i) => f(i / steps)), s, ink); }
  arc(r: number, a0: number, a1: number, s = 0.3, ink: Ink = "ink") { this.plot((t) => { const a = lerp(a0, a1, t); return [r * Math.sin(a), r * Math.cos(a)]; }, Math.max(2, Math.ceil((a1 - a0) * 24)), s, ink); }
  frame(x: number, y: number, w: number, h: number, s = 0.4, ink: Ink = "ink") { this.path([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], s, ink); if (this.thick && this.twin && s >= 0.6) for (const p of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]) { this.lines.push(p[0], p[1], this.mid - this.thick, p[0], p[1], this.mid + this.thick); this.strength.push(s); this.inks.push(ink); } }
  label(text: string, x: number, y: number, a: Label["a"] = 0, more: Partial<Label> = {}) { this.labels.push({ text, x, y, z: this.mid, out: (a === 1 && !more.turn ? -1 : 1) * this.thick, turn: 0, a, up: 0, kind: "", rank: 0, ...more }); }
  /** A dot that leaves some air at the usual crowding, so filled areas still read as dots. */
  dot() {
    const g = this.gaps.sort((a, b) => a[0] - b[0]);
    const half = sum(g.map((x) => x[1])) * 0.35;
    let seen = 0, gap = 0.02;
    for (const [s, n] of g) { gap = s; if ((seen += n) >= half) break; }
    if (this.flat) return Math.max(this.px * 3.3, Math.min(this.px * 5.6, gap * this.full));
    return Math.max(this.px * 2, Math.min(this.px * 6.5, gap * 0.5));
  }
}

const WORLDS = 8;
/** How thick the specks lie at each spot of a planet, how many of them are pale, and how high the ground is. */
function surface(look: number, rnd: () => number): (p: At) => { thick: number; pale: number; up: number } {
  const o = [rnd() * 50, rnd() * 50, rnd() * 50], n = (p: At, k: number, d = 0) => noise(p[0] * k + o[0] + d, p[1] * k + o[1], p[2] * k + o[2] - d);
  const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const rough = (p: At, k: number) => n(p, k) + 0.5 * n(p, k * 2.1, 9) + 0.25 * n(p, k * 4.3, 21);
  const some = (count: number, lo: number, hi: number) => Array.from({ length: count }, () => { const y = 1.7 * rnd() - 0.85, q = Math.sqrt(1 - y * y), a = rnd() * TAU; return { c: [q * Math.cos(a), y, q * Math.sin(a)] as At, r: lo + (hi - lo) * rnd() ** 2.2 }; });
  const away = (p: At, c: At) => Math.acos(Math.max(-1, Math.min(1, p[0] * c[0] + p[1] * c[1] + p[2] * c[2])));
  switch (look % WORLDS) {
    // Bands blown about by the wind, with a storm. The first of them also wears a ring.
    case 0: case 1: {
      const bands = look % WORLDS ? 13 : 9, storm: At = [0.62, -0.32, 0.72], many = Array.from({ length: 3 }, () => rnd() * TAU);
      return (p) => {
        const s = away([p[0], p[1] * 1.7 + 0.22, p[2]], storm), spin = Math.exp(-((s / 0.3) ** 2)), y = p[1] + 0.05 * rough([p[0], p[1] * 3, p[2]], 2.2) + 0.09 * spin * Math.sin(s * 30);
        const w = 0.5 + 0.3 * Math.sin(y * bands + many[0]) + 0.2 * Math.sin(y * bands * 2.3 + many[1]) + 0.1 * Math.sin(y * bands * 5.1 + many[2]);
        const eye = look % WORLDS ? step(0.2, 0.1, s) : 0;
        return { thick: 0.1 + 0.85 * step(0.25, 0.8, w) * (1 - eye), pale: 0.7 * eye + 0.16 * step(0.9, 1.05, w), up: 0 };
      };
    }
    // Craters: a dark floor, a bright rim, and rays from the youngest.
    case 2: {
      const pits = some(46, 0.05, 0.36);
      return (p) => {
        let floor = 0, rim = 0, ray = 0;
        for (const [i, q] of pits.entries()) { const d = away(p, q.c) / (q.r * (1 + 0.12 * n(p, 6, i))); if (d < 1) { floor = Math.max(floor, step(1, 0.78, d)); rim *= step(0.6, 1, d); } rim = Math.max(rim, Math.exp(-(((d - 1.02) / 0.1) ** 2))); if (i < 3 && d > 1 && d < 3.4) ray = Math.max(ray, (1 - (d - 1) / 2.4) * step(0.25, 0.6, n(p, 9, i))); }
        return { thick: Math.max(0.12, 0.42 + 0.35 * rough(p, 2.4)) * (1 - 0.8 * floor) + 0.55 * rim, pale: 0.28 * rim + 0.2 * ray, up: 0.018 * rim - 0.02 * floor };
      };
    }
    // Land and sea, with ice at both ends.
    case 3: return (p) => {
      const h = rough(p, 1.7) + 0.08, land = step(0.02, 0.07, h), shore = Math.exp(-(((h - 0.045) / 0.028) ** 2)), ice = step(0.8, 0.88, Math.abs(p[1]) + 0.12 * n(p, 5));
      return { thick: (0.08 + land * (0.5 + 0.5 * step(0.1, 0.5, h)) + 0.35 * shore) * (1 - ice), pale: 0.85 * ice + 0.05 * shore, up: 0.02 * land * Math.max(0, h) };
    };
    // A cracked crust that glows along the breaks.
    case 4: return (p) => {
      const q: At = [p[0] + 0.12 * n(p, 4, 3), p[1] + 0.12 * n(p, 4, 7), p[2] + 0.12 * n(p, 4, 13)], a = Math.abs(n(q, 2.3)), e = Math.abs(n(q, 4.6, 31)), crack = Math.max(Math.exp(-((a / 0.035) ** 2)), 0.65 * Math.exp(-((e / 0.045) ** 2)));
      return { thick: 0.2 + 0.18 * rough(p, 5) + 0.75 * crack, pale: 0.3 * crack ** 3, up: -0.012 * crack };
    };
    // Marble: long folds that swirl into one another.
    case 5: return (p) => {
      const a = 1.5 * n(p, 1.5, 4), e = 1.5 * n(p, 1.5, 17), w = Math.sin(9 * (n([p[0] + a, p[1] + e, p[2] - a], 1.1) + 0.35 * p[1])) * 0.5 + 0.5;
      return { thick: 0.06 + 0.9 * w ** 1.8, pale: 0.2 * step(0.93, 1, w), up: 0 };
    };
    // Spots of every size.
    case 6: {
      const dots = some(70, 0.06, 0.24);
      return (p) => { let k = 0, ring = 0; for (const q of dots) { const d = away(p, q.c) / (q.r * (1 + 0.3 * n(p, 5))); k = Math.max(k, step(1, 0.82, d)); ring = Math.max(ring, Math.exp(-(((d - 0.45) / 0.12) ** 2))); } return { thick: 0.13 + 0.85 * k * (1 - 0.65 * ring), pale: 0.05 * k, up: 0.01 * k }; };
    }
    // Streaks of cloud over a deep sea.
    default: return (p) => {
      const t = p[1] * 2.6, x = p[0] * Math.cos(t) - p[2] * Math.sin(t), z = p[0] * Math.sin(t) + p[2] * Math.cos(t), k = rough([x * 0.8, p[1] * 2.6, z * 0.8], 2.1), cloud = step(0.12, 0.42, k), h = step(0.05, 0.2, rough(p, 2.6));
      return { thick: (0.3 + 0.42 * h) * (1 - 0.8 * cloud), pale: 0.62 * cloud, up: 0.012 * cloud };
    };
  }
}

/** The specks of each kind of planet, worked out once: where they lie, whether they show (2 is pale) and how high. */
interface Globe { n: number; at: Float32Array; kind: Uint8Array; up: Float32Array; skin: ReturnType<typeof surface>; rnd: () => number }
const globes: Globe[] = [], FULL = 60000;
function globe(look: number, m: number): Globe {
  const k = look % WORLDS;
  if (!globes[k]) { const rnd = random(40 + k); globes[k] = { n: 0, at: new Float32Array(FULL * 3), kind: new Uint8Array(FULL), up: new Float32Array(FULL), skin: surface(k, rnd), rnd }; }
  const g = globes[k];
  for (; g.n < Math.min(m, FULL); g.n++) {
    const y = 1 - 2 * g.rnd(), q = Math.sqrt(1 - y * y), a = g.rnd() * TAU, p: At = [q * Math.cos(a), y, q * Math.sin(a)], s = g.skin(p), t = g.rnd();
    g.at.set(p, g.n * 3); g.up[g.n] = s.up; g.kind[g.n] = t < s.pale ? 2 : t < s.pale + s.thick ? 1 : 0;
  }
  return g;
}
/** Works a little further on the planets, so that they are ready before anyone asks for them. True once they all are. */
export function warm(left: () => boolean) {
  for (let k = 0; k < WORLDS; k++) while ((globes[k]?.n ?? 0) < 36000) { if (!left()) return false; globe(k, (globes[k]?.n ?? 0) + 60); }
  return true;
}

/** Moves circles apart until none touch, biggest in the middle, then fits the heap to the space. */
export function pack(size: number[], w: number, h: number, pad: (r: number) => number) {
  const n = size.length;
  const area = sum(size.map((r) => r * r));
  const k0 = Math.sqrt((w * h * 0.42) / (Math.PI * (area || 1)));
  const wide = Math.sqrt(Math.max(0.5, Math.min(2.4, w / h)));
  const x = new Float64Array(n), y = new Float64Array(n), r = size.map((s) => s * k0);
  const order = r.map((_, i) => i).sort((a, b) => r[b] - r[a]);
  let used = 0;
  order.forEach((i, j) => { const d = j ? Math.sqrt(used) * 1.12 : 0, a = j * 2.399963; x[i] = d * wide * Math.cos(a); y[i] = (d / wide) * Math.sin(a); used += (r[i] + pad(r[i]) / 2) ** 2; });
  for (let pass = 0; pass < 130; pass++) {
    const pull = pass < 90 ? 0.012 : 0;
    for (let i = 0; i < n; i++) { x[i] *= 1 - pull / wide; y[i] *= 1 - pull * wide; }
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const i = order[a], j = order[b];
      const need = r[i] + r[j] + pad(Math.min(r[i], r[j]));
      let dx = x[j] - x[i], dy = y[j] - y[i];
      if (Math.abs(dx) >= need || Math.abs(dy) >= need) continue;
      const d = Math.hypot(dx, dy);
      if (d >= need) continue;
      if (d < 1e-6) { dx = 1e-3 * (b + 1); dy = 1e-3; }
      const push = (need - d) / (d || 1e-3) * 0.5, m = r[i] ** 2 / (r[i] ** 2 + r[j] ** 2);
      x[i] -= dx * push * 2 * (1 - m); y[i] -= dy * push * 2 * (1 - m);
      x[j] += dx * push * 2 * m; y[j] += dy * push * 2 * m;
    }
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, x[i] - r[i]); x1 = Math.max(x1, x[i] + r[i]); y0 = Math.min(y0, y[i] - r[i]); y1 = Math.max(y1, y[i] + r[i]); }
  const k = Math.min(w / (x1 - x0 || 1), h / (y1 - y0 || 1), 2.2);
  return r.map((s, i) => ({ x: (x[i] - (x0 + x1) / 2) * k, y: (y[i] - (y0 + y1) / 2) * k, r: s * k }));
}

/** Boxes in a box, each as big as its share and as square as it can be. */
export function boxes(size: number[], x: number, y: number, w: number, h: number) {
  const out = size.map(() => ({ x, y, w: 0, h: 0 }));
  const order = size.map((_, i) => i).filter((i) => size[i] > 0).sort((a, b) => size[b] - size[a]);
  let left = sum(size);
  while (order.length) {
    const area = w * h, tall = h <= w, side = tall ? h : w;
    let row: number[] = [], best = Infinity, held = 0;
    for (const i of order) {
      const next = [...row, i], s = held + size[i], thick = ((s / left) * area) / side;
      const worst = Math.max(...next.map((j) => { const l = (size[j] / s) * side; return Math.max(l / thick, thick / l); }));
      if (row.length && worst > best) break;
      row = next; best = worst; held = s;
    }
    const thick = ((held / left) * area) / side;
    let at = 0;
    for (const j of row) {
      const l = (size[j] / held) * side;
      out[j] = tall ? { x, y: y + h - at - l, w: thick, h: l } : { x: x + at, y: y + h - thick, w: l, h: thick };
      at += l;
    }
    if (tall) { x += thick; w -= thick; } else h -= thick;
    left -= held;
    order.splice(0, row.length);
  }
  return out;
}

const step = (max: number, about = 4) => { const raw = max / about, p = 10 ** Math.floor(Math.log10(raw || 1)); return Math.max(1, [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? raw); };

/** Reads a row of heights as one flowing curve. `c` counts columns and may fall between them. */
const flowing = (row: number[], c: number, wide = 0.8) => { let a = 0, n = 0; for (let i = Math.max(0, Math.floor(c - 4)); i <= Math.min(row.length - 1, Math.ceil(c + 4)); i++) { const k = Math.exp(-(((i - c) / wide) ** 2) / 2); a += row[i] * k; n += k; } return n ? a / n : 0; };

/** Picks days, weeks, months or years, whichever gives a readable number of steps. */
export function timeDim(d: BrainData, ids: number[]): Dim {
  let lo = Infinity, hi = -Infinity;
  for (const i of ids) { lo = Math.min(lo, d.ts[i]); hi = Math.max(hi, d.ts[i]); }
  const days = (hi - lo) / DAY;
  return days < 25 ? "day" : days < 300 ? "week" : days < 365 * 7 ? "month" : "year";
}

function split(d: BrainData, folders: Folder[], ids: number[], dim: Dim, order: Order, keep: number, holes: boolean, merge: string[] = []): Group[] {
  const by = new Map<string, number[]>();
  for (const i of ids) { const k = keysFor(d, i, dim)[0] ?? "none"; const l = by.get(k); if (l) l.push(i); else by.set(k, [i]); }
  const seen = new Map([...by].filter(([k]) => k !== "none").map(([k, l]) => [k, l.length]));
  const axis: Axis[] = seen.size ? axisFor(d, dim, seen, folders) : [];
  if (by.has("none")) axis.push({ key: "none", label: "No tag" });
  const long = (key: string, label: string) => {
    if (holes || !["month", "week", "day"].includes(dim)) return label;
    if (dim === "month") return new Date(+key.slice(0, 4), +key.slice(5) - 1).toLocaleString("en", { month: "short", year: "numeric" });
    return dim === "week" ? `Week of ${date(+key)}` : date(+key);
  };
  let list: Group[] = axis.map((a) => ({ key: a.key, label: long(a.key, a.label), color: a.color, ids: by.get(a.key) ?? [] }));
  const timed = TIME.has(dim);
  if (!timed || !holes) list = list.filter((g) => g.ids.length);
  const folded = list.filter((g) => merge.includes(`${dim}:${g.key}`));
  if (folded.length > 1) {
    const one = { key: "merged", label: folded.length < 3 ? folded.map((g) => g.label).join(" and ") : `${folded.length} merged`, color: folded[0].color, ids: folded.flatMap((g) => g.ids) };
    list = list.flatMap((g) => (g === folded[0] ? [one] : folded.includes(g) ? [] : [g]));
  }
  if (keep && !timed && dim !== "weekday" && dim !== "hour" && list.length > keep + 1) {
    const big = new Set([...list].sort((a, b) => b.ids.length - a.ids.length).slice(0, keep));
    const rest = list.filter((g) => !big.has(g));
    list = list.filter((g) => big.has(g));
    list.push({ key: "rest", label: `${rest.length} smaller`, color: -1, ids: rest.flatMap((g) => g.ids) });
  }
  const first = (g: Group) => g.ids.reduce((t, i) => Math.min(t, d.ts[i]), Infinity);
  if (order === "count") list.sort((a, b) => (a.key === "rest" ? 1 : b.key === "rest" ? -1 : b.ids.length - a.ids.length));
  if (order === "name") list.sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  if (order === "date" && !timed && dim !== "weekday" && dim !== "hour") { const t = new Map(list.map((g) => [g, first(g)])); list.sort((a, b) => t.get(a)! - t.get(b)!); }
  for (const g of list) g.ids.sort((a, b) => d.ts[a] - d.ts[b]);
  return list;
}

/** What the two axes mean for this kind, once "auto" is worked out. */
export function axesOf(d: BrainData, ids: number[], s: Sight): { first: Dim | null; then: Dim | null; firstOrder: Order; thenOrder: Order } {
  const k = kindOf(s.kind);
  // Big groups go with big stretches of time.
  const wide: Partial<Record<Dim, Dim>> = s.mode === "groups" ? { day: "week", week: "month" } : {}, near = timeDim(d, ids);
  // A row of balls is only calm with a dozen or so of them.
  const time = s.kind === "clusters" && near === "week" && new Set(ids.map((i) => weekStart(d.ts[i]))).size > 14 ? "month" : near;
  const real = (chosen: Dim | "", own?: [string, Dim | "time"]) => (!own ? null : chosen || (own[1] === "time" ? wide[time] ?? time : own[1]));
  return { first: real(s.first, k.first), then: real(s.then, k.then), firstOrder: s.firstOrder || (k.order?.[0] ?? "date"), thenOrder: s.thenOrder || (k.order?.[1] ?? "count") };
}

/** What colours the dots, and which part of the body each lands in. */
export interface Tinting { keys: { label: string; color: number; n: number }[]; of: Int16Array }
export function tinting(d: BrainData, folders: Folder[], dim: Dim): Tinting {
  const list = split(d, folders, d.ids.map((_, i) => i), dim, dim === "folder" ? "count" : "date", dim === "folder" ? 0 : 40, false);
  const of = new Int16Array(d.ids.length);
  list.forEach((g, k) => { for (const i of g.ids) of[i] = k; });
  return { keys: list.map((g, k) => ({ label: g.label, color: g.color ?? k, n: g.ids.length })), of };
}
/** The values along one axis, for picking which to fold together. */
export const valuesOf = (d: BrainData, folders: Folder[], ids: number[], dim: Dim) => split(d, folders, ids, dim, dim === "folder" ? "count" : "date", 0, false).map((g) => ({ key: g.key, label: g.label, n: g.ids.length }));

export function arrange(d: BrainData, folders: Folder[], s: Sight, pass: ((i: number) => boolean) | null, room: Room): Arrangement {
  const all: number[] = [];
  for (let i = 0; i < d.ids.length; i++) if ((!pass || pass(i)) && (s.unsorted || d.folder[i])) all.push(i);
  all.sort((a, b) => d.ts[a] - d.ts[b]);
  const b = new Board(d.ids.length, room, s.scatter, !s.flat, !!kindOf(s.kind).form); b.flat = s.flat;
  const kind = kindOf(s.kind);
  if (!kind.form && !s.flat) b.thick = 0.075;
  const done = (answer: string, face: [number, number] = [-0.34, 0.2], about = false): Arrangement => { if (s.flat) { b.press(s.kind === "galaxy"); face = [0, 0]; about = false; const own = new Map((all.length ? [...A, ...B] : []).map((g) => [g.ids, g.color] as const)); for (const l of b.labels) if (l.ids && l.kind !== "soft") l.ink ??= own.get(l.ids); } b.plaster(); b.fit(face, about); return ({ fan: b.heaps.length ? b.fan(b.spread) : undefined, ways: b.ways, balls: b.balls, solid: b.solid, grain: b.grain, grainFace: b.grainFace, grainOf: b.grainOf, face, pos: b.pos, on: b.on, dot: b.dot(), labels: b.labels, lines: b.lines, strength: b.strength, inks: b.inks, round: !!kind.form && !s.flat, deep: b.deep, w: room.w, h: room.h, ask: kind.ask, answer }); };
  if (!all.length) return done("Nothing matches what you have picked.");

  const ax = axesOf(d, all, s);
  const LINED: KindName[] = ["grid", "stream", "waves", "columns", "ranks", "horizon", "lanes", "sparkline", "clusters"];
  const holes = LINED.includes(s.kind);
  const A = ax.first ? split(d, folders, all, ax.first, ax.firstOrder, kind.all ? 40 : s.keep, s.kind === "grid" ? false : holes, s.merge) : [];
  const B = ax.then ? split(d, folders, all, ax.then, ax.thenOrder, s.keep, holes, s.merge) : [];
  const inA = new Int32Array(d.ids.length).fill(-1), inB = new Int32Array(d.ids.length).fill(-1);
  A.forEach((g, k) => { for (const i of g.ids) inA[i] = k; });
  B.forEach((g, k) => { for (const i of g.ids) inB[i] = k; });
  const total = all.length;
  const { w: W, h: H, px } = room;
  const L = -W / 2, T = H / 2;
  const name = (g: Group) => (s.counts ? `${g.label}, ${num(g.ids.length)}` : g.label);
  /** A phone: the names have to leave room for the picture. */
  const tight = W < 480 * px;
  const longest = (list: Group[], more = 0) => Math.min(W * (s.flat ? 0.5 : 0.32), (Math.max(...list.map((g) => name(g).length + more), 4) * 6.9 + 14) * px);
  const topOf = (list: Group[]) => list.reduce((m, g) => (g.ids.length > m.ids.length ? g : m), list[0]);
  /** cells[a][b] */
  const cross = () => { const c = A.map(() => B.map(() => [] as number[])); for (const i of all) if (inA[i] >= 0 && inB[i] >= 0) c[inA[i]][inB[i]].push(i); return c; };
  /** The groups, biggest first, and apart from them what belongs to no project. */
  const sorted = () => { const none = (g: Group) => ax.first === "folder" && g.ids.every((i) => !d.folder[i]), list = A.filter((g) => !none(g)).sort((x, y) => y.ids.length - x.ids.length); return list.length ? { list, loose: A.filter(none).flatMap((g) => g.ids) } : { list: A, loose: [] as number[] }; };
  const byB = (ids: number[]) => [...ids].sort((x, y) => inB[x] - inB[y] || d.ts[x] - d.ts[y]);
  /** Keeps a centred label inside the frame. */
  const hold = (text: string, x: number) => { const r = (text.length * 3.5 + 8) * px; return Math.max(L + r, Math.min(L + W - r, x)); };
  const cut = (t: string, n = 20) => (t.length > n ? `${t.slice(0, n - 1).trim()}…` : t);
  /** Labels along the bottom, thinned until they fit. */
  const feet = (list: Group[], X: (k: number) => number, y: number, gap: number, kind: Label["kind"] = "soft") => {
    const every = Math.max(1, Math.ceil(((Math.max(...list.map((g) => g.label.length)) * 6.6 + 12) * px) / gap));
    list.forEach((g, k) => { if (k % every === 0) b.label(g.label, X(k), y, 0, { up: -1, kind, rank: 50, ids: g.ids }); });
  };
  const t0 = d.ts[all[0]], t1 = d.ts[all[total - 1]];
  /** A true time axis along the bottom. */
  const clockAxis = (x: number, w: number, y0: number, y1: number) => {
    const lo = weekStart(t0), hi = Math.max(t1, lo + 7 * DAY), X = (t: number) => x + ((t - lo) / (hi - lo)) * w;
    const days = (hi - lo) / DAY, big = days > 1500 ? 12 : days > 700 ? 3 : 1;
    let last = -Infinity;
    if (days < 45) for (let t = lo; t <= hi; t += 7 * DAY) { b.line(X(t), y0, X(t), y1, 0.12); b.label(date(t, false), X(t), y0, 0, { up: -1, kind: "soft", rank: 50 }); }
    else for (let m = new Date(new Date(lo).getFullYear(), new Date(lo).getMonth() + 1); m.getTime() < hi; m = new Date(m.getFullYear(), m.getMonth() + 1)) {
      if (m.getMonth() % big) continue;
      b.line(X(m.getTime()), y0, X(m.getTime()), y1, 0.1);
      if (X(m.getTime()) - last > 52 * px) { last = X(m.getTime()); b.label(m.getMonth() === 0 || days > 330 && big > 1 ? m.toLocaleString("en", { month: "short", year: "2-digit" }) : m.toLocaleString("en", { month: "short" }), last, y0, 0, { up: -1, kind: "soft", rank: 50 }); }
    }
    return X;
  };

  if (s.flat) {
    b.wear = (ids) => { const c = d.folder[ids[0]]; return s.tint === "folder" && ids.every((i) => d.folder[i] === c) ? (B.find((g) => g.ids.includes(ids[0]))?.color ?? A.find((g) => g.ids.includes(ids[0]))?.color ?? "ink") : "ink"; };
    const said = flat({ b, d, s, all, A, B, inB, W, H, px, L, T, tight, cross, name, longest, byB, feet, flowing, clock: clockAxis, speakers: () => split(d, folders, all, "speaker", "count", 0, false, []) });
    if (said) return done(said);
  }
  switch (s.kind) {
    case "grid": {
      // Short stretches are put together, so the towers stay stout.
      const per = Math.ceil(B.length / 18), raw = cross(), c = raw.map((r) => Array.from({ length: Math.ceil(B.length / per) }, (_, k) => r.slice(k * per, (k + 1) * per).flat())), cols = c[0].length;
      const cw = 2.0 / Math.max(8, cols), cd = Math.min(0.17, 1.8 / A.length), x0 = (-cw * cols) / 2, z0 = (-cd * A.length) / 2, y0 = -0.42, max = Math.max(...c.flat().map((x) => x.length), 1);
      let best = [0, 0];
      for (let k = 0; k <= cols; k++) b.seg([x0 + k * cw, y0, z0], [x0 + k * cw, y0, -z0], 0.13);
      for (let r = 0; r <= A.length; r++) b.seg([x0, y0, z0 + r * cd], [-x0, y0, z0 + r * cd], 0.13);
      // The biggest project stands at the back, so nothing small hides behind it.
      A.forEach((g, r) => {
        const z = z0 + r * cd;
        b.label(cut(name(g), 18), -x0 + 10 * px, y0, 1, { z: z + cd / 2, rank: 100 + g.ids.length, ids: g.ids });
        c[r].forEach((ids, k) => {
          if (!ids.length) return;
          if (ids.length > c[best[0]][best[1]].length) best = [r, k];
          b.crate(ids, [x0 + (k + 0.09) * cw, y0, z + cd * 0.09], [cw * 0.82, 0.04 + 1.0 * Math.pow(ids.length / max, 0.62), cd * 0.82], 0.1, true);
        });
      });
      c[0].forEach((_, k) => { const g = B[k * per]; b.label(g.label, x0 + (k + 0.5) * cw, y0 - 5 * px, 0, { z: -z0 + 0.05, up: -1, kind: "soft", rank: 50 }); });
      const top = c[best[0]][best[1]].length;
      b.label(`${A[best[0]].label}, ${num(top)}`, x0 + (best[1] + 0.5) * cw, y0 + 1.04 + 8 * px, 0, { z: z0 + (best[0] + 0.5) * cd, up: 1, kind: "box", rank: 1e9 });
      return done(`The tallest tower is ${A[best[0]].label}, ${per > 1 ? `from ${B[best[1] * per].label} to ${B[Math.min(B.length, (best[1] + 1) * per) - 1].label}` : B[best[1] * per].label}, with ${entries(top)}.`, [-0.62, 0.42]);
    }
    case "ribbon": {
      // One loose strip through space. It turns over as it goes, the way fresh pasta falls.
      const N = 900, C = (t: number): At => { const q = TAU * 3.15 * t + 0.5, r = 0.3 + 0.1 * Math.sin(TAU * 1.7 * t + 0.6); return [lerp(-1.02, 1.02, t) + r * Math.sin(q), r * 1.12 * Math.cos(q) + 0.16 * Math.sin(TAU * 1.2 * t + 2.2), 0.34 * Math.sin(TAU * 2.1 * t + 0.3)]; };
      const sub = (p: At, q: At): At => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], dot = (p: At, q: At) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], unit = (p: At): At => { const l = Math.hypot(...p) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };
      const turn = (p: At, q: At): At => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      const P: At[] = [], side: At[] = [], run = [0];
      let up: At = [0.2, 1, 0.1];
      for (let i = 0; i <= N; i++) {
        const t = i / N, p = C(t), f = unit(sub(C(t + 1e-3), C(t - 1e-3))), k = dot(up, f);
        up = unit([up[0] - f[0] * k, up[1] - f[1] * k, up[2] - f[2] * k]);
        const w = turn(f, up), a = TAU * 2.6 * t + 1.2 * Math.sin(TAU * 1.7 * t) + 0.9;
        P.push(p); side.push([up[0] * Math.cos(a) + w[0] * Math.sin(a), up[1] * Math.cos(a) + w[1] * Math.sin(a), up[2] * Math.cos(a) + w[2] * Math.sin(a)]);
        if (i) run.push(run[i - 1] + Math.hypot(...sub(p, P[i - 1])));
      }
      const full = run[N], wide = 0.27;
      const at = (s: number, o: number): At => {
        const l = Math.max(0, Math.min(1, s)) * full; let a = 0, e = N; while (e - a > 1) { const m = (a + e) >> 1; if (run[m] <= l) a = m; else e = m; }
        const f = Math.min(1, (l - run[a]) / (run[a + 1] - run[a] || 1)), w = wide * o * (0.86 + 0.14 * Math.sin(s * 19)) * Math.min(1, 0.35 + Math.min(s, 1 - s) * 16);
        return [0, 1, 2].map((q) => lerp(P[a][q], P[a + 1][q], f) + lerp(side[a][q], side[a + 1][q], f) * w) as At;
      };
      const gap = 0, each = (1 - gap * (A.length - 1)) / total;
      let p = 0;
      for (const g of A) {
        const l = g.ids.length * each, ids = byB(g.ids), from = p;
        b.fill(ids, l * full * wide * 0.92, (u, v) => at(from + u * l, v - 0.5), { fine: 3, face: (u) => { const s = from + u * l, p0 = at(s, -0.5), p1 = at(s, 0.5), q = at(Math.min(1, s + 2e-3), 0), o = at(Math.max(0, s - 2e-3), 0), f = unit(turn(sub(p1, p0), sub(q, o))); return [f[0] * 2, f[1] * 2, f[2] * 2]; } });
        const steps = Math.max(2, Math.ceil(l * 420));
        for (const o of [-0.5, 0.5]) b.trail((t) => at(from + t * l, o), steps, 0.55);
        const m = at(from + l / 2, 0.5), n = at(from + l / 2, 0.86);
        if (g.ids.length > total * 0.05) b.seg(m, n, 0.4), b.label(name(g).replace("Week of ", "").replace(/ \d{4}$/, ""), n[0], n[1], 0, { z: n[2], up: 1, kind: "box", rank: g.ids.length, ids: g.ids });
        p += l + gap;
      }
      const top = topOf(A);
      return done(`${entries(total)}, from ${date(t0)} to ${date(t1)}. The longest stretch is ${top.label}, with ${num(top.ids.length)}.`, [-0.3, 0.22]);
    }
    case "wheel": {
      // A flat, thick disc: every slice is a stretch of time, layered by project. The busier it was, the deeper it reaches in.
      const c = cross(), n = A.length, R = 1, order = B.map((_, k) => k).reverse(), max = topOf(A).ids.length, wide = A.map((g) => 0.3 + Math.pow(g.ids.length / max, 0.55)), sw = sum(wide), gap = Math.min(0.035, 0.5 / n), T = 0.075, P = (q: number, a: number, z = T): At => [q * Math.sin(a), q * Math.cos(a), z], hub: { m: number; r: number; w: number; g: Group; ids: number[] }[][] = B.map(() => []);
      let a = 0.12;
      A.forEach((g, i) => {
        const span = (wide[i] / sw) * TAU, a0 = a + gap / 2, a1 = a + span - gap / 2, m = (a0 + a1) / 2, r0 = R - 0.12 - 0.46 * Math.sqrt(g.ids.length / max), own = order.filter((k) => c[i][k].length), all2 = sum(own.map((k) => Math.sqrt(c[i][k].length))); a += span; let p = r0 * r0;
        for (const k of own) { const e = p + (Math.sqrt(c[i][k].length) / all2) * (R * R - r0 * r0), lo = Math.sqrt(p) + 0.006, hi = Math.sqrt(e) - 0.006; const flat = ((a1 - a0) / 2) * (e - p), on = (z: number) => (u: number, v: number) => P(Math.sqrt(lerp(lo * lo, hi * hi, v)), lerp(a0, a1, u), z);
          b.fill(c[i][k], flat, on(T), { fine: 3.1, face: () => [0, 0, 1] }); b.wash(c[i][k], flat, on(-T), { fine: 3.1, face: () => [0, 0, -1] });
          // The walls that give it its thickness.
          for (const [r, s] of [[hi, k === own[own.length - 1] ? 1 : 0], [lo, k === own[0] ? -1 : 0]]) if (s) b.wash(c[i][k], (a1 - a0) * r * 2 * T, (u, v) => P(r, lerp(a0, a1, u), lerp(-T, T, v)), { fine: 2.6, face: (u) => { const w = lerp(a0, a1, u); return [s * Math.sin(w), s * Math.cos(w), 0]; } });
          for (const [w, s] of [[a0, -1], [a1, 1]]) b.wash(c[i][k], (hi - lo) * 2 * T, (u, v) => P(lerp(lo, hi, u), w, lerp(-T, T, v)), { fine: 2.6, face: () => [s * Math.cos(w), -s * Math.sin(w), 0] });
          hub[k].push({ m, r: lo, w: Math.min(0.12, (a1 - a0) * 0.7), g, ids: c[i][k] }); p = e; }
        // The body of the slice, so that nothing behind it or in it shows through.
        const quad = (p: At, q: At, r: At, s: At) => b.solid.push(...p, ...q, ...r, ...p, ...r, ...s), t = T - 0.012, i0 = r0 + 0.012, i1 = R - 0.016, w0 = a0 + 0.008, w1 = a1 - 0.008, N = Math.ceil(span * 14);
        for (let j = 0; j < N; j++) {
          const f = lerp(w0, w1, j / N), h = lerp(w0, w1, (j + 1) / N);
          for (const z of [t, -t]) quad(P(i0, f, z), P(i1, f, z), P(i1, h, z), P(i0, h, z));
          for (const q of [i0, i1]) quad(P(q, f, -t), P(q, h, -t), P(q, h, t), P(q, f, t));
        }
        for (const f of [w0, w1]) quad(P(i0, f, -t), P(i1, f, -t), P(i1, f, t), P(i0, f, t));
        const far = P(R + 0.13, m, 0), x = Math.sin(m); b.label(name(g).replace("Week of ", "").replace(/ \d{4}$/, ""), far[0], far[1], Math.abs(x) < 0.15 ? 0 : x > 0 ? 1 : -1, { z: far[2], up: Math.abs(x) < 0.15 ? (Math.cos(m) > 0 ? 1 : -1) : 0, kind: "soft", rank: g.ids.length, ids: g.ids });
      });
      // Fans of thread cross the hollow and tie each project's stretches together.
      B.forEach((g, k) => { for (let j = 1; j < hub[k].length; j++) { const from = b.strength.length; for (let w = 0; w < 7; w++) { const o = hub[k][j - 1], q = hub[k][j], s0 = P(o.r, o.m + (w / 6 - 0.5) * o.w, 0), s1 = P(q.r, q.m + (w / 6 - 0.5) * q.w, 0), mid: At = [(s0[0] + s1[0]) * 0.13, (s0[1] + s1[1]) * 0.13, 0]; b.trail((t) => { const u = 1 - t; return [0, 1, 2].map((z) => u * u * s0[z] + 2 * u * t * mid[z] + t * t * s1[z]) as At; }, 26, 0.4, g.color ?? k); } b.ways.push({ from, to: b.strength.length, label: g.label, ink: g.color ?? k, ends: [hub[k][j - 1], hub[k][j]].map((h) => ({ label: h.g.label, ids: h.ids })) }); } });
      for (const g of [...B].sort((p, q) => q.ids.length - p.ids.length).slice(0, 7)) { const k = B.indexOf(g), i = A.reduce((m, _, j) => (c[j][k].length > c[m][k].length ? j : m), 0), h = hub[k].find((_, j) => A.map((_, t) => t).filter((t) => c[t][k].length)[j] === i)!, p = P(h.r + 0.07, h.m); b.label(name(g), p[0], p[1], 0, { z: p[2] + 0.03, kind: "box", rank: 1000 + g.ids.length, ids: g.ids }); }
      const top = topOf(A);
      return done(`It runs clockwise from ${A[0].label}. ${top.label} is the fullest slice, with ${entries(top.ids.length)}, most of it ${topOf(c[A.indexOf(top)].map((ids, k) => ({ ...B[k], ids }))).label}.`, [-0.34, 0.44]);
    }
    case "spheres": {
      // Every project is a planet going round a pale sun, which is made of what belongs to none of them.
      const loose = A.filter((g) => g.ids.every((i) => !d.folder[i])).flatMap((g) => g.ids), list = A.filter((g) => g.ids.some((i) => d.folder[i])).sort((x, y) => y.ids.length - x.ids.length), max = Math.max(list[0]?.ids.length ?? 1, loose.length), rnd = random(11);
      const face: [number, number] = [-0.12, 0.68], [cy, sy, cp, sp] = [Math.cos(face[0]), Math.sin(face[0]), Math.cos(face[1]), Math.sin(face[1])], size = (n: number) => Math.max(0.04, 0.27 * Math.pow(n / max, 0.42)), wide = Math.max(0.8, Math.min(1.35, W / H));
      // As they are first seen: across, up, and towards you.
      const seen = ([x, y, z]: At): At => { const w = -x * sy + z * cy; return [x * cy + z * sy, y * cp - w * sp, y * sp + w * cp]; };
      const put: { g: Group; r: number; p: At; q: number }[] = [], sun = loose.length ? size(loose.length) * 0.8 : 0;
      list.forEach((g, i) => {
        const r = size(g.ids.length); let best: At = [0, 0, 0], way = 0, score = -Infinity;
        if (i || sun) for (let t = 0; t < 700; t++) {
          const a = rnd() * TAU, q = (sun || put[0]?.r || 0) + r + 0.12 + rnd() * (0.5 + 0.75 * Math.min(1, list.length / 8)), p: At = [q * wide * Math.cos(a), 0.05 * (rnd() - 0.5), q * wide * Math.sin(a)], o = seen(p);
          // The names hang underneath, so there is more room to keep above and below.
          const near = Math.min(Math.hypot(o[0], o[1]) - sun - r - 0.03, ...put.map((u) => { const v = seen(u.p); return Math.hypot(v[0] - o[0], (v[1] - o[1]) * 0.8) - u.r - r - 0.02; })), clear = Math.min(1, ...put.map((u) => Math.abs(u.q - q) / 0.07));
          const v = Math.min(near, 0.13) * 6 - 0.3 * q + 0.1 * clear; if (v > score) { score = v; best = p; way = q; }
        }
        put.push({ g, r, p: best, q: way });
      });
      // Drawn flat it is the same sky, as it is first seen.
      const lie = (p: At): At => { if (!s.flat) return p; const o = seen(p); return [o[0], o[1], 0]; };
      for (const [i, { g, r, p: far, q }] of put.entries()) {
        const p = lie(far);
        b.world(g.ids, p, r, [3, 0, 2, 1, 4, 5, 7, 6][i % 8]); b.label(name(g), p[0], p[1] - r - 7 * px, 0, { z: p[2], up: -1, rank: g.ids.length, ids: g.ids });
        if (q) b.trail((t) => lie([q * wide * Math.cos(t * TAU), 0, q * wide * Math.sin(t * TAU)]), 150, 0.13);
      }
      if (loose.length) { b.star(loose, [0, 0, 0], sun); b.label("Unsorted", 0, -sun - 7 * px, 0, { up: -1, kind: "soft", rank: loose.length, ids: loose }); }
      return done(`${list[0]?.label ?? "Nothing"} is the biggest planet, with ${entries(list[0]?.ids.length ?? 0)}, ${share(list[0]?.ids.length ?? 0, total)} of what is shown.${loose.length ? ` The sun in the middle is ${entries(loose.length)} without a project.` : ""}`, face);
    }
    case "shells": {
      // Balls that float as high as they matter: the biggest at the top, the smallest near the ground, and no two in a line.
      const rnd = random(23), n = A.length, max = topOf(A).ids.length, high = 1.6, wide = Math.max(1.5, Math.min(2.7, (high * W) / H)), size = A.map((g) => 0.2 + Math.pow(g.ids.length / max, 0.5));
      const k = Math.sqrt((high * wide * 0.27) / (Math.PI * sum(size.map((q) => q * q)))), r = size.map((q) => q * k), area = sum(r.map((q) => q * q)), foot = 24 * px;
      let run = 0;
      const goal = r.map((q, i) => { run += q * q; const deep = (run - q * q / 2) / area; return [(((0.42 + i * 0.6180339887) % 1) - 0.5) * (wide - 2 * q) * 0.98, high * (0.5 - Math.pow(deep, 0.86)) + (i ? (rnd() - 0.5) * 0.22 : 0)]; });
      const at = goal.map((q) => [...q]);
      for (let pass = 0; pass < 420; pass++) {
        const pull = pass < 360 ? 0.03 : 0;
        for (let i = 0; i < n; i++) { at[i][0] += (goal[i][0] - at[i][0]) * pull * 0.5; at[i][1] += (goal[i][1] - at[i][1]) * pull; }
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          // Room for the name underneath makes each one a little taller than it is wide.
          const dx = at[j][0] - at[i][0], dy = (at[j][1] - at[i][1]) * 0.86, need = r[i] + r[j] + 0.035 + foot * 0.62, l = Math.hypot(dx, dy) || 1e-3;
          if (l >= need) continue;
          const push = (need - l) / l * 0.5, m = r[i] ** 2 / (r[i] ** 2 + r[j] ** 2);
          at[i][0] -= dx * push * 2 * (1 - m); at[i][1] -= dy * push * 2 * (1 - m); at[j][0] += dx * push * 2 * m; at[j][1] += dy * push * 2 * m;
        }
        for (let i = 0; i < n; i++) at[i][0] = Math.max(-wide / 2 + r[i], Math.min(wide / 2 - r[i], at[i][0]));
      }
      // A name that would run across another ball is cut shorter, or left for when the ball is pointed at.
      const named = (g: Group, i: number) => {
        const y = at[i][1] - r[i] - 13 * px, tail = s.counts ? `, ${num(g.ids.length)}` : "";
        for (const len of [18, 13, 9]) {
          const text = cut(g.label, len) + tail, half = text.length * 4.1 * px;
          if (!at.some((q, j) => j !== i && Math.hypot(Math.max(0, Math.abs(q[0] - at[i][0]) - half), Math.max(0, Math.abs(q[1] - y) - 6 * px)) < r[j])) return text;
        }
        return "";
      };
      A.forEach((g, i) => { const z = (rnd() - 0.5) * 0.42, text = named(g, i); b.opened(g.ids, [at[i][0], at[i][1], z], r[i], i); if (text) b.label(text, at[i][0], at[i][1] - r[i] - 5 * px, 0, { z, up: -1, kind: r[i] > 0.09 ? "" : "soft", rank: g.ids.length, ids: g.ids }); });
      const top = topOf(A), low = A.reduce((m, g) => (g.ids.length < m.ids.length ? g : m), A[0]);
      return done(n < 2 ? `${top.label} is all there is, with ${entries(max)}.` : `The higher it floats, the more is in it, and the oldest lies at the core. ${top.label} is on top with ${entries(max)}, and ${low.label} is lowest with ${num(low.ids.length)}.`, [-0.1, 0.03]);
    }
    case "galaxy": {
      // It began in the middle and grew outwards. Every project is a lane of stars in one of the arms.
      const { list, loose } = sorted(), rnd = random(17), bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 0.87, arms = Math.max(2, Math.min(4, list.length)), age = new Float32Array(d.ids.length);
      all.forEach((i, k) => { age[i] = (k + 0.5) / total; });
      const reach = (q: number) => lerp(0.2, 1, Math.pow(q, 0.66)), wide = (r: number) => 0.035 + 0.085 * r, WIND = 3.05;
      // The biggest go first, each to the emptiest arm. One project alone fills them all.
      const load = Array.from({ length: arms }, () => 0), lanes: { g: Group; arm: number; w: number; lo: number; hi: number }[] = [];
      for (const g of list) { const w = Math.sqrt(g.ids.length), arm = load.indexOf(Math.min(...load)); load[arm] += w; lanes.push({ g, arm, w, lo: 0, hi: 0 }); }
      for (let k = 0; k < arms; k++) { let p = -1; const own = lanes.filter((l) => l.arm === k).sort((x, y) => (x.w * 7919) % 1 - (y.w * 7919) % 1); for (const l of own) { l.lo = p; p += (2 * l.w) / load[k]; l.hi = p; } }
      /** A spot in an arm: how far out, and how far to its side. The arm wavers, so no two lie alike. */
      const spot = (arm: number, r: number, u: number, y: number): At => {
        const q = r + (u + 0.5 * noise(r * 5.2, arm * 7.3, 2)) * wide(r), a = (arm / arms) * TAU + 0.16 * noise(arm * 5.1, 1, 8) + WIND * Math.log(Math.max(0.1, r) / 0.2) + 0.07 * noise(r * 8, u * 1.3, arm * 3 + 5);
        return [q * Math.cos(a), y, q * Math.sin(a)];
      };
      const speck = (p: At, of: number) => { if (s.flat) return; b.grain.push(...p); b.grainFace.push(0, 0, 0); b.grainOf.push(of); };
      const flat = (r: number) => bell() * 0.03 * (1.25 - 0.8 * Math.min(1, r)), many = Math.min(62000, Math.round(0.9 / (px * 1.6) ** 2)), sw = sum(lanes.map((l) => l.w));
      for (const l of lanes) {
        const n = l.g.ids.length, arm = (k: number) => (list.length < 2 ? k % arms : l.arm), across = (k = 1) => lerp(l.lo, l.hi, 0.5 + bell() * 0.42 * k) + bell() * 0.16;
        l.g.ids.forEach((i, k) => { const r = reach(age[i]) + bell() * 0.012; b.put(i, ...spot(arm(k), r, across(0.9), flat(r))); });
        // Dust lies where the notes are: thick where a lot was written, torn into threads, with a dark lane on the inside of the arm.
        const m = Math.round((many * l.w) / sw);
        for (let j = 0; j < m; j++) {
          const k = Math.floor(rnd() * n), i = l.g.ids[k], r = reach(age[i]) + bell() * 0.045, u = across(1.15) + (rnd() < 0.14 ? bell() * 1.5 : 0); if (r < 0.16) continue;
          const thread = noise(r * 7 + l.arm * 9, u * 2.6, 4) + 0.55 * noise(r * 19, u * 6 + l.arm * 5, 9);
          if (rnd() > 0.2 + 1.5 * Math.max(0, thread + 0.18)) continue;
          if (Math.abs(u + 0.62 + 0.3 * noise(r * 6, l.arm * 4, 1)) < 0.13 && rnd() < 0.85) continue;
          speck(spot(arm(k), r, u, flat(r)), i);
        }
        // Knots, where stars are born.
        for (let j = 0; j < Math.ceil((90 * l.w) / sw); j++) { const k = Math.floor(rnd() * n), i = l.g.ids[k], r = reach(age[i]), c = spot(arm(k), r, across(), flat(r)), s = 0.006 + 0.012 * rnd() ** 2; for (let q = 0; q < 26 + s * 2600; q++) speck([c[0] + bell() * s, c[1] + bell() * s * 0.6, c[2] + bell() * s], rnd() < 0.1 ? -3 : i); }
      }
      // What belongs to no project is scattered between the arms, as far out as it is new.
      for (const i of loose) { const r = reach(age[i]) * (1 + 0.05 * bell()), a = rnd() * TAU; b.put(i, r * Math.cos(a), flat(r) * 1.6, r * Math.sin(a)); }
      const lean = 0.5, cl = Math.cos(lean), sl = Math.sin(lean);
      for (let j = 0; j < many * 0.15; j++) { const bar = rnd() < 0.3, q = 0.012 + 0.2 * rnd() ** 2.1, a = rnd() * TAU, y = 1 - 2 * rnd(), h = Math.sqrt(1 - y * y), x = bar ? bell() * 0.13 : q * h * Math.cos(a), z = bar ? bell() * 0.028 : q * h * Math.sin(a); speck([x * cl - z * sl, bar ? bell() * 0.018 : q * y * 0.62, x * sl + z * cl], -3); }
      for (let j = 0; j < many * 0.12; j++) { const r = Math.min(1.25, 0.12 - 0.34 * Math.log(1 - rnd() * 0.97)), a = rnd() * TAU; if (noise(a * 2 - WIND * 2 * Math.log(r), r * 5, 6) > rnd() * 0.9 - 0.4) speck([r * Math.cos(a), flat(r) * 1.5, r * Math.sin(a)], -3); }
      b.room(1.7, total);
      for (const l of lanes) { const i = l.g.ids[Math.floor(l.g.ids.length * 0.6)], r = reach(age[i]), p = spot(l.arm, r, (l.lo + l.hi) / 2, 0.035); b.label(name(l.g), p[0], p[1], 0, { z: p[2], up: 1, rank: l.g.ids.length, ids: l.g.ids }); }
      b.label(date(t0), 0, 0.17, 0, { up: 1, kind: "soft", rank: 1e8 });
      const top = topOf(A), late = lanes.map((l) => ({ g: l.g, n: l.g.ids.filter((i) => age[i] > 0.9).length })).reduce((m, x) => (x.n > m.n ? x : m));
      return done(`The oldest is in the middle, from ${date(t0)}, and the newest is at the tips. ${late.g.label} is growing the most right now.${loose.length && top ? ` ${entries(loose.length)} without a project lie between the arms.` : ""}`, [0.5, 0.86]);
    }
    case "tree": {
      // Every project is a limb. Its notes are the leaves, the oldest close to the trunk and the newest at the tips.
      const { list, loose } = sorted(), t = grow(list.map((g) => g.ids.length)), rnd = random(29), bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 0.87;
      const speck = (p: At, face: At, of: number) => { b.grain.push(...p); b.grainFace.push(...face); b.grainOf.push(of); };
      const across = (f: At): [At, At] => { const u: At = Math.abs(f[1]) < 0.9 ? [f[2], 0, -f[0]] : [0, -f[2], f[1]], l = Math.hypot(...u), e: At = [u[0] / l, u[1] / l, u[2] / l]; return [e, [f[1] * e[2] - f[2] * e[1], f[2] * e[0] - f[0] * e[2], f[0] * e[1] - f[1] * e[0]]]; };
      const fine = px * 1.5;
      for (const w of t.wood) {
        if (w.from < 0) continue;
        const o = t.wood[w.from], v: At = [w.p[0] - o.p[0], w.p[1] - o.p[1], w.p[2] - o.p[2]], l = Math.hypot(...v), f: At = [v[0] / l, v[1] / l, v[2] / l], [e, g] = across(f), r1 = w.r, r0 = w.limb === o.limb ? Math.min(o.r, w.r * 1.5) : w.r * 1.25;
        const own = w.limb >= 0 ? list[w.limb].ids : null, ring = (a: number, r: number, k: number): At => { const c = Math.cos(a), s = Math.sin(a); return [0, 1, 2].map((q) => o.p[q] + v[q] * k + (e[q] * c + g[q] * s) * r) as At; };
        // Bark: specks on the round of the wood, in ridges that run along it.
        const slim = r1 < 2.6 * px, m = slim ? (l / px) * (0.3 + 0.16 * (r1 / px)) : (TAU * r1 * l) / fine ** 2, n = Math.floor(m + rnd());
        for (let j = 0; j < n; j++) {
          const a = rnd() * TAU, k = rnd(), r = lerp(r0, r1, k), c = Math.cos(a), s = Math.sin(a), y = o.run + l * k;
          if (r > 5 * px && Math.abs(noise(c * 3.4 + y * 1.1, s * 3.4, y * 4.5) + 0.35 * noise(c * 8, s * 8, y * 14)) < 0.085) continue;
          const thin = r < 1.6 * px;
          speck(ring(a, r, k), thin ? [0, 0, 0] : [(e[0] * c + g[0] * s) * 1.25, (e[1] * c + g[1] * s) * 1.25, (e[2] * c + g[2] * s) * 1.25], own && slim && rnd() < 0.8 ? own[Math.floor(rnd() * own.length)] : -3);
        }
        if (r1 > 2.5 * px) for (let j = 0; j < 8; j++) { const a = (j / 8) * TAU, h = ((j + 1) / 8) * TAU, p = ring(a, r0 * 0.88, 0), q = ring(h, r0 * 0.88, 0), x = ring(a, r1 * 0.88, 1), z = ring(h, r1 * 0.88, 1); b.solid.push(...p, ...q, ...z, ...p, ...z, ...x); }
      }
      // Leaves: a note is a dot on its twig, and small leaves of its colour hang round it, thicker on the side that gets the light.
      const area = sum(t.crowns.map((q) => q.r ** 2)), many = Math.min(46000, Math.round(2.4 / (px * 2.6) ** 2));
      list.forEach((g, i) => {
        const { c, r } = t.crowns[i], at = t.sites[i], n = g.ids.length, near = Math.min(0.034, r * 0.2);
        g.ids.forEach((id, k) => { const p = t.wood[at[Math.min(at.length - 1, Math.floor(((k + rnd()) / n) * at.length))]].p; b.put(id, p[0] + bell() * near, p[1] + bell() * near, p[2] + bell() * near); });
        for (let j = 0, m = Math.max(12, (many * r * r) / area); j < m; j++) {
          const s = Math.floor(rnd() * at.length), q = t.wood[at[s]].p, p: At = [q[0] + bell() * near * 1.3, q[1] + bell() * near * 1.3, q[2] + bell() * near * 1.3], out: At = [(p[0] - c[0]) / r, (p[1] - c[1]) / r, (p[2] - c[2]) / r], h = Math.hypot(...out) || 1;
          if (rnd() > 0.4 + 0.6 * Math.max(0, Math.min(1, 0.45 + out[1]))) continue;
          const of = g.ids[Math.min(n - 1, Math.floor((s / at.length) * n))], [e, f] = across([out[0] / h, out[1] / h, out[2] / h]), a = rnd() * TAU, big = px * (2.2 + 2.6 * rnd());
          for (let w = 0; w < 5; w++) { const x = (w / 4 - 0.5) * 2 * big, y = (rnd() - 0.5) * big * (1 - Math.abs(w / 2 - 1)) * 1.3, u = x * Math.cos(a) - y * Math.sin(a), v = x * Math.sin(a) + y * Math.cos(a); speck([p[0] + e[0] * u + f[0] * v, p[1] + e[1] * u + f[1] * v, p[2] + e[2] * u + f[2] * v], [out[0] / h, out[1] / h, out[2] / h], of); }
        }
        b.label(name(g), c[0], c[1] + r * 0.9, 0, { z: c[2], up: 1, rank: n, ids: g.ids });
      });
      // What belongs to no project has fallen to the ground.
      const fall = (): At => { const r = 0.1 + 0.62 * Math.sqrt(rnd()) * (0.6 + 0.4 * rnd()), a = rnd() * TAU; return [r * Math.cos(a), t.ground - 0.03 + 0.012 * rnd() + 0.03 * Math.exp(-r * 6), r * Math.sin(a)]; };
      for (const i of loose) b.put(i, ...fall());
      for (let j = 0; j < 2600; j++) speck(fall(), [0, 0, 0], loose.length && rnd() < 0.4 ? loose[Math.floor(rnd() * loose.length)] : -3);
      if (loose.length) b.label("Unsorted", 0, t.ground - 0.05, 0, { z: 0.45, up: -1, kind: "soft", rank: 1e6, ids: loose });
      b.room(1.5, total);
      const top = topOf(list);
      return done(`The biggest limb is ${top.label}, with ${entries(top.ids.length)}, ${share(top.ids.length, total)} of what is shown. New leaves grow at the tips.${loose.length ? ` ${entries(loose.length)} without a project lie on the ground.` : ""}`, [-0.3, 0.1], true);
    }
    case "clusters": {
      // One row for each project and one column for each stretch of time, with a ball where they meet. A bigger ball holds more.
      const per = Math.ceil(A.length / (tight ? 8 : 16)), raw = cross(), cols = Math.ceil(A.length / per), cell = B.map((_, r) => Array.from({ length: cols }, (_, k) => raw.slice(k * per, (k + 1) * per).flatMap((c) => c[r])));
      const cw = 2.3 / Math.max(5, cols), ch = Math.min(cw * (tight ? 2.6 : 1.25), (tight ? 2.3 * Math.min(1.5, H / W) * 0.8 : 1.62) / Math.max(3, B.length)), wide = cw * cols, tall = ch * B.length, y0 = tall / 2, max = Math.max(...cell.flat().map((l) => l.length), 1), big = Math.min(cw, ch) * 0.46;
      // The names stand on the left only, so the balls move over to keep the whole in the middle.
      const lead = longest(B) + 8 * px, grown = Math.min((W * 0.97 - lead) / wide, (H * 0.94 - 60 * px) / tall), x0 = -wide / 2 + (s.flat ? 0 : (lead * 0.5) / grown);
      const when = (k: number) => { const a = A[k * per].label.replace("Week of ", ""), z = A[Math.min(A.length, (k + 1) * per) - 1].label.replace("Week of ", ""); return a === z ? a : `${a} to ${z}`; };
      const heap = Math.min(big / Math.sqrt(max), (tight ? 2.1 : 1.95) * px); b.spread = Math.max(0, big / (heap * Math.sqrt(max)) - 1);
      let best = [0, 0], count = 0;
      B.forEach((g, r) => {
        const y = y0 - (r + 0.5) * ch;
        b.label(cut(name(g), tight ? 13 : 22), x0 - 8 * px, y, -1, { rank: 1000 + g.ids.length, ids: g.ids, ink: g.color ?? "ink" });
        cell[r].forEach((ids, k) => {
          if (!ids.length) return;
          count++; if (ids.length > cell[best[0]][best[1]].length) best = [r, k];
          const at: At = [x0 + (k + 0.5) * cw, y, 0]; if (s.flat) b.heap(ids, at, heap * Math.sqrt(ids.length)); else b.pearl(ids, at, big * Math.max(0.13, Math.sqrt(ids.length / max)));
        });
      });
      feet(Array.from({ length: cols }, (_, k) => ({ ...A[k * per], ids: A.slice(k * per, (k + 1) * per).flatMap((g) => g.ids), label: per > 1 ? A[k * per].label.replace("Week of ", "") : when(k) })), (k) => x0 + (k + 0.5) * cw, -y0 - 10 * px, cw * grown * 1.12, "");
      return done(`The biggest is ${B[best[0]].label}, ${when(best[1])}, with ${entries(cell[best[0]][best[1]].length)}. ${some(count, "cluster")} in all.`, [-0.12, 0.08]);
    }
    case "folders": {
      // A map of what holds what. Blocks stand out further the later they are.
      const c = cross(), big = boxes(A.map((g) => Math.pow(g.ids.length, 0.72)), -1.12, -0.8, 2.24, 1.6), g0 = 8 * px, head = 17 * px;
      A.forEach((g, i) => {
        const q = big[i], z = 0.5 * ((d.ts[g.ids[g.ids.length - 1]] - t0) / (t1 - t0 || 1)) ** 2 - 0.25, x = q.x + g0, y = q.y + g0, w = q.w - 2 * g0, h = q.h - 2 * g0 - head;
        b.label(name(g), x, y + h + head / 2 + 1 * px, 1, { z: z + 0.05, out: 0, rank: 1000 + g.ids.length, ids: g.ids });
        const inner = boxes(c[i].map((l) => (l.length ? Math.pow(l.length, 0.8) + 0.4 : 0)), x, y, w, h);
        const last = Math.max(1, ...c[i].map((l, k) => (l.length ? k : 0)));
        c[i].forEach((ids, k) => { if (!ids.length) return; const o = inner[k], front = z + (s.flat ? 0 : 0.03 + 0.17 * (k / last)), m = 2.5 * px, room = o.w > 70 * px && o.h > 42 * px, t = room ? 13 * px : 0, area = (o.w - 2 * m) * (o.h - 2 * m - t); if (room) b.label(B[k].label.replace("Week of ", "").replace(/ \d{4}$/, ""), o.x + m, o.y + o.h - 6 * px, 1, { z: front, out: 0.012, kind: "soft", rank: ids.length, ids }); if (s.flat) b.frame(o.x, o.y, o.w, o.h, 0.4); if (!s.flat) { b.thick = (front + 0.42) / 2; b.mid = (front - 0.42) / 2; } b.fill(ids, area, (u, v) => [o.x + m + v * (o.w - 2 * m), o.y + m + u * (o.h - 2 * m - (s.flat ? t : 0)), 0], { fine: s.flat ? Math.max(2.8, Math.min(5.4, Math.sqrt(area / (px * px * ids.length)) * 0.32)) : 1.9 }); b.thick = 0; if (!s.flat) { b.mid = front + 0.003; b.frame(o.x + m, o.y + m, o.w - 2 * m, o.h - 2 * m, 0.42, A[i].color ?? "ink"); } b.mid = 0; });
      });
      return done(`${some(A.length, "folder")}, each with its own stretches of time inside. ${topOf(A).label} is the biggest, with ${share(topOf(A).ids.length, total)} of everything. The ones you touched last stand out the furthest.`, [-0.3, 0.16]);
    }
    // ---- answers ----
    case "stream": {
      // Bands hang from a straight line, like cloth: the longer they hang, the more there was.
      const c = cross(), foot = 30 * px, n = A.length, top = T - 6 * px, X = (k: number) => L + ((k + 0.5) / n) * W, wide = Math.max(0.7, n / 26);
      const row = B.map((_, k) => c.map((r) => r[k].length)), f = (k: number, t: number) => flowing(row[k], t * n - 0.5, wide), all = (t: number) => sum(B.map((_, k) => f(k, t)));
      const peak = Math.max(...Array.from({ length: 200 }, (_, i) => all(i / 199))), h = (H - foot - 20 * px) / peak;
      const under = (k: number) => (t: number) => { let y = top; for (let j = 0; j < k; j++) y -= f(j, t) * h; return y; };
      feet(A, X, -H / 2 + foot - 8 * px, W / n);
      B.forEach((g, k) => {
        const hi = under(k), lo = under(k + 1);
        b.band(g.ids, L, L + W, lo, hi, { fine: 3.3 });
        for (let i = 0; i < 300; i++) { const p = i / 300, e = (i + 1) / 300; if (f(k, p) * h > 0.6 * px && f(k, e) * h > 0.6 * px) b.pen([L + p * W, lo(p), 0], [L + e * W, lo(e), 0], 0.95); }
        let m = 0.5, best = 0; for (let i = 6; i < 195; i++) if (f(k, i / 200) > best) { best = f(k, i / 200); m = i / 200; }
        if (best * h > 30 * px) b.label(name(g), hold(name(g), L + m * W), (hi(m) + lo(m)) / 2, 0, { kind: "box", rank: g.ids.length, ids: g.ids });
      });
      b.line(L, top, L + W, top, 1); b.line(L, top + 0.8 * px, L + W, top + 0.8 * px, 1);
      const best = topOf(A), lead = (i: number) => B[c[i].reduce((m, x, k) => (x.length > c[i][m].length ? k : m), 0)].label, from = A.findIndex((g) => g.ids.length), to = A.findLastIndex((g) => g.ids.length);
      return done(lead(from) === lead(to) ? `${lead(to)} led at the start and still does. The widest point is ${best.label}.` : `It began with ${lead(from)}. Lately it is ${lead(to)}. The widest point is ${best.label}.`);
    }
    case "columns": {
      const c = cross(), foot = 22 * px, n = A.length, ml = 40 * px, cw = (W - ml) / n, X = (k: number) => L + ml + (k + 0.5) * cw, high = Math.max(...A.map((g) => g.ids.length)), best = topOf(A);
      const base = -H / 2 + foot, h = H - foot - 34 * px, gap = step(high), bw = Math.min(cw * 0.84, 0.24), mean = total / A.filter((g) => g.ids.length).length;
      for (let v = 0; v <= high; v += gap) { const y = base + (v / high) * h; b.line(L + ml, y, L + W, y, v ? 0.13 : 0.9); b.label(num(v), L + ml - 8 * px, y, -1, { kind: "soft", rank: 60 }); }
      A.forEach((g, i) => {
        if (!g.ids.length) return;
        const x = X(i) - bw / 2; let y = base;
        b.block(B.flatMap((_, k) => c[i][k]), x, base, bw, (g.ids.length / high) * h, { tall: true, fine: 3.8 });
        y += (g.ids.length / high) * h; b.line(x, y, x + bw, y, g === best ? 1 : 0.7);
        b.label(num(g.ids.length), X(i), y + 4 * px, 0, { up: 1, kind: g === best ? "box" : "soft", rank: g === best ? 1e9 : g.ids.length });
      });
      const y = base + (mean / high) * h;
      for (let x = L + ml; x < L + W; x += 12 * px) b.line(x, y, Math.min(L + W, x + 6 * px), y, 0.8, "ink", b.thick + 0.004);
      b.label(`usual, ${num(Math.round(mean))}`, L + ml + 6 * px, y + 3 * px, 1, { up: 1, kind: "box", rank: 1e8 });
      feet(A, X, base - 5 * px, cw);
      return done(`${best.label} was the busiest, with ${entries(best.ids.length)}. A usual one has ${num(Math.round(mean))}.`);
    }
    case "waves": {
      // Ridges, one behind the other, with air between them.
      const c = cross(), n = A.length, wide = Math.max(0.8, n / 24), x0 = L, w = W - longest(B);
      const peakAt = (k: number) => c.reduce((m, r, i) => (r[k].length > c[m][k].length ? i : m), 0), order = B.map((_, k) => k).sort((p, q) => peakAt(p) - peakAt(q) || B[q].ids.length - B[p].ids.length);
      const row = order.map((k) => c.map((r) => r[k].length)), f = (j: number, t: number) => Math.sqrt(flowing(row[j], t * n - 0.5, wide)), N = 360, max = Math.max(...row.map((_, j) => Math.max(...Array.from({ length: N }, (_, i) => f(j, i / N)))));
      const gap = Math.min(0.2, 1.7 / B.length), base = -0.4, amp = 0.72, y = (j: number, t: number) => base + 0.012 + (f(j, t) / max) * amp;
      b.thick = Math.min(0.045, gap * 0.3);
      order.forEach((k, j) => {
        const g = B[k]; b.mid = (j - (order.length - 1) / 2) * gap;
        b.band(g.ids, x0, x0 + w, () => base, (t) => y(j, t), { fine: 3.6, cells: [240, 1] });
        b.edge(x0, x0 + w, (t) => y(j, t), 1, "ink", N);
        b.label(name(g), x0 + w + 10 * px, base + 7 * px, 1, { rank: 100 + g.ids.length, ids: g.ids });
      });
      b.mid += gap * 0.7; feet(A, (i) => x0 + ((i + 0.5) / n) * w, base - 5 * px, w / n);
      const g = B[0];
      return done(`${g.label} was at its height in ${A[peakAt(0)].label}. The rows follow the order in which topics peaked.`, [-0.42, 0.5]);
    }
    case "sparkline": {
      const c = cross(), n = A.length, cols = Math.max(1, Math.round(Math.sqrt((B.length * W) / H / 1.7))), rows = Math.ceil(B.length / cols), g = 16 * px, cw = (W - g * (cols - 1)) / cols, ch = (H - g * (rows - 1)) / rows, wide = Math.max(0.7, n / 26);
      let up = { g: B[0], by: -Infinity };
      B.forEach((t, k) => {
        const x = L + (k % cols) * (cw + g), y = T - Math.floor(k / cols) * (ch + g) - ch, raw = c.map((r) => r[k].length), f = (u: number) => flowing(raw, u * n - 0.5, wide), max = Math.max(...Array.from({ length: 200 }, (_, i) => f(i / 199)), 0.5), h = ch - 50 * px, Y = (u: number) => y + 6 * px + (f(u) / max) * h;
        const third = Math.max(1, Math.floor(n / 4)), late = sum(raw.slice(-third)), before = sum(raw.slice(-2 * third, -third)), by = late - before, ink: Ink = by >= 0 ? "up" : "down";
        if (by > up.by) up = { g: t, by };
        b.line(x, y + ch, x + cw, y + ch, 0.25);
        b.band(t.ids, x + 6 * px, x + cw - 6 * px, () => y + 6 * px, Y, { fine: 4 });
        b.edge(x + 6 * px, x + cw - 6 * px, Y, 1, ink, 160);
        const m = x + cw - 6 * px; b.line(m - 3 * px, Y(1), m + 3 * px, Y(1), 1, ink);
        b.label(t.label, x + 10 * px, y + ch - 15 * px, 1, { rank: 100 + t.ids.length, ids: t.ids });
        b.label(`${num(t.ids.length)}  ${by >= 0 ? "+" : "−"}${num(Math.abs(by))}`, x + cw - 10 * px, y + ch - 15 * px, -1, { kind: "soft", rank: 99 });
      });
      return done(up.by > 0 ? `${up.g.label} has picked up the most lately, by ${entries(up.by)}. Green lines are rising and red ones falling.` : "Nothing has picked up lately. Green lines are rising and red ones falling.");
    }
    case "horizon": {
      const c = cross(), n = A.length, foot = 22 * px, ml = longest(B), x0 = L + ml, w = W - ml, pitch = (H - foot) / B.length, h = pitch * 0.86, wide = Math.max(0.6, n / 34);
      const row = B.map((_, k) => c.map((r) => r[k].length)), f = (k: number, t: number) => flowing(row[k], t * n - 0.5, wide), max = Math.max(...B.map((_, k) => Math.max(...Array.from({ length: 200 }, (_, i) => f(k, i / 199))))), F = 3;
      let best = { n: 0, a: 0, k: 0 };
      B.forEach((g, k) => {
        const y = T - (k + 1) * pitch + (pitch - h) / 2, tall = (t: number) => Math.pow(f(k, t) / max, 0.6) * F;
        // The row is folded three times. Every fold lies over the last, so the peaks glow.
        for (let q = 0; q < F; q++) {
          const hi = (t: number) => y + Math.max(0, Math.min(1, tall(t) - q)) * h;
          if (!Array.from({ length: 120 }, (_, i) => tall(i / 119)).some((v) => v > q)) break;
          const out = b.thick * (0.55 + 0.45 * q);
          b.band(g.ids, x0, x0 + w, () => y, hi, { fine: 5.4 - q * 1.1, wash: q > 0, thick: out });
          for (let i = 0; i < 300; i++) { const p = i / 300, e = (i + 1) / 300; if (tall(p) > q + 0.01 && tall(e) > q + 0.01 && (tall(p) < q + 1 || tall(e) < q + 1)) b.pen([x0 + p * w, hi(p), 0], [x0 + e * w, hi(e), 0], 0.45 + 0.27 * q, "ink", out); }
        }
        b.line(x0, y, x0 + w, y, 0.5);
        A.forEach((_, i) => { if (c[i][k].length > best.n) best = { n: c[i][k].length, a: i, k }; });
        b.label(name(g), x0 - 12 * px, y + h / 2, -1, { rank: 100 + g.ids.length, ids: g.ids });
      });
      feet(A, (i) => x0 + ((i + 0.5) / n) * w, -H / 2 + foot - 5 * px, w / n);
      return done(`The highest peak is ${B[best.k].label} in ${A[best.a].label}, with ${entries(best.n)}. Each row is folded, so brighter means higher.`);
    }
    case "lanes": case "lifelines": {
      const both = s.kind === "lanes", foot = 22 * px, head = both ? H * 0.2 : 0, ml = longest(B), tail = both || tight ? 0 : 136 * px, x0 = L + ml, w = W - ml - tail - 6 * px, X = clockAxis(x0, w, -H / 2 + foot, T), pitch = (H - foot - head) / B.length, lo = weekStart(t0), hi = Math.max(t1, lo + 7 * DAY);
      const days = Math.ceil((hi - lo) / DAY) + 1;
      if (!both) {
        // A thin line for the whole life of a topic, with sand wherever it was alive.
        const n = Math.max(40, Math.min(100, days)), bw = w / n, max = Math.sqrt(Math.max(...B.map((g) => { const r = new Array(n).fill(0); for (const i of g.ids) r[Math.min(n - 1, Math.floor(((X(d.ts[i]) - x0) / w) * n))]++; return Math.max(...r); })));
        let long = B[0], far = -1, going = 0;
        B.forEach((g, k) => {
          const y = T - (k + 0.5) * pitch, a = X(d.ts[g.ids[0]]), e = X(d.ts[g.ids[g.ids.length - 1]]), span = d.ts[g.ids[g.ids.length - 1]] - d.ts[g.ids[0]], live = d.ts[g.ids[g.ids.length - 1]] > t1 - 30 * DAY, bin = Array.from({ length: n }, () => [] as number[]);
          if (span > far && g.key !== "rest") { far = span; long = g; } if (live) going++;
          for (const i of g.ids) bin[Math.min(n - 1, Math.floor(((X(d.ts[i]) - x0) / w) * n))].push(i);
          const end = Math.max(e, a + bw), h = pitch * 0.74;
          b.line(a, y, end, y, 0.42); b.line(a, y - 4 * px, a, y + 4 * px, 0.6);
          bin.forEach((l, j) => { if (!l.length) return; const q = Math.sqrt(l.length) / max, t = h * Math.min(1, 0.42 + q * 1.1); b.block(l, x0 + (j - 0.12) * bw, y - t / 2, bw * 1.24, t, { bare: true, fine: lerp(4, 2.7, Math.min(1, q * 1.8)) }); });
          const life = span / DAY; b.label(name(g), x0 - 12 * px, y, -1, { rank: 100 + g.ids.length, ids: g.ids }); if (!tight) b.label(`${life < 1 ? "1 day" : life < 14 ? some(Math.round(life), "day") : life < 60 ? some(Math.round(life / 7), "week") : some(Math.round(life / 30.4), "month")}${live ? ", still going" : ""}`, x0 + w + 12 * px, y, 1, { kind: "soft", rank: 90, ids: g.ids });
        });
        return done(`${long.label} has lived the longest, for ${some(Math.round(far / DAY), "day")}. ${going} of these ${B.length} are still going.`);
      }
      // Stretches of work, with a skyline above that counts how many ran at once.
      const count = new Array(days).fill(0), away = Math.max(3, days / 45);
      B.forEach((g, k) => {
        const y = T - head - (k + 0.5) * pitch, h = pitch * 0.62, runs: number[][] = [];
        for (const i of g.ids) { const last = runs[runs.length - 1]; if (last && d.ts[i] - d.ts[last[last.length - 1]] < away * DAY) last.push(i); else runs.push([i]); }
        b.line(x0, y, x0 + w, y, 0.16);
        for (const r of runs) {
          const p = Math.floor((d.ts[r[0]] - lo) / DAY), q = Math.floor((d.ts[r[r.length - 1]] - lo) / DAY), a = X(lo + p * DAY), e = X(lo + (q + 1) * DAY);
          for (let i = p; i <= q; i++) count[i]++;
          b.block(r, a, y - h / 2, e - a, h, { fine: 3.4 });
        }
        b.label(name(g), x0 - 12 * px, y, -1, { rank: 100 + g.ids.length, ids: g.ids });
      });
      const most = Math.max(...count), at = count.indexOf(most), base = T - head + 6 * px, h = head - 34 * px, day = X(lo + DAY) - X(lo), end = count.lastIndexOf(most);
      count.forEach((v, i) => { const x = x0 + i * day, y = base + (v / most) * h, was = base + ((count[i - 1] ?? 0) / most) * h; if (x > x0 + w) return; b.line(x, y, Math.min(x0 + w, x + day), y, 1); if (was !== y) b.line(x, was, x, y, 1); if (v) b.wash([all[0]], day * (y - base), (u, q) => [x + q * day, base + u * (y - base), 0], { only: -3, fine: 4 + (2.4 * (most - v)) / most }); });
      b.line(x0, base, x0 + w, base, 0.5);
      let e = at; while (count[e + 1] === most) e++; void end;
      b.line(x0 + at * day, base, x0 + at * day, -H / 2 + foot, 0.6); b.line(x0 + (e + 1) * day, base, x0 + (e + 1) * day, -H / 2 + foot, 0.6);
      b.label(`${most} at once`, x0 + ((at + e + 1) / 2) * day, base + h + 5 * px, 0, { up: 1, kind: "box", rank: 1e9 });
      const busy = count.filter(Boolean);
      return done(`At most you had ${some(most, "topic")} going at once, around ${date(lo + at * DAY)}. A usual stretch has ${Math.max(1, Math.round(sum(busy) / Math.max(1, busy.length)))}.`);
    }
    case "bars": {
      const foot = 26 * px, ml = longest(B, 6), pitch = (H - foot) / B.length, h = pitch * 0.8, max = Math.max(...B.map((g) => g.ids.length)), w = W - ml - 44 * px, x0 = L + ml, gap = step(max), ys = -H / 2 + foot; b.thick = Math.min(b.thick, h * 0.6);
      for (let v = 0; v <= max; v += gap) { const x = x0 + (v / max) * w; b.line(x, T, x, ys, v ? 0.12 : 0.8); for (let k = 0; k < 5 && v + (k * gap) / 5 <= max; k++) { const t = x + ((k * gap) / 5 / max) * w; b.line(t, ys, t, ys - (k ? 3 : 6) * px, 0.4); } b.label(num(v), x, ys - 9 * px, 0, { up: -1, kind: "soft", rank: 60 }); }
      let seen = 0, half = -1;
      B.forEach((g, k) => {
        const y = T - (k + 0.5) * pitch - h / 2, l = (g.ids.length / max) * w;
        b.block(g.ids, x0, y, l, h, { fine: 4 });
        b.label(name(g), x0 - 12 * px, y + h / 2, -1, { rank: 100 + g.ids.length, ids: g.ids });
        b.label(share(g.ids.length, total), x0 + l + 8 * px, y + h / 2, 1, { kind: "soft", rank: 99 });
        seen += g.ids.length;
        if (half < 0 && seen >= total / 2) half = k;
      });
      if (half < B.length - 1 && ax.thenOrder === "count") { const y = T - (half + 1) * pitch; b.line(x0, y, x0 + w, y, 1, "ink", b.thick + 0.004); b.label("half of everything is above this line", x0 + w, y - 6 * px, -1, { up: -1, kind: "box", rank: 1e9 }); }
      return done(ax.thenOrder === "count" ? `Half of what is shown is in the first ${half + 1 === 1 ? "one" : half + 1} of ${B.length}.` : `${topOf(B).label} has the most, with ${share(topOf(B).ids.length, total)}.`);
    }
    case "ranks": {
      // Running totals, so a topic keeps its place until another one passes it.
      const c = cross(), N = Math.min(14, A.length), K = Math.min(10, B.length), foot = 22 * px, part = Array.from({ length: N }, (_, j) => { const a = Math.floor((j * A.length) / N), e = Math.floor(((j + 1) * A.length) / N); return { label: A[a].label, a, e }; });
      const sums = B.map(() => 0), place: number[][] = [], own = part.map((p) => B.map((_, k) => c.slice(p.a, p.e).flatMap((r) => r[k])));
      own.forEach((r) => { r.forEach((ids, k) => (sums[k] += ids.length)); place.push(B.map((_, k) => k).filter((k) => sums[k] && B[k].key !== "rest").sort((p, q) => sums[q] - sums[p])); });
      const ml = 24 * px, mr = longest(B) + 10 * px, w = W - ml - mr, x0 = L + ml, sw = w / N, pitch = (H - foot) / K, th = pitch * 0.56, Y = (r: number) => T - (r + 0.5) * pitch, X = (j: number) => x0 + (j + 0.5) * sw;
      for (let r = 0; r < K; r++) { b.line(x0, Y(r), x0 + w, Y(r), 0.1); b.label(String(r + 1), x0 - 8 * px, Y(r), -1, { kind: "soft", rank: 60 }); }
      const last = place[N - 1].slice(0, K), smooth = (t: number) => { const q = Math.max(0, Math.min(1, (t - 0.2) / 0.6)); return q * q * (3 - 2 * q); };
      [...last].reverse().forEach((k) => {
        const from = place.findIndex((r) => r.includes(k)), spot = (j: number) => Math.min(K - 1, place[j].indexOf(k)), xa = x0 + from * sw + sw * 0.1, xe = x0 + w;
        const mid = (t: number) => { const q = (lerp(xa, xe, t) - x0) / sw - 0.5, j = Math.max(from, Math.min(N - 1, Math.floor(q))), e = Math.min(N - 1, j + 1); return Y(lerp(spot(j), spot(e), smooth(Math.max(0, q - j)))); };
        b.band(B[k].ids, xa, xe, (t) => mid(t) - th / 2, (t) => mid(t) + th / 2, { fine: k === last[0] ? 3.4 : 4.2 });
        for (const m of [-1, 1]) b.edge(xa, xe, (t) => mid(t) + (m * th) / 2, k === last[0] ? 1 : 0.35);
        b.label(name(B[k]), xe + 10 * px, Y(spot(N - 1)), 1, { rank: 100 + B[k].ids.length, ids: B[k].ids });
      });
      const every = Math.max(1, Math.ceil((52 * px) / sw)); part.forEach((p, j) => { if (j % every === 0) b.label(p.label, X(j), -H / 2 + foot - 5 * px, 0, { up: -1, kind: "soft", rank: 50 }); });
      const firsts = place.filter((r) => r.length).map((r) => r[0]), at = firsts.lastIndexOf(firsts.filter((k) => k !== last[0]).at(-1) ?? -9), changes = firsts.filter((k, i) => i && k !== firsts[i - 1]).length;
      return done(changes ? `First place changed hands ${some(changes, "time")}. ${B[last[0]].label} took it from ${B[firsts[at]].label} around ${part[at + 1].label} and has kept it since.` : `${B[last[0]].label} has been first the whole time.`);
    }
    case "transitions": {
      // What you stayed with fills the middle. Every switch is a strand from one row to another.
      const talks = new Map<string, number[]>();
      for (const i of all) { const k = d.thread[i] ? `t${d.thread[i]}` : `e${d.ids[i]}`; const l = talks.get(k); if (l) l.push(i); else talks.set(k, [i]); }
      const list = [...talks.values()], topic = list.map((l) => { const m = new Map<number, number>(); for (const i of l) m.set(inB[i], (m.get(inB[i]) ?? 0) + 1); return [...m].sort((p, q) => q[1] - p[1])[0][0]; }), times = B.map(() => B.map(() => 0));
      for (let k = 1; k < list.length; k++) times[topic[k - 1]][topic[k]]++;
      let hot = { n: 0, p: 0, q: 0 }; times.forEach((r, p) => r.forEach((v, q) => { if (p !== q && v > hot.n) hot = { n: v, p, q }; }));
      const head = 26 * px, foot = 34 * px, ml = longest(B), x0 = L + ml + 14 * px, x1 = L + W - ml - 14 * px, gap = 9 * px, size = B.map((g) => Math.pow(g.ids.length, 0.72) + Math.pow(total, 0.72) * 0.018), k0 = (H - head - foot - gap * (B.length - 1)) / sum(size);
      let y = T - head; const at = B.map((_, k) => { const t = size[k] * k0, o = { top: y, t, mid: y - t / 2 }; y -= t + gap; return o; }), a0 = x0 + 16 * px, a1 = x1 - 16 * px;
      B.forEach((g, k) => {
        const { top, t, mid } = at[k]; b.block(g.ids, a0, top - t, a1 - a0, t, { fine: 4.1 });
        for (const [x, w] of [[x0, 1], [x1, -1]]) { b.line(x, top, x, top - t, 0.9); b.line(x, top, x + w * 8 * px, top, 0.9); b.line(x, top - t, x + w * 8 * px, top - t, 0.9); }
        b.label(name(g), x0 - 9 * px, mid, -1, { rank: 100 + g.ids.length, ids: g.ids }); b.label(name(g), x1 + 9 * px, mid, 1, { rank: 100 + g.ids.length, ids: g.ids });
      });
      const sm = (v: number) => v * v * v * (v * (6 * v - 15) + 10), seen = B.map(() => [0, 0]), out = times.map((r, p) => sum(r.filter((_, q) => q !== p))), into = B.map((_, q) => sum(times.map((r, p) => (p === q ? 0 : r[q]))));
      times.forEach((r, p) => r.forEach((v, q) => {
        if (!v || p === q) return; const hit = p === hot.p && q === hot.q, th = Math.min(16 * px, (2 + 3 * v) * px), l = at[p].top - ((seen[p][0] + v / 2) / out[p]) * at[p].t, e = at[q].top - ((seen[q][1] + v / 2) / into[q]) * at[q].t; seen[p][0] += v; seen[q][1] += v;
        const m = (u: number) => lerp(l, e, sm(u));
        b.wash([B[p].ids[0]], (a1 - a0) * th * 1.4, (u, w) => [lerp(a0, a1, u), m(u) + (w - 0.5) * th, 0], { fine: hit ? 1.9 : 2.5, only: hit ? -3 : undefined, thick: b.thick * (hit ? 1.4 : 1.2), cells: [48, 1] });
        if (hit) for (const o of [-0.5, 0.5]) b.edge(a0, a1, (u) => m(u) + o * th, 1, "ink", 80, b.thick * 1.4);
      }));
      b.label("this conversation", x0, T, 0, { up: -1, kind: "soft", rank: 1e9 }); b.label("the next one", x1, T, 0, { up: -1, kind: "soft", rank: 1e9 });
      if (hot.n) b.label(`Most common switch: ${B[hot.p].label} to ${B[hot.q].label}`, 0, -H / 2, 0, { up: 1, rank: 1e9 });
      return done(hot.n ? `Across ${some(list.length, "conversation")}, the most common switch is from ${B[hot.p].label} to ${B[hot.q].label}, ${some(hot.n, "time")}.` : `Across ${some(list.length, "conversation")}, you never switched topic.`);
    }
    case "flow": {
      const sm = (v: number) => v * v * v * (v * (6 * v - 15) + 10);
      // Three stops: who it came from, which project it went to, and when.
      const when = split(d, folders, all, "month", "date", 0, false, s.merge), inC = new Int32Array(d.ids.length); when.forEach((g, k) => { for (const i of g.ids) inC[i] = k; });
      const from = s.first || A.length > 1 && topOf(A).ids.length < total * 0.9 ? A : split(d, folders, all, "speaker", "count", 0, false, []), inF = new Int32Array(d.ids.length); from.forEach((g, k) => { for (const i of g.ids) inF[i] = k; });
      const cols = [from, B, when], ways = [from.map(() => B.map(() => [] as number[])), B.map(() => when.map(() => [] as number[]))];
      for (const i of all) { ways[0][inF[i]][inB[i]].push(i); ways[1][inB[i]][inC[i]].push(i); }
      let n = 0, hot = { p: 0, q: 0 }; ways[0].forEach((r, p) => r.forEach((l, q) => { if (l.length > n) { n = l.length; hot = { p, q }; } }));
      const after = `The biggest stream runs from ${from[hot.p].label} into ${B[hot.q].label}, with ${entries(n)}. The last stop is the month.`;
      const head = 26 * px, h = H - head, ml = longest(cols[0]), mr = longest(cols[cols.length - 1]), x0 = L + ml, x1 = L + W - mr, node = 9 * px, XS = cols.map((_, k) => lerp(x0, x1, k / (cols.length - 1)));
      const stack = (list: Group[]) => { const g = Math.min(12 * px, (h * 0.3) / list.length), k = (h - g * (list.length - 1)) / total; let y = T - head; return list.map((q) => { const top = y, t = q.ids.length * k; y -= t + g; return { top, t, l: top, r: top, k }; }); };
      const st = cols.map(stack), heads = ["from", "project", "when"];
      heads.forEach((t, k) => b.label(t, XS[k], T, 0, { up: -1, kind: "soft", rank: 1e9 }));
      ways.forEach((pairs, w) => cols[w].forEach((_, p) => cols[w + 1].forEach((_, q) => {
        const ids = pairs[p][q]; if (!ids.length) return;
        const l = st[w][p], r = st[w + 1][q], t = ids.length * l.k, u = ids.length * r.k, a = l.r, e = r.l; l.r -= t; r.l -= u;
        const hi = (v: number) => lerp(a, e, sm(v)), lo = (v: number) => lerp(a - t, e - u, sm(v)), own = w === 0 ? ids : [], xa = XS[w] + node, xb = XS[w + 1] - node;
        b.band(ids, xa, xb, lo, hi, { wash: w > 0 && !own.length });
        for (const f of [hi, lo]) if (t > 6 * px) b.edge(xa, xb, f, 0.3, "ink", 60);
      })));
      cols.forEach((list, w) => list.forEach((g, k) => {
        if (!g.ids.length) return; const q = st[w][k], x = XS[w], out = w === 0 ? -1 : 1;
        // A bracket on each side, open towards the bands.
        { const l = x - node / 2, r = l + node, t = q.top, f = t - q.t, z = b.thick + 0.004; for (const [p, o, u, v] of [[l, f, r, f], [r, f, r, t], [r, t, l, t], [l, t, l, f]]) b.line(p, o, u, v, 1, "ink", z); }
        const mid = w > 0 && w < cols.length - 1;
        b.label(name(g), mid ? x : x + out * 14 * px, q.top - q.t / 2, mid ? 0 : (out as 1 | -1), { rank: 100 + g.ids.length, kind: mid ? "box" : "", ids: g.ids });
      }));
      return done(after);
    }
    case "chord": case "together": {
      const days = new Map<number, Map<number, number>>();
      for (const i of all) { const k = dayOf(d.ts[i]); let m = days.get(k); if (!m) days.set(k, (m = new Map())); m.set(inB[i], (m.get(inB[i]) ?? 0) + 1); }
      const n = B.length, both = B.map(() => B.map(() => 0));
      for (const m of days.values()) for (const p of m.keys()) for (const q of m.keys()) if (p !== q) both[p][q]++;
      let best = { n: 0, a: 0, b: 0 };
      both.forEach((r, p) => r.forEach((v, q) => { if (v > best.n) best = { n: v, a: p, b: q }; }));
      const said = best.n ? `${B[best.a].label} and ${B[best.b].label} go together most: both came up on ${some(best.n, "day")}.` : "No two topics came up on the same day.";
      if (s.kind === "chord") {
        const R = H / 2 - 22 * px, r0 = R * 0.87, gap = Math.min(0.06, 1.2 / n), least = 0.09, free = TAU - (gap + least) * n, k = free / total;
        let a = 0;
        const arcs = B.map((g) => { const o = { a, e: a + least + g.ids.length * k }; a = o.e + gap; return o; }), P = (r: number, q: number): At => [r * Math.sin(q), r * Math.cos(q), 0];
        const out = both.map((r) => sum(r)), next = arcs.map((o) => o.a), pairs = both.flatMap((r, p) => r.map((v, q) => ({ v, p, q }))).filter((x) => x.v && x.p < x.q).sort((x, y) => y.v - x.v);
        // Each ribbon takes a share of both arcs, as wide as the days they shared.
        const seat = new Map<string, [number, number]>();
        B.forEach((_, p) => { const order = B.map((_, q) => q).filter((q) => both[p][q]).sort((x, y) => ((p - x + n) % n) - ((p - y + n) % n)); for (const q of order) { const w = ((arcs[p].e - arcs[p].a) * both[p][q]) / out[p]; seat.set(`${p}:${q}`, [next[p], next[p] + w]); next[p] += w; } });
        const bend = (q0: number, q1: number, t: number): At => { const r = r0 - 6 * px, u = P(r, q0), v = P(r, q1), k0 = (1 - t) ** 2, k1 = t * t; return [k0 * u[0] + k1 * v[0], k0 * u[1] + k1 * v[1], 0]; };
        for (const { p, q } of [...pairs].reverse()) {
          const [a0, a1] = seat.get(`${p}:${q}`)!, [e0, e1] = seat.get(`${q}:${p}`)!, hit = p === Math.min(best.a, best.b) && q === Math.max(best.a, best.b), big = B[p].ids.length >= B[q].ids.length ? p : q;
          // Where a ribbon narrows it gets less grain, so it stays even all the way round the bend.
          const run = [0]; for (let c = 0; c < 80; c++) { const m = (c + 0.5) / 80, x = bend(a0, e1, m), y = bend(a1, e0, m), f = bend((a0 + a1) / 2, (e0 + e1) / 2, c / 80), g = bend((a0 + a1) / 2, (e0 + e1) / 2, (c + 1) / 80); run.push(run[c] + Math.hypot(x[0] - y[0], x[1] - y[1]) * Math.hypot(g[0] - f[0], g[1] - f[1])); }
          const along = (u: number) => { const goal = u * run[80]; let l = 0, h = 80; while (h - l > 1) { const m = (l + h) >> 1; if (run[m] <= goal) l = m; else h = m; } return (l + (goal - run[l]) / (run[h] - run[l] || 1)) / 80; };
          b.wash([B[big].ids[0]], run[80], (u, v) => bend(lerp(a0, a1, v), lerp(e1, e0, v), along(u)), { fine: hit ? 3 : 4.2, thick: b.thick * 0.6, cells: [40, 2], mesh: (u, v) => bend(lerp(a0, a1, v), lerp(e1, e0, v), u) });
          for (const [x, y] of [[a0, e1], [a1, e0]]) b.strand((t) => bend(x, y, t), 40, hit ? 1 : 0.3, "ink", b.thick * 0.6);
        }
        B.forEach((g, i) => {
          const { a: p, e } = arcs[i], m = (p + e) / 2, x = Math.sin(m), y = Math.cos(m);
          b.fill(g.ids, ((e - p) / 2) * (R * R - r0 * r0), (u, v) => P(Math.sqrt(lerp(r0 * r0, R * R, v)), lerp(p, e, u)), { fine: 3.6, cells: [Math.ceil((e - p) * 14) + 1, 1] });
          
          b.label(name(g), x * (R + 11 * px), y * (R + 11 * px), Math.abs(x) < 0.12 ? 0 : x > 0 ? 1 : -1, { up: Math.abs(x) < 0.12 ? (y > 0 ? 1 : -1) : 0, rank: 100 + g.ids.length, ids: g.ids });
        });
        return done(said);
      }
      // Half a table, stood on its corner: follow two names up to where they meet.
      const foot = (tight ? 92 : 104) * px, side = Math.min(W / n, (2 * (H - foot)) / (n + 1)), x0 = (-side * n) / 2, y0 = -H / 2 + foot, cell = B.map(() => B.map(() => [] as number[])); b.thick = Math.min(b.thick, side * 0.34);
      for (const i of all) { const m = days.get(dayOf(d.ts[i]))!; let to = inB[i], top = 0; for (const [k, v] of m) if (k !== inB[i] && v > top) { top = v; to = k; } const p = Math.min(inB[i], to), q = Math.max(inB[i], to); cell[p][q].push(i); }
      const max = Math.sqrt(Math.max(...cell.flatMap((r, p) => r.map((l, q) => (p === q ? 0 : l.length))), 1));
      for (let p = 0; p < n; p++) for (let q = p; q < n; q++) {
        const x = x0 + ((p + q) / 2 + 0.5) * side, y = y0 + ((q - p) / 2) * side, half = side / 2, l = cell[p][q], hit = p !== q && p === Math.min(best.a, best.b) && q === Math.max(best.a, best.b);
        const shape = (r: number, t: number) => { const c: [number, number][] = p === q ? [[x - r, y], [x, y + r], [x + r, y]] : [[x - r, y], [x, y + r], [x + r, y], [x, y - r]]; c.forEach((v, j) => { const e = c[(j + 1) % c.length]; b.line(...v, ...e, t); }); };
        shape(half, 0.15);
        if (l.length) { const r = half * (p === q ? 0.86 : Math.max(0.5, Math.min(1, Math.sqrt(l.length) / max) * 0.94)); b.fill(l, r * r * (p === q ? 1 : 2), (u, v) => { const s0 = Math.sqrt(v); return p === q ? [x + (u * 2 - 1) * r * s0, y + r * (1 - s0), 0] : [x + (u - v) * r, y + (u + v - 1) * r, 0]; }, { fine: 3.4 }); }
        if (hit) { shape(half * 1.04, 1); b.label(tight ? some(best.n, "day") : `${B[best.a].label} and ${B[best.b].label}, ${some(best.n, "day")}`, x, y + half * 1.04 + 7 * px, 0, { up: 1, kind: "box", rank: 1e9 }); }
      }
      B.forEach((g, p) => b.label(cut(name(g), tight ? 14 : 18), x0 + (p + 0.5) * side, y0 - 9 * px, 1, { turn: tight ? 90 : 52, rank: 100 + g.ids.length, ids: g.ids }));
      return done(`${said} The bottom row holds days with a single topic.`);
    }
    case "clock": {
      const at = Array.from({ length: 24 }, () => [] as number[]);
      for (const i of all) at[new Date(d.ts[i]).getHours()].push(i);
      const R = H / 2 - 28 * px, r0 = R * 0.3, max = Math.max(...at.map((x) => x.length)), part = TAU / 24, P = (r: number, q: number): At => [r * Math.sin(q), r * Math.cos(q), 0], best = at.reduce((m, x, h) => (x.length > at[m].length ? h : m), 0);
      for (const f of [0.25, 0.5, 0.75]) b.arc(Math.sqrt(r0 * r0 + f * (R * R - r0 * r0)), 0, TAU, 0.13);
      for (let q = 0; q < 24 * 4; q++) b.seg(P(R, (q * part) / 4), P(R + (q % 4 ? 4 : 8) * px, (q * part) / 4), q % 4 ? 0.35 : 0.8);
      at.forEach((ids, h) => {
        // Equal areas for equal counts, all the way out.
        const r = Math.sqrt(r0 * r0 + (ids.length / max) * (R * R - r0 * r0)), a = (h + 0.06) * part, e = (h + 0.94) * part, t = h === best ? 1 : 0.8;
        if (ids.length) { b.fill(byB(ids), ((e - a) / 2) * (r * r - r0 * r0), (u, v) => P(Math.sqrt(lerp(r0 * r0, r * r, u)), lerp(a, e, v)), { fine: 3.8, cells: [1, 6] }); if (h === best) b.arc(r, a, e, t); }
        const m = h * part; if (h % 3 === 0) b.label(`${String(h).padStart(2, "0")}:00`, Math.sin(m) * (R + 14 * px), Math.cos(m) * (R + 13 * px), Math.abs(Math.sin(m)) < 0.1 ? 0 : Math.sin(m) > 0 ? 1 : -1, { up: Math.abs(Math.sin(m)) < 0.1 ? (Math.cos(m) > 0 ? 1 : -1) : 0, kind: "soft", rank: 60 });
      });
      b.arc(R, 0, TAU, 0.6); b.arc(r0 * 0.94, 0, TAU, 0.3);
      b.label(`${String(best).padStart(2, "0")}:00`, 0, 6 * px, 0, { kind: "big", rank: 1e9 }); b.label("busiest hour", 0, -20 * px, 0, { kind: "soft", rank: 1e9 });
      const night = sum(at.slice(0, 6).map((x) => x.length));
      return done(`Mostly around ${String(best).padStart(2, "0")}:00, with ${entries(at[best].length)}. ${share(night, total)} came between midnight and six.`);
    }
    case "calendar": {
      const by = new Map<number, number[]>();
      for (const i of all) { const k = dayOf(d.ts[i]); const l = by.get(k); if (l) l.push(i); else by.set(k, [i]); }
      const end = new Date(t1), first = new Date(t0), months: Date[] = [];
      for (let m = new Date(end.getFullYear(), end.getMonth()); m >= new Date(first.getFullYear(), first.getMonth()) && months.length < 24; m = new Date(m.getFullYear(), m.getMonth() - 1)) months.unshift(m);
      const n = months.length, shapeOf = (q: number) => { const r = Math.ceil(n / q); return Math.min(W / (q * 7.8), H / (r * 7.5)); };
      let cols = 1; for (let q = 1; q <= n; q++) if (shapeOf(q) > shapeOf(cols)) cols = q;
      const rows = Math.ceil(n / cols), side = shapeOf(cols), bw = side * 7.8, bh = side * 7.5, max = Math.sqrt(Math.max(...[...by.values()].map((l) => l.length))), top = [...by].sort((x, y) => y[1].length - x[1].length)[0]; b.thick = Math.min(b.thick, side * 0.4);
      months.forEach((m, k) => {
        const x0 = (k % cols - cols / 2) * bw + side * 0.4, y0 = (rows / 2 - Math.floor(k / cols)) * bh, lead = (m.getDay() + 6) % 7, days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(), all = Array.from({ length: days }, (_, i) => by.get(dayOf(new Date(m.getFullYear(), m.getMonth(), i + 1).getTime()))?.length ?? 0);
        b.label(m.toLocaleString("en", { month: "long", ...(k === 0 || m.getMonth() === 0 ? { year: "numeric" } : {}) }), x0, y0 - side * 0.62, 1, { rank: 500 }); if (sum(all)) b.label(num(sum(all)), x0 + side * 7, y0 - side * 0.62, -1, { kind: "soft", rank: 400 });
        b.line(x0, y0 - side * 1.08, x0 + side * 7, y0 - side * 1.08, 0.7);
        for (let i = 0; i < days; i++) {
          const key = dayOf(new Date(m.getFullYear(), m.getMonth(), i + 1).getTime()), l = by.get(key), x = x0 + ((lead + i) % 7) * side, y = y0 - side * (2.2 + Math.floor((lead + i) / 7)), g = side * 0.05;
          if (!l) { b.frame(x + g, y + g, side - 2 * g, side - 2 * g, 0.12); continue; }
          const z = (side - 2 * g) * Math.max(0.55, Math.sqrt(l.length) / max), o = (side - z) / 2;
          b.frame(x + g, y + g, side - 2 * g, side - 2 * g, key === top[0] ? 1 : 0.14); b.block(byB(l), x + o, y + o, z, z, { fine: 2.7, bare: true });
        }
      });
      const days = [...by.keys()].sort((x, y) => x - y);
      let run = 1, long = 1;
      for (let i = 1; i < days.length; i++) { run = days[i] === days[i - 1] + 1 ? run + 1 : 1; long = Math.max(long, run); }
      return done(`You were here on ${num(days.length)} of ${some(dayOf(t1) - dayOf(t0) + 1, "day")}. The longest run was ${some(long, "day")}, and the busiest day was ${date(dayAt(top[0]))}, with ${num(top[1].length)}.`);
    }
    case "returns": {
      // A mountain range for every topic: how long it is usually left alone before it is picked up again.
      const wait = B.map((g) => g.ids.map((i, j) => (j ? (d.ts[i] - d.ts[g.ids[j - 1]]) / DAY : 0))), back = wait.map((r) => r.filter((v) => v >= 1)), every = back.flat(), mid = (l: number[]) => [...l].sort((p, q) => p - q)[l.length >> 1] ?? 0;
      const x0 = L + 6 * px, w = W - longest(B), first = w * 0.15, air = w * 0.05, far = Math.log(Math.max(every.reduce((m, v) => Math.max(m, v), 2), 8) * 1.15), U = (v: number) => Math.min(1, Math.log(Math.max(v, 1)) / far), from = x0 + first + air, wide = w - first - air;
      const bins = 44, row = back.map((r) => { const n = new Array(bins).fill(0); for (const v of r) n[Math.min(bins - 1, Math.floor(U(v) * bins))]++; return n; }), f = (k: number, t: number) => Math.sqrt(flowing(row[k], t * bins - 0.5, 1.5)), tops = B.map((_, k) => Math.max(...Array.from({ length: 160 }, (_, i) => f(k, i / 159)), 0.3)), max = Math.max(...tops), same = Math.max(1, ...wait.map((r, k) => r.length - back[k].length));
      const gap = Math.min(0.2, 1.7 / B.length), base = -0.4, amp = 0.74, y = (k: number, t: number) => base + 0.012 + (f(k, t) / Math.sqrt(tops[k] * max)) * amp;
      b.thick = Math.min(0.045, gap * 0.3);
      // The ones that stay away the longest stand at the back.
      const order = B.map((_, k) => k).sort((p, q) => mid(back[q]) - mid(back[p]) || B[q].ids.length - B[p].ids.length);
      order.forEach((k, j) => {
        const g = B[k]; b.mid = (j - (order.length - 1) / 2) * gap;
        const near = g.ids.filter((_, i) => wait[k][i] < 1), late = g.ids.filter((_, i) => wait[k][i] >= 1).sort((p, q) => d.ts[p] - d.ts[q]);
        if (near.length) b.block(near, x0, base, first, 0.03 + amp * 0.6 * Math.sqrt(near.length / same), { fine: 3.6 });
        if (late.length) { b.band(late, from, from + wide, () => base, (t) => y(k, t), { fine: 3.6, cells: [240, 1] }); b.edge(from, from + wide, (t) => y(k, t), 1, "ink", 300); const u = U(mid(back[k])); b.seg([from + u * wide, base, b.thick], [from + u * wide, y(k, u), b.thick], 1); }
        b.label(name(g), x0 + w + 10 * px, base + 7 * px, 1, { rank: 100 + g.ids.length, ids: g.ids });
      });
      b.mid += gap * 0.7;
      b.label("same day", x0 + first / 2, base - 5 * px, 0, { up: -1, kind: "soft", rank: 1e5 });
      let last = -Infinity; for (const [v, n] of [[1, "1 day"], [2, "2"], [4, "4"], [7, "7"], [14, "14"], [30, "30"], [90, "90"], [365, "1 year"]] as [number, string][]) { const x = from + U(v) * wide; if (Math.log(v) > far || x - last < 26 * px) continue; last = x; b.label(n, x, base - 5 * px, 0, { up: -1, kind: "soft", rank: 9e4 - v }); }
      const best = back.reduce((m, r, i) => (r.length > back[m].length && B[i].key !== "rest" ? i : m), 0);
      return done(every.length ? `Topics were picked up again ${num(every.length)} times, usually after ${some(Math.max(1, Math.round(mid(every))), "day")}. ${B[best].label} came back the most.` : "Nothing yet has been left for a day and picked up again.", [-0.42, 0.5]);
    }
    case "balance": {
      // One straight line through time: your words rise above it, the answers hang below it.
      const foot = 30 * px, x0 = L + 88 * px, w = W - 88 * px, days = (t1 - weekStart(t0)) / DAY + 1, n = Math.max(12, Math.min(60, Math.round(days / 5))), lo0 = weekStart(t0), mid = foot / 2;
      const cell = [0, 1].map(() => B.map(() => Array.from({ length: n }, () => [] as number[])));
      for (const i of all) cell[d.speaker[i] === 0 ? 0 : 1][inB[i]][Math.min(n - 1, Math.floor(((d.ts[i] - lo0) / DAY / days) * n))].push(i);
      const f = (v: number, k: number, t: number) => flowing(cell[v][k].map((l) => l.length), t * n - 0.5, 0.85), N = 260, all2 = (v: number) => Math.max(...Array.from({ length: N }, (_, i) => sum(B.map((_, k) => f(v, k, i / (N - 1))))));
      const scale = ((H - foot) / 2 - 8 * px) / Math.max(all2(0), all2(1));
      for (const v of [0, 1]) {
        const way = v ? -1 : 1, up = new Float64Array(N + 1);
        B.forEach((g, k) => {
          const own = Array.from({ length: N + 1 }, (_, i) => f(v, k, i / N) * scale), from = Float64Array.from(up); own.forEach((q, i) => (up[i] += q)); const to = Float64Array.from(up);
          const read = (a: Float64Array) => (t: number) => { const q = Math.max(0, Math.min(N, t * N)), i = Math.min(N - 1, Math.floor(q)); return mid + way * lerp(a[i], a[i + 1], q - i); }, ids = cell[v][k].flat();
          if (!ids.length) return;
          b.band(ids, x0, x0 + w, v ? read(to) : read(from), v ? read(from) : read(to), { fine: 3.5 });
          for (let i = 0; i < N; i++) if (own[i] > 0.6 * px && own[i + 1] > 0.6 * px) b.pen([x0 + (i / N) * w, read(to)(i / N), 0], [x0 + ((i + 1) / N) * w, read(to)((i + 1) / N), 0], 0.95);
          const m = own.indexOf(Math.max(...own)); if (own[m] > 26 * px) b.label(name(g), Math.max(x0 + (name(g).length * 3.5 + 8) * px, hold(name(g), x0 + (m / N) * w)), (read(from)(m / N) + read(to)(m / N)) / 2, 0, { kind: "box", rank: 100 + ids.length, ids: g.ids });
        });
      }
      b.line(L, mid, x0 + w, mid, 1); b.line(L, mid + 0.8 * px, x0 + w, mid + 0.8 * px, 1);
      b.label("Your words", L, mid + 7 * px, 1, { up: 1, rank: 1e9 }); b.label("The answers", L, mid - 7 * px, 1, { up: -1, rank: 1e9 });
      const every = Math.max(1, Math.ceil((n * 62 * px) / w)); for (let j = 0; j < n; j += every) b.label(date(lo0 + ((j + 0.5) / n) * days * DAY, false), x0 + ((j + 0.5) / n) * w, -H / 2 + foot - 8 * px, 0, { up: -1, kind: "soft", rank: 50 });
      const mine = all.filter((i) => d.speaker[i] === 0).length, late = all.filter((i) => d.ts[i] > t1 - 30 * DAY), now = late.filter((i) => d.speaker[i] === 0).length;
      return done(`Share above the line, ${share(mine, total)} of what is shown. Over the last month it is ${share(now, late.length)}.`);
    }
    case "quiet": {
      // Drawn like sound: loud days swell, and silence is a flat line.
      const foot = 24 * px, x0 = L + 4 * px, w = W - 8 * px, first = dayOf(t0), n = dayOf(t1) - first + 1, lane = 62 * px, mid = -H / 2 + foot + lane + (H - foot - lane) / 2, X = clockAxis(x0, w, -H / 2 + foot, T), D = (k: number) => X(dayAt(first + k));
      const per = new Array(n).fill(0); for (const i of all) per[dayOf(d.ts[i]) - first]++;
      const sig = Math.max(0.45, n / 420), xa = D(0), xe = D(n), f = (t: number) => { const q = flowing(per, t * n - 0.5, sig); return q < 0.02 ? 0 : Math.sqrt(q); }, max = Math.max(...Array.from({ length: 900 }, (_, i) => f(i / 899))), amp = (H - foot - lane) / 2 - 8 * px, half = (t: number) => 0.6 * px + (f(t) / max) * amp;
      // The band is cut finely, since loud days are narrow.
      const run: number[] = [0], N = 1400; for (let i = 0; i < N; i++) run.push(run[i] + half((i + 0.5) / N)); const area = ((2 * run[N]) / N) * (xe - xa);
      b.fill(all, area, (u, v) => { const q = u * run[N]; let a = 0, e = N; while (e - a > 1) { const m = (a + e) >> 1; if (run[m] <= q) a = m; else e = m; } const t = (a + (q - run[a]) / (run[a + 1] - run[a])) / N; return [lerp(xa, xe, t), mid + (v * 2 - 1) * half(t), 0]; }, { fine: 3.8, cells: [700, 1], mesh: (t, v) => [lerp(xa, xe, t), mid + (v * 2 - 1) * half(t), 0] });
      for (const m of [1, -1]) b.edge(xa, xe, (t) => mid + m * half(t), 1, "ink", 1100);
      const gaps: { a: number; n: number }[] = [];
      for (let k = 0, from = -1; k < n; k++) if (per[k]) { if (from >= 0 && k - from - 1 >= 3) gaps.push({ a: from + 1, n: k - from - 1 }); from = k; }
      gaps.sort((p, q) => q.n - p.n);
      const y = -H / 2 + foot + 14 * px, h = 24 * px;
      gaps.slice(0, 14).forEach((g, k) => {
        const a = D(g.a), e = D(g.a + g.n), t = k ? 0.55 : 1;
        for (let q = a - h; q < e; q += 6 * px) { const p0 = Math.max(a, q), p1 = Math.min(e, q + h); if (p1 > p0) b.line(p0, y + (p0 - q), p1, y + (p1 - q), k ? 0.2 : 0.55); }
        b.frame(a, y, e - a, h, t);
        if (!k) { b.line(a, y + h, a, mid + amp * 0.5, 0.6); b.line(e, y + h, e, mid + amp * 0.5, 0.6); b.line(a, mid + amp * 0.5, e, mid + amp * 0.5, 0.6); b.label(String(g.n), (a + e) / 2, mid + amp * 0.5 + 24 * px, 0, { up: 1, kind: "big", rank: 1e9 }); b.label("days of silence", (a + e) / 2, mid + amp * 0.5 + 6 * px, 0, { up: 1, kind: "soft", rank: 1e9 }); }
        else b.label(`${g.n} days`, (a + e) / 2, y + h + 4 * px, 0, { up: 1, kind: "soft", rank: 500 - k });
      });
      return done(gaps.length ? `The longest quiet spell was ${some(gaps[0].n, "day")}, from ${date(dayAt(first + gaps[0].a))} to ${date(dayAt(first + gaps[0].a + gaps[0].n - 1))}. There were ${some(gaps.length, "spell")} of three days or more.` : "You never went quiet for three days or more.");
    }
    case "candles": {
      const foot = 24 * px, mr = 50 * px, x0 = L, w = W - mr, first = dayOf(t0), last = dayOf(t1), n = last - first + 1, volume = (H - foot) * 0.2, base = -H / 2 + foot, low = base + volume + 16 * px, X = clockAxis(x0, w, base, T);
      const per = Array.from({ length: n }, () => [] as number[]);
      for (const i of all) per[dayOf(d.ts[i]) - first].push(i);
      // The pace on any day, averaged softly over the days around it. A long record is averaged wider, so it stays one smooth line.
      const soften = Math.max(2.6, n / 80), M = 640;
      const pace = Array.from({ length: M + 1 }, (_, k) => { const at = (k / M) * (n - 1); let v = 0, of = 0; for (let i = Math.max(0, Math.floor(at - soften * 3.5)); i <= Math.min(n - 1, Math.ceil(at + soften * 3.5)); i++) { const g = Math.exp(-(((i - at) / soften) ** 2) / 2); v += per[i].length * g; of += g; } return v / of; });
      const max = Math.max(...pace, 1), h = T - low - 26 * px, Y = (v: number) => low + (v / max) * h, X0 = (k: number) => x0 + (k / M) * w, gap = step(max), say = (v: number) => (v < 10 ? v.toFixed(1) : num(Math.round(v)));
      for (let v = 0; v <= max; v += gap) { b.line(x0, Y(v), x0 + w, Y(v), v ? 0.14 : 0.45); b.label(num(v), x0 + w + 8 * px, Y(v), 1, { kind: "soft", rank: 60 }); }
      // Green while it rises, red while it falls.
      const run = [0]; for (let k = 0; k < M; k++) run.push(run[k] + (Y(pace[k]) + Y(pace[k + 1])) / 2 - low);
      const rises = (k: number) => (pace[k + 1] >= pace[k] ? -1 : -2), dot = (x: number, y: number, of: number, m: number) => { b.grain.push(x, y, m * b.thick); b.grainFace.push(0, 0, m); b.grainOf.push(of); };
      // Filled with dots, thicker towards the top, and closed by a dense row of them.
      for (const side of s.flat ? [1] : [1, -1]) for (let j = 0, m = Math.min(46000, Math.round(((run[M] / M) * w) / (1.9 * px) ** 2)), k = 0; j < m; j++) { const at = ((j + b.rnd()) / m) * run[M]; while (k < M - 1 && run[k + 1] < at) k++; const f = b.rnd(); dot(X0(k + f), lerp(low, Y(lerp(pace[k], pace[k + 1], f)), 1 - b.rnd() ** 1.45), rises(k), side); }
      b.hull((t, v) => [lerp(x0, x0 + w, t), lerp(low, Y(pace[Math.round(t * M)]), v), 0], M / 2, 1, b.thick, (u) => rises(Math.min(M - 1, Math.floor(u * M))), 2.4);
      for (let k = 0; k < M; k++) b.pen([X0(k), Y(pace[k]), 0], [X0(k + 1), Y(pace[k + 1]), 0], 1.4, pace[k + 1] >= pace[k] ? "up" : "down");
      const size = Math.max(1, Math.ceil((n * 6 * px) / w)), days = Array.from({ length: Math.ceil(n / size) }, (_, k) => per.slice(k * size, (k + 1) * size).flat()), most = Math.max(...days.map((q) => q.length)), bw = w / days.length;
      days.forEach((q, k) => { if (q.length) b.block(byB(q), x0 + (k + 0.14) * bw, base, bw * 0.72, (q.length / most) * volume, { tall: true, fine: 2.6 }); });
      b.line(x0, base, x0 + w, base, 0.8); b.label("entries", x0 + w + 8 * px, base + volume / 2, 1, { kind: "soft", rank: 70 }); b.label("a day", x0 + w + 8 * px, T, 1, { up: -1, kind: "soft", rank: 70 });
      const end = pace[M], ago = pace[Math.max(0, Math.round(M * (1 - 30 / Math.max(1, n - 1))))], peak = Math.max(...pace), top = pace.indexOf(peak);
      b.label(say(end), x0 + w + 6 * px, Y(end), 1, { kind: "box", rank: 1e9 });
      b.label(`peak ${say(peak)}`, Math.max(x0 + 34 * px, Math.min(x0 + w - 34 * px, X0(top))), Y(peak) + 6 * px, 0, { up: 1, kind: "box", rank: 1e9 });
      return done(`${end >= ago ? "Up" : "Down"} over the last month of the record: from ${say(ago)} to ${say(end)} entries a day. The peak was ${say(peak)}, around ${date(dayAt(first + Math.round((top / M) * (n - 1))))}. Green is where the pace rose, red where it fell.`);
    }
    case "ledger": {
      b.twin = false;
      const head = 30 * px, foot = 30 * px, pitch = Math.min(0.2, (H - head - foot) / B.length), ml = longest(B), nums = (tight ? 58 : 84) * px, x0 = L + ml, w = W - ml - nums * 4 - 10 * px, top = T - head, lo = weekStart(t0), days = (t1 - lo) / DAY + 1;
      const recent = (g: Group, a: number, e: number) => g.ids.filter((i) => d.ts[i] > t1 - e * DAY && d.ts[i] <= t1 - a * DAY).length, col = (k: number) => L + W - nums * (3 - k);
      (tight ? ["30 days", "Before", "Change", "Total"] : ["Last 30 days", "Before that", "Change", "Total"]).forEach((t, k) => b.label(t, col(k), T - 4 * px, -1, { up: -1, kind: "soft", rank: 1e9 })); if (!tight) b.label("Since the start", x0, T - 4 * px, 1, { up: -1, kind: "soft", rank: 1e9 });
      b.line(L, top, L + W, top, 1);
      let up = { g: B[0], n: -Infinity }; const sums = [0, 0, 0];
      const N = 48, bins = B.map((g) => { const r = new Array(N).fill(0); for (const i of g.ids) r[Math.min(N - 1, Math.floor(((d.ts[i] - lo) / DAY / days) * N))]++; return r; });
      B.forEach((g, k) => {
        const y = top - (k + 1) * pitch, now = recent(g, 0, 30), was = recent(g, 30, 60), f = (t: number) => Math.sqrt(flowing(bins[k], t * N - 0.5, 0.75)), max = Math.max(...Array.from({ length: 200 }, (_, i) => f(i / 199)), 0.1), by = now - was;
        if (by > up.n) up = { g, n: by }; sums[0] += now; sums[1] += was; sums[2] += g.ids.length;
        const Y = (t: number) => y + 3 * px + (f(t) / max) * pitch * 0.72;
        b.band(g.ids, x0, x0 + w, () => y + 2 * px, Y, { fine: 3.4 }); b.edge(x0, x0 + w, Y, 0.95, "ink", 200);
        b.label(g.label, x0 - 12 * px, y + pitch / 2, -1, { rank: 100 + g.ids.length, ids: g.ids });
        [num(now), num(was), "", num(g.ids.length)].forEach((v, j) => v && b.label(v, col(j), y + pitch / 2, -1, { kind: j === 1 ? "soft" : "", rank: 90 }));
        const cx = col(2) - nums * 0.2, most = nums * 0.3; void most;
        if (by) { const h = Math.min(pitch * 0.36, (Math.abs(by) / 60) * pitch * 0.36 + 3 * px), ink: Ink = by > 0 ? "up" : "down", m = y + pitch / 2, q = by > 0 ? 1 : -1, z = 4.5 * px, ax0 = col(2) - (String(Math.abs(by)).length + 1) * 8 * px - 18 * px; void h; void cx; b.path([[ax0 - z, m - q * z * 0.7], [ax0, m + q * z * 0.8], [ax0 + z, m - q * z * 0.7], [ax0 - z, m - q * z * 0.7]], 1, ink); }
        b.label(by ? `${by > 0 ? "+" : "−"}${num(Math.abs(by))}` : "0", col(2), y + pitch / 2, -1, { kind: by ? "" : "soft", rank: 90 });
        b.line(L, y, L + W, y, 0.22);
      });
      const y = top - B.length * pitch; b.line(L, y, L + W, y, 1); b.line(L, y - 3 * px, L + W, y - 3 * px, 1);
      b.label("Everything", x0 - 12 * px, y - 18 * px, -1, { rank: 1e8 }); [num(sums[0]), num(sums[1]), `${sums[0] >= sums[1] ? "+" : "−"}${num(Math.abs(sums[0] - sums[1]))}`, num(sums[2])].forEach((v, j) => b.label(v, col(j), y - 18 * px, -1, { rank: 1e8 }));
      return done(up.n > 0 ? `${up.g.label} grew the most, by ${num(up.n)} on the 30 days before.` : "Nothing grew on the 30 days before.");
    }
    case "forgotten": {
      b.twin = false;
      // Today is the middle. The longer a topic has waited, the further out it has drifted.
      const now = Math.max(t1, Math.min(Date.now(), t1 + 3650 * DAY)), list = B.map((g) => ({ g, ago: Math.max(0, (now - d.ts[g.ids[g.ids.length - 1]]) / DAY) })).sort((p, q) => p.ago - q.ago);
      const far = Math.max(list[list.length - 1].ago, 7), RY = H / 2 - 40 * px, RX = s.flat ? RY : Math.min(W / 2 - 60 * px, RY * 1.36), rad = (a: number) => 0.13 + 0.87 * Math.sqrt(a / far), P = (r: number, q: number): At => [RX * r * Math.sin(q), RY * r * Math.cos(q), 0], max = Math.sqrt(Math.max(...list.map((x) => x.g.ids.length)));
      for (const a of [0, 7, 30, 90, 180, 365, 730, 1460]) if (a <= far * 1.02) { const r = rad(a); b.trail((t) => P(r, t * TAU), 160, a ? 0.36 : 1); b.label(a ? (a < 365 ? `${a} days` : `${a / 365} year${a > 365 ? "s" : ""}`) : "today", 0, a ? RY * r + 3 * px : 0, 0, { up: a ? 1 : 0, kind: a ? "soft" : "", rank: 2000 - a, ...(a || s.flat ? {} : { out: 0 }) }); }
      // The names of the rings keep their place free.
      const size = (g: Group) => Math.max(9 * px, (0.15 * Math.sqrt(g.ids.length)) / max), out = (ago: number, z: number) => Math.max(rad(ago), 0.13 + (z + 8 * px) / RY);
      const put: { c: At; z: number }[] = s.flat ? [] : [7, 30, 90, 180, 365, 730, 1460].filter((a) => a <= far * 1.02).map((a) => ({ c: [0, RY * rad(a) + 10 * px, 0], z: 26 * px }));
      // In space they settle together: each moves to its freest spot, a few rounds long, with room for the name below it.
      const spot: number[] = [];
      if (!s.flat) for (let round = 0; round < 9; round++) list.forEach(({ g, ago }, k) => {
        const z = size(g), r = out(ago, z), low = 9 * px; let best = -Infinity, pick = 0;
        for (let t = 0; t < 180; t++) {
          const a = (t / 180) * TAU, p = P(r, a); let v = 0.6;
          for (const o of put) v = Math.min(v, Math.hypot((o.c[0] - p[0]) * 0.86, o.c[1] - p[1]) - o.z - z);
          for (let j = 0; j < list.length; j++) if (j !== k && spot[j] !== undefined) { const zj = size(list[j].g), c = P(out(list[j].ago, zj), spot[j]); v = Math.min(v, Math.hypot((c[0] - p[0]) * 0.86, c[1] - p[1]) - zj - z - low * 2); }
          v -= 0.05 * Math.max(0, Math.cos(a)) ** 8; if (v > best) { best = v; pick = a; }
        }
        spot[k] = pick;
      });
      list.forEach(({ g, ago }, k) => {
        const z = size(g), old = k === list.length - 1, r = out(ago, z); let q = spot[k] ?? 0.75, far = -Infinity;
        if (s.flat) for (let t = 0; t < 120; t++) { const a = 0.4 + (t / 120) * TAU, p = P(r, a), v = Math.min(...put.map((o) => Math.hypot((o.c[0] - p[0]) * 0.75, o.c[1] - p[1]) - o.z - z), 0.55) - 0.12 * Math.max(0, Math.cos(a)) ** 8; if (v > far) { far = v; q = a; } }
        const c = P(r, q); put.push({ c, z });
        const from = P(0.13, q), l = Math.hypot(c[0] - from[0], c[1] - from[1]) || 1, e = Math.max(0, (l - z * (old && s.flat ? 1.12 : 1)) / l);
        if (l > z) b.strand((t) => [lerp(from[0], c[0], t * e), lerp(from[1], c[1], t * e), 0], 1, old ? 1 : 0.45);
        // Its trail, fading behind it.
        for (const [j, w] of [0.75, 0.5].entries()) if (l > z * 3 && !s.flat) { const m: At = [lerp(from[0], c[0], 1 - (1 - w) * 0.55 * (j + 1) * 0.7), lerp(from[1], c[1], 1 - (1 - w) * 0.55 * (j + 1) * 0.7), 0]; b.trail((t) => [m[0] + z * w * Math.sin(t * TAU), m[1] + z * w * Math.cos(t * TAU), 0], 36, 0.22 - j * 0.07); }
        b.fill(g.ids, Math.PI * z * z, (u, v) => [c[0] + z * Math.sqrt(u) * Math.sin(v * TAU), c[1] + z * Math.sqrt(u) * Math.cos(v * TAU), 0], { fine: 3.2, cells: [1, 40] }); if (s.flat && !old) b.trail((t) => [c[0] + (z + 3 * px) * Math.sin(t * TAU), c[1] + (z + 3 * px) * Math.cos(t * TAU), 0], 60, 0.6, g.color ?? "ink"); if (old) b.strand((t) => [c[0] + z * 1.12 * Math.sin(t * TAU), c[1] + z * 1.12 * Math.cos(t * TAU), 0], 48, 1);
        b.label(old ? `${g.label}, ${some(Math.round(ago), "day")}` : name(g), c[0], c[1] - z - 4 * px, 0, { up: -1, kind: old ? "box" : "", rank: 3000 + g.ids.length + (old ? 1e6 : 0), ids: g.ids });
      });
      const old = list[list.length - 1];
      return done(old.ago < 1 ? "Nothing is forgotten. Every topic came up today." : `${old.g.label} has drifted the furthest: it last came up ${some(Math.round(old.ago), "day")} ago.`);
    }
  }
}

/** Which dots belong together: neighbours in a conversation, and each conversation with the last one on the same project. */
export function strings(d: BrainData): [number, number][] {
  const out: [number, number][] = [], talk = new Map<number, number>(), project = new Map<number, number>();
  const order = d.ids.map((_, i) => i).sort((a, b) => d.ts[a] - d.ts[b]);
  for (const i of order) {
    const t = d.thread[i], before = t ? talk.get(t) : undefined;
    if (before !== undefined) out.push([before, i]);
    else { const p = project.get(d.folder[i]); if (p !== undefined) out.push([p, i]); }
    if (t) talk.set(t, i);
    if (before === undefined) project.set(d.folder[i], i);
  }
  return out;
}
