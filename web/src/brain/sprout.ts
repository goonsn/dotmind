/** How one cell of the network becomes the nerve cell: every speck of the one that opens starts at a speck of the one it was. */
type Three = [number, number, number];
export interface Sprout {
  /** Which specks of the network are part of the cell that opens. */
  own: Uint8Array;
  /** For every speck of the nerve cell the speck of the network it comes out of. */
  from: Uint32Array;
  /** 1 for the one speck that is there from the start wherever the cell had one. The others come out of it on the way. */
  first: Uint8Array;
}
/** Directions in an order in which neighbours stay together: a square laid round a ball, read block by block. */
const round = (x: number, y: number, z: number) => {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / l, v = y / l; if (z < 0) { const a = u; u = (1 - Math.abs(v)) * (a < 0 ? -1 : 1); v = (1 - Math.abs(a)) * (v < 0 ? -1 : 1); }
  let key = 0; const i = Math.min(255, Math.floor((u + 1) * 128)), j = Math.min(255, Math.floor((v + 1) * 128));
  for (let b = 7; b >= 0; b--) key = key * 4 + ((i >> b) & 1) * 2 + ((j >> b) & 1);
  return key;
};
/** From the middle outwards in shells, and round each shell. What is in the middle stays in the middle, and an arm grows out of the arm that pointed there. */
function shells(pos: ArrayLike<number>, who: Uint32Array, mid: Three, many: number): Uint32Array {
  const n = who.length, far = new Float64Array(n);
  for (let k = 0; k < n; k++) { const i = who[k] * 3; far[k] = Math.hypot(pos[i] - mid[0], pos[i + 1] - mid[1], pos[i + 2] - mid[2]); }
  const out = who.map((_, k) => k).sort((a, b) => far[a] - far[b]), keys = new Float64Array(n), size = Math.ceil(n / many);
  for (let k = 0; k < n; k++) { const i = who[k] * 3; keys[k] = round(pos[i] - mid[0], pos[i + 1] - mid[1], pos[i + 2] - mid[2]); }
  for (let s = 0; s < n; s += size) out.subarray(s, Math.min(n, s + size)).sort((a, b) => keys[a] - keys[b]);
  return out.map((k) => who[k]);
}
/** `spots` are the middles of all the cells in the network, `at` is the one that opens, `core` the middle of the nerve cell. */
export function sprout(net: ArrayLike<number>, cell: ArrayLike<number>, spots: readonly Three[], at: number, core: Three): Sprout {
  const n = net.length / 3, m = cell.length / 3, own = new Uint8Array(n), mine: number[] = [];
  for (let i = 0; i < n; i++) {
    let best = 0, low = Infinity; for (let s = 0; s < spots.length; s++) { const d = (net[i * 3] - spots[s][0]) ** 2 + (net[i * 3 + 1] - spots[s][1]) ** 2 + (net[i * 3 + 2] - spots[s][2]) ** 2; if (d < low) { low = d; best = s; } }
    if (best === at) { own[i] = 1; mine.push(i); }
  }
  const a = shells(net, Uint32Array.from(mine), spots[at], 14), b = shells(cell, Uint32Array.from({ length: m }, (_, i) => i), core, 14), from = new Uint32Array(m), first = new Uint8Array(m);
  let last = -1; for (let r = 0; r < m; r++) { const k = Math.floor((r * a.length) / m); from[b[r]] = a[k] ?? 0; if (k !== last) first[b[r]] = 1; last = k; }
  return { own, from, first };
}
