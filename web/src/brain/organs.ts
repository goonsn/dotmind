import { type Body, type Rnd, type Solid, type V, Line, Wires, add, ball, bent, cross, finish, len, lerp, mixV, orb, random, scatter, skin, slope, smin, soft, speck, sprinkle, sub, tube, unit } from "./bodies.ts";
import { noise } from "./shape.ts";

/** Somewhere on a skin: the place, the way it faces, how bright it is there, and how likely an entry lies on it. */
interface Spot { p: V; f: V; b: number; note: number; /** How much room a speck wants here. */ g?: number }
type Skin = (r: Rnd) => Spot | null;
type Light = number | ((p: V, f: V) => number);
const at = (l: Light, p: V, f: V) => (typeof l === "number" ? l : l(p, f));
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
/** Light from above and a little to the left, so a shape has a bright and a dark side. */
const lit = (f: V) => 0.3 + 0.85 * Math.max(0, f[0] * -0.34 + f[1] * 0.56 + f[2] * 0.75);
const LAMP = (f: V) => 1.45 * Math.max(lit(f), 0.36 + 0.5 * Math.abs(f[2]));

/** A pipe along points with any width. It knows its own skin, so there is no need to feel for it. */
class Hose {
  l: Line; u: V[] = []; r: (t: number) => number; wide = 0;
  constructor(pts: V[], r: number | ((t: number) => number), k = pts.length * 14) {
    this.l = new Line(bent(pts, k), 0, 0, 0); this.r = typeof r === "number" ? () => r : r;
    for (let i = 0; i <= 100; i++) this.wide = Math.max(this.wide, this.r(i / 100));
    let u: V | null = null;
    for (let i = 0; i < this.l.p.length; i++) {
      const d = this.l.at(i / (this.l.p.length - 1)).dir, from: V = u ?? (Math.abs(d[1]) < 0.8 ? [0, 1, 0] : [0, 0, 1]);
      this.u.push((u = unit(add(from, d, -(from[0] * d[0] + from[1] * d[1] + from[2] * d[2])))));
    }
  }
  get area() { return this.l.long * this.wide * 5; }
  at(t: number, a: number) {
    const s = this.l.at(t), u = this.u[Math.min(this.u.length - 1, Math.round(t * (this.u.length - 1)))], v = cross(s.dir, u), r = this.r(t), e = 0.004;
    const out = add(add([0, 0, 0], u, Math.cos(a)), v, Math.sin(a)), climb = (this.r(Math.min(1, t + e)) - this.r(Math.max(0, t - e))) / (2 * e * this.l.long);
    return { p: add(s.p, out, r), f: unit(add(out, s.dir, -climb)) };
  }
  skin(b: number | ((t: number, a: number) => number), note: number | ((t: number) => number) = 1): Skin {
    return (r) => { const t = r(), a = r() * Math.PI * 2; if (r() * this.wide > this.r(t)) return null; return { ...this.at(t, a), b: typeof b === "number" ? b : b(t, a), note: typeof note === "number" ? note : note(t) }; };
  }
  /** Whether a place is inside it. */
  holds(p: V, but = -9, near = 0) { const m = this.l.p.length - 1, leg = (this.l.long / m) * 1.3; for (let i = 0; i <= m; i++) { const d = len(sub(p, this.l.p[i])); if (Math.abs(i / m - but) > near && d < this.r(i / m) * 0.96) return true; if (d > this.wide) i += Math.floor((d - this.wide) / leg); } return false; }
  /** Its skin without the places that lie inside another stretch of itself. */
  clean(near: number, b: number | ((t: number, a: number) => number), note: number | ((t: number) => number) = 1): Skin { return (r) => { const t = r(), a = r() * Math.PI * 2; if (r() * this.wide > this.r(t)) return null; const q = this.at(t, a); return this.holds(q.p, t, near) ? null : { ...q, b: typeof b === "number" ? b : b(t, a), note: typeof note === "number" ? note : note(t) }; }; }
}
/** The skin of a solid. It first finds the cells of the box that the skin passes through, and then only looks there. */
const onSolid = (f: Solid, lo: V, hi: V, b: Light, note: Light = 1): Skin => {
  const cell = Math.cbrt(((hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2])) / 14000), many = lo.map((l, k) => Math.ceil((hi[k] - l) / cell)), side = lo.map((l, k) => (hi[k] - l) / many[k]), near: V[] = [];
  for (let i = 0; i < many[0]; i++) for (let j = 0; j < many[1]; j++) for (let k = 0; k < many[2]; k++) { const p: V = [lo[0] + i * side[0], lo[1] + j * side[1], lo[2] + k * side[2]]; if (Math.abs(f([p[0] + side[0] / 2, p[1] + side[1] / 2, p[2] + side[2] / 2])) < cell * 1.25 + 0.01) near.push(p); }
  return (r) => {
    const c = near[Math.floor(r() * near.length)]; let p: V = [c[0] + r() * side[0], c[1] + r() * side[1], c[2] + r() * side[2]]; const d = f(p); if (Math.abs(d) > 0.035) return null;
    const n = slope(f, p); p = add(p, n, -d); p = add(p, n, -f(p)); return { p, f: n, b: at(b, p, n), note: at(note, p, n) };
  };
};
const egg = (c: V, r: V, b = 1, note = 1): Skin => (rnd) => { const u = ball(rnd); return { p: [c[0] + u[0] * r[0], c[1] + u[1] * r[1], c[2] + u[2] * r[2]], f: unit([u[0] / r[0], u[1] / r[1], u[2] / r[2]]), b, note }; };
/** A solid that swells and narrows along points. The last number of each is how wide it is. */
const blob = (pts: [number, number, number, number][], k: number): Solid => (p) => { let d = Infinity; for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]]; d = i ? smin(d, tube([[a[0], a[1], a[2]], [b[0], b[1], b[2]]], a[3], b[3])(p), k) : tube([[a[0], a[1], a[2]], [b[0], b[1], b[2]]], a[3], b[3])(p); } return d; };
const flip = (h: V[]): V[] => h.map((p) => [-p[0], p[1], p[2]]);
/** Fades from 1 to 0 between two values. */
const fade = (x: number, from: number, to: number) => 1 - soft((x - from) / (to - from));

