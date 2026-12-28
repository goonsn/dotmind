/** How many entries each day has, and what an ordinary day looks like: the middle one of all days with something on them. */
export function days(ts: ArrayLike<number>, day: (t: number) => number) {
  const many = new Map<number, number>(); for (let i = 0; i < ts.length; i++) { const d = day(ts[i]); many.set(d, (many.get(d) ?? 0) + 1); }
  const all = [...many.values()].sort((a, b) => a - b);
  return { many, usual: all.length ? all[all.length >> 1] : 0 };
}
/** The number of a day where you are. */
export const dayOf = (t: number) => { const d = new Date(t); return d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate(); };
/** How much faster the heart beats on a day with this many entries. A quiet day is a little slower, and a very full one up to 1.7 times as fast. */
export const rush = (n: number, usual: number) => { if (!usual) return 1; const x = n / usual; return x < 1 ? 0.9 + 0.1 * x : 1 + 0.7 * (1 - Math.exp(-(x - 1) / 2)); };
