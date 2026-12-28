/** The brain as a cloud of evenly spaced dots: two folded hemispheres and a cerebellum. */

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PERM = (() => {
  const r = random(11);
  const p = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  return Uint8Array.from({ length: 512 }, (_, i) => p[i & 255]);
})();
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h: number, x: number, y: number, z: number) => {
  const u = (h & 15) < 8 ? x : y;
  const v = (h & 15) < 4 ? y : (h & 15) === 12 || (h & 15) === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
};
export function noise(x: number, y: number, z: number) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  x -= X; y -= Y; z -= Z;
  const u = fade(x), v = fade(y), w = fade(z);
  const P = PERM, A = P[X & 255] + (Y & 255), B = P[(X + 1) & 255] + (Y & 255);
  const AA = P[A & 511] + (Z & 255), AB = P[(A + 1) & 511] + (Z & 255), BA = P[B & 511] + (Z & 255), BB = P[(B + 1) & 511] + (Z & 255);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(
    mix(mix(grad(P[AA & 511], x, y, z), grad(P[BA & 511], x - 1, y, z), u), mix(grad(P[AB & 511], x, y - 1, z), grad(P[BB & 511], x - 1, y - 1, z), u), v),
    mix(mix(grad(P[(AA + 1) & 511], x, y, z - 1), grad(P[(BA + 1) & 511], x - 1, y, z - 1), u), mix(grad(P[(AB + 1) & 511], x, y - 1, z - 1), grad(P[(BB + 1) & 511], x - 1, y - 1, z - 1), u), v), w);
}

export const Part = { Cortex: 0, Cerebellum: 1 } as const;
export type Part = (typeof Part)[keyof typeof Part];

export interface Cloud {
  n: number;
  pos: Float32Array;
  /** 1 on the crown of a fold, towards 0 deep inside. */
  shade: Float32Array;
  part: Uint8Array;
  /** Typical distance between neighbours. */
  gap: number;
  /** How many of the first dots draw the outline. */
  rim?: number;
}

interface Blob { c: [number, number, number]; r: [number, number, number]; part: Part; share: number }
const BLOBS: Blob[] = [
  { c: [0.02, 0.13, 0.3], r: [1.0, 0.63, 0.4], part: Part.Cortex, share: 0.68 },
  { c: [0.2, -0.24, 0.43], r: [0.55, 0.23, 0.23], part: Part.Cortex, share: 0.15 },
  { c: [-0.62, -0.37, 0.2], r: [0.34, 0.23, 0.29], part: Part.Cerebellum, share: 0.12 },
];

/** Bends the plain ellipsoids into a brain's outline: a low brow, a sloping back, a flat base. */
function bend(p: number[], part: Part) {
  if (part !== Part.Cortex) return;
  const [x, y] = p;
  p[1] = y - (x > 0 ? 0.1 : 0.2) * x * x;
  p[2] *= 1 - 0.16 * Math.max(0, x) ** 2;
}
function inside(b: Blob, x: number, y: number, z: number, grow = 1) {
  if (b.part === Part.Cortex) y += (x > 0 ? 0.1 : 0.2) * x * x;
  const dy = y - b.c[1];
  const ry = b.r[1] * (b === BLOBS[0] && dy < 0 ? 0.62 : 1);
  return ((x - b.c[0]) / b.r[0]) ** 2 + (dy / ry) ** 2 + ((Math.abs(z) - b.c[2]) / b.r[2]) ** 2 < grow;
}

const cache = new Map<string, Cloud>();

