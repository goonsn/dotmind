/** Cells along each side of the box a body stands in. */
const N = 38;
const FAR = 700;
export interface Ground { /** The way from one place to another that stays on the body, or null if there is none. */ way(a: ArrayLike<number>, i: number, j: number): number[] | null; /** Brings a point that strayed back to the body. */ back(p: Float32Array, o: number): void }

/** Where a body is, from the specks it is made of, so what runs over it can go round its gaps and not through them. */
export function ground(dots: ArrayLike<number>): Ground {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < dots.length; i++) { const c = i % 3; low[c] = Math.min(low[c], dots[i]); high[c] = Math.max(high[c], dots[i]); }
  const cell = Math.max(...high.map((h, c) => h - low[c])) / (N - 5) || 1, from = low.map((l, c) => (l + high[c] - cell * N) / 2);
  const step = [N * N, N, 1], bin = (v: number, c: number) => Math.max(1, Math.min(N - 2, Math.floor((v - from[c]) / cell))), key = (p: ArrayLike<number>, o: number) => bin(p[o], 0) * step[0] + bin(p[o + 1], 1) * step[1] + bin(p[o + 2], 2);
  const many = new Uint16Array(N ** 3), mid = new Float32Array(N ** 3 * 3);
  for (let i = 0; i < dots.length; i += 3) { const k = key(dots, i); many[k]++; for (let c = 0; c < 3; c++) mid[k * 3 + c] += dots[i + c]; }
  const near = new Int32Array(N ** 3).fill(-1), queue: number[] = [];
  for (let k = 0; k < many.length; k++) if (many[k]) { for (let c = 0; c < 3; c++) mid[k * 3 + c] /= many[k]; near[k] = k; queue.push(k); }
  const inside = (k: number) => { const x = Math.floor(k / step[0]), y = Math.floor(k / N) % N, z = k % N; return x > 0 && y > 0 && z > 0 && x < N - 1 && y < N - 1 && z < N - 1; };
  for (let q = 0; q < queue.length; q++) { const k = queue[q]; if (inside(k)) for (const d of step) for (const s of [d, -d]) if (near[k + s] < 0) { near[k + s] = near[k]; queue.push(k + s); } }
  const round: number[] = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (a || b || c) round.push(a * step[0] + b * step[1] + c);
  // Which cells hang together. Between two pieces there is no way, and looking for one would go over all of the first.
  const piece = new Int32Array(N ** 3); let pieces = 0;
  for (let k = 0; k < many.length; k++) if (many[k] && !piece[k]) { piece[k] = ++pieces; const go = [k]; while (go.length) { const c = go.pop()!; for (const d of round) if (many[c + d] && !piece[c + d]) { piece[c + d] = pieces; go.push(c + d); } } }
  const cost = new Float32Array(N ** 3), seen = new Int32Array(N ** 3), up = new Int32Array(N ** 3); let turn = 0;
  const gap = (a: number, b: number) => Math.hypot(mid[a * 3] - mid[b * 3], mid[a * 3 + 1] - mid[b * 3 + 1], mid[a * 3 + 2] - mid[b * 3 + 2]);
  const heap: number[] = [], rank: number[] = [];
  const put = (k: number, r: number) => { let i = heap.length; while (i) { const u = (i - 1) >> 1; if (rank[u] <= r) break; heap[i] = heap[u]; rank[i] = rank[u]; i = u; } heap[i] = k; rank[i] = r; };
  const take = () => { const first = heap[0], k = heap.pop()!, r = rank.pop()!; if (heap.length) { let i = 0; for (;;) { let d = i * 2 + 1; if (d >= heap.length) break; if (d + 1 < heap.length && rank[d + 1] < rank[d]) d++; if (rank[d] >= r) break; heap[i] = heap[d]; rank[i] = rank[d]; i = d; } heap[i] = k; rank[i] = r; } return first; };
  // Leaning towards the goal it looks at far fewer places, and the way it finds is hardly longer.
  return {
    way(p, i, j) {
      const a = near[key(p, i)], b = near[key(p, j)]; if (a < 0 || b < 0 || piece[a] !== piece[b]) return null;
      heap.length = rank.length = 0; turn++; seen[a] = turn; cost[a] = 0; up[a] = -1; put(a, gap(a, b));
      // A way that needs this long to find is a long way round, and would not read as a connection.
      for (let tries = 0; heap.length && tries < FAR; tries++) {
        const k = take();
        if (k === b) { const out: number[] = []; for (let c = k; c >= 0; c = up[c]) out.unshift(mid[c * 3], mid[c * 3 + 1], mid[c * 3 + 2]); return out; }
        for (const d of round) { const c = k + d; if (!many[c]) continue; const now = cost[k] + gap(k, c); if (seen[c] === turn && cost[c] <= now + 1e-6) continue; seen[c] = turn; cost[c] = now; up[c] = k; put(c, now + 1.7 * gap(c, b)); }
      }
      return null;
    },
    back(p, o) { const k = key(p, o); if (many[k]) return; const to = near[k]; if (to >= 0) for (let c = 0; c < 3; c++) p[o + c] += (mid[to * 3 + c] - p[o + c]) * 0.75; },
  };
}

/** Tells whether the straight way between two dots stays in a body: on its skin or inside it, but not through the air between two fingers. */
export function filled(dots: ArrayLike<number>): (at: ArrayLike<number>, i: number, j: number) => boolean {
  const M = 40, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < dots.length; i++) { const c = i % 3; low[c] = Math.min(low[c], dots[i]); high[c] = Math.max(high[c], dots[i]); }
  const cell = Math.max(...high.map((h, c) => h - low[c])) / (M - 1) || 1, bin = (v: number, c: number) => Math.max(0, Math.min(M - 1, Math.round((v - low[c]) / cell))), step = [M * M, M, 1];
  const has = new Uint8Array(M ** 3), sides = new Uint8Array(M ** 3);
  for (let i = 0; i < dots.length; i += 3) has[bin(dots[i], 0) * step[0] + bin(dots[i + 1], 1) * step[1] + bin(dots[i + 2], 2)] = 1;
  // Inside is where nearly every way you look there is some of the body.
  for (let c = 0; c < 3; c++) for (let a = 0; a < M; a++) for (let b = 0; b < M; b++) {
    const o = a * step[(c + 1) % 3] + b * step[(c + 2) % 3];
    for (const [from, by] of [[0, 1], [M - 1, -1]]) { let met = false; for (let k = from; k >= 0 && k < M; k += by) { const x = o + k * step[c]; if (has[x]) met = true; else if (met) sides[x]++; } }
  }
  return (at, i, j) => {
    const n = 24; let air = 0;
    for (let k = 1; k < n; k++) { const t = k / n, p = (c: number) => bin(at[i * 3 + c] + (at[j * 3 + c] - at[i * 3 + c]) * t, c), x = p(0) * step[0] + p(1) * step[1] + p(2); if (!has[x] && sides[x] < 5) air++; }
    return air <= 2;
  };
}
