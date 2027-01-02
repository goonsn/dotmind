import type { BrainData, Folder, Period } from "../../shared/types.ts";
import { key, lang, place, tr } from "../../shared/lang.ts";

/** One move of the camera: to where most of these lie, or to the middle, and how close. It takes `secs` and then stays. `turn` is how fast it goes round meanwhile. */
export interface Step { at: number[] | null; near: number; secs: number; stay?: number; turn?: number }

/** One picture of the film: how long it stays, what it says, and which dots are lit. */
export interface Shot { secs: number; say: string; more?: string; quote?: string; lit: number[]; bolt?: boolean; grow?: boolean; /** Where the camera goes. */ go: Step[]; /** Each place it comes to flashes, and a line goes on to the next. */ hops?: boolean; /** The dots flash one after another. */ flash?: boolean; /** Lines go out from the first of them: to the rest, or to what it is connected to. */ tie?: "rest" | "kin" }
export interface Chapter { key: "all" | "day" | "most" | "ends" | "whole"; shots: Shot[] }
/** Entries that may have been the first and the last words, best one first. */
export interface Ends { first: number[]; last: number[] }

const DAY = 86400000;
/** With fewer there is no film. */
export const FEW = 20;
const num = (n: number) => n.toLocaleString(place("en"));
/** More than this in one minute was brought in, not written. */
const FLOOD = 40;
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
const thoughts = (n: number) => `${num(n)} ${n === 1 ? tr("thought") : tr("thoughts")}`;

/** The year the film is about around New Year, or null for the rest of the time. */
export function season(now: number): number | null { const d = new Date(now), m = d.getMonth(); return m === 11 && d.getDate() >= 26 ? d.getFullYear() : m === 0 ? d.getFullYear() - 1 : null; }
export const yearOf = (y: number): Period => ({ from: +new Date(y, 0, 1), to: +new Date(y + 1, 0, 1) - 1, label: String(y) });
export const inside = (d: Pick<BrainData, "ts">, p: Period) => d.ts.reduce((n, t) => n + (t >= p.from && t <= p.to ? 1 : 0), 0);

/** A season is written small inside a sentence. */
const low = (label: string) => label.replace(/\b(?:Spring|Summer|Autumn|Fall|Winter)\b/g, (s) => s.toLowerCase());
/** The words that go before a period: "in 2026", "since 4 May", "from March to May 2026". */
export const during = (said: string) => { const label = low(said); if (lang !== "en") return /^\d{4}$/.test(label) ? tr("in {0}¦a year", label) : /^\p{L}+ (?:de )?\d{4}$/u.test(label) ? tr("in {0}¦a month", label) : label; return /^(?:since|after|before|until|last|this|today|yesterday|tonight)\b/i.test(label) ? label : / to /.test(label) ? tr("from {0}", label) : /^(?:\d{1,2} |the weekend of|\d{4}-)/.test(label) ? tr("on {0}¦a date", label) : tr("in {0}¦a year or month", label); };
const only = (label: string) => (/^(?:since|after|before|until)\b/i.test(label) ? label : tr("from {0}", low(label)));

/** How often that is, in the largest word that fits. Days before the record began don't count. */
function pace(n: number, days: number) {
  for (const [long, word] of [[1, key("That is {0} a day.")], [7, key("That is {0} a week.")], [30.4, key("That is {0} a month.")]] as const) if (days >= long * 2 && (n / days) * long >= 1.5) return tr(word, num(Math.round((n / days) * long)));
}