export function brainCloud(n: number): Cloud {
  const id = String(n), hit = cache.get(id);
  if (hit) return hit;
  const rnd = random(77);
  const pos = new Float32Array(n * 3);
  const shade = new Float32Array(n);
  const part = new Uint8Array(n);
  let gap = 2.75 / Math.sqrt(n);
  const cell = Math.max(gap, 0.012), X = Math.ceil(2.6 / cell), first = new Int32Array(X * X * X).fill(-1), next = new Int32Array(n);
  const slot = (v: number) => Math.max(1, Math.min(X - 2, Math.floor((v + 1.3) / cell)));

  const free = (x: number, y: number, z: number, r: number) => {
    const a = slot(x), b = slot(y), c = slot(z);
    for (let i = a - 1; i <= a + 1; i++) for (let k = b - 1; k <= b + 1; k++) for (let l = c - 1; l <= c + 1; l++) {
      for (let j = first[(i * X + k) * X + l]; j >= 0; j = next[j]) {
        const dx = pos[j * 3] - x, dy = pos[j * 3 + 1] - y, dz = pos[j * 3 + 2] - z;
        if (dx * dx + dy * dy + dz * dz < r * r) return false;
      }
    }
    return true;
  };

  const p = [0, 0, 0];
  let s = 0;
  let k: Part = Part.Cortex;
  const draw = (): boolean => {
    let pick = rnd();
    const blob = BLOBS.find((b) => (pick -= b.share) < 0) ?? BLOBS[0];
    k = blob.part;
    const u = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const q = Math.sqrt(1 - u * u);
    const d = [q * Math.cos(a), u, q * Math.sin(a)];
    const deep = rnd() < 0.2;
    let m = deep ? Math.cbrt(0.12 + 0.6 * rnd()) : 1 - 0.035 * rnd();
    s = deep ? 0.3 : 1;
    const side = rnd() < 0.5 ? -1 : 1;
    const flat = blob === BLOBS[0] && d[1] < 0 ? 0.62 : 1;
    const base = [blob.c[0] + d[0] * blob.r[0], blob.c[1] + d[1] * blob.r[1] * flat, blob.c[2] + d[2] * blob.r[2]];
    if (!deep) {
      if (k === Part.Cortex) {
        // Where slow noise crosses zero, a furrow runs. Both sides get their own pattern.
        const o = side * 9;
        const w = 0.32 * noise(base[0] * 2.1 + 5, base[1] * 2.1, base[2] * 2.1 + o);
        const f = Math.abs(noise((base[0] + w) * 3.9 + 20, (base[1] - w) * 4.6, base[2] * 3.9 + o));
        const crown = Math.min(1, f / 0.17);
        if (crown < 0.36 && rnd() < 0.93) return false;
        m *= 0.945 + 0.065 * Math.sqrt(crown);
        s = 0.42 + 0.58 * crown;
      } else {
        const rib = Math.abs(Math.sin((base[1] + 0.25 * (base[0] + 0.62) ** 2) * 62));
        if (rib < 0.42 && rnd() < 0.9) return false;
        s = 0.5 + 0.5 * rib;
      }
    }
    for (let i = 0; i < 3; i++) p[i] = blob.c[i] + (base[i] - blob.c[i]) * m;
    // The gap between the hemispheres.
    if (p[2] < 0.028) return false;
    bend(p, k);
    p[2] *= side;
    if (deep) return true;
    return !BLOBS.some((b) => b !== blob && inside(b, p[0], p[1], p[2], b.part === Part.Cerebellum || k === Part.Cerebellum ? 1.06 : 1.02));
  };

  for (let i = 0, misses = 0; i < n;) {
    if (!draw()) continue;
    if (!free(p[0], p[1], p[2], gap)) {
      if (++misses > 24) { gap *= 0.985; misses = 0; }
      continue;
    }
    misses = 0;
    pos.set(p, i * 3);
    shade[i] = s;
    part[i] = k;
    const at = (slot(p[0]) * X + slot(p[1])) * X + slot(p[2]);
    next[i] = first[at]; first[at] = i;
    i++;
  }
  const cloud = { n, pos, shade, part, gap };
  cache.set(id, cloud);
  if (cache.size > 3) cache.delete(cache.keys().next().value!);
  return cloud;
}

/** How many entries draw the outline of the brain before anything grows inside it. A larger record can spare more of them for a clearer one. */
const rimOf = (size: number) => (size > 6000 ? 660 : 400);
/** The outline is drawn a little larger, and fades less where it is far away. */
const OUTLINE = 2.2;
/** How many places a brain has, by how many entries it holds. The steps keep every entry where it is while the record grows. */
const ROOMS: [number, number][] = [[1500, 6000], [3200, 12000], [8000, 20000], [22000, 24000]];
const roomFor = (n: number) => Math.max(n, ROOMS.find(([most]) => n <= most)?.[1] ?? Math.ceil(n / 4000) * 4000);
/** Where it starts to grow: high up at the back, on one side a little before the other. */
const START = [-0.56, 0.5, 0.16];

