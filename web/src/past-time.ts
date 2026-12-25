/** How many of these are not after `t`. */
export const upTo = (l: number[], t: number) => { let a = 0, b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m] <= t) a = m + 1; else b = m; } return a; };
/** How far along the film a moment is. Quiet weeks pass faster than busy ones, but every week gets its turn. */
export const share = (l: number[], t: number) => { const lo = l[0], hi = l[l.length - 1]; return hi <= lo ? 1 : 0.45 * Math.max(0, Math.min(1, (t - lo) / (hi - lo))) + 0.55 * (upTo(l, t) / l.length); };
export const moment = (l: number[], x: number) => {
  let lo = l[0] - 1, hi = l[l.length - 1];
  if (x >= 1) return hi;
  for (let i = 0; i < 44; i++) { const m = (lo + hi) / 2; if (share(l, m) < x) lo = m; else hi = m; }
  return hi;
};
