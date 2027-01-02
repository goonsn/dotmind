import { noise } from "./shape.ts";
import { type Axis, axisFor, keysFor, weekStart } from "../../../shared/table.ts";
import { type KindName, type Order, type Sight, kindOf } from "../../../shared/sight.ts";
import type { BrainData, Dim, Folder } from "../../../shared/types.ts";
import { random } from "./shape.ts";
import { grow } from "./tree.ts";
import { BOTH, flat, noWeek, real, spread } from "./flat.ts";
import { DAY, date, dayAt, dayOf, facts, gaps, lasted, lately, parts, runs, share, some, today } from "./facts.ts";
import { place, tr } from "../../../shared/lang.ts";

/** Which way the text runs from its point: -1 leftwards, 0 centred, 1 rightwards. `up` moves it above (1) or below (-1). */
export interface Label { text: string; x: number; y: number; z: number; /** How far it stands out from the middle of a slab, on whichever side is looked at. */ out: number; /** Turned, in degrees. */ turn: number; a: -1 | 0 | 1; up: -1 | 0 | 1; kind: "" | "box" | "soft" | "big"; rank: number; ids?: number[]; /** Its colour, when that is not the one of all text. */ ink?: Ink; /** Labels of one row: when its name has to make way, its numbers go too. */ row?: string; /** The whole name, where there was only room for some of it. */ full?: string; /** Seen from the front it stays, whatever leans over it. */ clear?: boolean }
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
  /** How far it stands to the left when you face it, which leaves room for names. As it turns it moves to the middle. */
  lean?: number;
  w: number; h: number;
  ask: string; answer: string;
}
export interface Room { w: number; h: number; /** Size of one pixel. */ px: number; /** What the grain of a chart is measured in, when that is finer than a pixel. */ grit?: number; /** Nobody will read the names, so they need no room. */ bare?: boolean }