/** Every place in the brain in the order it is taken: a thin outline first, then outwards from one spot, faster along some ways than along others, so it reaches out in arms. */
function* growth(all: Cloud): Generator<number> {
  const { n, pos, shade, gap } = all, rim: number[] = [], used = new Uint8Array(n), RIM = rimOf(n), more = RIM / 400;
  // Most of it runs along the edge you see from the side, from above and from the front. The rest is spread over the skin.
  for (const [u, v, some] of [[0, 1, 200], [0, 2, 80], [2, 1, 40]]) {
    const many = Math.round(some * more);
    const far = new Float32Array(many), who = new Int32Array(many).fill(-1);
    for (let i = 0; i < n; i++) { const a = pos[i * 3 + u] + (u ? 0 : 0.02), b = pos[i * 3 + v] + (v === 1 ? 0.06 : 0), r = a * a + b * b, k = Math.min(many - 1, Math.floor((Math.atan2(b, a) / Math.PI + 1) / 2 * many)); if (r > far[k]) { far[k] = r; who[k] = i; } }
    for (const i of who) if (i >= 0 && !used[i]) { used[i] = 1; rim.push(i); }
  }
  let wide = 3.6 / Math.sqrt(RIM);
  while (rim.length < RIM) {
    for (let i = 0; i < n && rim.length < RIM; i++) {
      if (used[i] || shade[i] < 0.75) continue;
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      if (rim.some((j) => (pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2 < wide * wide)) continue;
      used[i] = 1; rim.push(i);
    }
    wide *= 0.94;
  }
  yield* rim;
  // Who is next to whom.
  const reach = gap * 2.3, cell = reach, grid = new Map<number, number[]>(), key = (x: number, y: number, z: number) => ((Math.floor(x / cell) + 512) * 1024 + Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512;
  for (let i = 0; i < n; i++) { const k = key(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), list = grid.get(k); if (list) list.push(i); else grid.set(k, [i]); }
  // Along the folds of slow noise it runs ahead, and between them it lags behind.
  const slow = new Float32Array(n), rnd = random(19);
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2] + (pos[i * 3 + 2] < 0 ? 7 : 0), w = 0.4 * noise(x * 2.6 + 3, y * 2.6, z * 2.6), way = Math.min(Math.abs(noise((x + w) * 2.9 + 31, (y - w) * 2.9 + 5, z * 2.9)) / 0.3, 0.12 + Math.abs(noise((x - w) * 5.3 + 11, (y + w) * 5.3, z * 5.3 + 3)) / 0.26); slow[i] = Math.exp(5.4 * Math.min(1, way) + 1.1 * rnd()); }
  const cost = new Float64Array(n).fill(Infinity), done = new Uint8Array(n), heap: number[] = [];
  // A plain heap; an entry that got cheaper is simply put in again.
  const keys: number[] = [];
  const push = (i: number) => { let k = heap.length; heap.push(i); keys.push(cost[i]); while (k) { const u = (k - 1) >> 1; if (keys[u] <= keys[k]) break; [heap[u], heap[k]] = [heap[k], heap[u]]; [keys[u], keys[k]] = [keys[k], keys[u]]; k = u; } };
  const pop = () => { const top = heap[0], i = heap.pop()!, c = keys.pop()!; if (heap.length) { let k = 0; for (;;) { let l = 2 * k + 1; if (l >= heap.length) break; if (l + 1 < heap.length && keys[l + 1] < keys[l]) l++; if (keys[l] >= c) break; heap[k] = heap[l]; keys[k] = keys[l]; k = l; } heap[k] = i; keys[k] = c; } return top; };
  for (const side of [1, -1]) {
    let best = 0, low = Infinity;
    for (let i = 0; i < n; i++) { const d = (pos[i * 3] - START[0]) ** 2 + (pos[i * 3 + 1] - START[1]) ** 2 + (pos[i * 3 + 2] - START[2] * side) ** 2; if (d < low) { low = d; best = i; } }
    cost[best] = side < 0 ? 0.5 : 0; push(best);
  }
  for (;;) {
    while (heap.length) {
      const i = pop(); if (done[i]) continue;
      done[i] = 1; if (!used[i]) yield i;
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of grid.get(key(x + a * cell, y + b * cell, z + c * cell)) ?? []) {
        if (done[j]) continue;
        const d = Math.hypot(pos[j * 3] - x, pos[j * 3 + 1] - y, pos[j * 3 + 2] - z); if (d > reach) continue;
        const v = cost[i] + d * slow[j]; if (v < cost[j]) { cost[j] = v; push(j); }
      }
    }
    // A bit that nothing leads to comes last.
    const lost = done.indexOf(0); if (lost < 0) return; cost[lost] = 0; push(lost);
  }
}
const orders = new Map<number, Uint32Array>();

