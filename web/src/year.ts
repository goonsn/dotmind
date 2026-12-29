import type { BrainData, Folder, Period } from "../../shared/types.ts";

/** One picture of the film: how long it stays, what it says, and which dots are lit. */
export interface Shot { secs: number; say: string; more?: string; quote?: string; lit: number[]; bolt?: boolean; grow?: boolean; /** The dots flash one after another. */ flash?: boolean; /** Lines go out from the first of them: to the rest, or to what it is connected to. */ tie?: "rest" | "kin" }
export interface Chapter { key: "all" | "day" | "most" | "ends" | "whole"; shots: Shot[] }
/** Entries that may have been the first and the last words, best one first. */
export interface Ends { first: number[]; last: number[] }

const DAY = 86400000;
/** With fewer there is no film. */
export const FEW = 20;
const num = (n: number) => n.toLocaleString("en");
/** More than this in one minute was brought in, not written. */
const FLOOD = 40;
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
const thoughts = (n: number) => `${num(n)} ${n === 1 ? "thought" : "thoughts"}`;

/** The year the film is about around New Year, or null for the rest of the time. */
export function season(now: number): number | null { const d = new Date(now), m = d.getMonth(); return m === 11 && d.getDate() >= 26 ? d.getFullYear() : m === 0 ? d.getFullYear() - 1 : null; }
export const yearOf = (y: number): Period => ({ from: +new Date(y, 0, 1), to: +new Date(y + 1, 0, 1) - 1, label: String(y) });
export const inside = (d: Pick<BrainData, "ts">, p: Period) => d.ts.reduce((n, t) => n + (t >= p.from && t <= p.to ? 1 : 0), 0);

/** A season is written small inside a sentence. */
const low = (label: string) => label.replace(/\b(?:Spring|Summer|Autumn|Fall|Winter)\b/g, (s) => s.toLowerCase());
/** The words that go before a period: "in 2026", "since 4 May", "from March to May 2026". */
export const during = (said: string) => { const label = low(said); return /^(?:since|after|before|until|last|this|today|yesterday|tonight)\b/i.test(label) ? label : / to /.test(label) ? `from ${label}` : /^(?:\d{1,2} |the week(?:end)? of|\d{4}-)/.test(label) ? `on ${label}`.replace("on the week of", "in the week of") : `in ${label}`; };
const only = (label: string) => (/^(?:since|after|before|until)\b/i.test(label) ? label : `from ${low(label)}`);

/** How often that is, in the largest word that fits. Days before the record began don't count. */
function pace(n: number, days: number) {
  for (const [long, word] of [[1, "day"], [7, "week"], [30.4, "month"]] as const) if (days >= long * 2 && (n / days) * long >= 1.5) return `That is ${num(Math.round((n / days) * long))} a ${word}.`;
}

/** What there is to say about a period. It reads only what the window has already. A chapter with nothing to say is left out. */
export function chapters(d: BrainData, folders: Pick<Folder, "id" | "name">[], p: Period, now = Date.now()): { chapters: Chapter[]; ends: Ends; ids: number[] } {
  const own = d.ts.map((_, i) => i).filter((i) => d.ts[i] >= p.from && d.ts[i] <= p.to).sort((a, b) => d.ts[a] - d.ts[b]), ids = own.map((i) => d.ids[i]), n = own.length, none: Ends = { first: [], last: [] };
  if (n < FEW) return { chapters: [{ key: "all", shots: [{ secs: 7, say: n ? `There ${n === 1 ? "is" : "are"} only ${thoughts(n)} ${only(p.label)}.` : `There are no thoughts ${only(p.label)}.`, lit: ids }] }], ends: none, ids };
  const start = d.ts[own[0]], end = d.ts[own[n - 1]], years = new Date(start).getFullYear() !== new Date(end).getFullYear() || !/\d{4}/.test(p.label);
  const day = (t: number, plain = false) => { const off = Math.round((midnight(now) - midnight(t)) / DAY); return !plain && off === 0 ? "today" : !plain && off === 1 ? "yesterday" : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(years && { year: "numeric" }) }); };
  const name = new Map(folders.map((f) => [f.id, f.name])), count = (of: number[]) => { const m = new Map<number, number>(); for (const i of of) if (name.has(d.folder[i])) m.set(d.folder[i], (m.get(d.folder[i]) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  const out: Chapter[] = [], before = d.ts.reduce((a, t) => Math.min(a, t), Infinity), days = Math.max(1, Math.round((midnight(Math.min(p.to, now)) + DAY - midnight(Math.max(p.from, before))) / DAY)), oneDay = midnight(start) === midnight(end);
  const all = { say: `You kept ${thoughts(n)} ${during(p.label)}.`, more: oneDay && days > 1 ? `All on ${day(start, true)}.` : pace(n, days) };
  out.push({ key: "all", shots: [{ secs: 0.8, ...all, lit: [] }, { secs: 6.2, ...all, lit: ids }] });

  // What came in all at once says nothing about that day.
  const minute = new Map<number, number>(), at = (i: number) => Math.floor(d.ts[i] / 60000), byDay = new Map<number, number[]>();
  for (const i of own) minute.set(at(i), (minute.get(at(i)) ?? 0) + 1);
  for (const i of own) if (minute.get(at(i))! <= FLOOD) { const k = midnight(d.ts[i]); byDay.get(k)?.push(i) ?? byDay.set(k, [i]); }
  const best = [...byDay].sort((a, b) => b[1].length - a[1].length)[0];
  if (best && !oneDay && best[1].length > 2) {
    const [top] = count(best[1]), most = top && top[1] >= best[1].length * 0.4 ? `${top[1] === best[1].length ? "all" : "most"} about ${name.get(top[0])}` : "", lit = best[1].map((i) => d.ids[i]);
    const words = { say: `Your fullest day was ${day(best[0], true)}.`, more: `${thoughts(best[1].length)}${most && `, ${most}`}.`, lit };
    out.push({ key: "day", shots: [{ secs: 2.8, ...words, flash: true }, { secs: 4.7, ...words, tie: "rest" }] });
  }

  const mine = count(own);
  if (mine.length > 1 && mine[0][1] > 2) {
    const [id, much] = mine[0], of = own.filter((i) => d.folder[i] === id), a = d.ts[of[0]], b = d.ts[of[of.length - 1]];
    const words = { say: `${name.get(id)} was on your mind most.`, more: `${thoughts(much)}, ${midnight(a) === midnight(b) ? `all on ${day(a, true)}` : `from ${day(a)} to ${day(b)}`}.`, lit: of.map((i) => d.ids[i]) };
    out.push({ key: "most", shots: [{ secs: 1.2, ...words }, { secs: 5.8, ...words, bolt: true }] });
  }

  out.push({ key: "whole", shots: [{ secs: 6, say: / to /.test(p.label) ? `Everything from ${p.label}.` : /^(?:since|after|before|until)\b/i.test(p.label) ? `Everything ${p.label}.` : `All of ${low(p.label)}.`, lit: ids, grow: true }] });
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
  const stay = (t: string) => Math.max(4.5, 2 + t.length / 24), shots: Shot[] = [{ secs: stay(first.text), say: "It began with this.", quote: first.text, lit: [first.id], tie: "kin" }];
  if (last && last.id !== first.id && last.text !== first.text) shots.push({ secs: stay(last.text), say: "And this was the last.", quote: last.text, lit: [last.id], tie: "kin" });
  return [...list.slice(0, -1), { key: "ends", shots }, ...list.slice(-1)];
}