const TIME = new Set<Dim>(["year", "month", "week", "day"]);
const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const num = (n: number) => n.toLocaleString(place("en"));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
/** The highest of very many: Math.max can't be handed a hundred thousand at once. */
const highest = (a: number[], least: number) => a.reduce((x, y) => (y > x ? y : x), least);
/** About how many pixels a label takes, letter by letter. */
export const textWidth = (t: string, kind: Label["kind"] = "") => { let n = 0; for (const c of t) n += /[iljI.,:;'|!]/.test(c) ? 0.29 : /[ftr ()\-]/.test(c) ? 0.38 : /[mwMW%@\u2026]/.test(c) ? 0.9 : /[A-Z]/.test(c) ? 0.69 : c > "\u2e80" ? 1.02 : 0.59; return n * (kind === "big" ? 34 : kind ? 12 : 13) + (kind === "box" ? 12 : 0); };
/** As much of a label as there is room for. */
export const fitted = (t: string, most: number, kind: Label["kind"] = "") => { if (textWidth(t, kind) <= most) return t; let n = t.length - 1; while (n > 1 && textWidth(`${t.slice(0, n).trim()}\u2026`, kind) > most) n--; return `${t.slice(0, n).trim()}\u2026`; };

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
  /** An entry with several tags lies in every one of them: its dot in the first, and a speck in its colour in the others. */
  put(i: number, x: number, y: number, z = 0) { if (this.on[i]) { this.grain.push(x, y, z); this.grainFace.push(0, 0, 0); this.grainOf.push(i); return; } this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.on[i] = 1; }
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
  scale = 1;
  fit([yaw, pitch]: [number, number], about = false) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), far = 5.1;
    const reach = (k: number, dy: number) => {
      let x0 = 0, x1 = 0, y0 = 9, y1 = -9;
      const see = (x: number, y: number, z: number) => { x *= k; y = (y - dy) * k; z *= k; const u = x * cy + z * sy, w = -x * sy + z * cy, side = about ? Math.hypot(x, z) : Math.abs(x) * 0.98, v = y * cp - w * sp, q = far / (far - y * sp - w * cp); x0 = Math.min(x0, u * q, -side); x1 = Math.max(x1, u * q, side); y0 = Math.min(y0, v * q); y1 = Math.max(y1, v * q); };
      for (let i = 0; i < this.on.length; i++) if (this.on[i]) see(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
      for (const a of [this.lines, this.solid, this.flat ? this.grain : []]) for (let i = 0; i < a.length; i += 3) see(a[i], a[i + 1], a[i + 2]);
      for (const l of this.labels) if (l.kind === "box" || l.a) see(l.x, l.y, l.z + l.out);
      for (const l of this.labels) if (l.turn) { const q = (l.turn * Math.PI) / 180, long = (textWidth(l.text, l.kind) + 6) * this.px; see(l.x + (Math.cos(q) * long) / k, l.y - (Math.sin(q) * long) / k, l.z + l.out); } else if (l.a) { const u = (l.x * cy + (l.z + l.out) * sy) * k + l.a * (textWidth(l.text, l.kind) + 6) * this.px * (this.flat ? 1.03 : 1.09); x0 = Math.min(x0, u); x1 = Math.max(x1, u); }
      return { w: this.flat ? x1 - x0 : 2 * Math.max(-x0, x1), h: y1 - y0, mid: (y0 + y1) / 2, side: (x0 + x1) / 2 };
    };
    let k = 1, dy = 0;
    for (let pass = 0; pass < 3; pass++) { const q = reach(k, dy); dy += q.mid / cp / k; k *= Math.min((this.w * 0.97) / q.w, (this.h * 0.94 - 30 * this.px) / q.h) * (this.flat ? 1.03 : 1.09); }
    // On paper the middle is the middle of all there is, names and all.
    if (this.flat) { const { side } = reach(k, dy); for (const a of [this.pos, this.lines, this.grain]) for (let i = 0; i < a.length; i += 3) a[i] -= side / k; for (const l of this.labels) l.x -= side / k; }
    this.scale = k;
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
    if (this.flat && !o.bare && Math.min(w, h) > 5 * this.px) { this.frame(x, y, w, h, 0.7, this.wear(ids)); const m = 2.5 * this.px; x += m; y += m; w -= 2 * m; h -= 2 * m; }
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
  full = 0.8;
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
    if (this.flat) return Math.max(this.px * 3.3, Math.min(this.px * 8, gap * this.full));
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

/** Here every group is counted for itself, so an entry is in each of its tags. Everywhere else all entries are shared out, and the first tag has it. */
const EACH = new Set<KindName>(["bars", "ranks", "grid", "clusters", "horizon", "lanes", "sparkline", "ledger", "lifelines", "forgotten", "returns"]);

function split(d: BrainData, folders: Folder[], ids: number[], dim: Dim, order: Order, keep: number, holes: boolean, merge: string[] = [], stars: string[] = [], each = false): Group[] {
  const by = new Map<string, number[]>();
  for (const i of ids) { const own = keysFor(d, i, dim); for (const k of !own.length ? ["none"] : each ? own : own.slice(0, 1)) { const l = by.get(k); if (l) l.push(i); else by.set(k, [i]); } }
  const seen = new Map([...by].filter(([k]) => k !== "none").map(([k, l]) => [k, l.length]));
  const axis: Axis[] = seen.size ? axisFor(d, dim, seen, folders) : [];
  if (by.has("none")) axis.push({ key: "none", label: tr("No tag") });
  const long = (key: string, label: string) => {
    if (holes || !["month", "week", "day"].includes(dim)) return label;
    if (dim === "month") return new Date(+key.slice(0, 4), +key.slice(5) - 1).toLocaleString(place("en"), { month: "short", year: "numeric" });
    return dim === "week" ? tr("Week of {0}", date(+key)) : date(+key);
  };
  let list: Group[] = axis.map((a) => ({ key: a.key, label: long(a.key, a.label), color: a.color, ids: by.get(a.key) ?? [] }));
  const timed = TIME.has(dim);
  if (!timed || !holes) list = list.filter((g) => g.ids.length);
  const folded = list.filter((g) => merge.includes(`${dim}:${g.key}`));
  if (folded.length > 1) {
    const one = { key: "merged", label: folded.length < 3 ? folded.map((g) => g.label).join(` ${tr("and")} `) : tr("{0} merged", folded.length), color: folded[0].color, ids: [...new Set(folded.flatMap((g) => g.ids))] };
    list = list.flatMap((g) => (g === folded[0] ? [one] : folded.includes(g) ? [] : [g]));
  }
  if (keep && !timed && dim !== "weekday" && dim !== "hour" && list.length > keep + 1) {
    // What the graph talks about is never folded away.
    const big = new Set([...list].sort((a, b) => +stars.includes(b.key) - +stars.includes(a.key) || b.ids.length - a.ids.length).slice(0, keep));
    const rest = list.filter((g) => !big.has(g));
    list = list.filter((g) => big.has(g));
    list.push({ key: "rest", label: tr("{0} smaller", rest.length), color: -1, ids: [...new Set(rest.flatMap((g) => g.ids))] });
  }
  const first = (g: Group) => g.ids.reduce((t, i) => Math.min(t, d.ts[i]), Infinity);
  if (order === "count") list.sort((a, b) => b.ids.length - a.ids.length);
  if (order === "name") list.sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  if (order === "date" && !timed && dim !== "weekday" && dim !== "hour") { const t = new Map(list.map((g) => [g, first(g)])); list.sort((a, b) => t.get(a)! - t.get(b)!); }
  list.sort((a, b) => +(a.key === "rest") - +(b.key === "rest"));
  for (const g of list) g.ids.sort((a, b) => d.ts[a] - d.ts[b]);
  return list;
}

/** What the two axes mean for this kind, once "auto" is worked out. */
export function axesOf(d: BrainData, ids: number[], s: Sight): { first: Dim | null; then: Dim | null; firstOrder: Order; thenOrder: Order } {
  const k = kindOf(s.kind);
  // Big groups go with big stretches of time.
  const wide: Partial<Record<Dim, Dim>> = s.mode === "groups" ? { day: "week", week: "month" } : {}, near = timeDim(d, ids);
  // A row of balls is only calm with a dozen or so of them.
  const time = near === "week" && (s.kind === "clusters" || s.kind === "grid") && new Set(ids.map((i) => weekStart(d.ts[i]))).size > (s.kind === "grid" ? 26 : 14) ? "month" : near;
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
export const valuesOf = (d: BrainData, folders: Folder[], ids: number[], dim: Dim) => split(d, folders, ids, dim, dim === "folder" ? "count" : "date", 0, false, [], [], true).map((g) => ({ key: g.key, label: g.label, n: g.ids.length }));

export function arrange(d: BrainData, folders: Folder[], s: Sight, pass: ((i: number) => boolean) | null, room: Room, at = Date.now()): Arrangement {
  const all: number[] = [];
  for (let i = 0; i < d.ids.length; i++) if ((!pass || pass(i)) && (s.unsorted || d.folder[i])) all.push(i);
  all.sort((a, b) => d.ts[a] - d.ts[b]);
  const b = new Board(d.ids.length, room, s.scatter, !s.flat, !!kindOf(s.kind).form); b.flat = s.flat;
  const kind = kindOf(s.kind);
  if (!kind.form && !s.flat) b.thick = 0.075;
  const done = (face: [number, number] = [-0.34, 0.2], about = false): Arrangement => { if (s.flat) { b.press(s.kind === "galaxy"); face = [0, 0]; about = false; const own = new Map((all.length ? [...A, ...B] : []).map((g) => [g.ids, g.color] as const)); for (const l of b.labels) if (l.ids && l.kind !== "soft") l.ink ??= own.get(l.ids); }
    if (all.length) { const whole = new Map([...A, ...B, ...F.topics].map((g) => [g.ids, g.label] as const)); for (const l of b.labels) if (l.ids && l.text.includes("\u2026")) l.full = whole.get(l.ids); }
    b.plaster(); b.fit(face, about); return ({ fan: b.heaps.length ? b.fan(b.spread) : undefined, ways: b.ways, balls: b.balls, solid: b.solid, grain: b.grain, grainFace: b.grainFace, grainOf: b.grainOf, face, pos: b.pos, on: b.on, dot: b.dot(), labels: b.labels, lines: b.lines, strength: b.strength, inks: b.inks, round: !!kind.form && !s.flat, deep: b.deep, w: room.w, h: room.h, ask: kind.ask, answer: all.length ? F.answer : tr("Nothing matches what you have picked.") }); };
  if (!all.length) return done();

  const ax = axesOf(d, all, s);
  const LINED: KindName[] = ["grid", "stream", "waves", "columns", "ranks", "horizon", "lanes", "sparkline", "clusters"];
  const holes = LINED.includes(s.kind);
  const cutA = (keep: number, stars: string[] = []) => (ax.first ? split(d, folders, all, ax.first, ax.firstOrder, keep, s.kind === "grid" ? false : holes, s.merge, stars, EACH.has(s.kind)) : []);
  const cutB = (keep: number, stars: string[] = []) => (ax.then ? split(d, folders, all, ax.then, ax.thenOrder, keep, holes, s.merge, stars, EACH.has(s.kind)) : []);
  const { w: W, h: H, px } = room;
  /** A phone: the names have to leave room for the picture. */
  const tight = W < 480 * px, now = today(d, all, at);
  // What is said is counted over everything. Only then are the small ones folded together for the picture.
  const every = cutA(0), each = cutB(0), per = s.kind === "grid" ? Math.ceil(each.length / (tight ? 12 : 26)) : s.kind === "clusters" ? Math.ceil(every.length / (tight ? 8 : 16)) : 1;
  const mixed = (l: Group[]) => l.length > 1 && (s.first || Math.max(...l.map((g) => g.ids.length)) < all.length * 0.9), who = s.kind !== "flow" ? [] : mixed(every) ? every : split(d, folders, all, "speaker", "count", 0, false);
  const F = facts({ d, kind: s.kind, all, A: every, B: each, first: ax.first, then: ax.then, ranked: ax.thenOrder === "count", now: at, flat: s.flat, per, sources: who });
  const A = cutA(kind.all ? 40 : s.keep, F.stars), B = cutB(s.kind === "ranks" ? 0 : s.keep, F.stars), sources = who === every ? A : who;
  const inA = new Int32Array(d.ids.length).fill(-1), inB = new Int32Array(d.ids.length).fill(-1);
  A.forEach((g, k) => { for (const i of g.ids) inA[i] = k; });
  B.forEach((g, k) => { for (const i of g.ids) inB[i] = k; });
  const total = all.length;
  const L = -W / 2, T = H / 2;
  /** How long a name may get, so that the picture keeps its room. */
  const most = s.kind === "chord" || s.kind === "wheel" ? Math.max(tight && s.kind === "chord" ? 116 : 124, (0.16 * W) / px) : ((tight ? 0.34 : 0.24) * W) / px;
  const name = (g: Group, room = most) => { const n = s.counts ? `, ${num(g.ids.length)}` : ""; return fitted(g.label, Math.max(24, room - textWidth(n))) + n; };
  const longest = (list: Group[]) => room.bare ? 0 : (Math.max(...list.map((g) => textWidth(name(g)))) + 14) * px;
  const topOf = (list: Group[]) => list.reduce((m, g) => (g.ids.length > m.ids.length ? g : m), list[0]);
  /** cells[a][b] */
  const cross = () => { const c = A.map(() => B.map(() => [] as number[])); if (!(EACH.has(s.kind) && (ax.first === "tag" || ax.then === "tag"))) { for (const i of all) if (inA[i] >= 0 && inB[i] >= 0) c[inA[i]][inB[i]].push(i); return c; }
    const own = new Map<number, number[]>(); B.forEach((g, k) => { for (const i of g.ids) { const o = own.get(i); if (o) o.push(k); else own.set(i, [k]); } });
    A.forEach((g, j) => { for (const i of g.ids) for (const k of own.get(i) ?? []) c[j][k].push(i); }); return c; };
  /** The groups, biggest first, and apart from them what belongs to no project. */
  const sorted = () => { const none = (g: Group) => ax.first === "folder" && g.ids.every((i) => !d.folder[i]), list = A.filter((g) => !none(g)).sort((x, y) => y.ids.length - x.ids.length); return list.length ? { list, loose: A.filter(none).flatMap((g) => g.ids) } : { list: A, loose: [] as number[] }; };
  const byB = (ids: number[]) => [...ids].sort((x, y) => inB[x] - inB[y] || d.ts[x] - d.ts[y]);
  /** Keeps a centred label inside the frame. */
  const hold = (text: string, x: number, kind: Label["kind"] = "box") => { const r = (textWidth(text, kind) / 2 + 4) * px; return Math.max(L + r, Math.min(L + W - r, x)); };
  /** Labels along the bottom, thinned until they fit. */
  const feet = (list: Group[], X: (k: number) => number, y: number, gap: number, kind: Label["kind"] = "soft") => {
    const every = Math.max(1, Math.ceil(((Math.max(...list.map((g) => textWidth(g.label, "soft"))) + 12) * px) / gap));
    list.forEach((g, k) => { if (k % every === 0) b.label(g.label, X(k), y, 0, { up: -1, kind, rank: 50, ids: g.ids }); });
  };
  const t0 = d.ts[all[0]], t1 = d.ts[all[total - 1]];
  /** A true time axis along the bottom. */
  const clockAxis = (x: number, w: number, y0: number, y1: number) => {
    const lo = weekStart(t0), hi = Math.max(t1, lo + 7 * DAY), X = (t: number) => x + ((t - lo) / (hi - lo)) * w;
    const days = (hi - lo) / DAY, month = (w * 30.4) / days, big = [1, 2, 3, 4, 6, 12, 24, 60].find((k) => k * month > 46 * px) ?? 120;
    let first = true;
    if (days < 45) for (let t = lo; t <= hi; t += 7 * DAY) { b.line(X(t), y0, X(t), y1, 0.12); b.label(date(t, false), X(t), y0, 0, { up: -1, kind: "soft", rank: 50 }); }
    else for (let m = new Date(new Date(lo).getFullYear(), new Date(lo).getMonth() + 1); m.getTime() < hi; m = new Date(m.getFullYear(), m.getMonth() + 1)) {
      if ((m.getFullYear() * 12 + m.getMonth()) % big) continue;
      // The same step all the way. January is written as its year.
      const at = X(m.getTime()), year = String(m.getFullYear()), text = m.getMonth() ? m.toLocaleString(place("en"), { month: "short" }) + (first && m.getMonth() < 11 ? ` ${year}` : "") : year; first = false;
      b.line(at, y0, at, y1, 0.1); b.label(text, at, y0, 0, { up: -1, kind: "soft", rank: 50 });
    }
    return X;
  };

  if (s.flat) {
    b.wear = (ids) => { const c = d.folder[ids[0]]; return s.tint === "folder" && ids.every((i) => d.folder[i] === c) ? (B.find((g) => g.ids.includes(ids[0]))?.color ?? A.find((g) => g.ids.includes(ids[0]))?.color ?? "ink") : "ink"; };
  }
  if (s.kind === "ribbon") b.thick = s.flat ? 0 : 0.045;
  if ((s.flat || BOTH.has(s.kind)) && flat({ b, d, s, all, A, B, then: ax.then, inB, W, H, px, L, T, tight, now, per, F, sources, cross, name, longest, byB, feet, flowing, clock: clockAxis })) return done(s.kind === "ribbon" ? [-0.3, 0.22] : undefined);
  switch (s.kind) {
    case "grid": {
      // Short stretches are put together, so the towers stay stout.
      const raw = cross(), c = raw.map((r) => Array.from({ length: Math.ceil(B.length / per) }, (_, k) => r.slice(k * per, (k + 1) * per).flat())), cols = c[0].length;
      // Where there is little width it keeps the shape of the room, so the rows have space for their names. Drawn large and made to fit, its grain lies close.
      const slim = W < 1.8, big = slim ? 2.4 : 1, names = longest(A), cw = (slim ? big * Math.max(0.3, (W - names - 24 * px) * 0.86) : Math.min(2, W)) / Math.max(8, cols), cd = slim ? Math.min(Math.max(cw * 1.1, big * 38 * px), (big * 0.8 * H) / A.length) : Math.min(0.24, 2.9 / A.length), top = slim ? big * Math.min(0.5, H * 0.28) : 1, x0 = (-cw * cols) / 2 - (slim ? (big * names) / 2 : 0), x1 = x0 + cw * cols, z0 = (-cd * A.length) / 2, y0 = -0.42, max = highest(c.flat().map((x) => x.length), 1);
      for (let k = 0; k <= cols; k++) b.seg([x0 + k * cw, y0, z0], [x0 + k * cw, y0, -z0], 0.13);
      for (let r = 0; r <= A.length; r++) b.seg([x0, y0, z0 + r * cd], [x1, y0, z0 + r * cd], 0.13);
      // The biggest project stands at the back, so nothing small hides behind it.
      A.forEach((g, r) => {
        const z = z0 + r * cd;
        b.label(name(g), x1 + 10 * px, y0, 1, { z: z + cd / 2, rank: 100 + g.ids.length, ids: g.ids, row: g.key });
        c[r].forEach((ids, k) => {
          if (!ids.length) return;
          b.crate(ids, [x0 + (k + 0.09) * cw, y0, z + cd * 0.09], [cw * 0.82, 0.04 * top + top * Math.pow(ids.length / max, 0.62), cd * 0.82], 0.1, true);
        });
      });
      c[0].forEach((_, k) => { const g = B[k * per]; b.label(g.label, x0 + (k + 0.5) * cw, y0 - 5 * px, 0, { z: -z0 + 0.05, up: -1, kind: "soft", rank: 50 }); });
      const r = A.findIndex((g) => g.key === F.peak?.topic), k = Math.floor(B.findIndex((g) => g.key === F.peak?.at) / per);
      if (r >= 0 && k >= 0) b.label(`${fitted(A[r].label, 160, "box")}, ${num(F.peak!.n)}`, x0 + (k + 0.5) * cw, y0 + 1.04 * top + 8 * px, 0, { z: z0 + (r + 0.5) * cd, up: 1, kind: "box", rank: 1e9 });
      const a = done(slim ? [-0.16, 0.86] : [-0.42, 0.7]); return slim && !s.flat ? { ...a, lean: (big * names * b.scale) / 2 } : a;
    }
    case "wheel": {
      // A flat, thick disc: every slice is a stretch of time, layered by project. The busier it was, the deeper it reaches in.
      const c = cross(), n = A.length, R = 1, order = B.map((_, k) => k).reverse(), max = topOf(A).ids.length, gap = Math.min(0.035, 0.5 / n), part = TAU / n, hole = 0.4 ** 2, T = 0.075, P = (q: number, a: number, z = T): At => [q * Math.sin(a), q * Math.cos(a), z], hub: { m: number; r: number; w: number; g: Group; ids: number[] }[][] = B.map(() => []);
      let a = 0.12;
      A.forEach((g, i) => {
        // Every slice is as wide as the next, and its area is how much is in it, piece by piece.
        const span = part, a0 = a + gap / 2, a1 = a + span - gap / 2, m = (a0 + a1) / 2, r0 = Math.sqrt(R * R - (Math.max(g.ids.length, 1e-3) / max) * (R * R - hole)), own = order.filter((k) => c[i][k].length); a += span; let p = r0 * r0; if (!own.length) return;
        for (const k of own) { const e = p + (c[i][k].length / max) * (R * R - hole), air = Math.min(0.006, (Math.sqrt(e) - Math.sqrt(p)) * 0.2), lo = Math.sqrt(p) + air, hi = Math.sqrt(e) - air; const flat = ((a1 - a0) / 2) * (e - p), on = (z: number) => (u: number, v: number) => P(Math.sqrt(lerp(lo * lo, hi * hi, v)), lerp(a0, a1, u), z);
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
        const far = P(R + 0.13, m, 0), x = Math.sin(m); b.label(noWeek(name(g)).replace(/ (?:de )?\d{4}$/, ""), far[0], far[1], Math.abs(x) < 0.15 ? 0 : x > 0 ? 1 : -1, { z: far[2], up: Math.abs(x) < 0.15 ? (Math.cos(m) > 0 ? 1 : -1) : 0, kind: "soft", rank: g.ids.length, ids: g.ids });
      });
      // Fans of thread cross the hollow and tie each project's stretches together.
      B.forEach((g, k) => { for (let j = 1; j < hub[k].length; j++) { const from = b.strength.length; for (let w = 0; w < 7; w++) { const o = hub[k][j - 1], q = hub[k][j], s0 = P(o.r, o.m + (w / 6 - 0.5) * o.w, 0), s1 = P(q.r, q.m + (w / 6 - 0.5) * q.w, 0), mid: At = [(s0[0] + s1[0]) * 0.13, (s0[1] + s1[1]) * 0.13, 0]; b.trail((t) => { const u = 1 - t; return [0, 1, 2].map((z) => u * u * s0[z] + 2 * u * t * mid[z] + t * t * s1[z]) as At; }, 26, 0.4, g.color ?? k); } b.ways.push({ from, to: b.strength.length, label: g.label, ink: g.color ?? k, ends: [hub[k][j - 1], hub[k][j]].map((h) => ({ label: h.g.label, ids: h.ids })) }); } });
      for (const g of B.filter((g) => real(g, ax.then)).sort((p, q) => q.ids.length - p.ids.length).slice(0, 7)) { const k = B.indexOf(g), i = A.reduce((m, _, j) => (c[j][k].length > c[m][k].length ? j : m), 0), h = hub[k].find((_, j) => A.map((_, t) => t).filter((t) => c[t][k].length)[j] === i)!, p = P(h.r + 0.07, h.m); b.label(name(g), p[0], p[1], 0, { z: p[2] + 0.03, kind: "box", rank: 1000 + g.ids.length, ids: g.ids }); }
      return done([-0.34, 0.44]);
    }
    case "spheres": {
      // Every project is a planet going round a pale sun, which is made of what belongs to none of them.
      const loose = A.filter((g) => g.ids.every((i) => !d.folder[i])).flatMap((g) => g.ids), list = A.filter((g) => g.ids.some((i) => d.folder[i])).sort((x, y) => y.ids.length - x.ids.length), max = Math.max(list[0]?.ids.length ?? 1, loose.length), rnd = random(11);
      const face: [number, number] = [-0.12, W < 0.8 * H ? 1 : 0.68], [cy, sy, cp, sp] = [Math.cos(face[0]), Math.sin(face[0]), Math.cos(face[1]), Math.sin(face[1])], size = (n: number) => Math.max(0.04, 0.27 * Math.pow(n / max, 0.42)), wide = Math.max(0.8, Math.min(1.35, W / H));
      // As they are first seen: across, up, and towards you.
      const seen = ([x, y, z]: At): At => { const w = -x * sy + z * cy; return [x * cy + z * sy, y * cp - w * sp, y * sp + w * cp]; };
      // A name hangs under its planet as you see it, and just in front of it. In a small room it takes more of the sky.
      const more = Math.max(1, (2.6 * wide) / W), high = 18 * px * more, half = new Map(list.map((g) => [g, (textWidth(name(g)) / 2) * px * more])), hang = (r: number): At => { const y = -r - 7 * px, z = s.flat ? 0 : r; return s.flat ? [0, y, 0] : [-(z * cp - y * sp) * sy, y * cp + z * sp, (z * cp - y * sp) * cy]; };
      const over = (o: At, r: number, v: At, vr: number, wide: number) => Math.hypot(Math.max(0, Math.abs(o[0] - v[0]) - wide), Math.max(0, Math.abs(o[1] - v[1] + vr + 7 * px + high / 2) - high / 2)) - r;
      const put: { g: Group; r: number; p: At; v: At; own: number; q: number }[] = [], sun = loose.length ? size(loose.length) * 0.8 : 0;
      list.forEach((g, i) => {
        const r = size(g.ids.length), own = half.get(g)!; let best: At = [0, 0, 0], way = 0, score = -Infinity;
        if (i || sun) for (let t = 0; t < 700; t++) {
          const a = rnd() * TAU, q = (sun || put[0]?.r || 0) + r + 0.12 + rnd() * (0.5 + 0.75 * Math.min(1, list.length / 8)), p: At = [q * wide * Math.cos(a), 0.05 * (rnd() - 0.5), q * wide * Math.sin(a)], o = seen(p);
          // The names hang underneath, so there is more room to keep above and below.
          const near = Math.min(Math.hypot(o[0], o[1]) - sun - r - 0.03, ...put.map((u) => { const v = u.v; return Math.min(Math.hypot(v[0] - o[0], (v[1] - o[1]) * 0.8) - u.r - r - 0.02, over(o, r, v, u.r, u.own), i < 14 ? over(v, u.r, o, r, own) : 1); }), sun ? over([0, 0, 0], sun, o, r, own) : 1), clear = Math.min(1, ...put.map((u) => Math.abs(u.q - q) / 0.07));
          const v = Math.min(near, 0.13) * 6 - 0.3 * q + 0.1 * clear; if (v > score) { score = v; best = p; way = q; }
        }
        put.push({ g, r, p: best, v: seen(best), own, q: way });
      });
      // Drawn flat it is the same sky, as it is first seen.
      const lie = (p: At): At => { if (!s.flat) return p; const o = seen(p); return [o[0], o[1], 0]; };
      for (const [i, { g, r, p: far, q }] of put.entries()) {
        const p = lie(far), at = hang(r);
        b.world(g.ids, p, r, [3, 0, 2, 1, 4, 5, 7, 6][i % 8]); b.label(name(g), p[0] + at[0], p[1] + at[1], 0, { z: p[2] + at[2], up: -1, rank: g.ids.length, ids: g.ids });
        if (q) b.trail((t) => lie([q * wide * Math.cos(t * TAU), 0, q * wide * Math.sin(t * TAU)]), 150, 0.13);
      }
      if (loose.length) { const at = hang(sun); b.star(loose, [0, 0, 0], sun); b.label(tr("Unsorted"), at[0], at[1], 0, { z: at[2], up: -1, kind: "soft", rank: loose.length, ids: loose }); }
      return done(face);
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
        for (const len of [150, 100, 68]) {
          const text = fitted(g.label, len) + tail, half = (textWidth(text) / 2 + 3) * px;
          if (!at.some((q, j) => j !== i && Math.hypot(Math.max(0, Math.abs(q[0] - at[i][0]) - half), Math.max(0, Math.abs(q[1] - y) - 6 * px)) < r[j])) return text;
        }
        return "";
      };
      A.forEach((g, i) => { const z = (rnd() - 0.5) * 0.42, text = named(g, i); b.opened(g.ids, [at[i][0], at[i][1], z], r[i], i); if (text) b.label(text, at[i][0], at[i][1] - r[i] - 5 * px, 0, { z, up: -1, kind: r[i] > 0.09 ? "" : "soft", rank: g.ids.length, ids: g.ids }); });
      return done([-0.1, 0.03]);
    }
    case "galaxy": {
      // It began in the middle and grew outwards. Every project is a lane of stars in one of the arms.
      const { list, loose } = sorted(), rnd = random(17), bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 0.87, arms = Math.max(2, Math.min(4, list.length)), age = new Float32Array(d.ids.length);
      all.forEach((i, k) => { age[i] = (k + 0.5) / total; });
      const reach = (q: number) => lerp(0.2, 1, Math.pow(q, 0.66)), wide = (r: number) => (0.035 + 0.085 * r) * (s.flat ? 0.72 : 1), WIND = 3.05;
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
      // On paper a thin line runs along the middle of every arm, in its colour.
      if (s.flat) for (const l of lanes) { const g = l.g.ids, r0 = reach(age[g[0]]), r1 = Math.max(r0 + 0.02, reach(age[g[g.length - 1]])); for (let k = 0; k < (list.length < 2 ? arms : 1); k++) b.trail((t) => spot(list.length < 2 ? k : l.arm, lerp(r0, r1, t), (l.lo + l.hi) / 2, 0), 110, 0.6, l.g.color ?? "ink"); }
      // What belongs to no project is scattered between the arms, as far out as it is new.
      for (const i of loose) { const r = reach(age[i]) * (1 + 0.05 * bell()), a = rnd() * TAU; b.put(i, r * Math.cos(a), flat(r) * 1.6, r * Math.sin(a)); }
      const lean = 0.5, cl = Math.cos(lean), sl = Math.sin(lean);
      for (let j = 0; j < many * 0.15; j++) { const bar = rnd() < 0.3, q = 0.012 + 0.2 * rnd() ** 2.1, a = rnd() * TAU, y = 1 - 2 * rnd(), h = Math.sqrt(1 - y * y), x = bar ? bell() * 0.13 : q * h * Math.cos(a), z = bar ? bell() * 0.028 : q * h * Math.sin(a); speck([x * cl - z * sl, bar ? bell() * 0.018 : q * y * 0.62, x * sl + z * cl], -3); }
      for (let j = 0; j < many * 0.12; j++) { const r = Math.min(1.25, 0.12 - 0.34 * Math.log(1 - rnd() * 0.97)), a = rnd() * TAU; if (noise(a * 2 - WIND * 2 * Math.log(r), r * 5, 6) > rnd() * 0.9 - 0.4) speck([r * Math.cos(a), flat(r) * 1.5, r * Math.sin(a)], -3); }
      b.room(1.7, total);
      for (const l of lanes) { const i = l.g.ids[Math.floor(l.g.ids.length * 0.6)], r = reach(age[i]), p = spot(l.arm, r, (l.lo + l.hi) / 2, 0.035); b.label(name(l.g), p[0], p[1], 0, { z: p[2], up: 1, rank: l.g.ids.length, ids: l.g.ids }); }
      b.label(date(t0), 0, 0.17, 0, { up: 1, kind: "soft", rank: 1e8 });
      return done([0.5, 0.86]);
    }
    case "tree": {
      // Every project is a limb. Its notes are the leaves, the oldest close to the trunk and the newest at the tips.
      const { list, loose } = sorted(), t = grow(list.map((g) => g.ids.length)), rnd = random(29), bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 0.87;
      // On paper the wood is only hinted at, so that the leaves carry the colour.
      const speck = (p: At, face: At, of: number) => { if (s.flat && of === -3) { if (rnd() < 0.4) return; of = -4; } b.grain.push(...p); b.grainFace.push(...face); b.grainOf.push(of); };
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
        if (i < 12) { const mid = [0, 1, 2].map((q) => sum(g.ids.map((id) => b.pos[id * 3 + q])) / n); b.label(name(g), mid[0], mid[1], 0, { z: mid[2] + r * 1.2, kind: "box", rank: n, ids: g.ids }); }
      });
      // What belongs to no project has fallen to the ground.
      const fall = (): At => { const r = 0.1 + 0.62 * Math.sqrt(rnd()) * (0.6 + 0.4 * rnd()), a = rnd() * TAU; return [r * Math.cos(a), t.ground - 0.03 + 0.012 * rnd() + 0.03 * Math.exp(-r * 6), r * Math.sin(a)]; };
      for (const i of loose) b.put(i, ...fall());
      for (let j = 0; j < 2600; j++) speck(fall(), [0, 0, 0], loose.length && rnd() < 0.4 ? loose[Math.floor(rnd() * loose.length)] : -3);
      if (loose.length) b.label(tr("Unsorted"), 0, t.ground - 0.05, 0, { z: 0.45, up: -1, kind: "soft", rank: 1e6, ids: loose });
      b.room(1.5, total);
      return done([-0.3, 0.1], true);
    }
    case "clusters": {
      // One row for each project and one column for each stretch of time, with a ball where they meet. A bigger ball holds more.
      const raw = cross(), cols = Math.ceil(A.length / per), cell = B.map((_, r) => Array.from({ length: cols }, (_, k) => raw.slice(k * per, (k + 1) * per).flatMap((c) => c[r])));
      const cw = 2.3 / Math.max(5, cols), ch = Math.min(cw * (tight ? 2.6 : 1.25), (tight ? 2.3 * Math.min(1.5, H / W) * 0.8 : 1.62) / Math.max(3, B.length)), wide = cw * cols, tall = ch * B.length, y0 = tall / 2, max = highest(cell.flat().map((l) => l.length), 1), big = Math.min(cw, ch) * 0.46;
      // The names stand on the left only, so the balls move over to keep the whole in the middle.
      const lead = longest(B) + 8 * px, grown = Math.min((W * 0.97 - lead) / wide, (H * 0.94 - 60 * px) / tall), x0 = -wide / 2 + (s.flat ? 0 : (lead * 0.5) / grown);
      const when = (k: number) => { const a = noWeek(A[k * per].label), z = noWeek(A[Math.min(A.length, (k + 1) * per) - 1].label); return a === z ? a : tr("{0} to {1}", a, z); };
      const heap = Math.min(big / Math.sqrt(max), (tight ? 2.1 : 1.95) * px); b.spread = Math.max(0, big / (heap * Math.sqrt(max)) - 1);
      B.forEach((g, r) => {
        const y = y0 - (r + 0.5) * ch;
        b.label(name(g), x0 - 8 * px, y, -1, { rank: 1000 + g.ids.length, ids: g.ids, ink: g.color ?? "ink" });
        cell[r].forEach((ids, k) => {
          if (!ids.length) return;
          const at: At = [x0 + (k + 0.5) * cw, y, 0]; if (s.flat) b.heap(ids, at, heap * Math.sqrt(ids.length)); else b.pearl(ids, at, big * Math.max(0.13, Math.sqrt(ids.length / max)));
        });
      });
      feet(Array.from({ length: cols }, (_, k) => ({ ...A[k * per], ids: A.slice(k * per, (k + 1) * per).flatMap((g) => g.ids), label: per > 1 ? noWeek(A[k * per].label) : when(k) })), (k) => x0 + (k + 0.5) * cw, -y0 - 10 * px, cw * grown * 1.12, "");
      return done([-0.12, 0.08]);
    }
    case "folders": {
      // A map of what holds what. Blocks stand out further the later they are.
      const c = cross(), bw = s.flat ? W : Math.min(2.24, W * 0.94), bh = s.flat ? H : Math.min(1.6, H * 0.84), big = boxes(A.map((g) => Math.pow(g.ids.length, 0.72)), -bw / 2, -bh / 2, bw, bh), g0 = 8 * px, head = 17 * px;
      A.forEach((g, i) => {
        const q = big[i], z = 0.5 * ((d.ts[g.ids[g.ids.length - 1]] - t0) / (t1 - t0 || 1)) ** 2 - 0.25, x = q.x + g0, y = q.y + g0, w = q.w - 2 * g0, h = q.h - 2 * g0 - head;
        if (w > 26 * px) b.label(name(g, w / px), x, y + h + head / 2 + 1 * px, 1, { z: z + 0.2, out: 0, rank: 1000 + g.ids.length, ids: g.ids, clear: true });
        const inner = boxes(c[i].map((l) => (l.length ? Math.pow(l.length, 0.8) + 0.4 : 0)), x, y, w, h);
        const last = Math.max(1, ...c[i].map((l, k) => (l.length ? k : 0)));
        c[i].forEach((ids, k) => { if (!ids.length) return; const o = inner[k], front = z + (s.flat ? 0 : 0.03 + 0.17 * (k / last)), m = 2.5 * px, room = o.w > 70 * px && o.h > 42 * px, t = room ? 13 * px : 0, area = (o.w - 2 * m) * (o.h - 2 * m - t); if (room) b.label(fitted(noWeek(B[k].label).replace(/ (?:de )?\d{4}$/, ""), (o.w - 2 * m) / px, "soft"), o.x + m, o.y + o.h - 6 * px, 1, { z: front, out: 0.012, kind: "soft", rank: ids.length, ids }); if (s.flat) b.frame(o.x, o.y, o.w, o.h, 0.7, A[i].color ?? "ink"); if (!s.flat) { b.thick = (front + 0.42) / 2; b.mid = (front - 0.42) / 2; } b.fill(ids, area, (u, v) => [o.x + m + v * (o.w - 2 * m), o.y + m + u * (o.h - 2 * m - (s.flat ? t : 0)), 0], { fine: s.flat ? Math.max(2.8, Math.min(5.4, Math.sqrt(area / (px * px * ids.length)) * 0.32)) : 1.9 }); b.thick = 0; if (!s.flat) { b.mid = front + 0.003; b.frame(o.x + m, o.y + m, o.w - 2 * m, o.h - 2 * m, 0.42, A[i].color ?? "ink"); } b.mid = 0; });
      });
      return done([-0.3, 0.16]);
    }
    // ---- answers ----
    case "stream": {
      // Bands hang from a straight line, like cloth: the longer they hang, the more there was.
      const c = cross(), foot = 30 * px, n = A.length, top = T - 6 * px, tail = room.bare ? 0 : 22 * px, w = W - longest(B) - tail, X = (k: number) => L + ((k + 0.5) / n) * w, wide = Math.max(0.7, n / 26), named: { g: Group; y: number }[] = [];
      const row = B.map((_, k) => c.map((r) => r[k].length)), f = (k: number, t: number) => flowing(row[k], t * n - 0.5, wide), fine = 900;
      // Where every band ends is added up once: adding up all bands above for each point took many seconds with hundreds of bands.
      const ends = [new Float64Array(fine + 1)]; B.forEach((_, k) => ends.push(ends[k].map((v, i) => v + f(k, i / fine))));
      const end = (k: number, t: number) => { const x = Math.min(1, Math.max(0, t)) * fine, i = Math.min(fine - 1, Math.floor(x)); return ends[k][i] + (ends[k][i + 1] - ends[k][i]) * (x - i); };
      const peak = ends[B.length].reduce((a, v) => Math.max(a, v), 0), h = (H - foot - 20 * px) / peak;
      const under = (k: number) => (t: number) => top - end(k, t) * h;
      feet(A, X, -H / 2 + foot - 8 * px, w / n);
      B.forEach((g, k) => {
        const hi = under(k), lo = under(k + 1);
        b.band(g.ids, L, L + w, lo, hi, { fine: 3.3 });
        for (let i = 0; i < 300; i++) { const p = i / 300, e = (i + 1) / 300; if (f(k, p) * h > 0.6 * px && f(k, e) * h > 0.6 * px) b.pen([L + p * w, lo(p), 0], [L + e * w, lo(e), 0], 0.95); }
        named.push({ g, y: (hi(1) + lo(1)) / 2 });
      });
      // The names stand at the end of their bands, moved just far enough apart to be read.
      const at = spread(named.map((o) => o.y), 25 * px, -H / 2 + foot, T - 6 * px);
      named.forEach(({ g, y }, k) => { const x = L + w; if (!room.bare) b.path([[x + 2 * px, y], [x + 7 * px, y], [x + tail - 6 * px, at[k]], [x + tail - 2 * px, at[k]]], 0.6, g.color ?? "ink"); b.label(name(g), x + tail + 2 * px, at[k], 1, { rank: 100 + g.ids.length, ids: g.ids, ink: g.color }); });
      b.line(L, top, L + w, top, 1); b.line(L, top + 0.8 * px, L + w, top + 0.8 * px, 1);
      return done();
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
      b.label(tr("usual, {0}", num(Math.round(mean))), L + ml + 6 * px, y + 3 * px, 1, { z: b.thick * 1.5, up: 1, kind: "box", rank: 1e8 });
      feet(A, X, base - 5 * px, cw);
      return done();
    }
    case "waves": {
      // Ridges, one behind the other, with air between them.
      const c = cross(), n = A.length, wide = Math.max(0.8, n / 24), x0 = L, w = W - longest(B);
      const peakAt = (k: number) => c.reduce((m, r, i) => (r[k].length > c[m][k].length ? i : m), 0), order = B.map((_, k) => k).sort((p, q) => peakAt(p) - peakAt(q) || B[q].ids.length - B[p].ids.length);
      const row = order.map((k) => c.map((r) => r[k].length)), f = (j: number, t: number) => Math.sqrt(flowing(row[j], t * n - 0.5, wide)), N = 360, max = Math.max(...row.map((_, j) => Math.max(...Array.from({ length: N }, (_, i) => f(j, i / N)))));
      const gap = Math.min(0.2, 2.2 / B.length), base = -0.4, amp = 0.72, y = (j: number, t: number) => base + 0.012 + (f(j, t) / max) * amp;
      b.thick = Math.min(0.045, gap * 0.3);
      order.forEach((k, j) => {
        const g = B[k]; b.mid = (j - (order.length - 1) / 2) * gap;
        b.band(g.ids, x0, x0 + w, () => base, (t) => y(j, t), { fine: 3.6, cells: [240, 1] });
        b.edge(x0, x0 + w, (t) => y(j, t), 1, "ink", N);
        b.label(name(g), x0 + w + 10 * px, base + 7 * px, 1, { rank: 100 + g.ids.length, ids: g.ids });
      });
      b.mid += gap * 0.7; feet(A, (i) => x0 + ((i + 0.5) / n) * w, base - 5 * px, w / n);
      return done(W < 1.8 ? [-0.2, 0.7] : [-0.36, 0.56]);
    }
    case "sparkline": {
      const c = cross(), n = A.length, cols = Math.max(1, Math.round(Math.sqrt((B.length * W) / H / 1.7))), rows = Math.ceil(B.length / cols), g = 16 * px, cw = (W - g * (cols - 1)) / cols, ch = (H - g * (rows - 1)) / rows, wide = Math.max(0.7, n / 26);
      B.forEach((t, k) => {
        const x = L + (k % cols) * (cw + g), y = T - Math.floor(k / cols) * (ch + g) - ch, raw = c.map((r) => r[k].length), f = (u: number) => flowing(raw, u * n - 0.5, wide), max = Math.max(...Array.from({ length: 200 }, (_, i) => f(i / 199)), 0.5), h = ch - 50 * px, Y = (u: number) => y + 6 * px + (f(u) / max) * h;
        const young = now - t0 < 30 * DAY, { late, before, by } = lately(d, t.ids, now), ink: Ink = young || !by ? "ink" : by > 0 ? "up" : "down", s0 = late || before ? 1 : 0.4, tail = num(t.ids.length) + (young || !(late || before) ? "" : `  ${by > 0 ? "+" : by < 0 ? "\u2212" : ""}${num(Math.abs(by))}`);
        b.line(x, y + ch, x + cw, y + ch, 0.25);
        b.band(t.ids, x + 6 * px, x + cw - 6 * px, () => y + 6 * px, Y, { fine: 4 });
        b.edge(x + 6 * px, x + cw - 6 * px, Y, s0, ink, 160);
        const m = x + cw - 6 * px; b.line(m - 3 * px, Y(1), m + 3 * px, Y(1), s0, ink);
        b.label(fitted(t.label, cw / px - textWidth(tail, "soft") - 34), x + 10 * px, y + ch - 15 * px, 1, { rank: 100 + t.ids.length, ids: t.ids, row: t.key });
        b.label(tail, x + cw - 10 * px, y + ch - 15 * px, -1, { kind: "soft", rank: 99, row: t.key });
      });
      return done([-0.2, 0.12]);
    }
    case "horizon": {
      const c = cross(), n = A.length, foot = 22 * px, ml = longest(B), x0 = L + ml, w = W - ml, pitch = (H - foot) / B.length, h = pitch * 0.86, wide = Math.max(0.6, n / 34);
      const row = B.map((_, k) => c.map((r) => r[k].length)), f = (k: number, t: number) => flowing(row[k], t * n - 0.5, wide), max = Math.max(...B.map((_, k) => Math.max(...Array.from({ length: 200 }, (_, i) => f(k, i / 199))))), F = 3;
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
        b.label(name(g), x0 - 12 * px, y + h / 2, -1, { rank: 100 + g.ids.length, ids: g.ids });
      });
      feet(A, (i) => x0 + ((i + 0.5) / n) * w, -H / 2 + foot - 5 * px, w / n);
      return done();
    }
    case "lanes": case "lifelines": {
      const both = s.kind === "lanes", foot = 22 * px, head = both ? H * 0.2 : 0, ml = longest(B), tail = both || tight ? 0 : 136 * px, x0 = L + ml, w = W - ml - tail - 6 * px, X = clockAxis(x0, w, -H / 2 + foot, T), pitch = (H - foot - head) / B.length, lo = weekStart(t0), hi = Math.max(t1, lo + 7 * DAY);
      const days = Math.ceil((hi - lo) / DAY) + 1;
      if (!both) {
        // A thin line for the whole life of a topic, with sand wherever it was alive.
        const n = Math.max(40, Math.min(100, days)), bw = w / n, max = Math.sqrt(Math.max(...B.map((g) => { const r = new Array(n).fill(0); for (const i of g.ids) r[Math.min(n - 1, Math.floor(((X(d.ts[i]) - x0) / w) * n))]++; return Math.max(...r); })));
        B.forEach((g, k) => {
          const y = T - (k + 0.5) * pitch, a = X(d.ts[g.ids[0]]), e = X(d.ts[g.ids[g.ids.length - 1]]), span = d.ts[g.ids[g.ids.length - 1]] - d.ts[g.ids[0]], live = lately(d, g.ids, now).late > 0, bin = Array.from({ length: n }, () => [] as number[]);
          for (const i of g.ids) bin[Math.min(n - 1, Math.floor(((X(d.ts[i]) - x0) / w) * n))].push(i);
          const end = Math.max(e, a + bw), h = pitch * 0.74;
          b.line(a, y, end, y, 0.42); b.line(a, y - 4 * px, a, y + 4 * px, 0.6);
          bin.forEach((l, j) => { if (!l.length) return; const q = Math.sqrt(l.length) / max, t = h * Math.min(1, 0.42 + q * 1.1); b.block(l, x0 + (j - 0.12) * bw, y - t / 2, bw * 1.24, t, { bare: true, fine: lerp(4, 2.7, Math.min(1, q * 1.8)) }); });
          b.label(name(g), x0 - 12 * px, y, -1, { rank: 100 + g.ids.length, ids: g.ids, row: g.key }); if (!tight && real(g, ax.then)) b.label(`${lasted(span / DAY)}${live ? tr(", still going") : ""}`, x0 + w + 12 * px, y, 1, { kind: "soft", rank: 90, ids: g.ids, row: g.key });
        });
        return done();
      }
      // Stretches of work, with a skyline above that counts how many ran at once.
      const count = F.busy!, away = Math.max(3, days / 45);
      B.forEach((g, k) => {
        const y = T - head - (k + 0.5) * pitch, h = pitch * 0.62;
        b.line(x0, y, x0 + w, y, 0.16);
        for (const r of runs(d, g.ids, away)) {
          const p = Math.floor((d.ts[r[0]] - lo) / DAY), q = Math.floor((d.ts[r[r.length - 1]] - lo) / DAY), a = X(lo + p * DAY), e = X(lo + (q + 1) * DAY);
          b.block(r, a, y - h / 2, e - a, h, { fine: 3.4 });
        }
        b.label(name(g), x0 - 12 * px, y, -1, { rank: 100 + g.ids.length, ids: g.ids });
      });
      const most = Math.max(...count), at = count.indexOf(most), base = T - head + 6 * px, h = head - 34 * px, day = X(lo + DAY) - X(lo);
      count.forEach((v, i) => { const x = x0 + i * day, y = base + (v / most) * h, was = base + ((count[i - 1] ?? 0) / most) * h; if (x > x0 + w) return; b.line(x, y, Math.min(x0 + w, x + day), y, 1); if (was !== y) b.line(x, was, x, y, 1); if (v) b.wash([all[0]], day * (y - base), (u, q) => [x + q * day, base + u * (y - base), 0], { only: -3, fine: 4 + (2.4 * (most - v)) / most }); });
      b.line(x0, base, x0 + w, base, 0.5);
      let e = at; while (count[e + 1] === most) e++;
      b.line(x0 + at * day, base, x0 + at * day, -H / 2 + foot, 0.6); b.line(x0 + (e + 1) * day, base, x0 + (e + 1) * day, -H / 2 + foot, 0.6);
      b.label(tr("{0} at once", most), x0 + ((at + e + 1) / 2) * day, base + h + 5 * px, 0, { up: 1, kind: "box", rank: 1e9 });
      return done();
    }
    case "bars": {
      const foot = 26 * px, ml = longest(B), pitch = (H - foot) / B.length, h = pitch * 0.8, max = Math.max(...B.map((g) => g.ids.length)), had = new Set<number>(), w = W - ml - 64 * px, x0 = L + ml, gap = step(max), ys = -H / 2 + foot; b.thick = Math.min(b.thick, h * 0.6);
      for (let v = 0; v <= max; v += gap) { const x = x0 + (v / max) * w; b.line(x, T, x, ys, v ? 0.12 : 0.8); for (let k = 0; k < 5 && v + (k * gap) / 5 <= max; k++) { const t = x + ((k * gap) / 5 / max) * w; b.line(t, ys, t, ys - (k ? 3 : 6) * px, 0.4); } b.label(num(v), x, ys - 9 * px, 0, { up: -1, kind: "soft", rank: 60 }); }
      let half = -1;
      B.forEach((g, k) => {
        const y = T - (k + 0.5) * pitch - h / 2, l = (g.ids.length / max) * w;
        b.block(g.ids, x0, y, l, h, { fine: 4 });
        b.label(name(g), x0 - 12 * px, y + h / 2, -1, { rank: 100 + g.ids.length, ids: g.ids, row: g.key });
        b.label(share(g.ids.length, total), x0 + l + 8 * px, y + h / 2, 1, { kind: "soft", rank: 99, row: g.key });
        for (const i of g.ids) had.add(i);
        if (half < 0 && had.size >= total / 2) half = k;
      });
      if (half < B.length - 1 && ax.thenOrder === "count") { const y = T - (half + 1) * pitch; b.line(x0, y, x0 + w, y, 1, "ink", b.thick + 0.004); b.label(tr("half¦of everything"), x0 + w + 8 * px, y, 1, { kind: "box", rank: 1e9 }); }
      return done();
    }
    case "ranks": {
      // Running totals, so a topic keeps its place until another one passes it.
      const c = cross(), N = Math.min(14, A.length), topics = B.filter((g) => real(g, ax.then)).length, K = Math.max(1, Math.min(10, topics)), foot = 22 * px, part = parts(A);
      const sums = B.map(() => 0), place: number[][] = [], own = part.map((p) => B.map((_, k) => p.flatMap((g) => c[A.indexOf(g)][k])));
      own.forEach((r) => { r.forEach((ids, k) => (sums[k] += ids.length)); place.push(B.map((_, k) => k).filter((k) => sums[k] && real(B[k], ax.then)).sort((p, q) => sums[q] - sums[p])); });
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
      const every = Math.max(1, Math.ceil((52 * px) / sw)); part.forEach((p, j) => { if (j % every === 0) b.label(p[0].label, X(j), -H / 2 + foot - 5 * px, 0, { up: -1, kind: "soft", rank: 50 }); });
      if (topics > K) b.label(tr("The first {0} of {1}", K, num(topics)), x0 + w + 10 * px, -H / 2 + foot - 5 * px, 1, { up: -1, kind: "soft", rank: 1e8 });
      return done();
    }
    case "together": {
      const days = new Map<number, Map<number, number>>();
      for (const i of all) { const k = dayOf(d.ts[i]); let m = days.get(k); if (!m) days.set(k, (m = new Map())); m.set(inB[i], (m.get(inB[i]) ?? 0) + 1); }
      const n = B.length, pair = (F.pair ?? []).map((k) => B.findIndex((g) => g.key === k)).sort((p, q) => p - q), met = [...days.values()].filter((m) => pair.length && pair.every((k) => m.has(k))).length;
      // Half a table, stood on its corner: follow two names up to where they meet.
      const foot = (tight ? 92 : 104) * px, side = Math.min(W / n, (2 * (H - foot)) / (n + 1)), x0 = (-side * n) / 2, y0 = -H / 2 + foot, cell = B.map(() => B.map(() => [] as number[])); b.thick = Math.min(b.thick, side * 0.34);
      for (const i of all) { const m = days.get(dayOf(d.ts[i]))!; let to = inB[i], top = 0; for (const [k, v] of m) if (k !== inB[i] && v > top) { top = v; to = k; } const p = Math.min(inB[i], to), q = Math.max(inB[i], to); cell[p][q].push(i); }
      const max = Math.sqrt(highest(cell.flatMap((r, p) => r.map((l, q) => (p === q ? 0 : l.length))), 1));
      for (let p = 0; p < n; p++) for (let q = p; q < n; q++) {
        const x = x0 + ((p + q) / 2 + 0.5) * side, y = y0 + ((q - p) / 2) * side, half = side / 2, l = cell[p][q], hit = p !== q && p === pair[0] && q === pair[1];
        const shape = (r: number, t: number) => { const c: [number, number][] = p === q ? [[x - r, y], [x, y + r], [x + r, y]] : [[x - r, y], [x, y + r], [x + r, y], [x, y - r]]; c.forEach((v, j) => { const e = c[(j + 1) % c.length]; b.line(...v, ...e, t); }); };
        shape(half, 0.15);
        if (l.length) { const r = half * (p === q ? 0.86 : Math.max(0.5, Math.min(1, Math.sqrt(l.length) / max) * 0.94)); b.fill(l, r * r * (p === q ? 1 : 2), (u, v) => { const s0 = Math.sqrt(v); return p === q ? [x + (u * 2 - 1) * r * s0, y + r * (1 - s0), 0] : [x + (u - v) * r, y + (u + v - 1) * r, 0]; }, { fine: 3.4 }); }
        if (hit) { shape(half * 1.04, 1); b.label(tight ? some(met, "day") : tr("{0} and {1}, {2}", fitted(B[p].label, 150, "box"), fitted(B[q].label, 150, "box"), some(met, "day")), x, y + half * 1.04 + 7 * px, 0, { up: 1, kind: "box", rank: 1e9 }); }
      }
      B.forEach((g, p) => b.label(name(g, tight ? 96 : 124), x0 + (p + 0.5) * side, y0 - 9 * px, 1, { turn: tight ? 90 : 52, rank: 100 + g.ids.length, ids: g.ids }));
      return done();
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
      b.label(`${String(best).padStart(2, "0")}:00`, 0, 6 * px, 0, { kind: "big", rank: 1e9 }); b.label(tr("busiest hour"), 0, -20 * px, 0, { kind: "soft", rank: 1e9 });
      return done();
    }
    case "calendar": {
      const by = new Map<number, number[]>();
      for (const i of all) { const k = dayOf(d.ts[i]); const l = by.get(k); if (l) l.push(i); else by.set(k, [i]); }
      const end = new Date(t1), first = new Date(t0), months: Date[] = [];
      for (let m = new Date(end.getFullYear(), end.getMonth()); m >= new Date(first.getFullYear(), first.getMonth()) && months.length < 24; m = new Date(m.getFullYear(), m.getMonth() - 1)) months.unshift(m);
      const n = months.length, shapeOf = (q: number) => { const r = Math.ceil(n / q); return Math.min(W / (q * 7.8), H / (r * 7.5)); };
      let cols = 1; for (let q = 1; q <= n; q++) if (shapeOf(q) > shapeOf(cols)) cols = q;
      const rows = Math.ceil(n / cols), side = shapeOf(cols), bw = side * 7.8, bh = side * 7.5, max = Math.sqrt(Math.max(...[...by.values()].map((l) => l.length))), from = months[0].getTime(), top = [...by].filter(([k]) => dayAt(k) >= from).sort((x, y) => y[1].length - x[1].length)[0]; b.thick = Math.min(b.thick, side * 0.4);
      months.forEach((m, k) => {
        const x0 = (k % cols - cols / 2) * bw + side * 0.4, y0 = (rows / 2 - Math.floor(k / cols)) * bh, lead = (m.getDay() + 6) % 7, days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(), all = Array.from({ length: days }, (_, i) => by.get(dayOf(new Date(m.getFullYear(), m.getMonth(), i + 1).getTime()))?.length ?? 0);
        b.label(m.toLocaleString(place("en"), { month: "long", ...(k === 0 || m.getMonth() === 0 ? { year: "numeric" } : {}) }), x0, y0 - side * 0.62, 1, { rank: 500 }); if (sum(all)) b.label(num(sum(all)), x0 + side * 7, y0 - side * 0.62, -1, { kind: "soft", rank: 400 });
        b.line(x0, y0 - side * 1.08, x0 + side * 7, y0 - side * 1.08, 0.7);
        for (let i = 0; i < days; i++) {
          const key = dayOf(new Date(m.getFullYear(), m.getMonth(), i + 1).getTime()), l = by.get(key), x = x0 + ((lead + i) % 7) * side, y = y0 - side * (2.2 + Math.floor((lead + i) / 7)), g = side * 0.05;
          if (!l) { b.frame(x + g, y + g, side - 2 * g, side - 2 * g, 0.12); continue; }
          const z = (side - 2 * g) * Math.max(0.55, Math.sqrt(l.length) / max), o = (side - z) / 2;
          b.frame(x + g, y + g, side - 2 * g, side - 2 * g, key === top[0] ? 1 : 0.14); b.block(byB(l), x + o, y + o, z, z, { fine: 2.7, bare: true });
        }
      });
      return done();
    }
    case "returns": {
      // A mountain range for every topic: how long it is usually left alone before it is picked up again.
      const wait = B.map((g) => g.ids.map((i, j) => (j ? (d.ts[i] - d.ts[g.ids[j - 1]]) / DAY : 0))), back = wait.map((r) => r.filter((v) => v >= 1)), every = back.flat(), mid = (l: number[]) => [...l].sort((p, q) => p - q)[l.length >> 1] ?? 0;
      const x0 = L + 6 * px, w = W - longest(B), first = w * 0.15, air = w * 0.05, far = Math.log(Math.max(every.reduce((m, v) => Math.max(m, v), 2), 8) * 1.15), U = (v: number) => Math.min(1, Math.log(Math.max(v, 1)) / far), from = x0 + first + air, wide = w - first - air;
      const bins = 44, row = back.map((r) => { const n = new Array(bins).fill(0); for (const v of r) n[Math.min(bins - 1, Math.floor(U(v) * bins))]++; return n; }), f = (k: number, t: number) => Math.sqrt(flowing(row[k], t * bins - 0.5, 1.5)), tops = B.map((_, k) => Math.max(...Array.from({ length: 160 }, (_, i) => f(k, i / 159)), 0.3)), max = Math.max(...tops), same = Math.max(1, ...wait.map((r, k) => r.length - back[k].length));
      const gap = Math.min(0.2, 2.2 / B.length), base = -0.4, amp = 0.74, y = (k: number, t: number) => base + 0.012 + (f(k, t) / Math.sqrt(tops[k] * max)) * amp;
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
      b.label(tr("same day"), x0 + first / 2, base - 5 * px, 0, { up: -1, kind: "soft", rank: 1e5 });
      let last = -Infinity; for (const [v, n] of [[1, tr("1 day")], [2, "2"], [4, "4"], [7, "7"], [14, "14"], [30, "30"], [90, "90"], [365, tr("1 year")]] as [number, string][]) { const x = from + U(v) * wide; if (Math.log(v) > far || x - last < 26 * px) continue; last = x; b.label(n, x, base - 5 * px, 0, { up: -1, kind: "soft", rank: 9e4 - v }); }
      return done(W < 1.8 ? [-0.2, 0.7] : [-0.36, 0.56]);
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
      const y = -H / 2 + foot + 14 * px, h = 24 * px;
      gaps(d, all).slice(0, 14).forEach((g, k) => {
        const a = D(g.from - first), e = D(g.from - first + g.n);
        for (let q = a - h; q < e; q += 6 * px) { const p0 = Math.max(a, q), p1 = Math.min(e, q + h); if (p1 > p0) b.line(p0, y + (p0 - q), p1, y + (p1 - q), k ? 0.5 : 0.8); }
        b.frame(a, y, e - a, h, 1);
        // Each pause is marked up to the sound it interrupts.
        if (k) for (const x of [a, e]) b.line(x, y + h, x, mid, 0.2);
        if (!k) { b.line(a, y + h, a, mid + amp * 0.5, 0.6); b.line(e, y + h, e, mid + amp * 0.5, 0.6); b.line(a, mid + amp * 0.5, e, mid + amp * 0.5, 0.6); b.label(String(g.n), (a + e) / 2, mid + amp * 0.5 + 24 * px, 0, { up: 1, kind: "big", rank: 1e9 }); b.label(tr("days of silence"), (a + e) / 2, mid + amp * 0.5 + 6 * px, 0, { up: 1, kind: "soft", rank: 1e9 }); }
        else b.label(tr("{0} days", g.n), (a + e) / 2, y + h + 4 * px, 0, { up: 1, kind: "soft", rank: 500 - k });
      });
      return done();
    }
    case "candles": {
      const foot = 24 * px, mr = 58 * px, x0 = L, w = W - mr, first = dayOf(t0), n = dayOf(t1) - first + 1, low = -H / 2 + foot;
      clockAxis(x0, w, low, T);
      const per = new Array(n).fill(0); for (const i of all) per[dayOf(d.ts[i]) - first]++;
      // The pace on any day, averaged softly over the days around it. A long record is averaged wider, so it stays one smooth line.
      const soften = Math.max(2.6, n / 80), M = 640;
      const pace = Array.from({ length: M + 1 }, (_, k) => { const at = (k / M) * (n - 1); let v = 0, of = 0; for (let i = Math.max(0, Math.floor(at - soften * 3.5)); i <= Math.min(n - 1, Math.ceil(at + soften * 3.5)); i++) { const g = Math.exp(-(((i - at) / soften) ** 2) / 2); v += per[i] * g; of += g; } return v / of; });
      const max = Math.max(...pace, 1), h = T - low - 26 * px, Y = (v: number) => low + (v / max) * h, X0 = (k: number) => x0 + (k / M) * w, gap = step(max), say = (v: number) => (v < 10 ? v.toFixed(1) : num(Math.round(v)));
      for (let v = 0; v <= max; v += gap) { b.line(x0, Y(v), x0 + w, Y(v), v ? 0.14 : 0.8); b.label(num(v), x0 + w + 8 * px, Y(v), 1, { kind: "soft", rank: 60 }); }
      // Filled with the entries themselves, evenly, from the first on the left to the last on the right.
      const run = [0]; for (let k = 0; k < M; k++) run.push(run[k] + Math.max(1e-7, (Y(pace[k]) + Y(pace[k + 1])) / 2 - low));
      b.fill(all, (run[M] / M) * w, (u, v) => { const q = u * run[M]; let a = 0, e = M; while (e - a > 1) { const m = (a + e) >> 1; if (run[m] <= q) a = m; else e = m; } const f = (q - run[a]) / (run[a + 1] - run[a]); return [X0(a + f), lerp(low, Y(lerp(pace[a], pace[a + 1], f)), 0.01 + v * 0.98), 0]; }, { fine: 2.8, cells: [M / 2, 1], mesh: (t, v) => [lerp(x0, x0 + w, t), lerp(low, Y(pace[Math.round(t * M)]), v), 0] });
      // Green while it rises, red while it falls.
      for (let k = 0; k < M; k++) b.pen([X0(k), Y(pace[k]), 0], [X0(k + 1), Y(pace[k + 1]), 0], 1.7, pace[k + 1] >= pace[k] ? "up" : "down");
      b.label(tr("a day"), x0 + w + 8 * px, T, 1, { up: -1, kind: "soft", rank: 70 });
      const end = pace[M], peak = Math.max(...pace), text = tr("peak {0}", say(peak));
      b.label(say(end), x0 + w + 6 * px, Y(end), 1, { kind: "box", rank: 1e9 });
      b.label(text, Math.min(x0 + w - (textWidth(text, "box") / 2) * px, hold(text, X0(pace.indexOf(peak)))), Y(peak) + 6 * px, 0, { up: 1, kind: "box", rank: 1e9 });
      return done();
    }
    case "ledger": {
      b.twin = false;
      // On a narrow page the month before goes first, and then the curve.
      const head = 30 * px, foot = 30 * px, pitch = Math.min(0.2, (H - head - foot) / B.length), ml = longest(B), top = T - head, lo = weekStart(t0), days = (t1 - lo) / DAY + 1, old = now - t0 >= 30 * DAY, slim = W < 420 * px;
      const heads = [slim ? tr("30 days") : tr("Last 30 days"), ...(old && !slim ? [tight ? tr("Before") : tr("Before that")] : []), ...(old ? [tr("Change")] : []), tr("Total")], nums = (slim ? 54 : tight ? 62 : 84) * px, col = (k: number) => L + W - nums * (heads.length - 1 - k), x0 = L + ml, w = Math.max(0, W - ml - nums * heads.length - 10 * px), curve = w >= 90 * px;
      heads.forEach((t, k) => b.label(t, col(k), T - 4 * px, -1, { up: -1, kind: "soft", rank: 1e9 })); if (curve) b.label(tr("Since the start"), x0, T - 4 * px, 1, { up: -1, kind: "soft", rank: 1e9 });
      b.line(L, top, L + W, top, 1);
      const change = (by: number) => (by ? `${by > 0 ? "+" : "\u2212"}${num(Math.abs(by))}` : "0"), row = (l: { late: number; before: number; by: number }, n: number) => [num(l.late), ...(old && !slim ? [num(l.before)] : []), ...(old ? [change(l.by)] : []), num(n)];
      const N = 48, bins = B.map((g) => { const r = new Array(N).fill(0); for (const i of g.ids) r[Math.min(N - 1, Math.floor(((d.ts[i] - lo) / DAY / days) * N))]++; return r; });
      B.forEach((g, k) => {
        const y = top - (k + 1) * pitch, l = lately(d, g.ids, now), by = old ? l.by : 0, f = (t: number) => Math.sqrt(flowing(bins[k], t * N - 0.5, 0.75)), max = Math.max(...Array.from({ length: 200 }, (_, i) => f(i / 199)), 0.1);
        const Y = (t: number) => y + 3 * px + (f(t) / max) * pitch * 0.72;
        if (curve) { b.band(g.ids, x0, x0 + w, () => y + 2 * px, Y, { fine: 3.4 }); b.edge(x0, x0 + w, Y, 0.95, "ink", 200); }
        else g.ids.forEach((i, j) => b.put(i, L + ((j + 0.5) / g.ids.length) * W, y + 1.5 * px));
        b.label(fitted(g.label, most), x0 - 12 * px, y + pitch / 2, -1, { rank: 100 + g.ids.length, ids: g.ids, row: g.key });
        const at = heads.indexOf(tr("Change"));
        row(l, g.ids.length).forEach((v, j) => b.label(v, col(j), y + pitch / 2, -1, { kind: (heads[j] === tr("Before") || heads[j] === tr("Before that")) || (j === at && !by) ? "soft" : "", rank: 90, row: g.key }));
        if (by && !slim) { const m = y + pitch / 2, q = by > 0 ? 1 : -1, z = 4.5 * px, x = col(at) - (textWidth(change(by)) + 14) * px; b.path([[x - z, m - q * z * 0.7], [x, m + q * z * 0.8], [x + z, m - q * z * 0.7], [x - z, m - q * z * 0.7]], 1, by > 0 ? "up" : "down"); }
        b.line(L, y, L + W, y, 0.22);
      });
      const y = top - B.length * pitch; b.line(L, y, L + W, y, 1); b.line(L, y - 3 * px, L + W, y - 3 * px, 1);
      b.label(tr("Everything"), x0 - 12 * px, y - 18 * px, -1, { rank: 1e8 }); row(lately(d, all, now), total).forEach((v, j) => b.label(v, col(j), y - 18 * px, -1, { rank: 1e8 }));
      return done([-0.12, 0.06]);
    }
    case "forgotten": {
      b.twin = false; b.thick *= 0.35;
      // Today is the middle. The longer a topic has waited, the further out it has drifted. These are the ones that waited longest.
      const list = F.topics.map((g) => ({ g, ago: Math.max(0, dayOf(now) - dayOf(d.ts[g.ids[g.ids.length - 1]])) })).sort((p, q) => q.ago - p.ago).slice(0, tight ? 8 : 12).reverse(); let last = list.length - 1;
      const far = Math.max(list[last].ago, 7), R = Math.min(H / 2 - 62 * px, W / 2 - (tight ? 34 : 70) * px), hub = 0.15, rad = (a: number) => hub + (1 - hub) * (a / far) ** 0.36, P = (r: number, q: number): At => [R * r * Math.sin(q), R * r * Math.cos(q), 0], max = Math.max(...list.map((x) => x.g.ids.length));
      // What is taken: left, right, bottom and top. Rings keep the place of their names free.
      type Area = [number, number, number, number]; const rings = [7, 30, 90, 180, 365, 730, 1460, 2920].filter((a) => a <= far * 1.02 && R * (rad(a) - hub) > 14 * px), fixed: Area[] = [[-R * hub, R * hub, -R * hub, R * hub]];
      for (const a of [0, ...rings]) { const r = rad(a); b.trail((t) => P(r, t * TAU), 160, a ? 0.36 : 1); b.label(a ? (a < 365 ? some(a, "day") : some(a / 365, "year")) : tr("today"), 0, a ? R * r + 3 * px : 0, 0, { up: a ? 1 : 0, kind: a ? "soft" : "", rank: 2000 - a, ...(a || s.flat ? {} : { out: 0 }) }); if (a) fixed.push([-28 * px, 28 * px, R * r, R * r + 18 * px]); }
      const one = list.map(({ g, ago }, k) => { const z = (tight ? 6 : 9) * px + (tight ? 9 : 22) * px * Math.sqrt(g.ids.length / max), text = fitted(g.label, tight && k !== last ? 88 : 122, k === last ? "box" : ""), half = Math.max(z, (textWidth(text, k === last ? "box" : "") / 2 + 3) * px); return { g, ago, z, text, half, r: Math.max(rad(ago), hub + (z + 5 * px) / R) }; });
      const area = (k: number, q: number): Area => { const { r, z, half } = one[k], [x, y] = P(r, q); return y > 0 ? [x - half, x + half, y - z, y + z + 42 * px] : [x - half, x + half, y - z - 42 * px, y + z]; }, apart = (p: Area, q: Area) => Math.max(q[0] - p[1], p[0] - q[1], q[2] - p[3], p[2] - q[3]);
      // They settle together: each moves to its freest spot, a few rounds long, with room for its name and its days.
      let spot: number[] = [], worst = 0;
      const settle = () => { spot = []; for (let round = 0; round < 14; round++) { worst = Infinity; one.forEach((_, k) => {
        let best = -Infinity;
        for (let t = 0; t < 180; t++) {
          const q = (t / 180) * TAU, p = area(k, q); let v = Math.min(0.12, W / 2 - Math.max(-p[0], p[1]) + 0.03, p[2] + H / 2 + 0.03, H / 2 - p[3] + 0.03);
          for (const o of fixed) v = Math.min(v, apart(p, o)); for (let j = 0; j < one.length; j++) if (j !== k && spot[j] !== undefined) v = Math.min(v, apart(p, area(j, spot[j])));
          if (v > best + 1e-9) { best = v; spot[k] = q; }
        }
        worst = Math.min(worst, best);
      }); } };
      // Where they can't all stand apart, the ones that came up last stay away: they are the least forgotten.
      settle(); while (worst < -3 * px && one.length > 3) { one.shift(); last--; settle(); }
      one.forEach(({ g, ago, z, text, r }, k) => {
        const q = spot[k], c = P(r, q), from = P(hub, q), l = Math.hypot(c[0] - from[0], c[1] - from[1]) || 1, e = Math.max(0, (l - z * 1.12) / l), old = k === last, ink = s.flat ? g.color ?? "ink" : "ink";
        if (l > z) b.strand((t) => [lerp(from[0], c[0], t * e), lerp(from[1], c[1], t * e), 0], 1, old ? 1 : 0.4);
        b.fill(g.ids, Math.PI * z * z, (u, v) => [c[0] + z * Math.sqrt(u) * Math.sin(v * TAU), c[1] + z * Math.sqrt(u) * Math.cos(v * TAU), 0], { fine: 3.2, cells: [1, 40] });
        if (s.flat || old) b.strand((t) => [c[0] + (z + 3 * px) * Math.sin(t * TAU), c[1] + (z + 3 * px) * Math.cos(t * TAU), 0], 60, 1, old ? "ink" : ink);
        // The name and the days stand on the side away from the middle, clear of the line to it.
        const up = c[1] > 0 ? 1 : -1, far = old ? 27 : 22;
        b.label(text, c[0], c[1] + up * (z + (up > 0 ? 22 : 5) * px), 0, { up, kind: old ? "box" : "", rank: 3000 + g.ids.length + (old ? 1e6 : 0), ids: g.ids, row: g.key });
        b.label(ago ? some(ago, "day") : tr("today"), c[0], c[1] + up * (z + (up > 0 ? 5 : far) * px), 0, { up, kind: "soft", rank: 2500, ids: g.ids, row: g.key });
      });
      return done([-0.2, 0.12]);
    }
    // The ones that look the same solid as on paper are drawn in flat.ts.
    default: return done();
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
