import { type Bolts } from "./bolts.ts";
import { random } from "./shape.ts";

/** Points kept along every way. The shader draws a smooth curve through them. */
export const KNOTS = 16;
/** After this many seconds every dot is back where it was, so the motion never jumps, however long the window is open. */
export const ROUND = 240;
/** How many tunnels there are in a trunk. */
const WAYS = 120;

/** Rows of dots along the connections, with a slow one on its way now and then, and tunnels in the trunk that signals shoot through. */
export interface Streams {
  /** KNOTS places for every way, four numbers each. The last one is how wide the trunk is there, and 0 outside it. */
  ways: Float32Array;
  /** The way, where on it the dot sits, and how often a signal comes by in a round. Zero for a dot that nothing passes. */
  dots: Float32Array; seed: Float32Array;
  /** The entries at both ends of the dot's way. */
  ends: Float32Array;
  /** 0 for a dot of a connection, 1 for a bit of a tunnel, 2 for the signal in it, 3 for a dot on its way along a connection, -1 for a dot of a topic's strand. A quarter more and it has the colour of an entry, where the rest of the trunk is grey. */
  tone: Float32Array;
  /** When the signal sets out, as a part of the time between two of them, and how much of that time it needs to get through. */
  pass: Float32Array;
  /** The entries that live in the trunk. */
  inside: number[];
}

/** From afar only the connections that rank low are drawn, spread evenly over all of them. */
export const rankOf = (i: number) => ((i * 0.61803399) % 1) * 0.94 + 0.03;
/** For smooth lines the ones that lead somewhere come first: those between two projects, then the longer ones. */
export function ranks(pairs: ArrayLike<number>, long: Float32Array, folder: ArrayLike<number>) {
  const n = long.length, most = long.reduce((a, b) => Math.max(a, b), 1e-6), score = Float32Array.from(long, (l, i) => rankOf(i) - 0.9 * (l / most) - (folder[pairs[i * 2]] !== folder[pairs[i * 2 + 1]] ? 0.35 : 0)), out = new Float32Array(n);
  [...score.keys()].sort((a, b) => score[a] - score[b]).forEach((i, k) => { out[i] = (k / Math.max(1, n - 1)) * 0.94 + 0.03; });
  return out;
}

/** Which of these places lie in the trunk, and how far down it each of them is. */
export function within(at: ArrayLike<number>, count: number, trunk: Float32Array): { e: number; t: number }[] {
  const n = trunk.length / 4, out: { e: number; t: number }[] = [];
  // Down at the tip, where it hardly has a width, what lies close still belongs to it.
  let least = 0; for (let k = 0; k < n; k++) least = Math.max(least, trunk[k * 4 + 3] * 0.35);
  // Most places are nowhere near it, so a box around it sorts them out first.
  const far = Float64Array.from({ length: n }, (_, k) => Math.max(least, trunk[k * 4 + 3]) * 1.35), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], trunk[k * 4 + c] - far[k]); hi[c] = Math.max(hi[c], trunk[k * 4 + c] + far[k]); }
  for (let e = 0; e < count; e++) {
    const x = at[e * 3], y = at[e * 3 + 1], z = at[e * 3 + 2]; if (x < lo[0] || x > hi[0] || y < lo[1] || y > hi[1] || z < lo[2] || z > hi[2]) continue;
    for (let k = 0; k < n; k++) if ((x - trunk[k * 4]) ** 2 + (y - trunk[k * 4 + 1]) ** 2 + (z - trunk[k * 4 + 2]) ** 2 < far[k] ** 2) { out.push({ e, t: k / (n - 1) }); break; }
  }
  return out;
}