/** Lays fine specks and the entries over all parts, each part with its own share. */
function organ(n: number, parts: [Skin, number][], o: { dust: number; seed: number; mirror?: number; w?: Wires; on?: Solid; room?: number; bright?: number }): Body {
  const sums: number[] = []; let sum = 0; for (const [, s] of parts) sums.push((sum += s));
  const pick: Skin = (r) => { const x = r() * sum; return parts[Math.max(0, sums.findIndex((s) => s >= x))][0](r); };
  const travel = (p: V) => len(sub(p, [0, 1, 0])), rnd = random(o.seed), seen: Spot[] = [], room = o.room ?? 1.4;
  const cover = scatter(o.dust, o.seed, (r) => { const s = pick(r); return s && r() < s.b * 2.5 ? { p: s.p, s: seen.push(s) - 1, g: s.g } : null; }, room);
  const dust = Array.from({ length: o.dust }, (_, i) => { const s = seen[cover.shade[i]]; return speck(s.p, travel(s.p), 0.58 + 0.36 * rnd(), s.b * LAMP(s.f) * (0.78 + 0.4 * rnd()), s.f); });
  const strands = o.w?.done(), loose = strands ? sprinkle(strands).map((q) => [...q.slice(0, 4), q[4], Math.min(1.2, q[5] * (o.on ? 1.25 : 1.6)), ...(o.on ? slope(o.on, [q[0], q[1], q[2]]) : [])]) : [];
  const c = scatter(n, o.seed + 1, (r) => { const s = pick(r); return s && r() < s.note ? { p: s.p, s: 0.9 } : null; }, room * 2.2);
  return { ...finish(c, strands ?? { n: 0, a: new Float32Array(), b: new Float32Array(), m: new Float32Array() }, travel, o.mirror ?? -1, null, [...dust, ...loose]), gaps: true };
}

/** Two lobes like wings on the windpipe, joined by a bridge, under the voice box. */
export function thyroid(n: number): Body {
  const half = (s: number): Solid => {
    const top = tube([[s * 0.36, -0.18, 0.04], [s * 0.45, 0.2, -0.02], [s * 0.55, 0.58, -0.09]], 0.185, 0.045), low = orb([s * 0.35, -0.33, 0.05], [0.205, 0.29, 0.18]);
    return (p) => smin(low(p), top(p), 0.16);
  };
  const L = half(1), R = half(-1), bridge = orb([0, -0.36, 0.16], [0.27, 0.105, 0.07]), horn = tube([[-0.05, -0.32, 0.16], [-0.07, -0.08, 0.19], [-0.075, 0.06, 0.18]], 0.05, 0.018);
  // The skin is a little lumpy: it is full of tiny round chambers.
  const gland: Solid = (p) => smin(smin(p[0] > 0 ? L(p) : R(p), bridge(p), 0.09), horn(p), 0.06) + 0.011 * noise(p[0] * 13, p[1] * 13, p[2] * 13) + 0.012 * noise(p[0] * 5, p[1] * 5, p[2] * 5);
  const hidden = (s: Skin): Skin => (r) => { const q = s(r); return q && gland(q.p) > 0.004 ? q : null; };
  const pipe = new Hose([[0, 0.24, -0.06], [0, -0.3, -0.08], [0, -0.8, -0.1], [0, -1.25, -0.13]], (t) => 0.175 + 0.009 * Math.cos(t * 13 * Math.PI * 2));
  // Rings that stay open at the back.
  const rings = pipe.skin((t, a) => { const f = pipe.at(t, a).f; return (Math.cos(t * 13 * Math.PI * 2) > -0.1 && f[2] > -0.55 ? 0.95 : 0.2) * fade(t, 0.66, 1); }, (t) => 0.3 * fade(t, 0.6, 0.95));
  const collar = new Hose(Array.from({ length: 13 }, (_, i): V => { const a = (i / 12) * Math.PI * 2; return [0.185 * Math.sin(a), 0.29 + 0.035 * (1 - Math.cos(a)), -0.05 + 0.2 * Math.cos(a)]; }), 0.034);
  // The voice box: two plates that meet in front like the bow of a ship, with a notch on top.
  const plate = (u: number, v: number, s: number): V => { const top = 0.95 - 0.17 * Math.exp(-((u / 0.17) ** 2)) + 0.04 * u, low = 0.41 + 0.05 * u; return [s * 0.335 * u ** 0.8, lerp(low, top, v), 0.24 + 0.05 * Math.sin(v * 2.6) * (1 - u) - 0.42 * u ** 1.25]; };
  const shield: Skin = (r) => { const u = r(), v = r(), s = r() < 0.5 ? 1 : -1, e = 0.01, p = plate(u, v, s), f = unit(cross(sub(plate(Math.min(1, u + e), v, s), plate(Math.max(0, u - e), v, s)), sub(plate(u, v + e, s), plate(u, v - e, s)))), rim = Math.min(v, 1 - v, 1 - u); return { p, f: f[2] < 0 ? [-f[0], -f[1], -f[2]] : f, b: 0.62 + 0.6 * Math.exp(-((rim / 0.035) ** 2)) + 0.4 * Math.exp(-((u / 0.05) ** 2)), note: 0.28 }; };
  const parts: [Skin, number][] = [[onSolid(gland, [-0.66, -0.7, -0.24], [0.66, 0.68, 0.32], (p) => 0.86 + 0.3 * noise(p[0] * 13, p[1] * 13, p[2] * 13)), 12.5], [hidden(rings), 2.3], [collar.skin(1, 0.3), 0.38], [hidden(shield), 1.3]];
  for (const s of [1, -1]) {
    const p = (l: V[]) => (s > 0 ? l : flip(l));
    parts.push([new Hose(p([[0.335, 0.96, -0.18], [0.35, 1.06, -0.2], [0.33, 1.16, -0.2]]), (t) => 0.032 * (1 - 0.4 * t)).skin(0.9, 0.2), 0.08], [new Hose(p([[0.33, 0.47, -0.18], [0.3, 0.38, -0.19], [0.24, 0.32, -0.17]]), 0.028).skin(0.8, 0.2), 0.06]);
    // The bone under the chin.
    parts.push([new Hose(p([[0, 1.21, 0.2], [0.15, 1.21, 0.15], [0.29, 1.24, -0.02], [0.37, 1.28, -0.2]]), (t) => 0.048 - 0.022 * t).skin(0.95, 0.3), 0.2]);
  }
  const w = new Wires(), rnd = random(31), lay = (p: V) => skin(gland, p, 0.007, 3);
  for (const s of [1, -1]) for (const [pts, wide, twigs] of [[[[0.53, 0.58, -0.02], [0.45, 0.25, 0.12], [0.38, -0.08, 0.22], [0.36, -0.42, 0.22]], 0.026, 17], [[[0.57, 0.5, -0.09], [0.59, 0.1, 0.0], [0.56, -0.25, 0.05], [0.44, -0.58, 0.04]], 0.02, 12], [[[0.44, -0.6, 0.08], [0.28, -0.46, 0.22], [0.08, -0.38, 0.25]], 0.02, 10]] as [V[], number, number][])
    w.sprout(w.run(bent(s > 0 ? pts : flip(pts), 22).map(lay), wide, wide * 0.3, 0), twigs, 0.24, rnd, 1, 0.05, lay);
  return organ(n, parts, { dust: 13500, seed: 51, mirror: 0, w, on: gland });
}