/** What there is to say about a period. It reads only what the window has already. A chapter with nothing to say is left out. */
export function chapters(d: BrainData, folders: Pick<Folder, "id" | "name">[], p: Period, now = Date.now()): { chapters: Chapter[]; ends: Ends; ids: number[] } {
  const own = d.ts.map((_, i) => i).filter((i) => d.ts[i] >= p.from && d.ts[i] <= p.to).sort((a, b) => d.ts[a] - d.ts[b]), ids = own.map((i) => d.ids[i]), n = own.length, none: Ends = { first: [], last: [] };
  if (n < FEW) return { chapters: [{ key: "all", shots: [{ secs: 7, say: n ? n === 1 ? tr("There is only {0} {1}.", thoughts(n), only(p.label)) : tr("There are only {0} {1}.", thoughts(n), only(p.label)) : tr("There are no thoughts {0}.", only(p.label)), lit: ids, go: [{ at: null, near: 1.15, secs: 3 }] }] }], ends: none, ids };
  const start = d.ts[own[0]], end = d.ts[own[n - 1]], years = new Date(start).getFullYear() !== new Date(end).getFullYear() || !/\d{4}/.test(p.label);
  const day = (t: number, plain = false) => { const off = Math.round((midnight(now) - midnight(t)) / DAY); return !plain && off === 0 ? tr("today") : !plain && off === 1 ? tr("yesterday") : new Date(t).toLocaleDateString(place("en-GB"), { day: "numeric", month: "long", ...(years && { year: "numeric" }) }); };
  const name = new Map(folders.map((f) => [f.id, f.name])), count = (of: number[]) => { const m = new Map<number, number>(); for (const i of of) if (name.has(d.folder[i])) m.set(d.folder[i], (m.get(d.folder[i]) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  const out: Chapter[] = [], before = d.ts.reduce((a, t) => Math.min(a, t), Infinity), days = Math.max(1, Math.round((midnight(Math.min(p.to, now)) + DAY - midnight(Math.max(p.from, before))) / DAY)), oneDay = midnight(start) === midnight(end);
  const all = { say: tr("You kept {0} {1}.", thoughts(n), during(p.label)), more: oneDay && days > 1 ? tr("All on {0}.", day(start, true)) : pace(n, days) };
  // The dots may come from another shape. They land first, and only then does it go closer.
  out.push({ key: "all", shots: [{ secs: 8.6, ...all, lit: ids, go: [{ at: null, near: 1.08, secs: 2.2, turn: 0.1 }, { at: ids.slice(0, 1), near: 2.3, secs: 2.2 }, { at: null, near: 1.12, secs: 3, turn: 0.22 }] }] });

  // What came in all at once says nothing about that day.
  const minute = new Map<number, number>(), at = (i: number) => Math.floor(d.ts[i] / 60000), byDay = new Map<number, number[]>();
  for (const i of own) minute.set(at(i), (minute.get(at(i)) ?? 0) + 1);
  for (const i of own) if (minute.get(at(i))! <= FLOOD) { const k = midnight(d.ts[i]); byDay.get(k)?.push(i) ?? byDay.set(k, [i]); }
  const best = [...byDay].sort((a, b) => b[1].length - a[1].length)[0];
  if (best && !oneDay && best[1].length > 2) {
    const [top] = count(best[1]), most = top && top[1] >= best[1].length * 0.4 ? top[1] === best[1].length ? tr("all about {0}", name.get(top[0])) : tr("most about {0}", name.get(top[0])) : "", lit = best[1].map((i) => d.ids[i]);
    const words = { say: tr("Your fullest day was {0}.", day(best[0], true)), more: `${thoughts(best[1].length)}${most && `, ${most}`}.`, lit };
    // It goes through that day from thought to thought, and then shows it as one.
    const brief = best[1].filter((i) => d.speaker[i] === 0 && d.size[i] >= 40 && d.size[i] <= 120).map((i) => d.ids[i]), from = brief.length > 2 ? brief : lit;
    const hops = [0, 0.5, 1].map((x) => from[Math.round(x * (from.length - 1))]).filter((id, i, l) => l.indexOf(id) === i);
    out.push({ key: "day", shots: [
      { secs: 2.6, ...words, flash: true, go: [{ at: lit, near: 1.7, secs: 2.4 }] },
      { secs: hops.length * 3.5, ...words, hops: true, go: hops.map((id) => ({ at: [id], near: 3.9, secs: 1.4, stay: 2.1 })) },
      { secs: 4.4, ...words, tie: "rest", go: [{ at: null, near: 1.2, secs: 2.4, turn: 0.14 }] },
    ] });
  }

  const mine = count(own);
  if (mine.length > 1 && mine[0][1] > 2) {
    const [id, much] = mine[0], of = own.filter((i) => d.folder[i] === id), a = d.ts[of[0]], b = d.ts[of[of.length - 1]];
    const words = { say: tr("{0} was on your mind most.", name.get(id)), more: `${thoughts(much)}, ${midnight(a) === midnight(b) ? tr("all on {0}", day(a, true)) : tr("from {0} to {1}", day(a), day(b))}.`, lit: of.map((i) => d.ids[i]) };
    const shots: Shot[] = [{ secs: 3.8, ...words, go: [{ at: words.lit, near: 3.6, secs: 2.6, turn: 0.12 }] }, { secs: 4.6, ...words, bolt: true, go: [{ at: null, near: 1.15, secs: 1.8, turn: 0.16 }] }];
    // The next two are passed on the way.
    mine.slice(1, 3).filter(([, n]) => n > 2).forEach(([id, n], k) => { const lit = own.filter((i) => d.folder[i] === id).map((i) => d.ids[i]); shots.push({ secs: 3.6, say: k ? tr("And then {0}.", name.get(id)) : tr("Then came {0}.", name.get(id)), more: `${thoughts(n)}.`, lit, flash: true, go: [{ at: lit, near: 3.2, secs: 2.1, turn: 0.1 }] }); });
    out.push({ key: "most", shots });
  }

  out.push({ key: "whole", shots: [{ secs: 8, say: / to /.test(p.label) ? tr("Everything from {0}.", p.label) : /^(?:since|after|before|until)\b/i.test(p.label) ? tr("Everything {0}.", p.label) : tr("All of {0}.", low(p.label)), lit: ids, grow: true, go: [{ at: ids.slice(0, 1), near: 3.4, secs: 1.6, stay: 0.2 }, { at: null, near: 1.1, secs: 5.4, turn: 0.3 }] }] });
  // Short words of your own, the way a thought is written down.
  const short = own.filter((i) => d.speaker[i] === 0 && d.size[i] >= 40 && d.size[i] <= 200).map((i) => d.ids[i]);
  return { chapters: out, ends: { first: short.slice(0, 12), last: short.slice(-12).reverse() }, ids };
}

/** What can be shown of an entry, or nothing if it isn't a few plain words of the person's own. */
export function plain(e: { text: string; speaker: string; private?: boolean } | null): string {
  if (!e || e.private || e.speaker !== "me") return "";
  const text = e.text.replace(/^\s*(?:[-*>]|#{1,6}|\d+\.)\s+/gm, "").replace(/\s+/g, " ").trim();
  return text.length < 40 || text.length > 160 || /```|`|[{}<>\\|=]|\/\/|www\.|\w+\(|\w\/\w+\/|\[\[|;\s*$|[\w.]+@[\w.]+|\d{6}/.test(text) ? "" : text;
}

/** Puts the first and the last words in, where there are any. */
export function withEnds(list: Chapter[], first: { id: number; text: string } | null, last: { id: number; text: string } | null): Chapter[] {
  if (!first) return list;
  const stay = (t: string) => Math.max(6.4, 3 + t.length / 24), go = (id: number): Step[] => [{ at: [id], near: 4.6, secs: 2.2, stay: 0.9 }, { at: [id], near: 2.3, secs: 2.4, turn: 0.12 }], shots: Shot[] = [{ secs: stay(first.text), say: tr("It began with this."), quote: first.text, lit: [first.id], tie: "kin", go: go(first.id) }];
  if (last && last.id !== first.id && last.text !== first.text) shots.push({ secs: stay(last.text), say: tr("And this was the last."), quote: last.text, lit: [last.id], tie: "kin", go: go(last.id) });
  return [...list.slice(0, -1), { key: "ends", shots }, ...list.slice(-1)];
}
