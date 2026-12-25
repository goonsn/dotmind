import { noise, random } from "./shape.ts";

type At = [number, number, number];
/** A piece of wood: where it ends, what it grew from, which limb it is on (-1 for the trunk, -2 for a root), how thick it is and how far along the limb. */
export interface Wood { p: At; from: number; limb: number; r: number; run: number }
export interface Grown { wood: Wood[]; /** The leaves of every limb hang round `c`, out to `r`. */ crowns: { c: At; r: number }[]; /** Where leaves sit on each limb, from the oldest wood to the youngest. */ sites: number[][]; ground: number }

const add = (a: At, b: At, k = 1): At => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const far = (a: At, b: At) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (a: At): At => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Grows a tree with one limb for every size given. Twigs reach for the leaves, and wood is as thick as what it carries. */
export function grow(sizes: number[], seed = 5): Grown {
  const rnd = random(seed), bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 0.87, max = Math.max(...sizes, 1);
  const heft = sizes.map((n) => 0.012 + Math.pow(n / max, 0.8)), all = heft.reduce((a, b) => a + b, 0);
  // The crowns settle against each other, like the clumps of an oak.
  const crowns = heft.map((h, i) => { const a = i * 2.399963 + 0.5, q = 0.35 + 0.4 * rnd(); return { c: [Math.cos(a) * q, (rnd() - 0.4) * 0.5, Math.sin(a) * q * 0.8] as At, r: Math.max(0.055, Math.cbrt((h / all) * 0.62)) }; });
  for (let pass = 0; pass < 420; pass++) {
    const pull = pass < 360 ? 0.022 : 0;
    for (const { c } of crowns) { c[0] *= 1 - pull * 0.95; c[1] += (0.02 - c[1]) * pull * 0.75; c[2] *= 1 - pull * 1.1; }
    for (let i = 0; i < crowns.length; i++) for (let j = i + 1; j < crowns.length; j++) {
      const a = crowns[i], b = crowns[j], need = (a.r + b.r) * 0.97, d = far(a.c, b.c) || 1e-3; if (d >= need) continue;
      const k = (need - d) / d, m = a.r ** 3 / (a.r ** 3 + b.r ** 3);
      for (let q = 0; q < 3; q++) { const e = (b.c[q] - a.c[q]) * k; a.c[q] -= e * (1 - m); b.c[q] += e * m; }
    }
    // The weight stays over the trunk.
    const mid = [0, 2].map((q) => crowns.reduce((s, k) => s + k.c[q] * k.r ** 2, 0) / crowns.reduce((s, k) => s + k.r ** 2, 0));
    for (const { c, r } of crowns) { c[0] -= mid[0]; c[2] -= mid[1]; c[1] = Math.max(-0.3 + r * 0.55, c[1]); }
  }
  const low = Math.min(...crowns.map((q) => q.c[1] - q.r * 0.8)), high = Math.max(...crowns.map((q) => q.c[1] + q.r)), wide = Math.max(...crowns.map((q) => Math.abs(q.c[0]) + q.r));
  const ground = low - 0.3 - wide * 0.24, top = low + (high - low) * 0.62, R = 0.05 + 0.018 * wide;

  const wood: Wood[] = [], load: number[] = [], grown = (p: At, from: number, limb: number) => { wood.push({ p, from, limb, r: 0, run: from < 0 ? 0 : wood[from].run + far(p, wood[from].p) }); load.push(0); return wood.length - 1; };
  const steps = Math.ceil((top - ground) / 0.026), bend = 0.07;
  let last = -1;
  for (let i = 0; i <= steps; i++) { const t = i / steps; last = grown([bend * Math.sin(t * 4.1) * t ** 0.6 + 0.012 * Math.sin(t * 17), ground + (top - ground) * t, bend * 0.8 * Math.sin(t * 3.1 + 1.9) * t], last, -1); }
  const trunk = last + 1, sites: number[][] = [];

  crowns.forEach(({ c, r }, limb) => {
    const side = Math.hypot(c[0], c[2]), y = Math.max(ground + (low - ground) * 0.72, Math.min(top, c[1] - r * 0.35 - side * 0.72)), start = Math.max(1, Math.min(trunk - 1, Math.round(((y - ground) / (top - ground)) * steps)));
    // First a bough that leaves the trunk, sags a little and turns up into its crown.
    const a = wood[start].p, out = unit([c[0] - a[0], 0, c[2] - a[2]]), end = add(c, unit([c[0] - a[0], c[1] - a[1], c[2] - a[2]]), -r * 0.55), span = far(a, end), mid = add(add(a, out, span * 0.5), [0, 1, 0], (end[1] - a[1]) * 0.28), n = Math.max(2, Math.ceil(span / 0.024)), o = rnd() * 40;
    let at = start; const own: number[] = [];
    for (let i = 1; i <= n; i++) {
      const t = i / n, w = Math.sin(Math.PI * t) * 0.075 * Math.min(1, span * 2), p = [0, 1, 2].map((q) => (1 - t) ** 2 * a[q] + 2 * t * (1 - t) * mid[q] + t * t * end[q] + w * noise(t * 5 * span + o, q * 9.1, limb)) as At;
      at = grown(p, at, limb); if (t > 0.5) own.push(at);
    }
    // Then twigs, each growing towards the leaves that are nearest to it.
    const many = Math.max(5, Math.round(2100 * Math.min(1, r ** 3 / crowns.reduce((s, q) => s + q.r ** 3, 0)))), step = Math.min(0.026, r * 0.16), kill = step * 1.7;
    const goal: At[] = [], near: number[] = [], gap: number[] = [];
    while (goal.length < many) {
      const v = unit([bell(), bell(), bell()]), lump = 0.86 + 0.3 * noise(v[0] * 1.9 + o, v[1] * 1.9, v[2] * 1.9 + limb), l = r * lump * Math.cbrt(0.12 + 0.88 * rnd());
      if (v[1] < -0.25 && rnd() < 0.7) continue;
      goal.push([c[0] + v[0] * l * 1.06, c[1] + v[1] * l * 0.88, c[2] + v[2] * l * 1.06]);
    }
    const meet = (k: number) => { const p = wood[k].p; for (let g = 0; g < goal.length; g++) { if (gap[g] < 0) continue; const d = far(goal[g], p); if (d < (gap[g] ?? Infinity)) { gap[g] = d < kill ? -1 : d; near[g] = k; } } };
    for (let g = 0; g < goal.length; g++) { gap[g] = Infinity; near[g] = at; }
    for (const k of own) meet(k);
    const been = new Map<number, At>();
    for (let turn = 0; turn < 160; turn++) {
      const pull = new Map<number, At>();
      for (let g = 0; g < goal.length; g++) if (gap[g] >= 0) pull.set(near[g], add(pull.get(near[g]) ?? [0, 0, 0], unit([goal[g][0] - wood[near[g]].p[0], goal[g][1] - wood[near[g]].p[1], goal[g][2] - wood[near[g]].p[2]])));
      if (!pull.size) break;
      const fresh: number[] = [];
      for (const [k, v] of pull) {
        const u = unit(v), dir = unit([u[0] + bell() * 0.22, u[1] + 0.07 + bell() * 0.18, u[2] + bell() * 0.22]), p = add(wood[k].p, dir, step), was = been.get(k);
        // Pulled both ways it would sprout the same twig for ever, so those leaves are let go.
        if (was && far(was, p) < step * 0.55) { for (let g = 0; g < goal.length; g++) if (near[g] === k) gap[g] = -1; continue; }
        been.set(k, p); fresh.push(grown(p, k, limb));
      }
      for (const k of fresh) meet(k);
    }
  });

  const kids = new Uint16Array(wood.length);
  for (const w of wood) if (w.from >= 0) kids[w.from]++;
  for (let i = wood.length - 1; i >= 0; i--) { if (!kids[i]) load[i] = 1; if (wood[i].from >= 0) load[wood[i].from] += load[i]; }
  wood.forEach((w, i) => { w.r = R * Math.pow(load[i] / load[0], 0.5); if (w.limb === -1) w.r *= 1 + 0.95 * Math.exp(-(w.p[1] - ground) / 0.05); });
  crowns.forEach((_, limb) => { const l: number[] = []; for (let i = trunk; i < wood.length; i++) if (wood[i].limb === limb && load[i] <= 2) l.push(i); sites.push(l.sort((a, b) => wood[a].run - wood[b].run)); });

  // Roots run out over the ground, dip under it and fork.
  const root = (from: number, a: number, l: number, r: number, forks: number) => {
    const n = Math.ceil(l / 0.02), o = rnd() * 50; let p = wood[from].p, at = from;
    for (let i = 1; i <= n; i++) {
      const t = i / n; a += 0.16 * noise(t * 4 + o, 3, 1) + 0.02 * bell(); p = [p[0] + Math.cos(a) * 0.02, Math.max(ground - 0.035, p[1] - 0.012 * Math.exp(-t * 3) - 0.0016 + 0.002 * noise(t * 9, o, 2)), p[2] + Math.sin(a) * 0.02];
      at = grown(p, at, -2); wood[at].r = r * (1 - t) ** 0.8 + 0.0016;
      if (forks && i === Math.floor(n * 0.45)) root(at, a + (rnd() < 0.5 ? -0.6 : 0.6), l * 0.6, r * 0.5, forks - 1);
    }
  };
  for (let i = 0; i < 9; i++) root(1, (i / 9) * Math.PI * 2 + bell() * 0.2, 0.26 + 0.24 * rnd(), R * (0.42 + 0.25 * rnd()), 2);
  return { wood, crowns, sites, ground };
}