/** The entry every topic hangs on: one that says a lot about it, on the outside, and well away from the others. -1 where there is none. */
export function hubs(at: ArrayLike<number>, topics: number[][]): number[] {
  const out: number[] = [];
  let x = 0, y = 0, z = 0, n = 0; for (const t of topics) for (const e of t) { x += at[e * 3]; y += at[e * 3 + 1]; z += at[e * 3 + 2]; n++; }
  const mid = [x / Math.max(1, n), y / Math.max(1, n), z / Math.max(1, n)];
  for (const t of topics) {
    let best = -1, top = -Infinity;
    // Half of them are enough to choose from, and the same ones every time.
    for (const e of t.slice(0, Math.max(5, Math.ceil(t.length * 0.5)))) {
      const p = [at[e * 3], at[e * 3 + 1], at[e * 3 + 2]]; let near = 0.45;
      for (const h of out) if (h >= 0) near = Math.min(near, Math.hypot(at[h * 3] - p[0], at[h * 3 + 1] - p[1], at[h * 3 + 2] - p[2]));
      const v = near * 1.6 + 0.6 * Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]);
      if (v > top) { top = v; best = e; }
    }
    out.push(best);
  }
  return out;
}

/** `trunk` is the stem or the spine from top to bottom: a place and how wide it is there. `many` is about how many dots there may be. The last `fans` pairs run from the middle of a topic to one of its entries. */
export function streams(at: ArrayLike<number>, pairs: ArrayLike<number>, made: Bolts, rank: ArrayLike<number>, trunk: Float32Array | undefined, count: number, many: number, growing = false, straight = false, rim?: ArrayLike<number>, fans = 0): Streams {
  // A small record has room for little traffic: its own dots should stay the ones you see.
  if (growing || straight) many = Math.min(many, 900 + count * 13);
  const rnd = random(41), knots: number[] = [], owners: number[] = [], long: number[] = [];
  const m = made.from.length > 1 ? made.from[1] - made.from[0] : 0;
  // Going straight, the way from low in the stem up into the brain leads through the air.
  const low = new Set(straight && trunk ? within(at, count, trunk).filter((x) => x.t > 0.25).map((x) => x.e) : []);
  const first = rank.length - fans, best = [...rank as ArrayLike<number> & Iterable<number>].map((_, i) => i).filter((i) => i < first && made.long[i] > 0.05 && low.has(pairs[i * 2]) === low.has(pairs[i * 2 + 1])).sort((a, b) => rank[a] - rank[b]).slice(0, 4000);
  const loose = best.length; for (let i = first; i < rank.length; i++) if (made.long[i] > 0.05 && low.has(pairs[i * 2]) === low.has(pairs[i * 2 + 1])) best.push(i);
  for (const i of best) {
    for (let k = 0; k < KNOTS; k++) {
      const x = (k / (KNOTS - 1)) * m, p = Math.min(m - 1, Math.floor(x)), f = x - p, o = (made.from[i] + p) * 6;
      for (let c = 0; c < 3; c++) knots.push(made.line[o + c] + (made.line[o + 3 + c] - made.line[o + c]) * f);
      knots.push(0);
    }
    owners.push(pairs[i * 2], pairs[i * 2 + 1]); long.push(made.long[i]);
  }
  const plain = long.length, wide: number[] = [], inside: number[] = [];
  if (trunk && count) {
    const n = trunk.length / 4;
    /** A place in the trunk: how far down, which way round, and how far out from its middle. */
    const place = (t: number, a: number, r: number) => { const x = Math.max(0, Math.min(1, t)) * (n - 1), i = Math.min(n - 2, Math.floor(x)), f = x - i, q = (c: number) => trunk[i * 4 + c] + (trunk[i * 4 + 4 + c] - trunk[i * 4 + c]) * f, w = q(3); return [q(0) + Math.cos(a) * w * r, q(1), q(2) + Math.sin(a) * w * r, w]; };
    // The entries that live in the trunk, from top to bottom. A signal belongs to one close to it and has its colour.
    let thick = 0; for (let k = 0; k < n; k++) thick = Math.max(thick, trunk[k * 4 + 3]);
    const near = within(at, count, trunk);
    near.sort((a, b) => a.t - b.t); inside.push(...near.map((x) => x.e));
    const beside = (t: number) => { if (!near.length) return Math.floor(rnd() * count); let k = near.findIndex((x) => x.t >= t); if (k < 0) k = near.length - 1; return near[Math.max(0, Math.min(near.length - 1, k + Math.floor((rnd() - 0.5) * 6)))].e; };
    const ways = growing || straight ? Math.round(WAYS * Math.min(1, 0.08 + (straight ? count / 1500 : near.length / 160))) : WAYS;
    for (let j = 0; j < ways; j++) {
      // Where the trunk runs out into a tip there is no room to go round.
      if (place((j + 1) / ways, 0, 0)[3] < thick * 0.15) break;
      const kind = rnd(), t0 = (j + rnd()) / ways, a0 = rnd() * Math.PI * 2, hand = rnd() < 0.5 ? -1 : 1, lean = 0.02 + 0.05 * rnd(), off = rnd() * 6.28, r0 = 0.62 + 0.36 * rnd();
      const turns = 1 + rnd(), fall = kind < 0.5 ? 0.02 + 0.08 * rnd() : 0.3 + 0.5 * rnd(), from = kind < 0.5 ? t0 * (1 - fall) : t0 * (1 - fall) * 0.8, pts: number[][] = [];
      for (let k = 0; k < KNOTS; k++) {
        const s = k / (KNOTS - 1);
        // Rings round the trunk that lean a little, long turns down it, and small loops on its side.
        if (kind < 0.5) { const a = a0 + hand * s * turns * 6.283; pts.push(place(from + fall * s + lean * Math.sin(a + off), a, r0)); }
        else if (kind < 0.8) pts.push(place(from + fall * s, a0 + hand * s * turns * 5, r0 * (0.75 + 0.25 * Math.sin(off + s * 5))));
        else pts.push(place(t0 * 0.9 + 0.05 + 0.06 * Math.cos(s * 9.4 + off) + 0.05 * s, a0 + hand * (s * 1.6 + 0.8 * Math.sin(s * 9.4 + off)), r0));
      }
      let all = 0; for (let k = 1; k < KNOTS; k++) all += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]);
      if (rnd() < 0.4) pts.reverse();
      for (const q of pts) knots.push(q[0], q[1], q[2], q[3]);
      const e = beside(t0); owners.push(e, e); long.push(all); wide.push(pts[KNOTS >> 1][3]);
    }
  }
  const down = wide.length, one = many * (down ? 0.5 : 0.65);
  const dots: number[] = [], seed: number[] = [], ends: number[] = [], tone: number[] = [], pass: number[] = [];
  const put = (w: number, s: number, beats: number, kind: number, from: number, share: number) => { dots.push(w, s, beats); seed.push(rnd()); ends.push(owners[w * 2], owners[w * 2 + 1]); tone.push(kind); pass.push(from, share); };
  /** Whether an entry is close by. A connection may swing outside the body, and a dot out there would look lost. */
  const near = growing && count > 24000 ? 0.028 : count > 12000 ? 0.05 : 0.09, cell = (v: number) => Math.floor(v / near) + 512, box = (x: number, y: number, z: number) => (cell(x) * 1024 + cell(y)) * 1024 + cell(z), taken = new Set<number>();
  for (let e = 0; e < count; e++) if (!rim?.[e]) for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) taken.add(box(at[e * 3] + x * near * 0.5, at[e * 3 + 1] + y * near * 0.5, at[e * 3 + 2] + z * near * 0.5));
  const home = (w: number, s: number) => { const x = s * (KNOTS - 1), i = Math.min(KNOTS - 2, Math.floor(x)), o = (w * KNOTS + i) * 4, q = (c: number) => knots[o + c] + (knots[o + 4 + c] - knots[o + c]) * (x - i); return taken.has(box(q(0), q(1), q(2))); };
  // Out in the body every connection is a row of fine dots, close enough to read as one. On some of them one sets out now and then and takes its time.
  // The strands of the topics come first, a few of each at a time. Their dots keep an even distance, so you see every one of them.
  const fan = Array.from({ length: plain - loose }, (_, i) => loose + i);
  if (fan.length) {
    const seen = new Map<number, number>(), nth = new Map(fan.map((w) => { const h = owners[w * 2], k = seen.get(h) ?? 0; seen.set(h, k + 1); return [w, k]; }));
    fan.sort((a, b) => nth.get(a)! - nth.get(b)! || a - b);
    // The head of a whole body is small, but it can be opened, and then its strands are looked at from as near as those of a brain alone.
    const fine = (w: number) => (growing && trunk && at[owners[w * 2] * 3 + 1] > trunk[1] + 0.05 ? 0.0055 : 0.0165);
    for (const w of fan) {
      if (seed.length >= one * 0.86) break;
      const n = Math.max(4, Math.round(long[w] / fine(w))), sends = rnd() < 0.3, beats = sends ? Math.round(ROUND / (8 + 14 * rnd())) : 0, from = rnd(), share = sends ? Math.min(0.8, (long[w] / (0.23 + 0.32 * rnd())) * (beats / ROUND)) : 0;
      for (let k = 0; k < n; k++) put(w, (k + 0.5 + 0.24 * (rnd() - 0.5)) / n, beats, -1, from, share);
      if (sends) put(w, 0, beats, 3, from, share);
    }
  }
  const turn = Array.from({ length: loose }, (_, i) => i); for (let k = loose - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [turn[k], turn[j]] = [turn[j], turn[k]]; }
  // Long ones first, they show how things hang together. Short ones only fill in.
  turn.sort((a, b) => (long[a] < 0.3 ? 1 : 0) - (long[b] < 0.3 ? 1 : 0));
  for (const w of turn) {
    if (seed.length >= one) break;
    const n = Math.max(4, Math.round(long[w] / 0.0105)), sends = rnd() < 0.45, beats = sends ? Math.round(ROUND / (7 + 13 * rnd())) : 0, from = rnd(), share = sends ? Math.min(0.8, (long[w] / (0.23 + 0.32 * rnd())) * (beats / ROUND)) : 0;
    const row = Array.from({ length: n }, (_, k) => (k + 0.35 + 0.3 * rnd()) / n);
    // One that runs outside the body would hang in the air. The others are drawn whole, or they'd have holes.
    if (row.filter((s) => home(w, s)).length < n * 0.92) continue;
    for (const s of row) put(w, s, beats, 0, from, share);
    if (sends) put(w, 0, beats, 3, from, share);
  }
  // In the trunk a signal shoots through every tunnel, and again after a pause. The tunnel glows where it has been.
  let all = 0; for (let j = 0; j < down; j++) all += long[plain + j];
  for (let j = 0; j < down; j++) {
    const w = plain + j, quick = rnd(), pace = (0.9 + 0.7 * rnd()) * (quick > 0.8 ? 1.9 : quick > 0.5 ? 1.35 : 1) * Math.sqrt(wide[j] / 0.12), beats = Math.round(ROUND / (1.8 + 3.4 * rnd()));
    const share = Math.min(0.8, (long[w] / pace) * (beats / ROUND)), from = rnd(), tinted = rnd() < 0.12 ? 0.25 : 0, n = Math.max(8, Math.round((many * 0.55 * long[w]) / all));
    for (let k = 0; k < n; k++) put(w, (k + 0.5) / n, beats, 1 + tinted, from, share);
    put(w, 0, beats, 2 + tinted, from, share);
  }
  const f = (x: number[]) => Float32Array.from(x);
  return { ways: f(knots), dots: f(dots), seed: f(seed), ends: f(ends), tone: f(tone), pass: f(pass), inside };
}
