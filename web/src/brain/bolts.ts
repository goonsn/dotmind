import { type Tracts } from "./tracts.ts";
import { random } from "./shape.ts";

/** Connections as lightning. Every piece is short and straight; `from` says where each connection's pieces start. */
export interface Bolts {
  line: Float32Array;
  /** For both ends of every piece: how far along the connection, and how strong it is there. A fork fades out towards its tip. */
  along: Float32Array; force: Float32Array;
  /** Which connection each piece is part of. */
  of: Uint32Array;
  from: Uint32Array;
  /** How far each connection reaches. */
  long: Float32Array;
}

/** Connections left smooth. They lean towards the common ways without being squeezed into them, and bend evenly from end to end. With `keep` they stay on the way they were given. */
export function strands({ line, pieces }: Tracts, keep = false): Bolts {
  const n = line.length / 6 / pieces, fine = 2, m = pieces * fine, all = n * m, out = new Float32Array(all * 6), along = new Float32Array(all * 2), of = new Uint32Array(all), from = new Uint32Array(n + 1), long = new Float32Array(n);
  const p = new Float32Array((m + 1) * 3), q = new Float32Array((m + 1) * 3);
  for (let i = 0; i < n; i++) {
    const o = i * pieces * 6, end = o + (pieces - 1) * 6 + 3;
    for (let k = 0; k <= m; k++) { const t = k / m, s = Math.min(pieces - 1, Math.floor(k / fine)), f = k / fine - s; for (let c = 0; c < 3; c++) { const a = line[o + s * 6 + c], b = line[o + s * 6 + 3 + c], straight = line[o + c] + (line[end + c] - line[o + c]) * t; p[k * 3 + c] = keep ? a + (b - a) * f : straight + (a + (b - a) * f - straight) * 0.62; } }
    for (let r = 0; r < (keep ? 3 : 26); r++) { for (let k = 3; k < m * 3; k++) q[k] = p[k] * 0.5 + (p[k - 3] + p[k + 3]) * 0.25; for (let k = 3; k < m * 3; k++) p[k] = q[k]; }
    for (let k = 0; k < m; k++) {
      const w = i * m + k; for (let c = 0; c < 6; c++) out[w * 6 + c] = p[k * 3 + c];
      along[w * 2] = k / m; along[w * 2 + 1] = (k + 1) / m; of[w] = i;
      long[i] += Math.hypot(p[k * 3 + 3] - p[k * 3], p[k * 3 + 4] - p[k * 3 + 1], p[k * 3 + 5] - p[k * 3 + 2]);
    }
  }
  for (let i = 0; i <= n; i++) from[i] = i * m;
  return { line: out, along, force: new Float32Array(all * 2).fill(1), of, from, long };
}

/** Breaks smooth connections into jagged bolts with forks. The same connection always breaks the same way, so nothing jumps about. */
export function* bolts({ line, pieces }: Tracts): Generator<null, Bolts> {
  const n = line.length / 6 / pieces, out: number[] = [], along: number[] = [], force: number[] = [], of: number[] = [], from = new Uint32Array(n + 1), reach = new Float32Array(n);
  const at = (i: number, t: number, c: number) => { const k = Math.min(pieces - 1, Math.floor(t * pieces)), f = t * pieces - k, o = (i * pieces + k) * 6 + c; return line[o] + (line[o + 3] - line[o]) * f; };
  for (let i = 0; i < n; i++) {
    from[i] = of.length;
    const rnd = random(i * 131 + 7), odd = () => rnd() * 2 - 1;
    let long = 0; for (let k = 0; k < pieces; k++) { const o = (i * pieces + k) * 6; long += Math.hypot(line[o + 3] - line[o], line[o + 4] - line[o + 1], line[o + 5] - line[o + 2]); }
    // Halved again and again, and every new middle is knocked sideways by a share of its length.
    reach[i] = long;
    const deep = long < 0.04 ? 1 : long < 0.09 ? 2 : long < 0.2 ? 3 : long < 0.45 ? 4 : 5, m = 2 ** deep, off = new Float32Array((m + 1) * 3);
    for (let s = m; s > 1; s /= 2) for (let k = s / 2; k < m; k += s) for (let c = 0; c < 3; c++) off[k * 3 + c] = (off[(k - s / 2) * 3 + c] + off[(k + s / 2) * 3 + c]) / 2 + odd() * 0.15 * long * (s / m) ** 0.76;
    const p = new Float32Array((m + 1) * 3), when = new Float32Array(m + 1);
    for (let k = 0; k <= m; k++) { when[k] = k === 0 || k === m ? k / m : (k + odd() * 0.3) / m; for (let c = 0; c < 3; c++) p[k * 3 + c] = at(i, when[k], c) + off[k * 3 + c]; }
    const put = (a: ArrayLike<number>, b: ArrayLike<number>, t0: number, t1: number, f0: number, f1: number) => { out.push(a[0], a[1], a[2], b[0], b[1], b[2]); along.push(t0, t1); force.push(f0, f1); of.push(i); };
    for (let k = 0; k < m; k++) put(p.subarray(k * 3, k * 3 + 3), p.subarray(k * 3 + 3, k * 3 + 6), when[k], when[k + 1], 1, 1);
    // Forks leave it at a kink, run on roughly the same way and die out.
    for (let q = 0; q < (deep < 3 ? 0 : deep === 3 ? 1 : deep === 4 ? 2 : 3); q++) {
      const k = 1 + Math.floor(rnd() * (m - 2)), far = long * (0.12 + 0.24 * rnd()), steps = 5;
      let v = [0, 1, 2].map((c) => p[(k + 1) * 3 + c] - p[(k - 1) * 3 + c]); let l = Math.hypot(...v) || 1; v = v.map((x) => x / l + odd() * 0.85); l = Math.hypot(...v) || 1;
      let a = [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]];
      for (let j = 0; j < steps; j++) { const b = a.map((x, c) => x + ((v[c] / l) * 0.8 + odd() * 0.62) * (far / steps)); put(a, b, when[k] + (j / steps) * 0.12, when[k] + ((j + 1) / steps) * 0.12, 0.75 * (1 - j / steps), 0.75 * (1 - (j + 1) / steps)); a = b; }
    }
    if (i % 60 === 59) yield null;
  }
  from[n] = of.length;
  return { line: Float32Array.from(out), along: Float32Array.from(along), force: Float32Array.from(force), of: Uint32Array.from(of), from, long: reach };
}
