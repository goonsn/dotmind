import type { Board, Group, Ink } from "./arrange.ts";
import type { BrainData } from "../../../shared/types.ts";
import type { Sight } from "../../../shared/sight.ts";

/** What the drawings below work with. It is all made in `arrange`. */
export interface Desk {
  b: Board; d: BrainData; s: Sight; all: number[]; A: Group[]; B: Group[]; inB: Int32Array;
  W: number; H: number; px: number; L: number; T: number; tight: boolean;
  cross: () => number[][][]; name: (g: Group) => string; longest: (g: Group[], more?: number) => number; byB: (ids: number[]) => number[];
  feet: (list: Group[], X: (k: number) => number, y: number, gap: number) => void;
  speakers: () => Group[]; clock: (x: number, w: number, y0: number, y1: number) => (t: number) => number; flowing: (row: number[], c: number, wide?: number) => number;
}
const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const num = (n: number) => n.toLocaleString("en");
const entries = (n: number) => `${num(n)} ${n === 1 ? "entry" : "entries"}`;
const share = (n: number, all: number) => { const p = (100 * n) / (all || 1); return p && p < 1 ? "under 1%" : `${Math.round(p)}%`; };
const most = (l: Group[]) => l.reduce((m, g) => (g.ids.length > m.ids.length ? g : m), l[0]);
const short = (t: string) => t.replace("Week of ", "").replace(/ \d{4}$/, "");
const inkOf = (g: Group): Ink => g.color ?? "ink";
const clockTime = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** Moves heights, highest first, just far enough apart to be read. */
export function spread(ys: number[], gap: number, lo: number, hi: number) {
  const out = [...ys], step = Math.min(gap, (hi - lo) / Math.max(1, ys.length - 1));
  for (let i = 0; i < out.length; i++) out[i] = Math.min(out[i], i ? out[i - 1] - step : hi);
  for (let i = out.length - 1; i >= 0; i--) out[i] = Math.max(out[i], i < out.length - 1 ? out[i + 1] + step : lo);
  return out;
}

