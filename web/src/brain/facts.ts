import type { BrainData, Dim } from "../../../shared/types.ts";
import type { KindName } from "../../../shared/sight.ts";
import type { Group } from "./arrange.ts";

/** What a graph says, and what its picture points at. It is counted over every topic there is, so folding small ones together, or drawing it flat, never changes it. */
export interface Facts {
  answer: string;
  /** The groups the sentence is about. They are never folded away. */
  stars: string[];
  /** Topics without what belongs to none, biggest first. */
  topics: Group[];
  /** The two that go together, the switch that is made most, or the source and the project with the biggest stream, by their keys. */
  pair?: [string, string];
  /** The fullest place of all: a topic, the stretch where it was, and how much is there. */
  peak?: { topic: string; at: string; n: number };
  /** How many topics ran at once, day by day. */
  busy?: number[];
  /** Every change of topic between one conversation and the next, most common first, with the entry each began with. */
  switches?: { from: string; to: string; ids: number[] }[];
}
interface About { d: BrainData; kind: KindName; all: number[]; A: Group[]; B: Group[]; first: Dim | null; then: Dim | null; ranked: boolean; now: number; flat: boolean; /** How many stretches of time are drawn as one. */ per: number; sources: Group[] }

export const DAY = 864e5;
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const num = (n: number) => n.toLocaleString("en");
export const some = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
export const entries = (n: number) => some(n, "entry", "entries");
export const share = (n: number, all: number) => { const p = (100 * n) / (all || 1); return p && p < 1 ? "under 1%" : `${Math.round(p)}%`; };
export const date = (t: number, year = true) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) }).replace("Sept", "Sep");
export const dayOf = (t: number) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
export const dayAt = (k: number) => { const d = new Date(k * DAY); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(); };
/** Today, unless the newest entry says it is a little later. One dated far ahead came from a wrong clock and says nothing. */
export const today = (d: BrainData, all: number[], now: number) => { let i = all.length - 1; while (i >= 0 && d.ts[all[i]] > now + 2 * DAY) i--; return i < 0 ? now : Math.max(d.ts[all[i]], now); };
/** How much came in over the last 30 days, and over the 30 before them. */
export const lately = (d: BrainData, ids: number[], now: number) => { let late = 0, before = 0; for (const i of ids) { const ago = (now - d.ts[i]) / DAY; if (ago < 30) late++; else if (ago < 60) before++; } return { late, before, by: late - before }; };
export const lasted = (days: number) => (days < 1 ? "1 day" : days < 14 ? some(Math.round(days), "day") : days < 60 ? some(Math.round(days / 7), "week") : days < 730 ? some(Math.round(days / 30.4), "month") : some(Math.round(days / 365), "year"));
/** What belongs to no project, or carries no tag. */
const none = (g: Group, dim: Dim | null) => g.key === "none" || (dim === "folder" && g.key === "0");
const biggest = (l: Group[]) => l.reduce((m, g) => (g.ids.length > m.ids.length ? g : m), l[0]);
/** At most fourteen stretches, each a few steps of the time axis. */
export const parts = (A: Group[]) => { const n = Math.min(14, A.length); return Array.from({ length: n }, (_, j) => A.slice(Math.floor((j * A.length) / n), Math.floor(((j + 1) * A.length) / n))); };

const WEEK = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
/** A stretch of time written out, and with the little word that goes before it. */
const said = (g: Group, dim: Dim | null) => (dim === "month" ? new Date(+g.key.slice(0, 4), +g.key.slice(5) - 1).toLocaleString("en", { month: "long", year: "numeric" }) : dim === "week" ? `the week of ${date(+g.key)}` : dim === "day" ? date(+g.key) : dim === "weekday" ? WEEK[+g.key] : dim === "hour" ? `${g.key.padStart(2, "0")}:00` : g.label);
const when = (g: Group, dim: Dim | null, till = g) => (till !== g ? `from ${said(g, dim)} to ${said(till, dim)}` : ({ year: "in ", month: "in ", week: "in ", day: "on ", weekday: "on ", hour: "around " } as Partial<Record<Dim, string>>)[dim!]?.concat(said(g, dim)) ?? `with ${g.label}`);
const timed = (dim: Dim | null) => !!dim && ["year", "month", "week", "day", "weekday", "hour"].includes(dim);
const upper = (t: string) => t[0].toUpperCase() + t.slice(1);