/** Both kidneys with their vessels, the glands on top of them and the way down to the bladder. */
export function kidneys(n: number): Body {
  const bean = (s: number): Solid => {
    const c = s > 0 ? 0.3 : 0.2, body = orb([0, 0, 0], [0.29, 0.5, 0.21]), dent = orb([-0.33, -0.01, 0.03], [0.17, 0.19, 0.26]);
    return (p) => { const x = p[0] * s - 0.63, y = p[1] - c, q: V = [x * 0.976 + y * 0.216, y * 0.976 - x * 0.216, p[2]]; return smax(body(q), -dent(q), 0.16) + 0.012 * noise(p[0] * 5, p[1] * 5, p[2] * 5 + s); };
  };
  const L = bean(1), R = bean(-1), both: Solid = (p) => (p[0] > 0 ? L : R)(p), cap = (s: number): Solid => blob([[s * 0.36, 0.72 + (s > 0 ? 0.1 : 0), 0, 0.05], [s * 0.5, 0.86 + (s > 0 ? 0.1 : 0), 0, 0.085], [s * 0.68, 0.79 + (s > 0 ? 0.1 : 0), 0, 0.045]], 0.06);
  const caps = [cap(1), cap(-1)], over: Solid = (p) => caps[p[0] > 0 ? 0 : 1](p) + 0.014 * noise(p[0] * 14, p[1] * 14, p[2] * 14);
  const sac: Solid = (p) => orb([0, -1.22, 0.05], [0.25, 0.2, 0.2])(p) + 0.01 * noise(p[0] * 6, p[1] * 6, p[2] * 6);
  const main = new Hose([[0.1, 1.12, -0.06], [0.1, 0.4, -0.05], [0.09, -0.35, -0.05]], 0.078), cava = new Hose([[-0.12, 1.12, 0.0], [-0.12, 0.4, 0.0], [-0.1, -0.35, -0.02]], 0.092);
  const hoses: [Hose, (t: number) => number][] = [[main, (t) => soft(t / 0.25)], [cava, (t) => soft(t / 0.25)]];
  for (const s of [1, -1]) {
    const c = s > 0 ? 0.3 : 0.2;
    hoses.push([new Hose([[s * 0.09 + 0.01, -0.33, -0.04], [s * 0.2, -0.55, 0], [s * 0.36, -0.82, 0.03]], (t) => 0.062 - 0.02 * t), (t) => fade(t, 0.35, 1)]);
    hoses.push([new Hose([[s > 0 ? 0.14 : 0.04, c + 0.08, -0.05], [s * 0.26, c + 0.05, -0.02], [s * 0.42, c + 0.02, 0.01]], 0.036), () => 1], [new Hose([[s > 0 ? 0.0 : -0.17, c + 0.0, 0.05], [s * 0.27, c - 0.03, 0.08], [s * 0.42, c - 0.03, 0.04]], 0.045), () => 1]);
    hoses.push([new Hose([[s * 0.45, c - 0.07, 0], [s * 0.36, c - 0.22, 0.02], [s * 0.32, -0.35, 0.05], [s * 0.3, -0.8, 0.07], [s * 0.17, -1.1, 0.03]], (t) => 0.026 + 0.04 * Math.exp(-((t / 0.09) ** 2))), () => 1.1]);
  }
  const w = new Wires(), rnd = random(33);
  // Inside, the vessels fan out into a cone for every part of the kidney.
  for (const s of [1, -1]) {
    const f = s > 0 ? L : R, c = s > 0 ? 0.3 : 0.2, gate: V = [s * 0.45, c, 0.01];
    for (let i = 0; i < 13; i++) {
      const a = -2.0 + (i / 12) * 4, z = 0.1 * Math.sin(i * 2.4), aim: V = [Math.cos(a) * s, Math.sin(a) * 1.5, z * 3];
      let end = gate; for (let k = 0; k < 30 && f(add(end, unit(aim), 0.02)) < -0.055; k++) end = add(end, unit(aim), 0.02);
      const l = w.run([gate, add(mixV(gate, end, 0.5), ball(rnd), 0.02), end], 0.026, 0.012, 0.5);
      for (let k = 0; k < 9; k++) { const from = l.at(0.45 + 0.5 * (k / 9)).p, to = add(end, unit([ball(rnd)[0], ball(rnd)[1], ball(rnd)[2]]), 0.13), far = f(to) > -0.02 ? skin(f, to, -0.025, 3) : to; w.run([from, add(mixV(from, far, 0.55), ball(rnd), 0.015), far], 0.0095, 0.004, 0.8); }
    }
  }
  const clear = (s: Skin): Skin => (r) => { const q = s(r); return q && both(q.p) > 0 && sac(q.p) > 0 && !hoses.some(([h], i) => i < 2 && h.holds(q.p)) ? q : null; };
  const parts: [Skin, number][] = [[onSolid(both, [-0.98, -0.4, -0.26], [0.98, 0.86, 0.26], 0.7), 16], [onSolid(over, [-0.76, 0.6, -0.12], [0.76, 1.08, 0.12], 0.95, 0.6), 1.6], [onSolid(sac, [-0.3, -1.46, -0.2], [0.3, -0.98, 0.3], 0.8, 0.8), 3]];
  hoses.forEach(([h, b], i) => parts.push([i < 2 ? h.skin((t) => 0.8 * b(t), (t) => 0.35 * b(t)) : clear(h.skin((t) => 0.95 * b(t), 0.35)), h.area * 0.75]));
  return organ(n, parts, { dust: 13500, seed: 53, mirror: 0, w });
}