/** The graphs that are drawn in their own way on paper. Every dot in them is an entry. Says what the picture tells, or nothing when the solid drawing only needs flattening. */
export function flat(k: Desk): string | null {
  const { b, d, s, all, A, B, inB, W, H, px, L, T, tight, cross, name, longest, byB, feet, flowing, clock } = k, total = all.length;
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
      const ends = spread(order.map((i) => (lo[i][N] + hi[i][N]) / 2), 16 * px, -H / 2 + foot + 6 * px, T - 6 * px);
      order.forEach((i, r) => {
        const g = B[i], ink = inkOf(g);
        b.band(g.ids, x0, x0 + w, read(lo[i]), read(hi[i]));
        for (const a of [lo[i], hi[i]]) for (let j = 0; j < N; j++) if (hi[i][j] - lo[i][j] > 0.7 * px && hi[i][j + 1] - lo[i][j + 1] > 0.7 * px) b.line(x0 + (j / N) * w, a[j], x0 + ((j + 1) / N) * w, a[j + 1], 0.5, ink);
        const y = (lo[i][N] + hi[i][N]) / 2, x = x0 + w; b.path([[x + 4 * px, y], [x + 8 * px, y], [x + tail - 6 * px, ends[r]], [x + tail - 2 * px, ends[r]]], 0.6, ink);
        b.label(name(g), x + tail + 2 * px, ends[r], 1, { rank: 100 + g.ids.length, ids: g.ids, ink });
      });
      feet(A, (i) => x0 + ((i + 0.5) / n) * w, -H / 2 + foot - 6 * px, w / n);
      const lead = (i: number) => B[c[i].reduce((m, x, q) => (x.length > c[i][m].length ? q : m), 0)].label, from = A.findIndex((g) => g.ids.length), to = A.findLastIndex((g) => g.ids.length);
      return `${lead(from) === lead(to) ? `${lead(to)} led at the start and still does.` : `It began with ${lead(from)}. Lately it is ${lead(to)}.`} The widest point is ${most(A).label}.`;
    }
    case "flow": {
      // Two sides: the projects, and where their entries came from.
      const from = s.first || (A.length > 1 && most(A).ids.length < total * 0.9) ? A : k.speakers(), inF = new Int32Array(d.ids.length); from.forEach((g, i) => { for (const e of g.ids) inF[e] = i; });
      const way = B.map(() => from.map(() => [] as number[])); for (const i of all) way[inB[i]][inF[i]].push(i);
      const sides = [B, from], node = 8 * px, x0 = L + longest(B) + 8 * px, x1 = L + W - longest(from) - 8 * px, slim = 2.4 * px;
      // One scale for both sides, so a band is as thick where it ends as where it began.
      const inner = (l: number[][]) => slim * Math.max(0, l.filter((x) => x.length).length - 1), pads = [way.map(inner), from.map((_, q) => inner(way.map((r) => r[q])))], apart = sides.map((l) => Math.min(l === from ? 34 * px : 15 * px, (H * 0.34) / l.length));
      const scale = Math.min(...sides.map((l, i) => (H - 8 * px - apart[i] * (l.length - 1) - sum(pads[i])) / total));
      const st = sides.map((l, i) => { const t = l.map((g, j) => g.ids.length * scale + pads[i][j]); let y = (sum(t) + apart[i] * (l.length - 1)) / 2; return l.map((_, j) => { const o = { top: y, t: t[j], at: y }; y -= t[j] + apart[i]; return o; }); });
      const sm = (v: number) => v * v * (3 - 2 * v); let hot = { n: 0, p: 0, q: 0 };
      way.forEach((r, p) => r.forEach((ids, q) => {
        if (!ids.length) return; if (ids.length > hot.n) hot = { n: ids.length, p, q };
        const l = st[0][p], e = st[1][q], t = ids.length * scale, a = l.at, z = e.at, hi = (v: number) => lerp(a, z, sm(v)), lo = (v: number) => hi(v) - t, xa = x0 + node + 3 * px, xb = x1 - node - 3 * px;
        l.at -= t + slim; e.at -= t + slim;
        b.band(ids, xa, xb, lo, hi);
        for (const f of t > 2 * px ? [hi, lo] : [hi]) b.trail((v) => [lerp(xa, xb, v), f(v), 0], 60, 0.42, inkOf(B[p]));
      }));
      sides.forEach((l, i) => {
        const at = spread(st[i].map((o) => o.top - o.t / 2), 15 * px, -H / 2 + 6 * px, T - 6 * px);
        l.forEach((g, j) => { if (!g.ids.length) return; const o = st[i][j], x = i ? x1 - node : x0; b.frame(x, o.top - o.t, node, o.t, 0.85, inkOf(g)); b.label(name(g), i ? x1 + 8 * px : x0 - 8 * px, at[j], i ? 1 : -1, { rank: 100 + g.ids.length, ids: g.ids, ink: inkOf(g) }); });
      });
      return `The biggest stream runs between ${B[hot.p].label} and ${from[hot.q].label}, with ${entries(hot.n)}, ${share(hot.n, total)} of what is shown.`;
    }
    case "chord": {
      const days = new Map<number, Map<number, number[]>>(), day = (t: number) => { const e = new Date(t); return e.getFullYear() * 400 + e.getMonth() * 32 + e.getDate(); };
      for (const i of all) { const q = day(d.ts[i]); let m = days.get(q); if (!m) days.set(q, (m = new Map())); const l = m.get(inB[i]); if (l) l.push(i); else m.set(inB[i], [i]); }
      const n = B.length, both = B.map(() => B.map(() => 0)), on = new Map<string, number[]>();
      for (const m of days.values()) { const l = [...m.keys()].sort((p, q) => p - q); l.forEach((p, i) => l.slice(i + 1).forEach((q) => { both[p][q]++; both[q][p]++; const key = `${p}:${q}`, o = on.get(key) ?? []; if (!on.has(key)) on.set(key, o); o.push(m.get(p)![0], m.get(q)![0]); })); }
      const pairs = both.flatMap((r, p) => r.map((v, q) => ({ v, p, q }))).filter((x) => x.v && x.p < x.q).sort((x, y) => y.v - x.v), top = pairs[0];
      const R = H / 2 - 24 * px, r0 = R * 0.84, gap = Math.min(0.07, 1.4 / n), least = 0.07, turn = (TAU - (gap + least) * n) / total; let a = gap / 2;
      const arcs = B.map((g) => { const o = { a, e: a + least + g.ids.length * turn }; a = o.e + gap; return o; }), P = (r: number, q: number): [number, number, number] => [r * Math.sin(q), r * Math.cos(q), 0];
      // Each pair leaves an arc on the side that faces the other one.
      const seat = new Map<string, number>(); B.forEach((_, p) => { const l = B.map((_, q) => q).filter((q) => both[p][q]).sort((x, y) => ((p - x + n) % n) - ((p - y + n) % n)); l.forEach((q, j) => seat.set(`${p}:${q}`, lerp(arcs[p].a, arcs[p].e, (j + 0.5) / l.length))); });
      const used = new Set<number>(), rIn = r0 - 5 * px;
      for (const { v, p, q } of pairs.slice(0, tight ? 36 : 60).reverse()) {
        const hit = p === top.p && q === top.q, u = seat.get(`${p}:${q}`)!, e = seat.get(`${q}:${p}`)!, near = v / top.v, big = B[p].ids.length >= B[q].ids.length ? p : q, many = 1 + Math.round(3 * near ** 1.5), w = Math.min(0.022, (arcs[p].e - arcs[p].a) * 0.12);
        const m = P(rIn, u), z = P(rIn, e), bend = (o: number) => (t: number): [number, number, number] => { const i = (1 - t) ** 2, j = t * t, dx = -(1 - t) * m[0] + t * z[0], dy = -(1 - t) * m[1] + t * z[1], l = Math.hypot(dx, dy) || 1; return [i * m[0] + j * z[0] - (dy / l) * o * rIn, i * m[1] + j * z[1] + (dx / l) * o * rIn, 0]; };
        for (let j = 0; j < many; j++) b.trail(bend((j - (many - 1) / 2) * w), 44, hit ? 0.8 : 0.14 + 0.34 * near, hit ? "ink" : inkOf(B[big]));
        // On the line ride entries from the days the two shared.
        const own = on.get(`${p}:${q}`)!.filter((i) => !used.has(i)).slice(-Math.min(14, 1 + Math.round(v * 0.5)));
        own.forEach((i, j) => { used.add(i); b.put(i, ...bend(((j % many) - (many - 1) / 2) * w)(0.12 + 0.76 * ((j + b.rnd()) / own.length))); });
      }
      B.forEach((g, i) => {
        const { a: p, e } = arcs[i], m = (p + e) / 2, x = Math.sin(m), y = Math.cos(m), ink = inkOf(g), pad = Math.min(0.012, (e - p) * 0.1), i0 = r0 + 4 * px, i1 = R - 4 * px;
        b.fill(g.ids.filter((id) => !used.has(id)), ((e - p) / 2) * (R * R - r0 * r0), (u, v) => P(Math.sqrt(lerp(i0 * i0, i1 * i1, v)), lerp(p + pad, e - pad, u)));
        for (const r of [r0, R]) b.arc(r, p, e, 0.85, ink); for (const q of [p, e]) b.seg(P(r0, q), P(R, q), 0.5, ink);
        const side = Math.abs(x) < 0.12; b.label(name(g), x * (R + 11 * px), y * (R + 11 * px), side ? 0 : x > 0 ? 1 : -1, { up: side ? (y > 0 ? 1 : -1) : 0, rank: 100 + g.ids.length, ids: g.ids, ink });
      });
      return top ? `${B[top.p].label} and ${B[top.q].label} go together most: both came up on ${top.v} ${top.v === 1 ? "day" : "days"}. The dots on a line are from days like that.` : "No two topics came up on the same day.";
    }
    case "clock": {
      // Hours go round, and whoever spoke has a ring. Dots are packed evenly everywhere, so how far they reach is how many there are.
      const who = ["You", "Assistants", "Others"].map((label, v) => ({ label, at: Array.from({ length: 24 }, () => [] as number[]) })), count = new Array(24).fill(0);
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
      return `Mostly around ${clockTime(best)}, with ${entries(count[best])}. ${share(sum(count.slice(0, 6)), total)} came between midnight and six.`;
    }
    case "waves": {
      // A row each, the one that peaked first on top.
      const c = cross(), n = A.length, foot = 24 * px, x0 = L, w = W - longest(B) - 10 * px, wide = Math.max(0.8, n / 24), pitch = (H - foot) / B.length, N = 260;
      const at = (i: number) => c.reduce((m, r, j) => (r[i].length > c[m][i].length ? j : m), 0), order = B.map((_, i) => i).sort((p, q) => at(p) - at(q) || B[q].ids.length - B[p].ids.length);
      const f = (i: number, t: number) => Math.sqrt(flowing(c.map((r) => r[i].length), t * n - 0.5, wide)), rows = order.map((i) => Array.from({ length: N + 1 }, (_, j) => f(i, j / N))), max = Math.max(...rows.flat(), 1e-6);
      order.forEach((i, r) => {
        const g = B[i], y = T - (r + 1) * pitch + pitch * 0.08, up = (t: number) => { const q = t * N, j = Math.min(N - 1, Math.floor(q)); return y + (lerp(rows[r][j], rows[r][j + 1], q - j) / max) * pitch * 0.88; };
        b.band(g.ids, x0, x0 + w, () => y, up);
        b.trail((t) => [x0 + t * w, up(t), 0], N, 0.6, inkOf(g)); b.line(x0, y, x0 + w, y, 0.25);
        b.label(name(g), x0 + w + 10 * px, y + 7 * px, 1, { rank: 100 + g.ids.length, ids: g.ids, ink: inkOf(g) });
      });
      feet(A, (i) => x0 + ((i + 0.5) / n) * w, -H / 2 + foot - 6 * px, w / n);
      return `${B[0].label} was at its height in ${A[at(0)].label}. The rows follow the order in which topics peaked.`;
    }
    case "grid": {
      const per = Math.ceil(B.length / (tight ? 12 : 26)), c = cross().map((r) => Array.from({ length: Math.ceil(B.length / per) }, (_, i) => r.slice(i * per, (i + 1) * per).flat())), cols = c[0].length, foot = 24 * px, ml = longest(A) + 6 * px;
      const cw = (W - ml) / cols, ch = Math.min((H - foot) / A.length, cw * 2), y0 = (ch * A.length) / 2 + foot / 2, x0 = L + ml, max = Math.max(...c.flat().map((x) => x.length), 1); let best = [0, 0];
      for (let i = 0; i <= cols; i++) b.line(x0 + i * cw, y0, x0 + i * cw, y0 - ch * A.length, 0.16); for (let r = 0; r <= A.length; r++) b.line(x0, y0 - r * ch, x0 + W - ml, y0 - r * ch, 0.16);
      A.forEach((g, r) => {
        const y = y0 - (r + 1) * ch; b.label(name(g), x0 - 9 * px, y + ch / 2, -1, { rank: 100 + g.ids.length, ids: g.ids, ink: inkOf(g) });
        c[r].forEach((ids, i) => { if (!ids.length) return; if (ids.length > c[best[0]][best[1]].length) best = [r, i]; const q = Math.max(0.3, Math.sqrt(ids.length / max)), bw = cw * 0.88 * q, bh = ch * 0.88 * q; b.block(ids, x0 + (i + 0.5) * cw - bw / 2, y + ch / 2 - bh / 2, bw, bh, { bare: true }); });
      });
      const X = (i: number) => x0 + (i + 0.5) * cw; feet(c[0].map((_, i) => ({ ...B[i * per], ids: c.flatMap((r) => r[i]) })), X, y0 - ch * A.length - 6 * px, cw);
      const hot = c[best[0]][best[1]].length, x = X(best[1]), y = y0 - (best[0] + 0.5) * ch; b.frame(x - cw / 2, y - ch / 2, cw, ch, 1);
      return `The fullest square is ${A[best[0]].label}, from ${B[best[1] * per].label}, with ${entries(hot)}.`;
    }
    case "ribbon": {
      // One strip, folded back and forth, from the oldest at the top to the newest at the bottom.
      const rows = tight ? 7 : 5, pitch = (H - 26 * px) / rows, r = pitch / 2, w = W - 2 * r - 16 * px, half = pitch * 0.27, bow = Math.PI * r, full = rows * w + (rows - 1) * bow, y0 = T - 24 * px - r + pitch * 0.12;
      const at = (q: number, o: number): [number, number, number] => {
        const l = Math.max(0, Math.min(1, q)) * full, i = Math.min(rows - 1, Math.floor(l / (w + bow))), m = l - i * (w + bow), way = i % 2 ? -1 : 1, y = y0 - i * pitch;
        if (m <= w) return [way * (m - w / 2), y + way * o * half, 0];
        const a = ((m - w) / bow) * Math.PI, z = r + way * o * half; return [way * (w / 2 + z * Math.sin(a)), y - r + z * Math.cos(a), 0];
      };
      let p = 0;
      A.forEach((g) => {
        const l = g.ids.length / total, from = p, cuts = Math.max(2, Math.ceil(l * 700)); p += l;
        b.fill(byB(g.ids), l * full * half * 2, (u, v) => at(from + u * l, (v * 2 - 1) * 0.88));
        for (const o of [-1, 1]) b.trail((t) => at(from + t * l, o), cuts, 0.55); b.seg(at(from, -1), at(from, 1), 0.75);
        if (l * full > 46 * px) { const m = at(from + 1e-4, 0), way = Math.floor((from * full) / (w + bow)) % 2 ? -1 : 1, i = Math.floor((from * full) / (w + bow)); b.label(short(g.label) + (s.counts ? `, ${num(g.ids.length)}` : ""), m[0], y0 - i * pitch + half + 3 * px, way as 1 | -1, { up: 1, kind: "soft", rank: g.ids.length, ids: g.ids }); }
      });
      b.seg(at(1, -1), at(1, 1), 0.75);
      const top = most(A); return `${entries(total)}, laid end to end. The longest stretch is ${top.label}, with ${num(top.ids.length)}.`;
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
      const top = most(A); return `It runs clockwise from ${A[0].label}. ${top.label} is the fullest slice, with ${entries(top.ids.length)}.`;
    }
    case "returns": {
      // Every entry lies at how long its topic had been left alone before it. Same-day ones wait in the first column, the rest spread out to the right.
      const DAY = 864e5, foot = 24 * px, tail = tight ? 0 : 128 * px, x0 = L + longest(B) + 4 * px, w = W - (x0 - L) - tail - 8 * px, pitch = (H - foot) / B.length, h = Math.min(pitch * 0.37, 28 * px), lo = -H / 2 + foot, bins = 90;
      const days = (n: number) => { const r = Math.max(1, Math.round(n)); return `${num(r)} ${r === 1 ? "day" : "days"}`; }, mid = (l: number[]) => [...l].sort((p, q) => p - q)[l.length >> 1];
      const wait = B.map((g) => g.ids.map((i, j) => (j ? (d.ts[i] - d.ts[g.ids[j - 1]]) / DAY : 0))), back = wait.map((r) => r.filter((v) => v >= 1)), every = back.flat();
      const most = every.reduce((m, v) => Math.max(m, v), 2), same = Math.max(1, ...wait.map((r) => r.filter((v) => v < 1).length));
      const first = w * (tight ? 0.2 : 0.16), air = (tight ? 20 : 30) * px, far = Math.log(Math.max(most, 8)), X = (v: number) => x0 + first + air + (w - first - air) * Math.min(1, Math.log(Math.max(v, 1)) / far);
      b.label("same day", x0 + first / 2, lo - 8 * px, 0, { up: -1, kind: "soft", rank: 1e5 });
      let last = -Infinity;
      for (const [v, n] of [[1, "1 day"], [2, "2"], [4, "4"], [7, "7"], [14, "14"], [30, "30"], [90, "90"], [365, "1 year"]] as [number, string][]) if (v <= most) { const x = X(v); b.line(x, lo, x, T, 0.14); if (x - last > 22 * px) { b.label(n, x, lo - 8 * px, 0, { up: -1, kind: "soft", rank: 9e4 - v }); last = x; } }
      B.forEach((g, k) => {
        const y = T - (k + 0.5) * pitch, ink = inkOf(g), v = wait[k], at = (q: number) => Math.min(bins - 1, Math.floor(((X(q) - x0) / w) * bins)), n = new Array(bins).fill(0); for (const q of back[k]) n[at(q)]++;
        const peak = Math.max(...n, 1), block = h * Math.max(0.12, Math.sqrt((v.length - back[k].length) / same));
        b.room(w * h, g.ids.length);
        g.ids.forEach((i, j) => { const q = v[j], up = b.rnd() * 2 - 1; if (q < 1) b.put(i, x0 + first * b.rnd(), y + up * block); else b.put(i, X(q) + (b.rnd() - 0.5) * (w / bins), y + up * h * (0.15 + 0.85 * Math.sqrt(n[at(q)] / peak))); });
        b.line(x0, y - pitch / 2, x0 + w, y - pitch / 2, 0.14); b.label(name(g), x0 - 10 * px, y, -1, { rank: 100 + g.ids.length, ids: g.ids, ink });
        if (!back[k].length) return;
        const u = X(mid(back[k])); b.line(u, y - h, u, y + h, 1, ink); if (!tight) b.label(`usually ${days(mid(back[k]))}`, x0 + w + 10 * px, y, 1, { kind: "soft", rank: 90, ids: g.ids });
      });
      const best = back.reduce((m, r, i) => (r.length > back[m].length ? i : m), 0);
      return every.length ? `Topics were picked up again ${num(every.length)} times, usually after ${days(mid(every))}. ${B[best].label} came back the most.` : "Nothing yet has been left for a day and picked up again.";
    }
    case "lifelines": {
      // Each topic from its first word to its last. Dots stand where it was alive.
      const foot = 24 * px, DAY = 864e5, t1 = d.ts[all[total - 1]], span = (g: Group) => (d.ts[g.ids[g.ids.length - 1]] - d.ts[g.ids[0]]) / DAY, live = (g: Group) => d.ts[g.ids[g.ids.length - 1]] > t1 - 30 * DAY;
      const list = [...B].sort((p, q) => d.ts[p.ids[0]] - d.ts[q.ids[0]] || span(q) - span(p)), tail = tight ? 0 : 128 * px, x0 = L + longest(B) + 4 * px, w = W - (x0 - L) - tail - 8 * px, X = clock(x0, w, -H / 2 + foot, T), pitch = (H - foot) / list.length, long = list.reduce((m, g) => (span(g) > span(m) ? g : m));
      const life = (n: number) => (n < 1 ? "1 day" : n < 14 ? `${Math.max(1, Math.round(n))} ${Math.round(n) === 1 ? "day" : "days"}` : n < 60 ? `${Math.round(n / 7)} weeks` : `${Math.round(n / 30.4)} months`);
      const bins = 150, most = Math.max(...list.map((g) => { const r = new Array(bins).fill(0); for (const i of g.ids) r[Math.min(bins - 1, Math.max(0, Math.floor(((X(d.ts[i]) - x0) / w) * bins)))]++; return Math.max(...r); }));
      list.forEach((g, k) => {
        const y = T - (k + 0.5) * pitch, a = X(d.ts[g.ids[0]]), e = Math.max(X(d.ts[g.ids[g.ids.length - 1]]), a + 3 * px), ink = inkOf(g), h = Math.min(pitch * 0.36, 30 * px), n = new Array(bins).fill(0), at = (i: number) => Math.min(bins - 1, Math.max(0, Math.floor(((X(d.ts[i]) - x0) / w) * bins)));
        for (const i of g.ids) n[at(i)]++;
        // The busier a stretch, the taller it stands.
        b.room(w * h, g.ids.length); for (const i of g.ids) { const t = h * (0.3 + 0.7 * Math.sqrt(n[at(i)] / most)); b.put(i, X(d.ts[i]) + (b.rnd() - 0.5) * (w / bins), y + (b.rnd() * 2 - 1) * t); }
        b.line(a, y, e, y, 0.6, ink); b.line(a, y - h, a, y + h, 0.85, ink); if (!live(g)) b.line(e, y - h, e, y + h, 0.85, ink);
        b.label(name(g), x0 - 10 * px, y, -1, { rank: 100 + g.ids.length, ids: g.ids, ink });
        if (!tight) b.label(`${life(span(g))}${live(g) ? ", still going" : ""}`, x0 + w + 10 * px, y, 1, { kind: "soft", rank: 90, ids: g.ids });
      });
      return `${long.label} has lived the longest, ${life(span(long))}. ${list.filter(live).length} of these ${list.length} are still going.`;
    }
    case "balance": {
      // Your words rise above the line, the answers hang below it.
      const foot = 24 * px, head = tight ? 64 * px : 84 * px, x0 = L + head, w = W - head - longest(B) - 12 * px, DAY = 864e5, a0 = d.ts[all[0]], a1 = Math.max(d.ts[all[total - 1]], a0 + 7 * DAY), X = clock(x0, w, -H / 2 + foot, -H / 2 + foot), n = Math.max(10, Math.min(44, Math.round((a1 - a0) / DAY / 10))), N = 300, mid = foot / 2, air = 3 * px;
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
          for (let j = 0; j < N; j++) if (l[k][j] * k1 > 0.8 * px && l[k][j + 1] * k1 > 0.8 * px) b.line(x0 + (j / N) * w, hi(j / N), x0 + ((j + 1) / N) * w, hi((j + 1) / N), 0.6, inkOf(g));
          if (!v) ends.push({ g, y: (lo(1) + hi(1)) / 2 });
        });
      });
      const at = spread(ends.map((o) => o.y).reverse(), 16 * px, mid + 8 * px, T - 6 * px).reverse(); ends.forEach(({ g, y }, i) => { b.path([[x0 + w + 2 * px, y], [x0 + w + 8 * px, at[i]]], 0.6, inkOf(g)); b.label(name(g), x0 + w + 12 * px, at[i], 1, { rank: 100 + g.ids.length, ids: g.ids, ink: inkOf(g) }); });
      b.line(x0, mid, x0 + w, mid, 1);
      const mine = side[0].flat(), rest = side[1].flat(); b.label("Your words", x0 - 10 * px, mid + 14 * px, -1, { rank: 1e9, ids: mine }); b.label("Answers", x0 - 10 * px, mid - 14 * px, -1, { rank: 1e9, ids: rest });
      const late = all.filter((i) => d.ts[i] > a1 - 30 * DAY), now = late.filter((i) => d.speaker[i] === 0).length;
      return `Your words are ${share(mine.length, total)} of what is shown. Over the last month it is ${share(now, late.length)}.`;
    }
  }
  return null;
}
