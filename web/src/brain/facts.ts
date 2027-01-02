import type { BrainData, Dim } from "../../../shared/types.ts";
import type { KindName } from "../../../shared/sight.ts";
import type { Group } from "./arrange.ts";
import { weekStart } from "../../../shared/table.ts";
import { key, place, tr } from "../../../shared/lang.ts";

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
const num = (n: number) => n.toLocaleString(place("en"));
const UNITS = { entry: [key("entry"), key("entries")], conversation: [key("conversation"), key("conversations")], topic: [key("topic"), key("topics")], time: [key("time"), key("times")], day: [key("day"), key("days")], week: [key("week"), key("weeks")], month: [key("month"), key("months")], year: [key("year"), key("years")] };
export const some = (n: number, of: keyof typeof UNITS) => `${num(n)} ${tr(UNITS[of][n === 1 ? 0 : 1])}`;
export const entries = (n: number) => some(n, "entry");
export const share = (n: number, all: number) => { const p = (100 * n) / (all || 1); return p && p < 1 ? tr("under 1%") : `${Math.round(p)}%`; };
export const date = (t: number, year = true) => new Date(t).toLocaleDateString(place("en-GB"), { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) }).replace("Sept", "Sep");
export const dayOf = (t: number) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
export const dayAt = (k: number) => { const d = new Date(k * DAY); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(); };
/** Today, unless the newest entry says it is a little later. One dated far ahead came from a wrong clock and says nothing. */
export const today = (d: BrainData, all: number[], now: number) => { let i = all.length - 1; while (i >= 0 && d.ts[all[i]] > now + 2 * DAY) i--; return i < 0 ? now : Math.max(d.ts[all[i]], now); };
/** How much came in over the last 30 days, and over the 30 before them. */
export const lately = (d: BrainData, ids: number[], now: number) => { let late = 0, before = 0; for (const i of ids) { const ago = (now - d.ts[i]) / DAY; if (ago < 30) late++; else if (ago < 60) before++; } return { late, before, by: late - before }; };
export const lasted = (days: number) => (days < 1 ? tr("1 day") : days < 14 ? some(Math.round(days), "day") : days < 60 ? some(Math.round(days / 7), "week") : days < 730 ? some(Math.round(days / 30.4), "month") : some(Math.round(days / 365), "year"));
/** What belongs to no project, or carries no tag. */
const none = (g: Group, dim: Dim | null) => g.key === "none" || (dim === "folder" && g.key === "0");
const biggest = (l: Group[]) => l.reduce((m, g) => (g.ids.length > m.ids.length ? g : m), l[0]);
/** At most fourteen stretches, each a few steps of the time axis. */
export const parts = (A: Group[]) => { const n = Math.min(14, A.length); return Array.from({ length: n }, (_, j) => A.slice(Math.floor((j * A.length) / n), Math.floor(((j + 1) * A.length) / n))); };

const WEEK = [key("Mondays"), key("Tuesdays"), key("Wednesdays"), key("Thursdays"), key("Fridays"), key("Saturdays"), key("Sundays")];
/** A stretch of time written out, and with the little word that goes before it. */
const said = (g: Group, dim: Dim | null) => (dim === "month" ? new Date(+g.key.slice(0, 4), +g.key.slice(5) - 1).toLocaleString(place("en"), { month: "long", year: "numeric" }) : dim === "week" ? tr("the week of {0}", date(+g.key)) : dim === "day" ? date(+g.key) : dim === "weekday" ? tr(WEEK[+g.key]) : dim === "hour" ? `${g.key.padStart(2, "0")}:00` : g.label);
const IN: Partial<Record<Dim, string>> = { year: key("in {0}¦a year"), month: key("in {0}¦a month"), week: key("in {0}¦the week of a date"), day: key("on {0}¦a date"), weekday: key("on {0}¦Mondays, Tuesdays"), hour: key("around {0}¦an hour like 09:00") };
const USUAL: Partial<Record<Dim, string>> = { year: key("A usual year has {0}."), month: key("A usual month has {0}."), week: key("A usual week has {0}."), day: key("A usual day has {0}."), hour: key("A usual hour has {0}.") };
const when = (g: Group, dim: Dim | null, till = g) => (till !== g ? tr("from {0} to {1}", said(g, dim), said(till, dim)) : IN[dim!] ? tr(IN[dim!]!, said(g, dim)) : tr("with {0}", g.label));
const timed = (dim: Dim | null) => !!dim && ["year", "month", "week", "day", "weekday", "hour"].includes(dim);
const upper = (t: string) => t[0].toUpperCase() + t.slice(1);