/** The bag itself, the way in from above and the start of the gut. */
export function stomach(n: number): Body {
  const way: [number, number, number, number][] = [[0.24, 0.5, -0.05, 0.33], [0.33, 0.2, -0.02, 0.345], [0.3, -0.16, 0.02, 0.32], [0.14, -0.46, 0.06, 0.255], [-0.12, -0.58, 0.07, 0.19], [-0.36, -0.52, 0.04, 0.115]], bag = blob(way, 0.1);
  const inlet = tube(bent([[-0.1, 1.45, -0.12], [-0.09, 1.05, -0.12], [-0.05, 0.78, -0.08], [0.06, 0.6, -0.04]], 12), 0.082, 0.1);
  const out = tube(bent([[-0.38, -0.52, 0.04], [-0.55, -0.45, 0.0], [-0.72, -0.56, -0.05], [-0.74, -0.85, -0.06], [-0.6, -1.08, -0.05], [-0.3, -1.12, -0.03], [0.0, -1.05, -0.04]], 26), 0.115, 0.1);
  // The two tubes only count where they are.
  const all: Solid = (p) => { let d = bag(p); if (p[1] > 0.35) d = smin(d, inlet(p), 0.09); if (p[0] < 0.2 && p[1] < -0.25) d = smin(d, out(p), 0.035); return d + 0.01 * noise(p[0] * 4, p[1] * 4, p[2] * 4); };
  const mid = new Line(bent([[0.14, 0.95, -0.08], ...way.map((q): V => [q[0], q[1], q[2]])], 24), 0, 0, 0);
  // The folds run the long way round, from the way in to the way out.
  const grain = (p: V) => {
    let k = 0, best = Infinity; mid.p.forEach((q, i) => { const d = len(sub(p, q)); if (d < best) { best = d; k = i; } });
    const d = mid.at(k / 24).dir, side = unit([d[1], -d[0], 0]), o = sub(p, mid.p[k]), a = Math.atan2(o[2], o[0] * side[0] + o[1] * side[1]);
    return 0.56 + 0.62 * Math.max(-0.72, Math.sin(a * 9 + 2.2 * noise(p[0] * 2.4, p[1] * 2.4, p[2] * 2.4)));
  };
  const kept = (p: V) => (p[1] > 0.95 ? fade(p[1], 1.05, 1.42) : p[1] < -0.9 && p[0] > -0.5 ? fade(p[0], -0.38, -0.02) : 1);
  const ringed = (p: V) => 0.72 + 0.3 * Math.sin((p[1] > 0.7 ? p[1] : p[0] - p[1]) * 48);
  const isBag = (p: V) => bag(p) < 0.03;
  const w = new Wires(), rnd = random(35), lay = (p: V) => skin(all, p, 0.007, 3);
  const vessel = (pts: V[], wide: number, twigs: number, size: number) => w.sprout(w.run(bent(pts, 26).map(lay), wide, wide * 0.35, 0), twigs, size, rnd, 1, 0.05, lay);
  vessel([[0.05, 0.62, 0.1], [0.0, 0.3, 0.12], [-0.02, -0.02, 0.16], [-0.12, -0.32, 0.18], [-0.34, -0.42, 0.12]], 0.026, 15, 0.36);
  vessel([[0.62, 0.4, 0.08], [0.68, 0.05, 0.1], [0.58, -0.36, 0.14], [0.28, -0.7, 0.18], [-0.1, -0.78, 0.14], [-0.36, -0.62, 0.1]], 0.026, 19, 0.36);
  vessel([[0.04, 0.62, -0.2], [0.02, 0.2, -0.3], [-0.04, -0.2, -0.24]], 0.02, 9, 0.3);
  return organ(n, [[onSolid(all, [-0.9, -1.26, -0.4], [0.72, 1.45, 0.4], (p) => (isBag(p) ? grain(p) : ringed(p)) * kept(p), (p) => kept(p) ** 2 * (isBag(p) ? 1 : 0.6)), 1]], { dust: 14000, seed: 55, w, on: all });
}

