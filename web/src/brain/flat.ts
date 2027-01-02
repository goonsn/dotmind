import type { Board, Group, Ink } from "./arrange.ts";
import type { BrainData, Dim } from "../../../shared/types.ts";
import type { Sight } from "../../../shared/sight.ts";
import { type Facts, dayOf, lasted, lately, some, today } from "./facts.ts";
import { place, tr } from "../../../shared/lang.ts";

/** What the drawings below work with. It is all made in `arrange`. */
export interface Desk {
  b: Board; d: BrainData; s: Sight; all: number[]; A: Group[]; B: Group[]; /** What B is split by. */ then: Dim | null; inB: Int32Array;
  W: number; H: number; px: number; L: number; T: number; tight: boolean;
  /** How many stretches of time are drawn as one. */ per: number;
  /** Today, and what the graph says. */
  now: number; F: Facts; sources: Group[];
  cross: () => number[][][]; name: (g: Group, most?: number) => string; longest: (g: Group[]) => number; byB: (ids: number[]) => number[];
  feet: (list: Group[], X: (k: number) => number, y: number, gap: number) => void;
  clock: (x: number, w: number, y0: number, y1: number) => (t: number) => number; flowing: (row: number[], c: number, wide?: number) => number;
}
const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const highest = (a: number[], least: number) => a.reduce((x, y) => (y > x ? y : x), least);
const num = (n: number) => n.toLocaleString(place("en"));
const most = (l: Group[]) => l.reduce((m, g) => (g.ids.length > m.ids.length ? g : m), l[0]);
/** The words a label for a week begins with. */
export const noWeek = (label: string) => label.replace(tr("Week of {0}", ""), "");
const short = (t: string) => noWeek(t).replace(/ (?:de )?\d{4}$/, "");
const inkOf = (g: Group): Ink => g.color ?? "ink";
/** What stands for several, or for none, never counts as one of them. Only among projects is 0 none: the first source is 0 as well, and so are you and Monday. */
export const real = (g: Group, dim: Dim | null) => g.key !== "rest" && g.key !== "none" && (dim !== "folder" || g.key !== "0");
const clockTime = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** Moves heights, highest first, just far enough apart to be read. */
export function spread(ys: number[], gap: number, lo: number, hi: number) {
  const out = [...ys], step = Math.min(gap, (hi - lo) / Math.max(1, ys.length - 1));
  for (let i = 0; i < out.length; i++) out[i] = Math.min(out[i], i ? out[i - 1] - step : hi);
  for (let i = out.length - 1; i >= 0; i--) out[i] = Math.max(out[i], i < out.length - 1 ? out[i + 1] + step : lo);
  return out;
}