/** A brain with room to grow. It shows its outline from the start and fills from one spot. */
export function growingBrain(n: number): Cloud {
  const size = roomFor(n), all = brainCloud(size), rim = Math.min(n, rimOf(size));
  let order = orders.get(size);
  if (!order) { orders.set(size, order = Uint32Array.from(growth(all))); if (orders.size > 3) orders.delete(orders.keys().next().value!); }
  const pos = new Float32Array(n * 3), shade = new Float32Array(n), part = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const j = order[i]; pos.set(all.pos.subarray(j * 3, j * 3 + 3), i * 3); shade[i] = i < rim ? OUTLINE : all.shade[j]; part[i] = all.part[j]; }
  return { n, pos, shade, part, gap: all.gap, rim };
}

/** Splits the dots into one patch per folder, each as big as asked, mirrored on both sides if the shape is. */
export function regions({ n, pos, mirror, whole }: { n: number; pos: Float32Array; mirror: number; whole: boolean }, want: number[]): Int16Array {
  const F = want.length;
  const own = new Int16Array(n).fill(-1);
  if (!F) return own;
  const all = new Float64Array(n * 3);
  for (let i = 0; i < n * 3; i++) all[i] = i % 3 === mirror ? Math.abs(pos[i]) : pos[i];
  const flat = whole ? 1 : 0.55;
  let seeds: number[][];
  if (whole) {
    // Each patch starts at the dot farthest from the ones before it.
    const gap = new Float64Array(n).fill(Infinity);
    let next = 0;
    seeds = want.map(() => {
      const s = [all[next * 3], all[next * 3 + 1], all[next * 3 + 2]];
      let low = -1;
      for (let i = 0; i < n; i++) { gap[i] = Math.min(gap[i], (all[i * 3] - s[0]) ** 2 + (all[i * 3 + 1] - s[1]) ** 2 + (all[i * 3 + 2] - s[2]) ** 2); if (gap[i] > low) { low = gap[i]; next = i; } }
      return s;
    });
  } else {
    seeds = want.map((_, i) => {
      const a = i * 2.39996 + 0.7;
      const r = 0.86 * Math.sqrt((i + 0.35) / F);
      return [r * Math.cos(a), 0.16 + 0.5 * r * Math.sin(a), 0.42];
    });
  }
  const total = want.reduce((a, b) => a + b, 0);
  const goal = want.map((w) => (w / total) * n);
  const weight = new Float64Array(F);
  const size = new Float64Array(F);
  for (let round = 0; round < 72; round++) {
    size.fill(0);
    const sum = seeds.map(() => [0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const x = all[i * 3], y = all[i * 3 + 1], z = all[i * 3 + 2];
      let best = 0, low = Infinity;
      for (let f = 0; f < F; f++) {
        const q = seeds[f];
        const d = (x - q[0]) ** 2 + (y - q[1]) ** 2 + flat * (z - q[2]) ** 2 - weight[f];
        if (d < low) { low = d; best = f; }
      }
      own[i] = best;
      size[best]++;
      sum[best][0] += x; sum[best][1] += y; sum[best][2] += z;
    }
    const step = 0.34 * (1 - round / 96);
    for (let f = 0; f < F; f++) {
      weight[f] += step * 0.32 * Math.max(-0.5, Math.min(0.5, (goal[f] - size[f]) / Math.max(goal[f], n / F / 2)));
      if (round < 26 && size[f]) for (let a = 0; a < 3; a++) seeds[f][a] += (sum[f][a] / size[f] - seeds[f][a]) * 0.35;
    }
  }
  return own;
}