export function facts({ d, kind, all, A, B, first, then, ranked, now: at, flat, per, sources }: About): Facts {
  const total = all.length, t0 = d.ts[all[0]], t1 = d.ts[all[total - 1]], now = today(d, all, at), old = (now - t0) / DAY;
  const lead = !B.length || kind === "grid" || kind === "folders", dim = lead ? first : then, groups = lead ? A : B;
  const real = groups.filter((g) => !none(g, dim)), topics = [...(real.length ? real : groups)].sort((x, y) => y.ids.length - x.ids.length), loose = real.length ? total - sum(real.map((g) => g.ids.length)) : 0;
  const top = topics[0], only = groups.length === 1, stars = new Set<string>(top ? [top.key] : []);
  let peak: Facts["peak"];
  const out = (answer: string, more: Partial<Facts> = {}): Facts => ({ answer, stars: [...stars], topics, peak, ...more });
  const all1 = (g: Group, of: Dim | null) => `${total === 1 ? "The one entry is" : `All ${num(total)} entries are`} ${timed(of) ? `from ${said(g, of)}` : of === "folder" ? `in ${g.label}` : g.label}.`;
  const inOf = (l: Group[]) => { const at = new Int32Array(d.ids.length).fill(-1); l.forEach((g, k) => { for (const i of g.ids) at[i] = k; }); return at; };
  /** Who grew the most, by the one rule every graph goes by. */
  const growth = () => {
    if (!lately(d, all, now).late) return "Nothing came in over the last 30 days.";
    if (old < 30) { const g = topics.reduce((m, x) => (d.ts[x.ids[x.ids.length - 1]] > d.ts[m.ids[m.ids.length - 1]] ? x : m)); return `${g.label} has the newest entries.`; }
    const best = topics.map((g) => ({ g, by: lately(d, g.ids, now).by })).reduce((m, x) => (x.by > m.by ? x : m));
    if (best.by <= 0) return "Nothing grew over the last 30 days.";
    stars.add(best.g.key); return `${best.g.label} grew the most over the last 30 days, by ${entries(best.by)}.`;
  };
  /** The fullest place where a topic meets a stretch of the other axis. */
  const fullest = () => {
    const other = lead ? B : A, of = lead ? then : first, a = inOf(topics), b = inOf(other), n = new Map<number, number>(); let best = -1;
    for (const i of all) if (a[i] >= 0 && b[i] >= 0) { const k = a[i] * other.length + Math.floor(b[i] / per) * per, v = (n.get(k) ?? 0) + 1; n.set(k, v); if (best < 0 || v > n.get(best)! || (v === n.get(best) && k < best)) best = k; }
    if (best < 0) return "";
    const g = topics[Math.floor(best / other.length)], k = best % other.length, o = other[k], count = n.get(best)!; stars.add(g.key).add(o.key); peak = { topic: g.key, at: o.key, n: count };
    return `${timed(dim) && !timed(of) ? `${o.label} ${when(g, dim)}` : `${g.label} ${when(o, of, other[Math.min(other.length, k + per) - 1])}`}, with ${entries(count)}`;
  };
  const rest = loose ? `${entries(loose)} without a ${dim === "folder" ? "project" : "tag"}` : "";

  switch (kind) {
    case "grid": return out(only && B.length === 1 ? all1(top, dim) : `The fullest square is ${fullest()}.`);
    case "clusters": return out(only && A.length === 1 ? all1(top, dim) : `The biggest is ${fullest()}.`);
    case "horizon": return out(only && A.length === 1 ? all1(top, dim) : `The highest peak is ${fullest()}. Each row is folded, so brighter means higher.`);
    case "ribbon": { const g = biggest(A); stars.add(g.key); return out(A.length === 1 ? all1(g, first) : `${entries(total)}, laid end to end from ${date(t0)} to ${date(t1)}. The longest stretch is ${said(g, first)}, with ${num(g.ids.length)}.`); }
    case "wheel": {
      const g = biggest(A), own = new Set(g.ids), best = topics.map((x) => ({ x, n: x.ids.filter((i) => own.has(i)).length })).reduce((m, x) => (x.n > m.n ? x : m)); stars.add(g.key).add(best.x.key);
      return out(A.length === 1 ? all1(g, first) : `It runs clockwise from ${said(A[0], first)}. ${upper(said(g, first))} is the fullest slice, with ${entries(g.ids.length)}.${B.length > 1 && best.n ? ` ${best.x.label} has the most of ${g.ids.length === 1 ? "it" : "them"}, ${num(best.n)}.` : ""}`);
    }
    case "spheres": return out(!real.length && loose === 0 && none(top, dim) ? `${entries(total)}, none of them in a project yet.` : only ? all1(top, dim) : `${top.label} is the biggest planet, with ${entries(top.ids.length)}, ${share(top.ids.length, total)} of what is shown.${rest ? ` The sun in the middle is ${rest}.` : ""}`);
    case "shells": { const low = topics[topics.length - 1]; return out(only || topics.length < 2 ? `${top.label} has ${entries(top.ids.length)}, with the oldest at the core.` : `The higher it floats, the more is in it, and the oldest lies at the core. ${top.label} is the highest, with ${entries(top.ids.length)}, and ${low.label} the lowest, with ${num(low.ids.length)}.`); }
    case "galaxy": return out(`The oldest is in the middle, from ${date(t0)}, and the newest is at the tips.${only ? "" : ` ${growth()}`}${rest ? ` ${upper(rest)} ${loose === 1 ? "lies" : "lie"} between the arms.` : ""}`);
    case "tree": return out(`${only ? all1(top, dim) : `The biggest limb is ${top.label}, with ${entries(top.ids.length)}, ${share(top.ids.length, total)} of what is shown.`} New leaves grow at the tips.${rest ? ` ${upper(rest)} ${loose === 1 ? "lies" : "lie"} on the ground.` : ""}`);
    case "folders": return out(only ? all1(top, dim) : `${top.label} is the biggest of ${num(topics.length)}, with ${share(top.ids.length, total)} of what is shown.${flat ? "" : " The ones with something new stand out the furthest."}`);
    case "stream": {
      if (A.length === 1) return out(all1(A[0], first));
      const a = A.find((g) => g.ids.length)!, e = [...A].reverse().find((g) => g.ids.length)!, by = inOf(topics), ahead = (g: Group) => { const n = topics.map(() => 0); for (const i of g.ids) if (by[i] >= 0) n[by[i]]++; const k = n.indexOf(Math.max(...n)); return n[k] ? topics[k] : null; }, p = ahead(a), q = ahead(e), w = biggest(A); for (const g of [p, q]) if (g) stars.add(g.key);
      return out(`${only || !p || !q ? "" : p === q ? `${p.label} led at the start and at the end. ` : `It began with ${p.label} and ended with ${q.label}. `}The widest point is ${said(w, first)}, with ${entries(w.ids.length)}.`);
    }
    case "columns": { const g = biggest(A), full = A.filter((x) => x.ids.length), word = timed(first) && first !== "weekday" ? first! : "one"; return out(full.length === 1 ? all1(g, first) : `${upper(said(g, first))} was the busiest, with ${entries(g.ids.length)}. A usual ${word} has ${num(Math.round(total / full.length))}.`); }
    case "waves": { if (A.length === 1) return out(all1(A[0], first)); const own = inOf([top]), g = A.reduce((m, x) => (x.ids.filter((i) => !own[i]).length > m.ids.filter((i) => !own[i]).length ? x : m)); return out(`${top.label} was at its height ${when(g, first)}.${only ? "" : " The rows follow the order in which topics peaked."}`); }
    case "sparkline": return out(`${growth()}${old < 30 ? "" : " A green line has more than the 30 days before, a red one less."}`);
    case "ledger": return out(growth());
    case "lanes": {
      const from = weekStartOf(t0), days = Math.ceil((Math.max(t1, from + 7 * DAY) - from) / DAY) + 1, busy = new Array(days).fill(0), away = Math.max(3, days / 45);
      for (const g of topics) for (const r of runs(d, g.ids, away)) for (let i = Math.floor((d.ts[r[0]] - from) / DAY), e = Math.floor((d.ts[r[r.length - 1]] - from) / DAY); i <= e; i++) busy[i]++;
      const most = Math.max(...busy), own = busy.filter(Boolean);
      return out(most < 2 ? "You worked on one topic at a time." : `At most you had ${some(most, "topic")} going at once, around ${date(from + (busy.indexOf(most) + 0.5) * DAY)}. A usual day has ${Math.max(1, Math.round(sum(own) / own.length))}.`, { busy });
    }
    case "lifelines": {
      const span = (g: Group) => d.ts[g.ids[g.ids.length - 1]] - d.ts[g.ids[0]], g = topics.reduce((m, x) => (span(x) > span(m) ? x : m)), live = topics.filter((x) => lately(d, x.ids, now).late).length; stars.add(g.key);
      return out(only ? `${g.label} has lived for ${lasted(span(g) / DAY)}.${live ? " It is still going." : " Nothing came in over the last 30 days."}` : `${g.label} has lived the longest, ${lasted(span(g) / DAY)}. ${live ? `${num(live)} of ${num(topics.length)} are still going.` : "Nothing came in over the last 30 days."}`);
    }
    case "bars": {
      const list = [...groups].sort((x, y) => y.ids.length - x.ids.length); let seen = 0, k = 0; while (k < list.length && (seen += list[k].ids.length) < total / 2) k++;
      return out(only ? all1(top, dim) : k === 0 && list[0] === top ? `${top.label} alone has ${share(top.ids.length, total)} of what is shown.` : ranked && k ? `Half of what is shown is in the ${num(k + 1)} biggest of ${num(list.length)}.` : `${top.label} has the most, with ${share(top.ids.length, total)}.`);
    }
    case "ranks": {
      if (topics.length < 2) return out(all1(top, dim));
      const by = inOf(topics), n = topics.map(() => 0), firsts: { k: number; at: Group }[] = [];
      for (const p of parts(A)) { for (const g of p) for (const i of g.ids) if (by[i] >= 0) n[by[i]]++; const best = Math.max(...n); if (best) firsts.push({ k: n.indexOf(best), at: p[0] }); }
      const turns = firsts.filter((x, i) => i && x.k !== firsts[i - 1].k), last = turns[turns.length - 1], was = last && firsts[firsts.indexOf(last) - 1]; stars.add(topics[firsts[firsts.length - 1].k].key); if (was) stars.add(topics[was.k].key);
      return out(last ? `First place changed hands ${turns.length === 1 ? "once" : some(turns.length, "time")}. ${topics[last.k].label} took it from ${topics[was.k].label} around ${said(last.at, first)} and has kept it since.` : `${topics[firsts[0].k].label} has been first the whole time.`);
    }
    case "transitions": {
      // Only conversations have a next one. A note on its own is nowhere between two topics.
      const talks = new Map<number, number[]>(); for (const i of all) if (d.thread[i]) { const l = talks.get(d.thread[i]); if (l) l.push(i); else talks.set(d.thread[i], [i]); }
      const by = inOf(topics), list = [...talks.values()], about = list.map((l) => { const n = new Map<number, number>(); for (const i of l) n.set(by[i], (n.get(by[i]) ?? 0) + 1); return [...n].sort((p, q) => q[1] - p[1])[0][0]; }), way = new Map<string, { from: string; to: string; ids: number[] }>();
      for (let k = 1; k < list.length; k++) { const p = about[k - 1], q = about[k]; if (p < 0 || q < 0 || p === q) continue; const key = `${p}>${q}`, w = way.get(key) ?? { from: topics[p].key, to: topics[q].key, ids: [] }; w.ids.push(list[k][0]); way.set(key, w); }
      const switches = [...way.values()].sort((x, y) => y.ids.length - x.ids.length), hot = switches[0]; if (hot) stars.add(hot.from).add(hot.to);
      const name = (key: string) => topics.find((g) => g.key === key)!.label;
      return out(!list.length ? "There are no conversations in what is shown." : hot ? `Across ${some(list.length, "conversation")}, the most common switch is from ${name(hot.from)} to ${name(hot.to)}, ${hot.ids.length === 1 ? "once" : some(hot.ids.length, "time")}.` : list.length === 1 ? "There is only one conversation, so there was nothing to switch to." : `Across ${some(list.length, "conversation")}, you never switched topic.`, { switches, pair: hot && [hot.from, hot.to] });
    }
    case "flow": {
      const from = sources, a = inOf(from), b = inOf(topics), n = new Map<number, number>(); let best = -1;
      for (const i of all) if (a[i] >= 0 && b[i] >= 0) { const k = b[i] * from.length + a[i], v = (n.get(k) ?? 0) + 1; n.set(k, v); if (best < 0 || v > n.get(best)!) best = k; }
      const g = topics[Math.floor(best / from.length)], o = from[best % from.length]; stars.add(g.key).add(o.key);
      return out(from.length < 2 && only ? all1(top, dim) : `The biggest stream runs from ${o.label} to ${g.label}, with ${entries(n.get(best)!)}, ${share(n.get(best)!, total)} of what is shown.`, { pair: [o.key, g.key] });
    }
    case "chord": case "together": {
      // Two pairs with as many days: the one with more in it goes first.
      const by = inOf(topics), days = new Map<number, Set<number>>(), n = new Map<number, number>(); let best = -1;
      for (const i of all) if (by[i] >= 0) { const k = dayOf(d.ts[i]), s = days.get(k); if (s) s.add(by[i]); else days.set(k, new Set([by[i]])); }
      for (const s of days.values()) { const l = [...s].sort((x, y) => x - y); l.forEach((p, i) => l.slice(i + 1).forEach((q) => { const k = p * topics.length + q; n.set(k, (n.get(k) ?? 0) + 1); })); }
      const size = (k: number) => topics[Math.floor(k / topics.length)].ids.length + topics[k % topics.length].ids.length;
      for (const [k, v] of n) if (best < 0 || v > n.get(best)! || (v === n.get(best) && size(k) > size(best))) best = k;
      const p = topics[Math.floor(best / topics.length)], q = topics[best % topics.length], end = kind === "together" ? " The bottom row holds days with a single topic." : ""; if (best >= 0) stars.add(p.key).add(q.key);
      return out((best < 0 ? "No two topics came up on the same day." : `${p.label} and ${q.label} go together most: both came up on ${some(n.get(best)!, "day")}.`) + end, best < 0 ? {} : { pair: [p.key, q.key] });
    }
    case "clock": { const n = new Array(24).fill(0); for (const i of all) n[new Date(d.ts[i]).getHours()]++; const h = n.indexOf(Math.max(...n)); return out(`${total === 1 ? "It came" : "Most come"} around ${String(h).padStart(2, "0")}:00, ${total === 1 ? "the one entry there is" : entries(n[h])}. ${share(sum(n.slice(0, 6)), total)} came between midnight and six.`); }
    case "calendar": {
      const end = new Date(t1), from = Math.max(t0, new Date(end.getFullYear(), end.getMonth() - 23).getTime()), cut = from > t0, own = cut ? all.filter((i) => d.ts[i] >= from) : all, n = new Map<number, number>(); for (const i of own) { const k = dayOf(d.ts[i]); n.set(k, (n.get(k) ?? 0) + 1); }
      const days = [...n.keys()].sort((x, y) => x - y), best = [...n].reduce((m, x) => (x[1] > m[1] ? x : m)); let run = 1, long = 1; for (let i = 1; i < days.length; i++) { run = days[i] === days[i - 1] + 1 ? run + 1 : 1; long = Math.max(long, run); }
      return out(days.length === 1 ? `Everything is from ${date(dayAt(days[0]))}.` : `${cut ? "In the last 24 months you" : "You"} were here on ${num(days.length)} of ${some(dayOf(t1) - dayOf(from) + 1, "day")}. The longest run was ${some(long, "day")}, and the busiest day was ${date(dayAt(best[0]))}, with ${num(best[1])}.`);
    }
    case "returns": {
      const back = topics.map((g) => ({ g, l: g.ids.flatMap((i, j) => (j && d.ts[i] - d.ts[g.ids[j - 1]] >= DAY ? [(d.ts[i] - d.ts[g.ids[j - 1]]) / DAY] : [])) })), every = back.flatMap((x) => x.l).sort((x, y) => x - y), best = back.reduce((m, x) => (x.l.length > m.l.length ? x : m)); stars.add(best.g.key);
      return out(every.length ? `${only ? top.label : "Topics"} ${only ? "was" : "were"} picked up again ${every.length === 1 ? "once" : some(every.length, "time")}, ${every.length === 1 ? "" : "usually "}after ${some(Math.max(1, Math.round(every[every.length >> 1])), "day")}.${only ? "" : ` ${best.g.label} came back the most, ${best.l.length === 1 ? "once" : some(best.l.length, "time")}.`}` : "Nothing yet has been left for a day and picked up again.");
    }
    case "balance": { const mine = (l: number[]) => l.filter((i) => d.speaker[i] === 0).length, late = all.filter((i) => now - d.ts[i] < 30 * DAY); return out(`Your words are ${share(mine(all), total)} of what is shown.${!late.length ? " Nothing came in over the last 30 days." : old < 30 ? "" : ` Over the last 30 days it is ${share(mine(late), late.length)}.`}`); }
    case "quiet": {
      const g = gaps(d, all);
      return out(g.length ? `The longest quiet spell was ${some(g[0].n, "day")}, from ${date(dayAt(g[0].from), new Date(dayAt(g[0].from)).getFullYear() !== new Date(dayAt(g[0].from + g[0].n - 1)).getFullYear())} to ${date(dayAt(g[0].from + g[0].n - 1))}. ${g.length === 1 ? "It is the only one of three days or more." : `There were ${num(g.length)} of three days or more.`}` : "You never went quiet for three days or more.");
    }
    case "candles": {
      const { late, before } = lately(d, all, now), pace = (n: number, days: number) => { const v = n / days; return v >= 9.95 ? num(Math.round(v)) : v < 0.05 ? "under 0.1" : v.toFixed(1).replace(".0", ""); }, daily = (t: string) => `${t} ${t === "1" ? "entry" : "entries"} a day`;
      return out(`${!late ? "Nothing came in over the last 30 days." : old < 30 ? `${upper(daily(pace(total, Math.max(1, Math.ceil(old)))))} since ${date(t0)}.` : `${pace(late, 30) === pace(before, 30) ? "Steady" : late > before ? "Up" : "Down"} over the last 30 days: ${daily(pace(late, 30))}, against ${pace(before, 30)} in the 30 days before.`} The line is green where the pace rose and red where it fell.`);
    }
    case "forgotten": {
      const g = topics.reduce((m, x) => (d.ts[x.ids[x.ids.length - 1]] < d.ts[m.ids[m.ids.length - 1]] ? x : m)), ago = dayOf(now) - dayOf(d.ts[g.ids[g.ids.length - 1]]); stars.add(g.key);
      return out(ago < 1 ? "Nothing is forgotten. Every topic came up today." : topics.length < 2 ? `${g.label} last came up ${some(ago, "day")} ago.` : `${g.label} has waited the longest: it last came up ${some(ago, "day")} ago.`);
    }
  }
}
const weekStartOf = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
/** The stretches in which something went on without a longer pause. */
export function runs(d: BrainData, ids: number[], away: number) { const out: number[][] = []; for (const i of ids) { const last = out[out.length - 1]; if (last && d.ts[i] - d.ts[last[last.length - 1]] < away * DAY) last.push(i); else out.push([i]); } return out; }
/** Every pause of three days or more, longest first. */
export function gaps(d: BrainData, all: number[]) { const out: { from: number; n: number }[] = []; let last = -1; for (const i of all) { const k = dayOf(d.ts[i]); if (last >= 0 && k - last - 1 >= 3) out.push({ from: last + 1, n: k - last - 1 }); last = k; } return out.sort((p, q) => q.n - p.n); }