/** Two lobes with the gall bladder under the edge. The vessels show through. */
export function liver(n: number): Body {
  const big = orb([-0.36, 0.05, -0.02], [0.66, 0.6, 0.46]), small = orb([0.42, 0.24, 0.06], [0.62, 0.3, 0.27]), tip = orb([0.86, 0.33, 0.06], [0.24, 0.13, 0.13]);
  /** Its lower edge climbs to the thin side. */
  const edge = (p: V) => (0.4 * p[0] - 0.33 - p[1] + 0.35 * (0.1 - p[2])) / 1.13;
  const all: Solid = (p) => smax(smin(smin(big(p), small(p), 0.24), tip(p), 0.16), edge(p), 0.13) + 0.016 * noise(p[0] * 3.2, p[1] * 3.2, p[2] * 3.2);
  const seam = (p: V) => Math.abs(p[0] - 0.16 + 0.12 * (p[1] - 0.2) + 0.015 * Math.sin(p[1] * 9)), bladder = blob([[-0.3, -0.62, 0.36, 0.115], [-0.26, -0.48, 0.29, 0.1], [-0.17, -0.34, 0.18, 0.045], [-0.05, -0.36, 0.08, 0.026]], 0.05);
  const w = new Wires(), rnd = random(37), gate: V = [0.02, -0.16, -0.02];
  // Vessels reach every part of it: points spread inside are joined to the nearest that is already there.
  const inside = scatter(300, 38, (r) => { const p: V = [lerp(-1, 1.08, r()), lerp(-0.66, 0.64, r()), lerp(-0.44, 0.44, r())]; return all(p) < -0.05 ? { p, s: 1 } : null; }, 4);
  const spots = Array.from({ length: 300 }, (_, i): V => [inside.pos[i * 3], inside.pos[i * 3 + 1], inside.pos[i * 3 + 2]]).sort((a, b) => len(sub(a, gate)) - len(sub(b, gate)));
  const nodes = [{ p: gate, up: -1, far: 0, load: 1 }];
  for (const p of spots) { let up = 0, best = Infinity; nodes.forEach((q, i) => { const c = len(sub(p, q.p)) + 0.32 * q.far; if (c < best) { best = c; up = i; } }); nodes.push({ p, up, far: nodes[up].far + len(sub(p, nodes[up].p)), load: 1 }); }
  for (let i = nodes.length - 1; i > 0; i--) nodes[nodes[i].up].load += nodes[i].load;
  const dirs: V[] = [[0, 1, 0]], fat = (l: number) => Math.max(0.0045, 0.04 * (l / nodes[0].load) ** 0.45);
  nodes.forEach((q, i) => { if (!i) return; const from = nodes[q.up], far = len(sub(q.p, from.p)), l = w.run(bent([from.p, add(add(mixV(from.p, q.p, 0.5), dirs[q.up], far * 0.16), ball(rnd), far * 0.07), q.p], 5), fat((q.load + from.load) / 2), fat(q.load), from.far); dirs[i] = l.end().dir; });
  const vein = new Hose([[-0.02, -0.92, -0.12], [0.0, -0.55, -0.08], [0.02, -0.2, -0.02]], 0.062), duct = new Hose([[-0.05, -0.36, 0.08], [-0.09, -0.6, 0.02], [-0.12, -0.9, -0.03]], 0.024);
  const cut = (s: Skin): Skin => (r) => { const q = s(r); return q && all(q.p) > 0 ? q : null; };
  return organ(n, [
    [onSolid(all, [-1.08, -0.78, -0.52], [1.14, 0.7, 0.52], (p) => (seam(p) < 0.018 ? 0.06 : 0.6 + 0.45 * Math.exp(-((edge(p) / 0.05) ** 2)) + (seam(p) < 0.042 ? 0.75 : 0)), (p) => (seam(p) < 0.03 ? 0 : 1)), 12],
    [cut(onSolid(bladder, [-0.44, -0.76, 0.02], [0, -0.3, 0.5], 1.1, 0.8)), 0.55], [cut(vein.skin((t) => soft(t / 0.5), 0.3)), 0.35], [cut(duct.skin((t) => fade(t, 0.5, 1), 0.2)), 0.12],
  ], { dust: 13500, seed: 57, w });
}

/** The wide gut as a frame, with the small one wound up inside it. */
export function gut(n: number): Body {
  const pouch = (long: number) => (t: number) => 0.137 * (0.84 + 0.2 * Math.abs(Math.sin(t * long * Math.PI)) ** 0.55) * (1 - 0.34 * soft((t - 0.72) / 0.2)) * Math.min(1, Math.sqrt(t / 0.02) + 0.02);
  const big = new Hose([[-0.7, -0.78, 0.02], [-0.73, -0.5, 0.02], [-0.76, -0.1, 0], [-0.75, 0.32, -0.02], [-0.66, 0.6, 0.0], [-0.38, 0.62, 0.08], [0, 0.52, 0.13], [0.38, 0.64, 0.08], [0.68, 0.78, -0.02], [0.8, 0.55, -0.04], [0.78, 0.1, -0.02], [0.77, -0.35, 0.0], [0.68, -0.7, 0.03], [0.42, -0.84, 0.08], [0.2, -0.72, 0.1], [0.04, -0.84, 0.05], [0, -1.12, -0.03], [0, -1.32, -0.05]], pouch(37), 260);
  const worm = new Hose([[-0.7, -0.74, 0.05], [-0.67, -0.94, 0.07], [-0.58, -1.05, 0.09], [-0.5, -0.98, 0.1], [-0.42, -1.07, 0.08]], (t) => 0.04 * (1 - 0.3 * t) * Math.min(1, Math.sqrt((1 - t) / 0.03) + 0.05));
  const rnd = random(39), path: V[] = [[0.12, 0.34, -0.05]], rows = 7;
  // Rows that sag and lean, each a little different, so it looks grown and not folded.
  for (let k = 0; k < rows; k++) {
    const y = 0.23 - k * 0.142, s = k % 2 ? 1 : -1, wide = 0.5 - 0.02 * Math.abs(k - 2.5) - (k === rows - 1 ? 0.12 : 0);
    for (const f of [-1, -0.62, -0.2, 0.22, 0.62, 1]) path.push([s * f * wide + 0.03 * (rnd() - 0.5), y + 0.052 * Math.sin(f * 4.4 + k * 1.9) + 0.02 * (rnd() - 0.5) - (Math.abs(f) === 1 ? f * 0.03 : 0), 0.1 + 0.075 * Math.cos(f * 3.2 + k * 2.1) + 0.04 * (rnd() - 0.5)]);
  }
  path.push([-0.45, -0.72, 0.04], [-0.62, -0.62, 0.02]);
  const small = new Hose(path, (t) => 0.071 * (1 + 0.045 * Math.sin(t * 420)), 330), tail = (t: number) => fade(t, 0.955, 1);
  const free = (s: Skin, of: Hose[]): Skin => (r) => { const q = s(r); return q && !of.some((h) => h.holds(q.p)) ? q : null; };
  const crease = (t: number) => Math.abs(Math.sin(t * 37 * Math.PI)), band = (a: number) => Math.abs(Math.cos(a * 1.5));
  return organ(n, [
    [big.skin((t, a) => (0.42 + 0.62 * crease(t) ** 0.7 + (band(a) > 0.985 ? 0.45 : 0)) * tail(t), (t) => tail(t)), big.area * 0.92],
    [free(small.skin((t) => 0.7 + 0.35 * Math.sin(t * 420)), [big]), small.area * 0.85], [worm.skin((t) => (t < 0.06 ? 0 : 1), 0.5), worm.area],
  ], { dust: 16000, seed: 59, room: 1.6 });
}