export function facts({ d, kind, all, A, B, first, then, ranked, now: at, flat, per, sources }: About): Facts {
  const total = all.length, t0 = d.ts[all[0]], t1 = d.ts[all[total - 1]], now = today(d, all, at), old = (now - t0) / DAY;
  const lead = !B.length || kind === "grid" || kind === "folders", dim = lead ? first : then, groups = lead ? A : B;
  const real = groups.filter((g) => !none(g, dim)), topics = [...(real.length ? real : groups)].sort((x, y) => y.ids.length - x.ids.length), loose = real.length ? sum(groups.filter((g) => none(g, dim)).map((g) => g.ids.length)) : 0;
  const top = topics[0], only = groups.length === 1, stars = new Set<string>(top ? [top.key] : []);
  let peak: Facts["peak"];
  const out = (answer: string, more: Partial<Facts> = {}): Facts => ({ answer, stars: [...stars], topics, peak, ...more });
  const all1 = (g: Group, of: Dim | null) => { const where = timed(of) ? tr("from {0}", said(g, of)) : of === "folder" ? tr("in {0}", g.label) : g.label; return total === 1 ? tr("The one entry is {0}.", where) : tr("All {0} entries are {1}.", num(total), where); };
  /** Every group an entry is in. Only with tags there can be several. */
  const allOf = (l: Group[]) => { const at = new Map<number, number[]>(); l.forEach((g, k) => { for (const i of g.ids) { const o = at.get(i); if (o) o.push(k); else at.set(i, [k]); } }); return (i: number) => at.get(i) ?? []; };
  const inOf = (l: Group[]) => { const at = new Int32Array(d.ids.length).fill(-1); l.forEach((g, k) => { for (const i of g.ids) at[i] = k; }); return at; };
  /** Who grew the most, by the one rule every graph goes by. */
  const growth = () => {
    if (!lately(d, all, now).late) return tr("Nothing came in over the last 30 days.");
    if (old < 30) { const g = topics.reduce((m, x) => (d.ts[x.ids[x.ids.length - 1]] > d.ts[m.ids[m.ids.length - 1]] ? x : m)); return tr("{0} has the newest entries.", g.label); }
    const best = topics.map((g) => ({ g, by: lately(d, g.ids, now).by })).reduce((m, x) => (x.by > m.by ? x : m));
    if (best.by <= 0) return tr("Nothing grew over the last 30 days.");
    stars.add(best.g.key); return tr("{0} grew the most over the last 30 days, by {1}.", best.g.label, entries(best.by));
  };
  /** The fullest place where a topic meets a stretch of the other axis. */
  const fullest = () => {
    const other = lead ? B : A, of = lead ? then : first, a = allOf(topics), b = allOf(other), n = new Map<number, number>(); let best = -1;
    for (const i of all) for (const p of a(i)) for (const q of b(i)) { const k = p * other.length + Math.floor(q / per) * per, v = (n.get(k) ?? 0) + 1; n.set(k, v); if (best < 0 || v > n.get(best)! || (v === n.get(best) && k < best)) best = k; }
    if (best < 0) return "";
    const g = topics[Math.floor(best / other.length)], k = best % other.length, o = other[k], count = n.get(best)!; stars.add(g.key).add(o.key); peak = { topic: g.key, at: o.key, n: count };
    return tr("{0}, with {1}", timed(dim) && !timed(of) ? `${o.label} ${when(g, dim)}` : `${g.label} ${when(o, of, other[Math.min(other.length, k + per) - 1])}`, entries(count));
  };
  const rest = loose ? dim === "folder" ? tr("{0} without a project", entries(loose)) : tr("{0} without a tag", entries(loose)) : "";

  switch (kind) {
    case "grid": return out(only && B.length === 1 ? all1(top, dim) : tr("The fullest square is {0}.", fullest()));
    case "clusters": return out(only && A.length === 1 ? all1(top, dim) : tr("The biggest is {0}.", fullest()));
    case "horizon": return out(only && A.length === 1 ? all1(top, dim) : tr("The highest peak is {0}. Each row is folded, so brighter means higher.", fullest()));
    case "ribbon": { const g = biggest(A); stars.add(g.key); return out(A.length === 1 ? all1(g, first) : tr("{0}, laid end to end from {1} to {2}. The longest stretch is {3}, with {4}.", entries(total), date(t0), date(t1), said(g, first), num(g.ids.length))); }
    case "wheel": {
      const g = biggest(A), own = new Set(g.ids), best = topics.map((x) => ({ x, n: x.ids.filter((i) => own.has(i)).length })).reduce((m, x) => (x.n > m.n ? x : m)); stars.add(g.key).add(best.x.key);
      return out(A.length === 1 ? all1(g, first) : tr("It runs clockwise from {0}. {1} is the fullest slice, with {2}.{3}", said(A[0], first), upper(said(g, first)), entries(g.ids.length), B.length > 1 && best.n ? ` ${g.ids.length === 1 ? tr("{0} has the most of it, {1}.", best.x.label, num(best.n)) : tr("{0} has the most of them, {1}.", best.x.label, num(best.n))}` : ""));
    }
    case "spheres": return out(!real.length && loose === 0 && none(top, dim) ? tr("{0}, none of them in a project yet.", entries(total)) : only ? all1(top, dim) : tr("{0} is the biggest planet, with {1}, {2} of what is shown.{3}", top.label, entries(top.ids.length), share(top.ids.length, total), rest ? ` ${tr("The sun in the middle is {0}.", rest)}` : ""));
    case "shells": { const low = topics[topics.length - 1]; return out(only || topics.length < 2 ? tr("{0} has {1}, with the oldest at the core.", top.label, entries(top.ids.length)) : tr("The higher it floats, the more is in it, and the oldest lies at the core. {0} is the highest, with {1}, and {2} the lowest, with {3}.", top.label, entries(top.ids.length), low.label, num(low.ids.length))); }
    case "galaxy": return out(tr("The oldest is in the middle, from {0}, and the newest is at the tips.{1}{2}", date(t0), only ? "" : ` ${growth()}`, rest ? ` ${loose === 1 ? tr("{0} lies between the arms.", upper(rest)) : tr("{0} lie between the arms.", upper(rest))}` : ""));
    case "tree": return out(tr("{0} New leaves grow at the tips.{1}", only ? all1(top, dim) : tr("The biggest limb is {0}, with {1}, {2} of what is shown.", top.label, entries(top.ids.length), share(top.ids.length, total)), rest ? ` ${loose === 1 ? tr("{0} lies on the ground.", upper(rest)) : tr("{0} lie on the ground.", upper(rest))}` : ""));
    case "folders": return out(only ? all1(top, dim) : tr("{0} is the biggest of {1}, with {2} of what is shown.{3}", top.label, num(topics.length), share(top.ids.length, total), flat ? "" : ` ${tr("The ones with something new stand out the furthest.")}`));
    case "stream": {
      if (A.length === 1) return out(all1(A[0], first));
      const a = A.find((g) => g.ids.length)!, e = [...A].reverse().find((g) => g.ids.length)!, by = inOf(topics), ahead = (g: Group) => { const n = topics.map(() => 0); for (const i of g.ids) if (by[i] >= 0) n[by[i]]++; const k = n.indexOf(Math.max(...n)); return n[k] ? topics[k] : null; }, p = ahead(a), q = ahead(e), w = biggest(A); for (const g of [p, q]) if (g) stars.add(g.key);
      return out(tr("{0}The widest point is {1}, with {2}.", only || !p || !q ? "" : p === q ? `${tr("{0} led at the start and at the end.", p.label)} ` : `${tr("It began with {0} and ended with {1}.", p.label, q.label)} `, said(w, first), entries(w.ids.length)));
    }
    case "columns": { const g = biggest(A), full = A.filter((x) => x.ids.length), usual = USUAL[first!] ?? key("A usual one has {0}."); return out(full.length === 1 ? all1(g, first) : `${tr("{0} was the busiest, with {1}.", upper(said(g, first)), entries(g.ids.length))} ${tr(usual, num(Math.round(total / full.length)))}`); }
    case "waves": { if (A.length === 1) return out(all1(A[0], first)); const own = inOf([top]), g = A.reduce((m, x) => (x.ids.filter((i) => !own[i]).length > m.ids.filter((i) => !own[i]).length ? x : m)); return out(tr("{0} was at its height {1}.{2}", top.label, when(g, first), only ? "" : ` ${tr("The rows follow the order in which topics peaked.")}`)); }
    case "sparkline": return out(`${growth()}${old < 30 ? "" : ` ${tr("A green line has more than the 30 days before, a red one less.")}`}`);
    case "ledger": return out(growth());
    case "lanes": {
      const from = weekStart(t0), days = Math.ceil((Math.max(t1, from + 7 * DAY) - from) / DAY) + 1, busy = new Array(days).fill(0), away = Math.max(3, days / 45);
      for (const g of topics) for (const r of runs(d, g.ids, away)) for (let i = Math.floor((d.ts[r[0]] - from) / DAY), e = Math.floor((d.ts[r[r.length - 1]] - from) / DAY); i <= e; i++) busy[i]++;
      const most = Math.max(...busy), own = busy.filter(Boolean);
      return out(most < 2 ? tr("You worked on one topic at a time.") : tr("At most you had {0} going at once, around {1}. A usual day has {2}.", some(most, "topic"), date(from + (busy.indexOf(most) + 0.5) * DAY), Math.max(1, Math.round(sum(own) / own.length))), { busy });
    }
    case "lifelines": {
      const span = (g: Group) => d.ts[g.ids[g.ids.length - 1]] - d.ts[g.ids[0]], g = topics.reduce((m, x) => (span(x) > span(m) ? x : m)), live = topics.filter((x) => lately(d, x.ids, now).late).length; stars.add(g.key);
      return out(only ? tr("{0} has lived for {1}.{2}", g.label, lasted(span(g) / DAY), live ? ` ${tr("It is still going.")}` : ` ${tr("Nothing came in over the last 30 days.")}`) : tr("{0} has lived the longest, {1}. {2}", g.label, lasted(span(g) / DAY), live ? tr("{0} of {1} are still going.", num(live), num(topics.length)) : tr("Nothing came in over the last 30 days.")));
    }
    case "bars": {
      const list = [...groups].sort((x, y) => y.ids.length - x.ids.length); const seen = new Set<number>(); let k = 0; while (k < list.length - 1 && (list[k].ids.forEach((i) => seen.add(i)), seen.size < total / 2)) k++;
      return out(only ? all1(top, dim) : k === 0 && list[0] === top ? tr("{0} alone has {1} of what is shown.", top.label, share(top.ids.length, total)) : ranked && k ? tr("Half of what is shown is in the {0} biggest of {1}.", num(k + 1), num(list.length)) : tr("{0} has the most, with {1}.", top.label, share(top.ids.length, total)));
    }
    case "ranks": {
      if (topics.length < 2) return out(all1(top, dim));
      const by = allOf(topics), n = topics.map(() => 0), firsts: { k: number; at: Group }[] = [];
      for (const p of parts(A)) { for (const g of p) for (const i of g.ids) for (const k of by(i)) n[k]++; const best = Math.max(...n); if (best) firsts.push({ k: n.indexOf(best), at: p[0] }); }
      const turns = firsts.filter((x, i) => i && x.k !== firsts[i - 1].k), last = turns[turns.length - 1], was = last && firsts[firsts.indexOf(last) - 1]; stars.add(topics[firsts[firsts.length - 1].k].key); if (was) stars.add(topics[was.k].key);
      return out(last ? tr("First place changed hands {0}. {1} took it from {2} around {3} and has kept it since.", turns.length === 1 ? tr("once") : some(turns.length, "time"), topics[last.k].label, topics[was.k].label, said(last.at, first)) : tr("{0} has been first the whole time.", topics[firsts[0].k].label));
    }
    case "transitions": {
      // Only conversations have a next one. A note on its own is nowhere between two topics.
      const talks = new Map<number, number[]>(); for (const i of all) if (d.thread[i]) { const l = talks.get(d.thread[i]); if (l) l.push(i); else talks.set(d.thread[i], [i]); }
      const by = inOf(topics), list = [...talks.values()], about = list.map((l) => { const n = new Map<number, number>(); for (const i of l) n.set(by[i], (n.get(by[i]) ?? 0) + 1); return [...n].sort((p, q) => q[1] - p[1])[0][0]; }), way = new Map<string, { from: string; to: string; ids: number[] }>();
      for (let k = 1; k < list.length; k++) { const p = about[k - 1], q = about[k]; if (p < 0 || q < 0 || p === q) continue; const key = `${p}>${q}`, w = way.get(key) ?? { from: topics[p].key, to: topics[q].key, ids: [] }; w.ids.push(list[k][0]); way.set(key, w); }
      const switches = [...way.values()].sort((x, y) => y.ids.length - x.ids.length), hot = switches[0]; if (hot) stars.add(hot.from).add(hot.to);
      const name = (key: string) => topics.find((g) => g.key === key)!.label;
      return out(!list.length ? tr("There are no conversations in what is shown.") : hot ? tr("Across {0}, the most common switch is from {1} to {2}, {3}.", some(list.length, "conversation"), name(hot.from), name(hot.to), hot.ids.length === 1 ? tr("once") : some(hot.ids.length, "time")) : list.length === 1 ? tr("There is only one conversation, so there was nothing to switch to.") : tr("Across {0}, you never switched topic.", some(list.length, "conversation")), { switches, pair: hot && [hot.from, hot.to] });
    }
    case "flow": {
      const from = sources, a = inOf(from), b = inOf(topics), n = new Map<number, number>(); let best = -1;
      for (const i of all) if (a[i] >= 0 && b[i] >= 0) { const k = b[i] * from.length + a[i], v = (n.get(k) ?? 0) + 1; n.set(k, v); if (best < 0 || v > n.get(best)!) best = k; }
      const g = topics[Math.floor(best / from.length)], o = from[best % from.length]; stars.add(g.key).add(o.key);
      return out(from.length < 2 && only ? all1(top, dim) : tr("The biggest stream runs from {0} to {1}, with {2}, {3} of what is shown.", o.label, g.label, entries(n.get(best)!), share(n.get(best)!, total)), { pair: [o.key, g.key] });
    }
    case "chord": case "together": {
      // Two pairs with as many days: the one with more in it goes first.
      const by = inOf(topics), days = new Map<number, Set<number>>(), n = new Map<number, number>(); let best = -1;
      for (const i of all) if (by[i] >= 0) { const k = dayOf(d.ts[i]), s = days.get(k); if (s) s.add(by[i]); else days.set(k, new Set([by[i]])); }
      for (const s of days.values()) { const l = [...s].sort((x, y) => x - y); l.forEach((p, i) => l.slice(i + 1).forEach((q) => { const k = p * topics.length + q; n.set(k, (n.get(k) ?? 0) + 1); })); }
      const size = (k: number) => topics[Math.floor(k / topics.length)].ids.length + topics[k % topics.length].ids.length;
      for (const [k, v] of n) if (best < 0 || v > n.get(best)! || (v === n.get(best) && size(k) > size(best))) best = k;
      const p = topics[Math.floor(best / topics.length)], q = topics[best % topics.length], end = kind === "together" ? ` ${tr("The bottom row holds days with a single topic.")}` : ""; if (best >= 0) stars.add(p.key).add(q.key);
      return out((best < 0 ? tr("No two topics came up on the same day.") : tr("{0} and {1} go together most: both came up on {2}.", p.label, q.label, some(n.get(best)!, "day"))) + end, best < 0 ? {} : { pair: [p.key, q.key] });
    }
    case "clock": { const n = new Array(24).fill(0); for (const i of all) n[new Date(d.ts[i]).getHours()]++; const h = n.indexOf(Math.max(...n)); const at = `${String(h).padStart(2, "0")}:00`, night = share(sum(n.slice(0, 6)), total); return out(total === 1 ? tr("It came around {0}, the one entry there is. {1} came between midnight and six.", at, night) : tr("Most come around {0}, {1}. {2} came between midnight and six.", at, entries(n[h]), night)); }
    case "calendar": {
      const end = new Date(t1), from = Math.max(t0, new Date(end.getFullYear(), end.getMonth() - 23).getTime()), cut = from > t0, own = cut ? all.filter((i) => d.ts[i] >= from) : all, n = new Map<number, number>(); for (const i of own) { const k = dayOf(d.ts[i]); n.set(k, (n.get(k) ?? 0) + 1); }
      const days = [...n.keys()].sort((x, y) => x - y), best = [...n].reduce((m, x) => (x[1] > m[1] ? x : m)); let run = 1, long = 1; for (let i = 1; i < days.length; i++) { run = days[i] === days[i - 1] + 1 ? run + 1 : 1; long = Math.max(long, run); }
      return out(days.length === 1 ? tr("Everything is from {0}.", date(dayAt(days[0]))) : tr(cut ? key("In the last 24 months you were here on {0} of {1}. The longest run was {2}, and the busiest day was {3}, with {4}.") : key("You were here on {0} of {1}. The longest run was {2}, and the busiest day was {3}, with {4}."), num(days.length), some(dayOf(t1) - dayOf(from) + 1, "day"), some(long, "day"), date(dayAt(best[0])), num(best[1])));
    }
    case "returns": {
      const back = topics.map((g) => ({ g, l: g.ids.flatMap((i, j) => (j && d.ts[i] - d.ts[g.ids[j - 1]] >= DAY ? [(d.ts[i] - d.ts[g.ids[j - 1]]) / DAY] : [])) })), every = back.flatMap((x) => x.l).sort((x, y) => x - y), best = back.reduce((m, x) => (x.l.length > m.l.length ? x : m)); stars.add(best.g.key);
      const after = some(Math.max(1, Math.round(every[every.length >> 1] ?? 0)), "day"), often = some(every.length, "time");
      const came = every.length === 1 ? (only ? tr("{0} was picked up again once, after {1}.", top.label, after) : tr("Topics were picked up again once, after {0}.", after)) : only ? tr("{0} was picked up again {1}, usually after {2}.", top.label, often, after) : tr("Topics were picked up again {0}, usually after {1}.", often, after);
      return out(every.length ? `${came}${only ? "" : ` ${tr("{0} came back the most, {1}.", best.g.label, best.l.length === 1 ? tr("once") : some(best.l.length, "time"))}`}` : tr("Nothing yet has been left for a day and picked up again."));
    }
    case "balance": { const mine = (l: number[]) => l.filter((i) => d.speaker[i] === 0).length, late = all.filter((i) => now - d.ts[i] < 30 * DAY); return out(tr("Your words are {0} of what is shown.{1}", share(mine(all), total), !late.length ? ` ${tr("Nothing came in over the last 30 days.")}` : old < 30 ? "" : ` ${tr("Over the last 30 days it is {0}.", share(mine(late), late.length))}`)); }
    case "quiet": {
      const g = gaps(d, all);
      return out(g.length ? tr("The longest quiet spell was {0}, from {1} to {2}. {3}", some(g[0].n, "day"), date(dayAt(g[0].from), new Date(dayAt(g[0].from)).getFullYear() !== new Date(dayAt(g[0].from + g[0].n - 1)).getFullYear()), date(dayAt(g[0].from + g[0].n - 1)), g.length === 1 ? tr("It is the only one of three days or more.") : tr("There were {0} of three days or more.", num(g.length))) : tr("You never went quiet for three days or more."));
    }
    case "candles": {
      const { late, before } = lately(d, all, now), pace = (n: number, days: number) => { const v = n / days; return v >= 9.95 ? num(Math.round(v)) : v < 0.05 ? tr("under 0.1") : (+v.toFixed(1)).toLocaleString(place("en")); }, daily = (t: string) => t === "1" ? tr("{0} entry a day", t) : tr("{0} entries a day", t);
      return out(tr("{0} The line is green where the pace rose and red where it fell.", !late ? tr("Nothing came in over the last 30 days.") : old < 30 ? tr("{0} since {1}.", upper(daily(pace(total, Math.max(1, Math.ceil(old))))), date(t0)) : tr("{0} over the last 30 days: {1}, against {2} in the 30 days before.", pace(late, 30) === pace(before, 30) ? tr("Steady") : late > before ? tr("Up") : tr("Down"), daily(pace(late, 30)), pace(before, 30))));
    }
    case "forgotten": {
      const g = topics.reduce((m, x) => (d.ts[x.ids[x.ids.length - 1]] < d.ts[m.ids[m.ids.length - 1]] ? x : m)), ago = dayOf(now) - dayOf(d.ts[g.ids[g.ids.length - 1]]); stars.add(g.key);
      return out(ago < 1 ? tr("Nothing is forgotten. Every topic came up today.") : topics.length < 2 ? tr("{0} last came up {1} ago.", g.label, some(ago, "day")) : tr("{0} has waited the longest: it last came up {1} ago.", g.label, some(ago, "day")));
    }
  }
}
/** The stretches in which something went on without a longer pause. */
export function runs(d: BrainData, ids: number[], away: number) { const out: number[][] = []; for (const i of ids) { const last = out[out.length - 1]; if (last && d.ts[i] - d.ts[last[last.length - 1]] < away * DAY) last.push(i); else out.push([i]); } return out; }
/** Every pause of three days or more, longest first. */
export function gaps(d: BrainData, all: number[]) { const out: { from: number; n: number }[] = []; let last = -1; for (const i of all) { const k = dayOf(d.ts[i]); if (last >= 0 && k - last - 1 >= 3) out.push({ from: last + 1, n: k - last - 1 }); last = k; } return out.sort((p, q) => q.n - p.n); }
