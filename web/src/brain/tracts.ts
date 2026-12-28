import type { Ground } from "./ground.ts";

/** Points along each connection. */
const P = 15;
/** Cells along each side of the box they are gathered in. */
const N = 44;

export interface Tracts { /** Both ends of every short piece, six numbers each. */ line: Float32Array; /** How far along the connection each end of a piece is. */ along: Float32Array; /** Which connection a piece belongs to. */ pieces: number }

/** Connections that go straight from one entry to the other. */
export function direct(at: Float32Array, pairs: number[]): Tracts {
  const n = pairs.length / 2, m = P - 1, line = new Float32Array(n * m * 6), along = new Float32Array(n * m * 2);
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) for (let e = 0; e < 2; e++) {
    const t = (k + e) / m, o = i * m + k; along[o * 2 + e] = t;
    for (let c = 0; c < 3; c++) { const a = at[pairs[i * 2] * 3 + c]; line[o * 6 + e * 3 + c] = a + (at[pairs[i * 2 + 1] * 3 + c] - a) * t; }
  }
  return { line, along, pieces: m };
}
/** Two lots of connections in one, the second behind the first. */
export function joined(a: Tracts, b: Tracts): Tracts {
  const one = (x: Float32Array, y: Float32Array) => { const out = new Float32Array(x.length + y.length); out.set(x); out.set(y, x.length); return out; };
  return b.line.length ? { line: one(a.line, b.line), along: one(a.along, b.along), pieces: a.pieces } : a;
}

/**
 * Gathers connections into bundles, the way fibres run in a real brain. Each one starts straight and is drawn a little
 * at a time to where most others pass, so lines with a common way share it. One step at a time, so nothing waits for it.
 * On a body with gaps they keep to the `ground`.
 */
