/** Lightning from a name: one thin line for every dot it goes to, with a few wide bends on its way. */
export interface Charge {
  /** Two ends for every piece. */
  line: Float32Array;
  /** For each piece: how far along its own line it begins and ends (0 to 1), how long that line is beside the longest one, and which line it is (0 to 1). */
  run: Float32Array;
  /** For each piece: how far its two ends may move while the lightning crackles. What holds on to the name or a dot stays put. */
  sway: Float32Array;
  /** When the lightning gets to each dot, 0 to 1. */
  met: Map<number, number>;
}
type At = [number, number, number];
/** So many lines for so many dots. More than this and you no longer see where one of them goes. */
export const linesFor = (n: number) => Math.min(n, 80, Math.round(26 + 1.1 * Math.sqrt(n)));

/** `from` are the places it may leave from. Every line takes the closest one. */
export function charge(from: At[], ids: number[], pos: ArrayLike<number>, flat: boolean): Charge {
  let r = 9;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  const met = new Map<number, number>(), many = linesFor(ids.length), line: number[] = [], run: number[] = [], sway: number[] = [], long: number[] = [], ends: number[] = [];
  // One out of every stretch of the list, so all of it gets some.
  for (let k = 0; k < many; k++) {
    const i = ids[Math.min(ids.length - 1, Math.floor(((k + (many < ids.length ? rnd() : 0)) / many) * ids.length))], b: At = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const far = (a: At) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), a = from.reduce((x, y) => (far(y) < far(x) ? y : x)), l = Math.max(1e-5, far(a));
    ends.push(i); long.push(l);
    const n = Math.max(4, Math.min(8, Math.round(4 + l * 1.6 + rnd() * 1.6 - 0.8))), d: At = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l], own = rnd();
    // Two directions across it.
    let s: At = [-d[1], d[0], 0]; const q = Math.hypot(s[0], s[1]); s = q > 0.05 ? [s[0] / q, s[1] / q, 0] : [1, 0, 0];
    const u: At = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
    let was = a, loose = 0, at0 = 0;
    for (let p = 1; p <= n; p++) {
      const t = p === n ? 1 : (p + (rnd() - 0.5) * 0.55) / n, wide = p === n ? 0 : l * 0.062 * Math.sin(t * Math.PI) ** 0.6, x = (rnd() * 2 - 1) * wide, z = flat ? 0 : (rnd() * 2 - 1) * wide;
      const at: At = p === n ? b : [a[0] + d[0] * l * t + s[0] * x + u[0] * z, a[1] + d[1] * l * t + s[1] * x + u[1] * z, a[2] + d[2] * l * t + s[2] * x + u[2] * z];
      line.push(...was, ...at); run.push(at0, t, k, own); sway.push(loose, wide, own); was = at; loose = wide; at0 = t;
    }
  }
  const most = long.reduce((x, y) => Math.max(x, y), 1e-6);
  for (let k = 2; k < run.length; k += 4) run[k] = long[run[k]] / most;
  ends.forEach((i, k) => met.set(i, long[k] / most));
  // The dots without a line of their own light up along with the one before them.
  let last = 0.5; for (const i of ids) { const v = met.get(i); if (v === undefined) met.set(i, last); else last = v; }
  return { line: new Float32Array(line), run: new Float32Array(run), sway: new Float32Array(sway), met };
}