/** The snail that hears, the three arches that feel which way is up, and the nerve that leaves them. */
export function ear(n: number): Body {
  const hub: V = [-0.24, 0.02, 0], axis = unit([0.3, -0.14, 0.94]), x = unit(cross([0, 1, 0], axis)), y = cross(axis, x), eye: V = [0.45, -0.3, 0.02], TURNS = 2.65;
  const coil: V[] = [[-0.16, -0.04, 0.02]];
  for (let i = 0; i <= 46; i++) { const f = i / 46, a = Math.PI * 0.86 - f * TURNS * Math.PI * 2, r = 0.5 * (1 - f) ** 0.95 + 0.02; coil.push(add(add(add(eye, x, r * Math.cos(a)), y, r * Math.sin(a)), axis, 0.5 * f - 0.05)); }
  const snail = new Hose(coil, (t) => lerp(0.135, 0.052, t ** 0.7) * Math.min(1, Math.sqrt((1 - t) / 0.015) + 0.05), 300);
  const loops: Hose[] = [], bulge = (at: number) => (t: number) => 0.05 + 0.05 * Math.exp(-(((t - at) / 0.055) ** 2));
  const arch = (d: V, up: V, c: V, r: number, from: number, to: number, first: V, last: V, swell: number) => { const pts: V[] = [first]; for (let i = 0; i <= 14; i++) { const a = lerp(from, to, i / 14); pts.push(add(add(c, d, r * Math.cos(a)), up, r * Math.sin(a))); } loops.push(new Hose([...pts, last], bulge(swell), 90)); };
  // Two arches stand upright and share one leg. The third lies flat.
  const A = unit([-0.35, 0, 0.94]), B = unit([-0.94, 0, -0.35]), leg: V = add(hub, [-0.05, 0.12, -0.04]), F = unit([-0.96, 0.08, 0.26]), G = unit(cross([0.08, 1, 0], F));
  arch(A, [0, 1, 0], add(add(hub, A, 0.32), [0, 1, 0], 0.5), 0.34, Math.PI, -0.62 * Math.PI, leg, add(hub, A, 0.12), 0.93);
  arch(B, [0, 1, 0], add(add(hub, B, 0.36), [0, 1, 0], 0.42), 0.35, Math.PI, -0.62 * Math.PI, leg, add(hub, B, 0.12), 0.93);
  arch(F, G, add(add(hub, F, 0.44), [0, 1, 0], 0.0), 0.29, 0.86 * Math.PI, -0.86 * Math.PI, add(hub, G, 0.08), add(hub, G, -0.08), 0.07);
  const room = blob([[-0.34, 0.1, 0, 0.13], [-0.22, -0.02, 0.01, 0.155], [-0.1, -0.08, 0.02, 0.13]], 0.06), hollow = [snail, ...loops];
  const w = new Wires(), rnd = random(41), knot: V = [0.5, -0.55, -0.32];
  // Fibres leave the snail all along its turns, and a few come from the arches.
  for (let i = 0; i < 42; i++) { const s = snail.l.at(0.1 + 0.86 * (i / 42)).p, c = add(eye, axis, -0.12), a = i * 2.4, q = 0.05 * Math.sqrt(rnd()), o = add(add([0, 0, 0], x, q * Math.cos(a)), y, q * Math.sin(a)); w.run([mixV(s, c, 0.8), add(c, o, 1), add(knot, o, 1), add([0.78, -0.78, -0.42], o, 1.1), add([1.08, -0.98, -0.5], o, 1.5)], 0.007, 0.0025, 0.4); }
  for (let i = 0; i < 16; i++) { const from = i % 4 ? loops[(i % 4) - 1].l.at(i % 4 === 3 ? 0.07 : 0.93).p : hub, o = add([0, 0, 0], ball(rnd), 0.045); w.run([from, add(add(hub, [0.1, -0.2, -0.16]), o), add([0.32, -0.46, -0.3], o), add([0.78, -0.74, -0.42], o), add([1.08, -0.93, -0.5], o, 1.3)], 0.007, 0.0025, 0.4); }
  const out = (s: Skin, own?: Hose): Skin => (r) => { const q = s(r); return q && (own === undefined || room(q.p) > 0.004) && !hollow.some((h) => h !== own && h.holds(q.p)) ? q : null; };
  const parts: [Skin, number][] = [[out(snail.clean(0.12, (t) => 0.7 + 0.4 * Math.sin(t * 260)), snail), snail.area * 0.8], [out(onSolid(room, [-0.55, -0.32, -0.24], [0.1, 0.32, 0.26], 0.85)), 0.55]];
  for (const h of loops) parts.push([out(h.skin(0.95), h), h.area * 0.8]);
  return organ(n, parts, { dust: 14000, seed: 61, w });
}