/** These look the same solid as on paper, only with some thickness. */
export const BOTH = new Set(["ribbon", "flow", "chord", "balance", "transitions"]);
type Spot = [number, number, number];
/** The graphs that are drawn in their own way on paper. Every dot in them is an entry. False when the solid drawing only needs flattening. */
export function flat(k: Desk): boolean {
  const { b, d, s, all, A, B, then, inB, W, H, px, L, T, tight, now, F, sources, cross, name, longest, byB, feet, flowing, clock } = k, total = all.length;
  /** A rim that is a thin line on paper and a stroke of grain on a solid. */
  const rim = (f: (t: number) => Spot, steps: number, s: number, ink: Ink, thick = b.thick) => (b.flat ? b.trail(f, steps, s, ink) : b.strand(f, steps, s, "ink", thick));
  switch (s.kind) {
    case "stream": {
      // The bands lie round a middle line with a little air between them, the biggest nearest to the middle.
      const c = cross(), n = A.length, foot = 24 * px, tail = 22 * px, x0 = L, w = W - longest(B) - tail, mid = foot / 2, wide = Math.max(0.8, n / 24), N = 260, air = 5 * px;
      const order: number[] = []; B.map((_, i) => i).sort((p, q) => B[q].ids.length - B[p].ids.length).forEach((i, j) => (j % 2 ? order.push(i) : order.unshift(i)));
      const raw = B.map((_, i) => { const row = c.map((r) => r[i].length); return Array.from({ length: N + 1 }, (_, j) => flowing(row, (j / N) * n - 0.5, wide)); });
      const peak = Math.max(...Array.from({ length: N + 1 }, (_, j) => sum(raw.map((r) => r[j]))), 1e-6), h = (H - foot - 12 * px - air * B.length) / peak;
      const lo = B.map(() => new Float64Array(N + 1)), hi = B.map(() => new Float64Array(N + 1));
      for (let j = 0; j <= N; j++) {
        const t = raw.map((r) => r[j] * h), g = t.map((v) => air * Math.min(1, v / (6 * px)));
        let y = mid + (sum(t) + sum(g)) / 2;
        for (const i of order) { y -= g[i] / 2; hi[i][j] = y; y -= t[i]; lo[i][j] = y; y -= g[i] / 2; }
      }
      const read = (a: Float64Array) => (t: number) => { const q = Math.max(0, Math.min(N, t * N)), i = Math.min(N - 1, Math.floor(q)); return lerp(a[i], a[i + 1], q - i); };
      const ends = spread(order.map((i) => (lo[i][N] + hi[i][N]) / 2), 25 * px, -H / 2 + foot + 6 * px, T - 6 * px);
      order.forEach((i, r) => {
        const g = B[i], ink = inkOf(g);
        b.band(g.ids, x0, x0 + w, read(lo[i]), read(hi[i]));
        for (const a of [lo[i], hi[i]]) for (let j = 0; j < N; j++) if (hi[i][j] - lo[i][j] > 0.7 * px && hi[i][j + 1] - lo[i][j + 1] > 0.7 * px) b.line(x0 + (j / N) * w, a[j], x0 + ((j + 1) / N) * w, a[j + 1], 0.5, ink);
        const y = (lo[i][N] + hi[i][N]) / 2, x = x0 + w; b.path([[x + 4 * px, y], [x + 8 * px, y], [x + tail - 6 * px, ends[r]], [x + tail - 2 * px, ends[r]]], 0.6, ink);
        b.label(name(g), x + tail + 2 * px, ends[r], 1, { rank: 100 + g.ids.length, ids: g.ids, ink });
      });
      feet(A, (i) => x0 + ((i + 0.5) / n) * w, -H / 2 + foot - 6 * px, w / n);
      return true;
    }
    case "flow": {
      // Two sides: where the entries came from, and the projects they went to.
      const from = sources, inF = new Int32Array(d.ids.length); from.forEach((g, i) => { for (const e of g.ids) inF[e] = i; });
      const way = from.map(() => B.map(() => [] as number[])); for (const i of all) way[inF[i]][inB[i]].push(i);
      const sides = [from, B], node = 8 * px, head = 24 * px, h = H - head - 8 * px, x0 = L + longest(from) + 8 * px, x1 = L + W - longest(B) - 8 * px, slim = 2.4 * px;
      // One scale for both sides, so a band is as thick where it ends as where it began.
      const inner = (l: number[][]) => slim * Math.max(0, l.filter((x) => x.length).length - 1), pads = [way.map(inner), B.map((_, q) => inner(way.map((r) => r[q])))], apart = sides.map((l) => Math.min(l === from ? 34 * px : 15 * px, (h * 0.34) / l.length));
      const scale = Math.min(...sides.map((l, i) => (h - apart[i] * (l.length - 1) - sum(pads[i])) / total));
      const st = sides.map((l, i) => { const t = l.map((g, j) => g.ids.length * scale + pads[i][j]); let y = (sum(t) + apart[i] * (l.length - 1)) / 2 - head / 2; return l.map((_, j) => { const o = { top: y, t: t[j], at: y }; y -= t[j] + apart[i]; return o; }); });
      const sm = (v: number) => v * v * (3 - 2 * v);
      way.forEach((r, p) => r.forEach((ids, q) => {
        if (!ids.length) return; const hit = from[p].key === F.pair?.[0] && B[q].key === F.pair?.[1];
        const l = st[0][p], e = st[1][q], t = ids.length * scale, a = l.at, z = e.at, hi = (v: number) => lerp(a, z, sm(v)), lo = (v: number) => hi(v) - t, xa = x0 + node + 3 * px, xb = x1 - node - 3 * px;
        l.at -= t + slim; e.at -= t + slim;
        b.band(ids, xa, xb, lo, hi, { fine: hit ? 2.8 : 4.4 });
        // The biggest stream is lit.
        for (const f of t > 2 * px ? [hi, lo] : [hi]) rim((v) => [lerp(xa, xb, v), f(v), 0], 60, hit ? 1 : 0.36, hit ? "ink" : inkOf(B[q]));
      }));
      sides.forEach((l, i) => {
        const at = spread(st[i].map((o) => o.top - o.t / 2), 25 * px, -H / 2 + 6 * px, T - head - 6 * px);
        l.forEach((g, j) => { if (!g.ids.length) return; const o = st[i][j], x = i ? x1 - node : x0, ink = i ? inkOf(g) : "ink"; b.frame(x, o.top - o.t, node, o.t, 0.85, ink); b.label(name(g), i ? x1 + 8 * px : x0 - 8 * px, at[j], i ? 1 : -1, { rank: 100 + g.ids.length, ids: g.ids, ink }); });
      });
      b.label(tr("from¦where a stream comes from"), x0 - 8 * px, T, -1, { up: -1, kind: "soft", rank: 1e9 }); b.label(tr("to¦where a stream goes"), x1 + 8 * px, T, 1, { up: -1, kind: "soft", rank: 1e9 });
      return true;
    }
    case "chord": {
      const days = new Map<number, Map<number, number[]>>();
      for (const i of all) { const q = dayOf(d.ts[i]); let m = days.get(q); if (!m) days.set(q, (m = new Map())); const l = m.get(inB[i]); if (l) l.push(i); else m.set(inB[i], [i]); }
      const n = B.length, both = B.map(() => B.map(() => 0)), on = new Map<string, [number[], number[]]>();
      for (const m of days.values()) { const l = [...m.keys()].filter((i) => real(B[i], then)).sort((p, q) => p - q); l.forEach((p, i) => l.slice(i + 1).forEach((q) => { both[p][q]++; both[q][p]++; const key = `${p}:${q}`; let o = on.get(key); if (!o) on.set(key, (o = [[], []])); o[0].push(...m.get(p)!); o[1].push(...m.get(q)!); })); }
      // Only the pairs that go together the most, so every band can be followed. The rest would be a net.
      const size = (x: { p: number; q: number }) => B[x.p].ids.length + B[x.q].ids.length, hits = (x: { p: number; q: number }) => !!F.pair && F.pair.includes(B[x.p].key) && F.pair.includes(B[x.q].key);
      const pairs = both.flatMap((r, p) => r.map((v, q) => ({ v, p, q }))).filter((x) => x.v && x.p < x.q).sort((x, y) => +hits(y) - +hits(x) || y.v - x.v || size(y) - size(x)).slice(0, tight ? 8 : 10), top = pairs[0]?.v ?? 1;
      const R = H / 2 - 24 * px, r0 = R * 0.86, gap = Math.min(0.07, 1.4 / n), least = Math.min(0.07, 2.4 / n), turn = (TAU - (gap + least) * n) / total; let a = gap / 2;
      const arcs = B.map((g) => { const o = { a, e: a + least + g.ids.length * turn }; a = o.e + gap; return o; }), P = (r: number, q: number): Spot => [r * Math.sin(q), r * Math.cos(q), 0];
      // Each band leaves an arc on the side that faces the other one, as wide as the days they shared.
      const seat = new Map<string, [number, number]>();
      B.forEach((_, p) => { const l = pairs.filter((x) => x.p === p || x.q === p).map((x) => ({ v: x.v, q: x.p === p ? x.q : x.p })).sort((x, y) => ((p - x.q + n) % n) - ((p - y.q + n) % n)), long = arcs[p].e - arcs[p].a, w = l.map((x) => Math.min((0.3 * x.v) / top, (long * 0.94 * x.v) / sum(l.map((z) => z.v)))), air = (long - sum(w)) / (l.length + 1); let q = arcs[p].a; l.forEach((x, j) => { q += air; seat.set(`${p}:${x.q}`, [q, q + w[j]]); q += w[j]; }); });
      const used = new Set<number>(), left = B.map((g) => g.ids.length * 0.55), rIn = r0 - 6 * px, bend = (q0: number, q1: number, t: number): Spot => { const u = P(rIn, q0), v = P(rIn, q1), k0 = (1 - t) ** 2, k1 = t * t; return [k0 * u[0] + k1 * v[0], k0 * u[1] + k1 * v[1], 0]; };
      const strips = pairs.map((x) => {
        const { p, q } = x, [a0, a1] = seat.get(`${p}:${q}`)!, [e0, e1] = seat.get(`${q}:${p}`)!, run = [0];
        for (let c = 0; c < 80; c++) { const m = (c + 0.5) / 80, u = bend(a0, e1, m), v = bend(a1, e0, m), f = bend((a0 + a1) / 2, (e0 + e1) / 2, c / 80), g = bend((a0 + a1) / 2, (e0 + e1) / 2, (c + 1) / 80); run.push(run[c] + Math.hypot(u[0] - v[0], u[1] - v[1]) * Math.hypot(g[0] - f[0], g[1] - f[1])); }
        // In a band lie entries from the days the two shared, half of it for each.
        const own = on.get(`${p}:${q}`)!, take = (l: number[], g: number) => { const most = Math.min(left[g], run[80] / (2 * (4.6 * px) ** 2)), out: number[] = []; for (const i of l) { if (out.length >= most) break; if (!used.has(i)) { used.add(i); out.push(i); } } left[g] -= out.length; return out; };
        return { ...x, a0, a1, e0, e1, run, ids: [...take(own[0], p), ...take(own[1], q)] };
      });
      for (const { p, q, a0, a1, e0, e1, run, ids } of strips.reverse()) {
        const hit = hits({ p, q }), thick = b.thick * 0.6;
        const along = (u: number) => { const goal = u * run[80]; let l = 0, h = 80; while (h - l > 1) { const m = (l + h) >> 1; if (run[m] <= goal) l = m; else h = m; } return (l + (goal - run[l]) / (run[h] - run[l] || 1)) / 80; };
        b.fill(ids, run[80], (u, v) => bend(lerp(a0, a1, 0.05 + v * 0.9), lerp(e1, e0, 0.05 + v * 0.9), along(u)), { fine: hit ? 2.6 : 3.6, thick, cells: [40, 2], mesh: (u, v) => bend(lerp(a0, a1, v), lerp(e1, e0, v), u) });
        for (const [x, y] of [[a0, e1], [a1, e0]]) { if (hit || !b.flat) rim((t) => bend(x, y, t), 60, hit ? 1 : 0.35, "ink", thick); else { b.trail((t) => bend(x, y, t / 2), 30, 0.6, inkOf(B[p])); b.trail((t) => bend(x, y, 0.5 + t / 2), 30, 0.6, inkOf(B[q])); } }
      }
      B.forEach((g, i) => {
        const { a: p, e } = arcs[i], m = (p + e) / 2, x = Math.sin(m), y = Math.cos(m), ink = inkOf(g), pad = b.flat ? Math.min(0.012, (e - p) * 0.1) : 0, i0 = b.flat ? r0 + 4 * px : r0, i1 = b.flat ? R - 4 * px : R;
        b.fill(g.ids.filter((id) => !used.has(id)), ((e - p) / 2) * (R * R - r0 * r0), (u, v) => P(Math.sqrt(lerp(i0 * i0, i1 * i1, v)), lerp(p + pad, e - pad, u)), { fine: 3.4, cells: [Math.ceil((e - p) * 14) + 1, 1] });
        if (b.flat) { for (const r of [r0, R]) b.arc(r, p, e, 0.85, ink); for (const q of [p, e]) b.seg(P(r0, q), P(R, q), 0.5, ink); }
        const side = Math.abs(x) < 0.12; b.label(name(g), x * (R + 11 * px), y * (R + 11 * px), side ? 0 : x > 0 ? 1 : -1, { z: b.thick * 1.6, up: side ? (y > 0 ? 1 : -1) : 0, rank: 100 + g.ids.length, ids: g.ids, ink: b.flat ? ink : undefined });
      });
      return true;
    }
    case "transitions": {
      // Every row is a topic. A strand is a switch: from the conversation you left to the one you went to.
      const place = new Map(B.map((g, i) => [g.key, i])), way = (F.switches ?? []).filter((x) => place.has(x.from) && place.has(x.to)).slice(0, 12).map((x) => ({ ...x, p: place.get(x.from)!, q: place.get(x.to)! }));
      const head = 26 * px, ml = longest(B), x0 = L + ml + 6 * px, w = W - (x0 - L) - 6 * px, a0 = x0 + w * 0.2, a1 = x0 + w * 0.9, gap = Math.min(9 * px, (H * 0.24) / B.length), size = B.map((g) => Math.pow(g.ids.length, 0.72) + Math.pow(total, 0.72) * 0.022), k0 = (H - head - 6 * px - gap * (B.length - 1)) / sum(size);
      let y = T - head; const at = B.map((_, i) => { const t = size[i] * k0, o = { top: y, t, mid: y - t / 2 }; y -= t + gap; return o; });
      const names = spread(at.map((o) => o.mid), 25 * px, -H / 2 + 6 * px, T - head);
      // One thickness for one switch everywhere, so that the strands can be compared.
      const out = B.map((_, i) => sum(way.filter((x) => x.p === i).map((x) => x.ids.length))), into = B.map((_, i) => sum(way.filter((x) => x.q === i).map((x) => x.ids.length))), each = Math.max(0.9 * px, Math.min(3.4 * px, ...at.map((o, i) => (o.t * 0.9) / Math.max(1, out[i], into[i]))));
      const ride = new Set(way.flatMap((x) => x.ids)), sm = (v: number) => v * v * v * (v * (6 * v - 15) + 10);
      B.forEach((g, i) => {
        const { top, t } = at[i], ink = b.flat ? inkOf(g) : "ink", stay = g.ids.filter((e) => !ride.has(e)), here = stay.filter((_, j) => j % 3), there = stay.filter((_, j) => !(j % 3));
        b.block(here, x0, top - t, a0 - x0, t, { fine: 3.6, bare: true }); b.block(there, a1, top - t, x0 + w - a1, t, { fine: 3.6, bare: true });
        b.frame(x0, top - t, a0 - x0, t, 0.7, ink); b.frame(a1, top - t, x0 + w - a1, t, 0.7, ink);
        b.label(name(g), x0 - 9 * px, names[i], -1, { rank: 100 + g.ids.length, ids: g.ids, ink: b.flat ? ink : undefined });
      });
      const seenOut = B.map(() => 0), seenIn = B.map(() => 0), seats = new Map(way.map((x) => [x, { l: 0, e: 0 }]));
      for (const x of [...way].sort((u, v) => u.q - v.q)) { seats.get(x)!.l = at[x.p].mid + (out[x.p] / 2 - seenOut[x.p] - x.ids.length / 2) * each; seenOut[x.p] += x.ids.length; }
      for (const x of [...way].sort((u, v) => u.p - v.p)) { seats.get(x)!.e = at[x.q].mid + (into[x.q] / 2 - seenIn[x.q] - x.ids.length / 2) * each; seenIn[x.q] += x.ids.length; }
      for (const x of [...way].reverse()) {
        const { l, e } = seats.get(x)!, n = x.ids.length, th = n * each, hit = x === way[0], path = (u: number) => lerp(l, e, sm(u));
        if (!b.flat) { b.wash([B[x.p].ids[0]], (a1 - a0) * th, (u, v) => [lerp(a0, a1, u), path(u) + (v - 0.5) * th, 0], { fine: hit ? 1.7 : 2.3, only: hit ? -3 : undefined, thick: b.thick * (hit ? 1.1 : 0.8), cells: [48, 1] }); if (hit) for (const o of [-0.5, 0.5]) b.edge(a0, a1, (u) => path(u) + o * th, 1, "ink", 80, b.thick * 1.1); }
        // On paper it is one line for each time, and on it rides the entry that the next conversation began with.
        x.ids.forEach((i, j) => { const o = ((j + 0.5) / n - 0.5) * th, u = 0.08 + 0.84 * ((j * 0.618034 + 0.3) % 1); if (b.flat) b.trail((t) => [lerp(a0, a1, t), path(t) + o, 0], 48, hit ? 1 : 0.6, hit ? "ink" : inkOf(B[x.p])); b.put(i, lerp(a0, a1, u), path(u) + o, b.thick ? b.thick * 1.15 : 0); });
      }
      b.label(tr("this conversation"), x0, T, 1, { up: -1, kind: "soft", rank: 1e9 }); b.label(tr("the next one"), x0 + w, T, -1, { up: -1, kind: "soft", rank: 1e9 });
      return true;
    }
    case "clock": {
      // Hours go round, and whoever spoke has a ring. Dots are packed evenly everywhere, so how far they reach is how many there are.
      const who = [tr("You"), tr("Assistants"), tr("Others")].map((label, v) => ({ label, at: Array.from({ length: 24 }, () => [] as number[]) })), count = new Array(24).fill(0);
      for (const i of all) { const h = new Date(d.ts[i]).getHours(); who[Math.min(2, d.speaker[i])].at[h].push(i); count[h]++; }
      const rings = who.filter((r) => r.at.some((x) => x.length)), high = rings.map((r) => Math.max(...r.at.map((x) => x.length))), best = count.indexOf(Math.max(...count));
      const R = H / 2 - 28 * px, r0 = R * 0.24, open = tight ? 0.5 : 0.4, part = (TAU - open) / 24, Q = (h: number) => open / 2 + h * part, P = (r: number, q: number): [number, number, number] => [r * Math.sin(q), r * Math.cos(q), 0];
      const least = 0.16 * sum(high), sizes = high.map((v) => Math.max(v, least)), area = (R * R - r0 * r0) / sum(sizes); let from = r0 * r0;
      b.arc(r0, Q(0), Q(24), 0.5);
      for (let h = 0; h <= 24; h++) b.seg(P(r0, Q(h)), P(R + (h % 6 ? 0 : 6 * px), Q(h)), h ? 0.2 : 0.9);
      rings.forEach((ring, j) => {
        const to = from + sizes[j] * area, lo = from, m = Math.sqrt((from + to) / 2); from = to;
        b.arc(Math.sqrt(to), Q(0), Q(24), j === rings.length - 1 ? 0.75 : 0.5);
        b.label(ring.label, 0, m, 0, { kind: "soft", rank: 1e8, ids: ring.at.flat() });
        ring.at.forEach((ids, h) => { if (!ids.length) return; const top = lo + ids.length * area, p = Q(h) + part * 0.07, e = Q(h) + part * 0.93, i0 = lo + (Math.sqrt(lo) * 5 * px); b.fill(byB(ids), ((e - p) / 2) * (top - lo), (u, v) => P(Math.sqrt(lerp(i0, Math.max(i0, top - Math.sqrt(top) * 3 * px), u)), lerp(p, e, v))); });
      });
      b.arc(R + 6 * px, Q(best), Q(best + 1), 1);
      for (let h = 0; h < 24; h += tight ? 3 : 1) { const q = Q(h + 0.5), x = Math.sin(q), y = Math.cos(q), hot = h === best; if (tight && Math.abs(h - best) === 1 && !hot) continue; b.label(hot ? clockTime(h) : String(h).padStart(2, "0"), x * (R + 17 * px), y * (R + 15 * px), Math.abs(x) < 0.16 ? 0 : x > 0 ? 1 : -1, { kind: hot ? "" : "soft", rank: hot ? 1e9 : 60 }); }
      return true;
    }
    case "waves": {
      // A row each, the one that peaked first on top.
      const c = cross(), n = A.length, foot = 24 * px, x0 = L, w = W - longest(B) - 10 * px, wide = Math.max(0.8, n / 24), pitch = (H - foot) / B.length, N = 260;
      const at = (i: number) => c.reduce((m, r, j) => (r[i].length > c[m][i].length ? j : m), 0), order = B.map((_, i) => i).sort((p, q) => at(p) - at(q) || B[q].ids.length - B[p].ids.length);
      const f = (i: number, t: number) => Math.sqrt(flowing(c.map((r) => r[i].length), t * n - 0.5, wide)), rows = order.map((i) => Array.from({ length: N + 1 }, (_, j) => f(i, j / N))), max = highest(rows.flat(), 1e-6);
      order.forEach((i, r) => {
        const g = B[i], y = T - (r + 1) * pitch + pitch * 0.08, up = (t: number) => { const q = t * N, j = Math.min(N - 1, Math.floor(q)); return y + (lerp(rows[r][j], rows[r][j + 1], q - j) / max) * pitch * 0.88; };
        b.band(g.ids, x0, x0 + w, () => y, up);
        b.trail((t) => [x0 + t * w, up(t), 0], N, 0.6, inkOf(g)); b.line(x0, y, x0 + w, y, 0.25);
        b.label(name(g), x0 + w + 10 * px, y + 7 * px, 1, { rank: 100 + g.ids.length, ids: g.ids, ink: inkOf(g) });
      });
      feet(A, (i) => x0 + ((i + 0.5) / n) * w, -H / 2 + foot - 6 * px, w / n);
      return true;
    }
    case "grid": {
      const per = k.per, c = cross().map((r) => Array.from({ length: Math.ceil(B.length / per) }, (_, i) => r.slice(i * per, (i + 1) * per).flat())), cols = c[0].length, foot = 24 * px, ml = longest(A) + 6 * px;
      const cw = (W - ml) / cols, ch = Math.min((H - foot) / A.length, cw * 2), y0 = (ch * A.length) / 2 + foot / 2, x0 = L + ml, max = highest(c.flat().map((x) => x.length), 1);
      for (let i = 0; i <= cols; i++) b.line(x0 + i * cw, y0, x0 + i * cw, y0 - ch * A.length, 0.16); for (let r = 0; r <= A.length; r++) b.line(x0, y0 - r * ch, x0 + W - ml, y0 - r * ch, 0.16);
      A.forEach((g, r) => {
        const y = y0 - (r + 1) * ch; b.label(name(g), x0 - 9 * px, y + ch / 2, -1, { rank: 100 + g.ids.length, ids: g.ids, ink: inkOf(g) });
        c[r].forEach((ids, i) => { if (!ids.length) return; const q = Math.max(0.3, Math.sqrt(ids.length / max)), bw = cw * 0.88 * q, bh = ch * 0.88 * q; b.block(ids, x0 + (i + 0.5) * cw - bw / 2, y + ch / 2 - bh / 2, bw, bh, { bare: true }); });
      });
      const X = (i: number) => x0 + (i + 0.5) * cw; feet(c[0].map((_, i) => ({ ...B[i * per], ids: c.flatMap((r) => r[i]) })), X, y0 - ch * A.length - 6 * px, cw);
      const row = A.findIndex((g) => g.key === F.peak?.topic), col = B.findIndex((g) => g.key === F.peak?.at); if (row >= 0 && col >= 0) b.frame(X(Math.floor(col / per)) - cw / 2, y0 - (row + 1) * ch, cw, ch, 1);
      return true;
    }
    case "ribbon": {
      // One strip, folded back and forth, from the oldest at the top to the newest at the bottom.
      const rows = tight ? 7 : 5, pitch = (H - 26 * px) / rows, r = pitch / 2, w = W - 2 * r - 16 * px, half = pitch * 0.29, bow = Math.PI * r, full = rows * w + (rows - 1) * bow, y0 = T - 24 * px - r + pitch * 0.12;
      const at = (q: number, o: number): Spot => {
        const l = Math.max(0, Math.min(1, q)) * full, i = Math.min(rows - 1, Math.floor(l / (w + bow))), m = l - i * (w + bow), way = i % 2 ? -1 : 1, y = y0 - i * pitch;
        if (m <= w) return [way * (m - w / 2), y + way * o * half, 0];
        const a = ((m - w) / bow) * Math.PI, z = r + way * o * half; return [way * (w / 2 + z * Math.sin(a)), y - r + z * Math.cos(a), 0];
      };
      // The longest unbroken piece of each project wears its name.
      const piece = B.map(() => ({ n: 0, q: 0 })); let p = 0;
      A.forEach((g) => {
        const l = g.ids.length / total, from = p, cuts = Math.max(2, Math.ceil(l * 700)), ids = byB(g.ids); p += l;
        for (let j = 0, e = 0; j < ids.length; j = e) { while (e < ids.length && inB[ids[e]] === inB[ids[j]]) e++; const o = piece[inB[ids[j]]]; if (o && e - j > o.n) { o.n = e - j; o.q = from + (l * (j + e)) / 2 / ids.length; } }
        b.fill(ids, l * full * half * 2, (u, v) => at(from + u * l, (v * 2 - 1) * (b.flat ? 0.9 : 1)), { fine: 3, cells: [cuts, 1], mesh: (u, v) => at(from + u * l, v * 2 - 1) });
        for (const o of [-1, 1]) b.trail((t) => at(from + t * l, o), cuts, 0.6); b.seg(at(from, -1), at(from, 1), 0.75);
        if (l * full > 46 * px) { const i = Math.floor((from * full) / (w + bow)), m = at(from + 1e-4, 0), way = i % 2 ? -1 : 1; if (from * full - i * (w + bow) < w) b.label(short(g.label) + (s.counts ? `, ${num(g.ids.length)}` : ""), m[0], y0 - i * pitch + half + 3 * px, way as 1 | -1, { up: 1, kind: "soft", rank: g.ids.length, ids: g.ids }); }
      });
      b.seg(at(1, -1), at(1, 1), 0.75);
      B.map((g, i) => ({ g, ...piece[i] })).filter((x) => real(x.g, then) && x.n * (full / total) > 24 * px).sort((x, y) => y.n - x.n).slice(0, 12).forEach(({ g, n, q }) => { const m = at(q, 0); b.label(name(g), m[0], m[1], 0, { kind: "box", rank: 1e6 + n, ids: g.ids, ink: inkOf(g) }); });
      return true;
    }
    case "wheel": {
      // Every slice is a stretch of time and reaches as far out as it was busy, layered by project.
      const c = cross(), n = A.length, R = H / 2 - 24 * px, r0 = R * 0.3, max = most(A).ids.length, part = TAU / n, P = (r: number, q: number): [number, number, number] => [r * Math.sin(q), r * Math.cos(q), 0], full = R * R - r0 * r0, pad = Math.min(0.02, part * 0.07);
      b.arc(r0, 0, TAU, 0.5); for (const f of [0.5, 1]) b.arc(Math.sqrt(r0 * r0 + f * full), 0, TAU, 0.13);
      A.forEach((g, i) => {
        const p = i * part + pad, e = (i + 1) * part - pad, m = (p + e) / 2; let q = r0 * r0;
        B.forEach((o, j) => { const ids = c[i][j]; if (!ids.length) return; const to = q + (ids.length / max) * full, lo = Math.sqrt(q), hi = Math.sqrt(to), in0 = Math.min(1.5 * px, (hi - lo) * 0.2); q = to; b.fill(ids, ((e - p) / 2) * (hi * hi - lo * lo), (u, v) => P(Math.sqrt(lerp((lo + in0) ** 2, (hi - in0) ** 2, v)), lerp(p, e, 0.03 + u * 0.94))); b.arc(hi, p, e, 0.55, inkOf(o)); });
        if (g.ids.length) for (const z of [p, e]) b.seg(P(r0, z), P(Math.sqrt(q), z), 0.4);
        const x = Math.sin(m), up = Math.abs(x) < 0.15, r = Math.sqrt(q) + 9 * px; b.label(short(g.label) + (s.counts ? `, ${num(g.ids.length)}` : ""), x * r, Math.cos(m) * r, up ? 0 : x > 0 ? 1 : -1, { up: up ? (Math.cos(m) > 0 ? 1 : -1) : 0, kind: g.ids.length === max ? "" : "soft", rank: g.ids.length, ids: g.ids });
      });
      // Every project is named once, on its largest piece.
      B.filter((g) => real(g, then)).slice(0, 8).forEach((o) => { const j = B.indexOf(o), i = c.reduce((m, r, x) => (r[j].length > c[m][j].length ? x : m), 0), before = sum(c[i].slice(0, j).map((x) => x.length)), q = P(Math.sqrt(r0 * r0 + ((before + c[i][j].length / 2) / max) * full), (i + 0.5) * part); b.label(name(o), q[0], q[1], 0, { kind: "box", rank: 1000 + o.ids.length, ids: o.ids, ink: inkOf(o) }); });
      return true;
    }
    case "returns": {
      // Every entry lies at how long its topic had been left alone before it. Same-day ones wait in the first column, the rest spread out to the right.
      const DAY = 864e5, foot = 24 * px, tail = tight ? 0 : 128 * px, x0 = L + longest(B) + 4 * px, w = W - (x0 - L) - tail - 8 * px, pitch = (H - foot) / B.length, h = Math.min(pitch * 0.37, 28 * px), lo = -H / 2 + foot, bins = 90;
      const days = (n: number) => some(Math.max(1, Math.round(n)), "day"), mid = (l: number[]) => [...l].sort((p, q) => p - q)[l.length >> 1];
      const wait = B.map((g) => g.ids.map((i, j) => (j ? (d.ts[i] - d.ts[g.ids[j - 1]]) / DAY : 0))), back = wait.map((r) => r.filter((v) => v >= 1)), every = back.flat();
      const most = every.reduce((m, v) => Math.max(m, v), 2), same = Math.max(1, ...wait.map((r) => r.filter((v) => v < 1).length));
      const first = w * (tight ? 0.2 : 0.16), air = (tight ? 20 : 30) * px, far = Math.log(Math.max(most, 8)), X = (v: number) => x0 + first + air + (w - first - air) * Math.min(1, Math.log(Math.max(v, 1)) / far);
      b.label(tr("same day"), x0 + first / 2, lo - 8 * px, 0, { up: -1, kind: "soft", rank: 1e5 });
      let last = -Infinity;
      for (const [v, n] of [[1, tr("1 day")], [2, "2"], [4, "4"], [7, "7"], [14, "14"], [30, "30"], [90, "90"], [365, tr("1 year")]] as [number, string][]) if (v <= most) { const x = X(v); b.line(x, lo, x, T, 0.14); if (x - last > 22 * px) { b.label(n, x, lo - 8 * px, 0, { up: -1, kind: "soft", rank: 9e4 - v }); last = x; } }
      B.forEach((g, k) => {
        const y = T - (k + 0.5) * pitch, ink = inkOf(g), v = wait[k], at = (q: number) => Math.min(bins - 1, Math.floor(((X(q) - x0) / w) * bins)), n = new Array(bins).fill(0); for (const q of back[k]) n[at(q)]++;
        const peak = Math.max(...n, 1), block = h * Math.max(0.12, Math.sqrt((v.length - back[k].length) / same));
        b.room(w * h, g.ids.length);
        g.ids.forEach((i, j) => { const q = v[j], up = b.rnd() * 2 - 1; if (q < 1) b.put(i, x0 + first * b.rnd(), y + up * block); else b.put(i, X(q) + (b.rnd() - 0.5) * (w / bins), y + up * h * (0.15 + 0.85 * Math.sqrt(n[at(q)] / peak))); });
        b.line(x0, y - pitch / 2, x0 + w, y - pitch / 2, 0.14); b.label(name(g), x0 - 10 * px, y, -1, { rank: 100 + g.ids.length, ids: g.ids, ink, row: g.key });
        if (!back[k].length) return;
        const u = X(mid(back[k])); b.line(u, y - h, u, y + h, 1, ink); if (!tight) b.label(tr("usually {0}", days(mid(back[k]))), x0 + w + 10 * px, y, 1, { kind: "soft", rank: 90, ids: g.ids, row: g.key });
      });
      return true;
    }
    case "lifelines": {
      // Each topic from its first word to its last. Dots stand where it was alive.
      const foot = 24 * px, DAY = 864e5, span = (g: Group) => (d.ts[g.ids[g.ids.length - 1]] - d.ts[g.ids[0]]) / DAY, live = (g: Group) => lately(d, g.ids, now).late > 0;
      const list = [...B].sort((p, q) => +(p.key === "rest") - +(q.key === "rest") || d.ts[p.ids[0]] - d.ts[q.ids[0]] || span(q) - span(p)), tail = tight ? 0 : 128 * px, x0 = L + longest(B) + 4 * px, w = W - (x0 - L) - tail - 8 * px, X = clock(x0, w, -H / 2 + foot, T), pitch = (H - foot) / list.length;
      const bins = 150, most = Math.max(...list.map((g) => { const r = new Array(bins).fill(0); for (const i of g.ids) r[Math.min(bins - 1, Math.max(0, Math.floor(((X(d.ts[i]) - x0) / w) * bins)))]++; return Math.max(...r); }));
      list.forEach((g, k) => {
        const y = T - (k + 0.5) * pitch, a = X(d.ts[g.ids[0]]), e = Math.max(X(d.ts[g.ids[g.ids.length - 1]]), a + 3 * px), ink = inkOf(g), h = Math.min(pitch * 0.36, 30 * px), n = new Array(bins).fill(0), at = (i: number) => Math.min(bins - 1, Math.max(0, Math.floor(((X(d.ts[i]) - x0) / w) * bins)));
        for (const i of g.ids) n[at(i)]++;
        // The busier a stretch, the taller it stands.
        b.room(w * h, g.ids.length); for (const i of g.ids) { const t = h * (0.3 + 0.7 * Math.sqrt(n[at(i)] / most)); b.put(i, X(d.ts[i]) + (b.rnd() - 0.5) * (w / bins), y + (b.rnd() * 2 - 1) * t); }
        b.line(a, y, e, y, 0.6, ink); b.line(a, y - h, a, y + h, 0.85, ink); if (!live(g)) b.line(e, y - h, e, y + h, 0.85, ink);
        b.label(name(g), x0 - 10 * px, y, -1, { rank: 100 + g.ids.length, ids: g.ids, ink, row: g.key });
        if (!tight && real(g, then)) b.label(`${lasted(span(g))}${live(g) ? tr(", still going") : ""}`, x0 + w + 10 * px, y, 1, { kind: "soft", rank: 90, ids: g.ids, row: g.key });
      });
      return true;
    }
    case "balance": {
      // Your words rise above the line, the answers hang below it.
      const foot = 24 * px, head = 98 * px, x0 = L + head, w = W - head - longest(B) - 12 * px, DAY = 864e5, a0 = d.ts[all[0]], a1 = Math.max(d.ts[all[total - 1]], a0 + 7 * DAY), X = clock(x0, w, -H / 2 + foot, -H / 2 + foot), n = Math.max(10, Math.min(44, Math.round((a1 - a0) / DAY / 10))), N = 300, mid = foot / 2, air = 3 * px;
      const bin = (i: number) => Math.min(n - 1, Math.floor(((X(d.ts[i]) - x0) / w) * n)), side = [0, 1].map(() => B.map(() => [] as number[])); for (const i of all) side[d.speaker[i] === 0 ? 0 : 1][inB[i]].push(i);
      const rows = side.map((l) => l.map((ids) => { const c = new Array(n).fill(0); for (const i of ids) c[bin(i)]++; return Array.from({ length: N + 1 }, (_, j) => flowing(c, (j / N) * n - 0.5, 0.9)); }));
      const max = Math.max(...rows.flatMap((l) => Array.from({ length: N + 1 }, (_, j) => sum(l.map((r) => r[j])))), 1e-6), k1 = ((H - foot) / 2 - 10 * px - air * B.length) / max, ends: { g: Group; y: number }[] = [];
      rows.forEach((l, v) => {
        const way = v ? -1 : 1, up = new Float64Array(N + 1).fill(4 * px);
        B.forEach((g, k) => {
          if (!side[v][k].length) return;
          const from = Float64Array.from(up), to = from.map((q, j) => q + l[k][j] * k1); to.forEach((q, j) => (up[j] = q + air * Math.min(1, (l[k][j] * k1) / (5 * px))));
          const read = (a: Float64Array) => (t: number) => { const q = Math.max(0, Math.min(N, t * N)), i = Math.min(N - 1, Math.floor(q)); return mid + way * lerp(a[i], a[i + 1], q - i); }, lo = read(from), hi = read(to);
          b.band(side[v][k], x0, x0 + w, v ? hi : lo, v ? lo : hi);
          for (let j = 0; j < N; j++) if (l[k][j] * k1 > 0.8 * px && l[k][j + 1] * k1 > 0.8 * px) b.pen([x0 + (j / N) * w, hi(j / N), 0], [x0 + ((j + 1) / N) * w, hi((j + 1) / N), 0], 1, b.flat ? inkOf(g) : "ink");
          if (!v) ends.push({ g, y: (lo(1) + hi(1)) / 2 });
        });
      });
      const at = spread(ends.map((o) => o.y).reverse(), 25 * px, mid + 8 * px, T - 6 * px).reverse(); ends.forEach(({ g, y }, i) => { b.path([[x0 + w + 2 * px, y], [x0 + w + 8 * px, at[i]]], 0.6, inkOf(g)); b.label(name(g), x0 + w + 12 * px, at[i], 1, { rank: 100 + g.ids.length, ids: g.ids, ink: inkOf(g) }); });
      b.line(x0, mid, x0 + w, mid, 1);
      const mine = side[0].flat(), rest = side[1].flat(); b.label(tr("Your words"), x0 - 10 * px, mid + 14 * px, -1, { kind: "box", rank: 1e9, ids: mine }); b.label(tr("Answers"), x0 - 10 * px, mid - 14 * px, -1, { kind: "box", rank: 1e9, ids: rest });
      return true;
    }
  }
  return false;
}
