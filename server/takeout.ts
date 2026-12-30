import type { Speaker } from "../shared/types.ts";
import { tr } from "../shared/lang.ts";

/**
 * Gemini chats as Google Takeout hands them over: a list of what was asked and answered, under
 * My Activity. It doesn't say which chat a question belonged to, so questions asked close together are one.
 */
export interface Asked { ts: number; asked: string; answer: string }

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", emsp: " ", ensp: " ", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
const letters = (t: string) => t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, k: string) => {
  if (k[0] !== "#") return NAMED[k.toLowerCase()] ?? all;
  const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : +k.slice(1);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
});
/** A web page's piece as plain words, with its paragraphs, lists and code kept apart. */
export function words(html: string): string {
  return letters(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/\s*\n\s*(?=<)/g, "").replace(/<br\s*\/?>/gi, "\n").replace(/<li[^>]*>(?:\s*<p[^>]*>)?/gi, "\n- ").replace(/<\/t[dh]>/gi, "  ")
    .replace(/<\/(?:p|div|h[1-6]|pre|ul|ol|table|blockquote)>/gi, "\n\n").replace(/<\/tr>/gi, "\n").replace(/<[^>]+>/g, ""))
    .replace(/[\u00a0\u202f]/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

// The words for months in Croatia mean other months elsewhere. There the year has a dot behind it.
const BESIDE = ["hr", "bs", "sr-Latn"];
const LANGUAGES = ["en", "de", "fr", "es", "it", "pt", "nl", "pl", "sv", "da", "nb", "fi", "cs", "sk", "tr", "ru", "uk", "ro", "hu", "el", "id", "bg", "ca", "lt", "lv", "et", "sl", "hi"];
const monthWords = new Map<string[], Map<string, Set<number>>>();
function months(languages: string[]) {
  let all = monthWords.get(languages);
  if (all) return all;
  monthWords.set(languages, (all = new Map()));
  for (const l of languages) for (let i = 0; i < 12; i++) for (const month of ["short", "long"] as const) for (const o of [{ month, day: "numeric" as const }, { month }]) {
    for (const p of new Intl.DateTimeFormat(l, o).formatToParts(new Date(2025, i, 15))) if (p.type === "month") { const w = p.value.toLowerCase().replace(/\.$/, ""); all.set(w, (all.get(w) ?? new Set()).add(i)); }
  }
  return all;
}
/** "Nov 12, 2025, 9:32:11 PM CET", "12.11.2025, 21:32:11 MEZ" or the same in another language. The clock is taken as this computer's. */
export function moment(text: string): number {
  const t = text.replace(/[\u00a0\u202f]/g, " ").replace(/[\u200e\u200f]/g, "").replace(/(\d{1,2})[시時时] ?(\d{1,2})[분分](?: ?(\d{1,2})[초秒])?/, (_, h, m, s = "0") => [h, m.padStart(2, "0"), s.padStart(2, "0")].join(":")).trim();
  // The day may be written with dots, like some clocks, so it is covered up first.
  const clock = /(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?!\d|[.]\d)/.exec(t.replace(/\d{4}([./-])\s?\d{1,2}\1\s?\d{1,2}(?!\d)\.?|\d{1,2}([./-])\s?\d{1,2}\2\s?\d{4}\.?/, (m) => "#".repeat(m.length)));
  if (!clock) return NaN;
  const day = t.slice(0, clock.index), pm = /\bpm\b|p\.\s?m|오후|下午|午後|晚上|中午|\bch\b|μ\.μ|م(?!\p{L})/iu.test(t), am = /\bam\b|a\.\s?m|오전|上午|午前|凌晨|清晨|早上|\bsa\b|π\.μ|ص(?!\p{L})/iu.test(t);
  const n = [...day.matchAll(/\d+/g)].map((x) => +x[0]), said = day.toLowerCase().match(/\p{L}[\p{L}\p{M}]*/gu) ?? [];
  const known = months(/\p{L}\.? \d{4}\./u.test(day) ? BESIDE : LANGUAGES), named = said.map((w) => known.get(w)).find((s) => s?.size === 1);
  // A sentence that happens to hold a date is not one.
  if (said.length > 5) return NaN;
  let y, m, d;
  if (named) { m = [...named][0]; y = n.find((x) => x > 31); d = n.find((x) => x <= 31); }
  else if (n.length >= 3) {
    if (n[0] > 31) [y, m, d] = n; else if ((pm || am) && day.includes("/") && !/[مص]/.test(t)) [m, d, y] = n; else [d, m, y] = n;
    if (m > 12) [m, d] = [d, m];
    m--;
  }
  if (!y || y < 1970 || m === undefined || m > 11 || !d) return NaN;
  let h = +clock[1]; if (pm && h < 12) h += 12; if (am && h === 12) h = 0;
  const zone = /(?:UTC|GMT)(?:([+-]\d{1,2})(?::?(\d{2}))?)?\s*$/.exec(t), off = zone?.[1] ? +zone[1] * 60 + (zone[1][0] === "-" ? -1 : 1) * +(zone[2] ?? 0) : 0;
  return zone ? Date.UTC(y, m, d, h, +clock[2], +(clock[3] ?? 0)) - off * 6e4 : new Date(y, m, d, h, +clock[2], +(clock[3] ?? 0)).getTime();
}

/** Every line starts with the same word, "Prompted" in English. Other languages have their own, so it is looked up in the list itself. */
function lead(titles: string[]): string {
  const n = new Map<string, number>();
  for (const t of titles) { const w = /^\S+\s/.exec(t)?.[0]; if (w) n.set(w, (n.get(w) ?? 0) + 1); }
  const [word, times] = [...n].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  return titles.some((t) => /^Prompted\s/.test(t)) ? "Prompted " : titles.length >= 4 && times >= titles.length * 0.9 ? word : "";
}
function tidy(all: Asked[]): Asked[] {
  const by = lead(all.filter((a) => a.answer).map((a) => a.asked));
  // Other lines tell of things like a thumbs up or a new Gem.
  return all.map((a) => ({ ...a, asked: a.asked.replace(/^(\S+)\s/, "$1 ") })).filter((a) => (by ? a.asked.startsWith(by) : !!a.answer))
    .map((a) => ({ ...a, asked: a.asked.slice(by.length).trim() })).filter((a) => a.asked && Number.isFinite(a.ts)).sort((a, b) => a.ts - b.ts);
}

export const isTakeout = (list: any[]) => list.some((x) => x && typeof x.title === "string" && typeof x.time === "string" && (x.header || x.products));
export function fromJson(list: any[]): Asked[] {
  return tidy(list.filter((x) => [x?.header, ...(x?.products ?? [])].some((p) => /gemini|bard/i.test(String(p ?? ""))) && x.time && x.title)
    .map((x) => ({ ts: Date.parse(x.time), asked: letters(String(x.title)), answer: words((x.safeHtmlItem ?? []).map((h: any) => h?.html ?? "").join("\n")) })));
}

/** `lost` counts the ones whose date can't be read. */
export function fromHtml(page: string, lost = { n: 0 }): Asked[] {
  let unread = 0;
  const all = page.split(/<div class="outer-cell/).slice(1).flatMap((cell) => {
    const from = /<div class="content-cell[^"]*body-1">/.exec(cell);
    if (!from) return [];
    const rest = cell.slice(from.index + from[0].length), end = rest.search(/<\/div>\s*<div class="content-cell/), text = end < 0 ? rest : rest.slice(0, end);
    const lines = text.split(/<br\s*\/?>/i), at = lines.findIndex((l, i) => i > 0 && l.length < 90 && Number.isFinite(moment(words(l))));
    if (at < 1) { unread++; return []; }
    return [{ ts: moment(words(lines[at])), asked: words(lines.slice(0, at).join("<br>").replace(/\n/g, "<br>")), answer: words(lines.slice(at + 1).join("<br>")) }];
  });
  lost.n += unread;
  if (!all.length && unread) throw Object.assign(new Error(tr("Mindspeck can't read the dates in this file. Make the export once more and pick JSON instead of HTML under “Multiple formats”.")), { undated: true });
  return tidy(all);
}

const mark = (t: string) => { let h = 5381; for (const c of t.slice(0, 400)) h = (h * 33 + c.codePointAt(0)!) >>> 0; return h.toString(36); };
export function talksOf(all: Asked[]): { id: string; title: string; messages: { id: string; speaker: Speaker; ts: number; text: string }[] }[] {
  const out: ReturnType<typeof talksOf> = [];
  let last = -Infinity;
  for (const a of all) {
    // The page tells seconds and the list smaller parts, so both give one question the same name.
    const id = `takeout:${Math.floor(a.ts / 1000)}:${mark(a.asked)}`;
    if (a.ts - last > 30 * 60_000) out.push({ id, title: "", messages: [] });
    last = a.ts;
    out.at(-1)!.messages.push({ id: `${id}:me`, speaker: "me", ts: a.ts, text: a.asked }, ...(a.answer ? [{ id: `${id}:ai`, speaker: "ai" as const, ts: a.ts + 1, text: a.answer }] : []));
  }
  return out;
}