/** Makes a solid the first time it is asked for: the tools it needs are only ready after this file has loaded. */
const late = (make: () => Solid): Solid => { let f: Solid | null = null; return (p) => (f ??= make())(p); };
const SKULL = 2.35, inSkull = (p: V): V => [Math.abs(p[0]) / SKULL, p[1] / SKULL + 0.93, p[2] / SKULL];
const SOCKETS = late(() => { const eye = tube([[0.112, 0.888, 0.45], [0.142, 0.88, 0.4], [0.115, 0.89, 0.26]], 0.077, 0.055), nose = blob([[0, 0.848, 0.45, 0.016], [0.018, 0.768, 0.45, 0.037], [0.014, 0.768, 0.34, 0.032]], 0.02); return (p) => Math.min(eye(p), nose(p)); });
const arc = (a: number, y: number, r = 1): V => [0.112 * r * Math.sin(a), y, 0.275 + 0.115 * r * Math.cos(a)];
export const skullSolid = late(() => {
  const dome = orb([0, 1.045, -0.02], [0.312, 0.29, 0.4]), brow = orb([0, 0.99, 0.2], [0.25, 0.14, 0.19]), nape = orb([0, 0.9, -0.2], [0.22, 0.17, 0.2]), temple = orb([0.35, 0.93, 0.19], [0.1, 0.13, 0.12]);
  const mask = orb([0, 0.87, 0.24], [0.215, 0.165, 0.15]), upper = blob([[0.1, 0.8, 0.31, 0.075], [0.07, 0.74, 0.33, 0.06], [0.05, 0.69, 0.325, 0.055]], 0.05), gumTop = blob([[...arc(1.45, 0.685, 0.86), 0.03], [...arc(0.9, 0.685, 0.88), 0.034], [...arc(0.4, 0.685, 0.88), 0.034], [...arc(0, 0.685, 0.88), 0.034]], 0.03);
  const cheek = tube(bent([[0.16, 0.808, 0.315], [0.226, 0.812, 0.265], [0.283, 0.835, 0.13], [0.285, 0.86, -0.02]], 10), 0.04, 0.02), ridge = tube(bent([[0.03, 0.962, 0.378], [0.12, 0.972, 0.372], [0.214, 0.935, 0.29]], 8), 0.026), rim = tube(bent([[0.214, 0.935, 0.29], [0.228, 0.875, 0.27], [0.205, 0.815, 0.29]], 6), 0.026), bridge = tube([[0, 0.95, 0.385], [0, 0.865, 0.418]], 0.026, 0.02);
  const jaw = blob([[0.256, 0.83, 0.02, 0.023], [0.236, 0.69, 0.04, 0.034], [0.196, 0.588, 0.1, 0.034], [0.122, 0.54, 0.27, 0.035], [0.055, 0.522, 0.355, 0.042], [0, 0.52, 0.365, 0.044]], 0.05), gum = blob([[0.165, 0.605, 0.18, 0.028], [...arc(1.0, 0.587, 0.88), 0.032], [...arc(0.45, 0.582, 0.88), 0.034], [...arc(0, 0.58, 0.88), 0.034]], 0.05), prong = blob([[0.2, 0.62, 0.12, 0.024], [0.218, 0.7, 0.115, 0.024], [0.228, 0.79, 0.13, 0.012]], 0.04);
  return (P) => {
    const p = inSkull(P); let d = smin(smin(dome(p), brow(p), 0.1), nape(p), 0.12); d = smax(d, -temple(p), 0.07);
    if (p[1] > 1.06 || p[2] < -0.12) return Math.max(d, 0.775 - p[1]) * SKULL * 0.8;
    d = smin(smin(d, mask(p), 0.06), upper(p), 0.05); d = smin(d, gumTop(p), 0.045);
    // Below the ears it is hollow behind the face.
    d = smax(d, p[2] < 0.12 ? 0.775 - p[1] - 0.05 * p[2] : 0.655 - p[1], 0.03);
    for (const part of [cheek, ridge, rim, bridge]) d = smin(d, part(p), 0.05);
    d = smax(d, -SOCKETS(p), 0.022);
    return Math.min(d, p[1] > 0.9 ? 1 : smin(smin(jaw(p), gum(p), 0.05), prong(p), 0.05)) * SKULL * 0.8;
  };
});
/** A skull with its teeth. The seams between the bones stay dark. */
export function skullForm(n: number): Body {
  const Z = SKULL;
  /** The three seams on top: across, along and at the back. */
  const seam = (p: V) => { if (p[1] < 0.98) return 1; const z = 0.012 * Math.sin(p[0] * 95) + 0.008 * Math.sin(p[1] * 120); return Math.min(Math.abs(p[2] - 0.13 + (1.34 - p[1]) * 0.12 + z), p[2] < 0.13 && p[2] > -0.3 ? p[0] + Math.abs(z) * 0.5 : 1, Math.abs(p[2] + 0.3 + (1.2 - p[1]) * 0.32 + z)); };
  const shade = (P: V, f: V) => { const p = inSkull(P), hole = p[2] > 0.2 && p[1] < 1 ? SOCKETS(p) : 1; return hole < 0.004 ? 0 : seam(p) < 0.0045 ? 0.12 : 0.34 + 0.72 * Math.max(0, f[0] * -0.4 + f[1] * 0.5 + f[2] * 0.77) ** 1.6 + 0.7 * Math.exp(-(((hole - 0.012) / 0.016) ** 2)) + (p[1] < 0.72 && p[2] > 0.2 && p[1] > 0.595 ? -0.4 : 0) + 0.1 * noise(P[0] * 6, P[1] * 6, P[2] * 6); };
  const teeth: [Skin, number][] = [];
  for (let k = 0; k < 7; k++) for (const s of [1, -1]) for (const up of [1, 0]) {
    const a = 0.1 + k * 0.2, wide = [0.0125, 0.0105, 0.0115, 0.011, 0.0115, 0.0135, 0.013][k], c = arc(a, up ? 0.642 : 0.614, up ? 1.03 : 0.99);
    teeth.push([egg([c[0] * s * Z, (c[1] - 0.93) * Z, c[2] * Z], [wide * Z, 0.0165 * Z, 0.012 * Z], 1.5, 0.25), 0.075]);
  }
  // The face is drawn finer than the smooth dome over it.
  const finer = (s: Skin): Skin => (r) => { const q = s(r); if (q) { const p = inSkull(q.p); q.g = lerp(0.72, 1.15, Math.max(soft((p[1] - 0.96) / 0.08), soft((0.14 - p[2]) / 0.12))); } return q; };
  return organ(n, [[finer(onSolid(skullSolid, [-0.8, -1.12, -1.05], [0.8, 1.02, 1.1], shade, (P, f) => (shade(P, f) < 0.2 ? 0 : 1))), 9], ...teeth], { dust: 16000, seed: 63, mirror: 0, room: 1.8 });
}

