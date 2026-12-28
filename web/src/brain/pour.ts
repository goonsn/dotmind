/** Matches the dots of one shape to those of another, so that one can flow into the other. */

const known = new WeakMap<ArrayLike<number>, Uint32Array>();
/** Dots in an order in which neighbours stay together. */
export function order(pos: Float32Array): Uint32Array {
  const had = known.get(pos); if (had) return had;
  const n = pos.length / 3, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3, v = pos[i]; if (v < low[k]) low[k] = v; if (v > high[k]) high[k] = v; }
  const by = low.map((v, k) => 255.99 / Math.max(1e-6, high[k] - v)), wide = (v: number) => { v = (v | (v << 8)) & 0xf00f; v = (v | (v << 4)) & 0xc30c3; return (v | (v << 2)) & 0x249249; };
  // The place goes behind the key, so one plain sort of numbers does both.
  const all = new Float64Array(n);
  for (let i = 0; i < n; i++) all[i] = (wide((pos[i * 3] - low[0]) * by[0]) + wide((pos[i * 3 + 1] - low[1]) * by[1]) * 4 + wide((pos[i * 3 + 2] - low[2]) * by[2]) * 2) * 1048576 + i;
  all.sort();
  const out = new Uint32Array(n); for (let r = 0; r < n; r++) out[r] = all[r] % 1048576;
  known.set(pos, out); return out;
}
/** An order that was worked out elsewhere. */
export const keepOrder = (pos: Float32Array, rows: Uint32Array) => void known.set(pos, rows);

/** From the orders of two shapes, for every dot of the second one of the first: top stays top and left stays left, and every dot of the first gets its share. */
export function pairs(a: Uint32Array, b: Uint32Array): Uint32Array {
  const out = new Uint32Array(b.length), by = a.length / b.length;
  for (let r = 0; r < b.length; r++) out[b[r]] = a[Math.floor(r * by)];
  return out;
}
/** When a dot sets off: the same sum as in the shaders. */
export const gone = (t: number, turn: number) => { const x = Math.max(0, Math.min(1, t * 1.4 - turn * 0.4)); return x * x * (3 - 2 * x); };
