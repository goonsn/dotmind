/** Lightning that leaves one point, forks on its way and ends in every dot it is meant for. */
export interface Charge {
  /** Two ends for every piece. */
  line: Float32Array;
  /** For each piece: how far from the start it begins and ends (0 to 1), how strong it is, and which arm it belongs to (0 to 1). */
  run: Float32Array;
  /** When the lightning gets to each dot, 0 to 1. */
  met: Map<number, number>;
}
type At = [number, number, number];
const MOST = 1400;

export function charge(from: At, ids: number[], pos: ArrayLike<number>, flat: boolean): Charge {
  let r = 9;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  const line: number[] = [], run: number[] = [], met = new Map<number, number>(), of = (i: number): At => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  const far = (a: At, b: At) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), mix = (a: At, b: At, t: number): At => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  /** One jagged way from a to b. Says how long the whole way is at its end. */
  const bolt = (a: At, b: At, way: number, force: number, arm: number) => {
    const l = far(a, b); if (l < 1e-5) return way;
    const n = Math.max(2, Math.min(18, Math.round(l / 0.034))), d: At = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
    // Two directions across it.
    let s: At = [-d[1], d[0], 0]; const q = Math.hypot(s[0], s[1]); s = q > 0.05 ? [s[0] / q, s[1] / q, 0] : [1, 0, 0];
    const u: At = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
    let was = a, lean = 0;
    for (let k = 1; k <= n; k++) {
      const t = k / n, hold = Math.sin(t * Math.PI) ** 0.5, step = (l / n) * 0.62;
      lean = lean * 0.55 + (rnd() * 2 - 1) * step;
      const x = k === n ? 0 : lean * hold, z = k === n || flat ? 0 : (rnd() * 2 - 1) * step * hold, m = mix(a, b, t), at: At = [m[0] + s[0] * x + u[0] * z, m[1] + s[1] * x + u[1] * z, m[2] + s[2] * x + u[2] * z];
      line.push(...was, ...at); run.push(way + (l * (k - 1)) / n, way + l * t, force, arm); was = at;
      // Now and then a small fork that leads nowhere.
      if (force > 0.7 && k < n - 1 && rnd() < 0.2) { const side = rnd() < 0.5 ? 1 : -1, e = l / n * (1.2 + rnd()), tip: At = [at[0] + (d[0] + s[0] * side) * e * 0.7, at[1] + (d[1] + s[1] * side) * e * 0.7, at[2] + d[2] * e * 0.7]; line.push(...at, ...tip); run.push(way + l * t, way + l * t + e, force * 0.4, arm); }
    }
    return way + l;
  };
  // Of very many dots every so manieth gets its own way. The others light up along with their neighbour.
  const every = Math.max(1, ids.length / MOST), own = Array.from({ length: Math.min(ids.length, MOST) }, (_, k) => ids[Math.floor(k * every)]);
  /** Shares the dots out among a few forks, each ahead of its own bunch, until few are left. */
  const fork = (a: At, list: number[], way: number, depth: number, arm: number) => {
    if (list.length <= 3 || depth > 9) { for (const i of list) met.set(i, bolt(a, of(i), way, depth ? 0.5 : 0.9, arm)); return; }
    const many = depth ? Math.min(3, Math.ceil(list.length / 3)) : Math.min(6, Math.max(2, Math.ceil(Math.sqrt(list.length) / 2.4)));
    const mids: At[] = [of(list[Math.floor(rnd() * list.length)])];
    while (mids.length < many) { let best = list[0], d = -1; for (let t = 0; t < 40; t++) { const i = list[Math.floor(rnd() * list.length)], p = of(i), m = Math.min(...mids.map((q) => far(p, q))); if (m > d) { d = m; best = i; } } mids.push(of(best)); }
    let parts: number[][] = [];
    for (let turn = 0; turn < 3; turn++) {
      parts = mids.map(() => []);
      for (const i of list) { const p = of(i); let b = 0, l = Infinity; mids.forEach((q, k) => { const e = far(p, q); if (e < l) { l = e; b = k; } }); parts[b].push(i); }
      parts.forEach((part, k) => { if (!part.length) return; const m: At = [0, 0, 0]; for (const i of part) { const p = of(i); m[0] += p[0]; m[1] += p[1]; m[2] += p[2]; } mids[k] = [m[0] / part.length, m[1] / part.length, m[2] / part.length]; });
    }
    const whole = parts.filter((x) => x.length).length;
    parts.forEach((part, k) => {
      if (!part.length) return;
      const own = depth ? arm + ((k + 0.5) / many - 0.5) * 0.24 / depth : (k + 0.5) / many;
      // Dots that lie on one spot can't be shared out any further.
      if (whole < 2) { for (const i of part) met.set(i, bolt(a, of(i), way, 0.5, own)); return; }
      if (part.length < 3) { for (const i of part) met.set(i, bolt(a, of(i), way, 0.55, own)); return; }
      const to = mix(a, mids[k], depth ? 0.62 : 0.55), end = bolt(a, to, way, Math.max(0.55, 1 - depth * 0.13), own);
      fork(to, part, end, depth + 1, own);
    });
  };
  if (own.length) fork(from, own, 0, 0, 0.5);
  const long = Math.max(1e-6, ...met.values());
  for (let k = 0; k < run.length; k += 4) { run[k] = Math.min(1, run[k] / long); run[k + 1] = Math.min(1, run[k + 1] / long); }
  for (const [i, v] of met) met.set(i, v / long);
  if (every > 1) { let last = 0; ids.forEach((i) => { const v = met.get(i); if (v === undefined) met.set(i, last); else last = v; }); }
  return { line: new Float32Array(line), run: new Float32Array(run), met };
}