/** All twenty-seven bones of a hand, with the nerves that run up to the fingertips. */
export function hand(n: number): Body {
  const bone = (a: V, b: V, mid: number, k0: number, k1: number) => { const m = add(mixV(a, b, 0.5), [0, 0, 1], 0.012); return new Hose([a, m, b], (t) => (mid + (k0 - mid) * Math.exp(-((t / 0.13) ** 2)) + (k1 - mid) * Math.exp(-(((1 - t) / 0.11) ** 2))) * Math.min(1, Math.sqrt(t / 0.035), Math.sqrt((1 - t) / 0.035)) + 0.002, 36); };
  const bones: Hose[] = [], w = new Wires(), rnd = random(43), tips: V[][] = [];
  // From the first finger to the little one: where it starts, which way it points and how long its bones are.
  const FINGERS: [number, number, number, number[]][] = [[-0.215, -0.2, -0.14, [0.55, 0.36, 0.225, 0.165]], [-0.07, -0.18, -0.035, [0.54, 0.4, 0.265, 0.175]], [0.075, -0.2, 0.065, [0.49, 0.375, 0.25, 0.17]], [0.205, -0.25, 0.18, [0.45, 0.295, 0.175, 0.15]]];
  for (const [i, [x, y, lean, long]] of FINGERS.entries()) {
    let p: V = [x, y, 0.02 - 0.03 * Math.abs(i - 1.2)], bend = 0.02; const way = [p];
    long.forEach((l, k) => { const a = lean * (0.55 + 0.35 * k), q = add(p, unit([Math.sin(a), Math.cos(a), bend]), l), thick = (i === 3 ? 0.86 : 1) * [0.032, 0.029, 0.026, 0.021][k]; bones.push(bone(p, q, thick, thick * [1.65, 1.75, 1.6, 1.55][k], thick * [1.9, 1.45, 1.4, 1.25][k])); p = add(q, unit(sub(q, p)), 0.016); way.push(p); bend += 0.12; });
    tips.push(way);
  }
  let p: V = [-0.27, -0.34, 0.07]; const way = [p];
  for (const [k, [l, a]] of ([[0.38, 0.86], [0.27, 0.66], [0.2, 0.5]] as const).entries()) { const q = add(p, unit([-Math.sin(a), Math.cos(a), 0.12]), l), t = [0.037, 0.033, 0.026][k]; bones.push(bone(p, q, t, t * 1.6, t * [1.55, 1.4, 1.2][k])); p = add(q, unit(sub(q, p)), 0.016); way.push(p); }
  tips.push(way);
  const radius = new Hose([[-0.17, -0.62, 0], [-0.17, -0.85, 0], [-0.15, -1.55, 0]], (t) => 0.062 + 0.08 * Math.exp(-((t / 0.17) ** 2)) * Math.min(1, Math.sqrt(t / 0.03) + 0.1)), ulna = new Hose([[0.14, -0.66, 0], [0.145, -0.85, 0], [0.15, -1.55, 0]], (t) => 0.05 + 0.032 * Math.exp(-((t / 0.13) ** 2)) * Math.min(1, Math.sqrt(t / 0.03) + 0.1));
  const wrist: [V, V][] = [[[-0.255, -0.4, 0.03], [0.07, 0.062, 0.06]], [[-0.14, -0.285, 0.0], [0.062, 0.058, 0.06]], [[-0.01, -0.33, 0.01], [0.07, 0.115, 0.07]], [[0.135, -0.325, 0.02], [0.078, 0.078, 0.066]], [[-0.17, -0.5, 0.02], [0.075, 0.062, 0.062]], [[-0.02, -0.525, 0.0], [0.074, 0.062, 0.064]], [[0.115, -0.47, 0.01], [0.062, 0.06, 0.06]], [[0.15, -0.475, 0.085], [0.045, 0.045, 0.04]]];
  // One nerve runs up each side of every finger.
  for (const [i, l] of tips.entries()) for (const s of [1, -1]) { const from: V = [i > 2 && i < 4 ? 0.1 : -0.04, -1.5, 0.09], off = 0.058; w.sprout(w.run([from, [from[0], -0.95, 0.1], [lerp(from[0], l[0][0], 0.45), -0.52, 0.1], ...l.map((q, k): V => [q[0] + s * off * (k ? 1 - 0.12 * k : 0.3), q[1] + (k === l.length - 1 ? -0.03 : 0), q[2] + 0.055])], 0.008, 0.003, 0), 7, 0.07, rnd, 0, 0.4); }
  const parts: [Skin, number][] = bones.map((h): [Skin, number] => [h.skin((t) => 0.85 + 0.25 * Math.max(Math.exp(-((t / 0.13) ** 2)), Math.exp(-(((1 - t) / 0.12) ** 2)))), h.area]);
  for (const [c, r] of wrist) parts.push([egg(c, r, 0.95), 0.16]);
  for (const h of [radius, ulna]) parts.push([h.skin((t) => 0.95 * fade(t, 0.3, 0.97), (t) => fade(t, 0.25, 0.85)), h.area * 0.7]);
  return organ(n, parts, { dust: 12000, seed: 65, w });
}