export function* tracts(at: Float32Array, pairs: number[], ground?: Ground): Generator<null, Tracts> {
  const n = pairs.length / 2, p = new Float32Array(n * P * 3), q = new Float32Array(n * P * 3);
  for (let i = 0; i < n; i++) {
    const a = pairs[i * 2] * 3, b = pairs[i * 2 + 1] * 3;
    for (let k = 0; k < P; k++) for (let c = 0; c < 3; c++) p[(i * P + k) * 3 + c] = at[a + c] + (at[b + c] - at[a + c]) * (k / (P - 1));
    if (!ground) continue;
    if (i % 8 === 7) yield null;
    const way = ground.way(at, a, b); if (!way || way.length < 9) continue;
    // The way over the body, with the points spread evenly along it.
    const run = [at[a], at[a + 1], at[a + 2], ...way.slice(3, -3), at[b], at[b + 1], at[b + 2]], far = [0];
    for (let o = 3; o < run.length; o += 3) far.push(far[far.length - 1] + Math.hypot(run[o] - run[o - 3], run[o + 1] - run[o - 2], run[o + 2] - run[o - 1]));
    for (let k = 1, s = 0; k < P - 1; k++) {
      const want = (far[far.length - 1] * k) / (P - 1); while (s < far.length - 2 && far[s + 1] < want) s++;
      const f = (want - far[s]) / (far[s + 1] - far[s] || 1); for (let c = 0; c < 3; c++) p[(i * P + k) * 3 + c] = run[s * 3 + c] + (run[s * 3 + 3 + c] - run[s * 3 + c]) * f;
    }
  }
  yield null;
  let low = [Infinity, Infinity, Infinity], span = 0;
  { const high = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { const c = i % 3; if (p[i] < low[c]) low[c] = p[i]; if (p[i] > high[c]) high[c] = p[i]; } span = Math.max(...high.map((h, c) => h - low[c])) || 1; low = low.map((l, c) => (l + high[c]) / 2 - span / 2); }
  const cell = span / (N - 6), heat = new Float32Array(N ** 3), tmp = new Float32Array(N ** 3), step = [N * N, N, 1];
  const place = (v: number, c: number) => (v - low[c]) / cell + 2.5;
  const STEPS = 11;
  for (let s = 0; s < STEPS; s++) {
    heat.fill(0);
    for (let i = 0; i < n; i++) for (let k = 1; k < P - 1; k++) {
      const o = (i * P + k) * 3; heat[Math.round(place(p[o], 0)) * step[0] + Math.round(place(p[o + 1], 1)) * step[1] + Math.round(place(p[o + 2], 2))]++;
    }
    // Wide at first, to find the main ways, and narrower towards the end.
    for (let r = 0; r < (s < 5 ? 3 : s < 9 ? 2 : 1); r++) for (const d of step) {
      for (let j = d; j < heat.length - d; j++) tmp[j] = heat[j - d] * 0.25 + heat[j] * 0.5 + heat[j + d] * 0.25;
      heat.set(tmp);
    }
    yield null;
    const pull = cell * (ground ? 0.2 : 0.7) * 0.9 ** s;
    for (let i = 0; i < n; i++) {
      if (i % 500 === 499) yield null;
      const e = i * P * 3, long = Math.hypot(p[e] - p[e + P * 3 - 3], p[e + 1] - p[e + P * 3 - 2], p[e + 2] - p[e + P * 3 - 1]);
      for (let k = 1; k < P - 1; k++) {
        const o = e + k * 3, x = place(p[o], 0), y = place(p[o + 1], 1), z = place(p[o + 2], 2);
        const X = Math.max(1, Math.min(N - 3, Math.floor(x))), Y = Math.max(1, Math.min(N - 3, Math.floor(y))), Z = Math.max(1, Math.min(N - 3, Math.floor(z))), fx = x - X, fy = y - Y, fz = z - Z;
        const j = X * step[0] + Y * step[1] + Z;
        let gx = 0, gy = 0, gz = 0;
        for (let v = 0; v < 8; v++) {
          const a = v & 1, b = (v >> 1) & 1, c = v >> 2, w = (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz), h = j + a * step[0] + b * step[1] + c;
          gx += w * (heat[h + step[0]] - heat[h - step[0]]); gy += w * (heat[h + step[1]] - heat[h - step[1]]); gz += w * (heat[h + 1] - heat[h - 1]);
        }
        // Only sideways: pulled along itself, a line would bunch up into a knot.
        const tx = p[o + 3] - p[o - 3], ty = p[o + 4] - p[o - 2], tz = p[o + 5] - p[o - 1], tt = tx * tx + ty * ty + tz * tz || 1, on = (gx * tx + gy * ty + gz * tz) / tt;
        gx -= on * tx; gy -= on * ty; gz -= on * tz;
        // The middle is free to move, the ends stay with their dots. Short lines hardly move at all.
        const m = Math.hypot(gx, gy, gz) + 1.5, free = Math.sin((k / (P - 1)) * Math.PI) ** 0.6 * Math.min(1, long / (cell * 7)) * pull / m;
        q[o] = p[o] + gx * free; q[o + 1] = p[o + 1] + gy * free; q[o + 2] = p[o + 2] + gz * free;
      }
      for (let c = 0; c < 3; c++) { q[e + c] = p[e + c]; q[e + P * 3 - 3 + c] = p[e + P * 3 - 3 + c]; }
      // Smoothed after every step, so a bundle bends and never kinks.
      for (let r = 0; r < 2; r++) for (let k = 1; k < P - 1; k++) for (let c = 0; c < 3; c++) { const o = e + k * 3 + c; q[o] = q[o] * 0.5 + (q[o - 3] + q[o + 3]) * 0.25; }
      if (ground) for (let k = 1; k < P - 1; k++) ground.back(q, e + k * 3);
    }
    p.set(q);
    yield null;
  }
  const line = new Float32Array(n * (P - 1) * 6), along = new Float32Array(n * (P - 1) * 2);
  for (let i = 0, w = 0; i < n; i++) for (let k = 0; k < P - 1; k++, w++) {
    for (let c = 0; c < 6; c++) line[w * 6 + c] = p[(i * P + k) * 3 + c];
    along[w * 2] = k / (P - 1); along[w * 2 + 1] = (k + 1) / (P - 1);
  }
  return { line, along, pieces: P - 1 };
}
