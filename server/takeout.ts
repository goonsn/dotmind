import type { Speaker } from "../shared/types.ts";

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

/** "Nov 12, 2025, 9:32:11 PM CET" or "12.11.2025, 21:32:11 MEZ". The clock is taken as this computer's. */
export function moment(text: string): number {
  const t = text.replace(/[\u00a0\u202f]/g, " ").trim();
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?(?! ?[AP]M)/i.exec(t);
  if (m && (t.includes(".") || +m[1] > 12)) return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] ?? 0)).getTime();
  const zone = /(?:UTC|GMT)(?:([+-]\d{1,2})(?::?(\d{2}))?)?$/.exec(t);
  const bare = t.replace(/ (?:[A-Z]{2,5}(?:[+-][\d:]+)?)$/, (z) => (/^ [AP]M$/.test(z) ? z : ""));
  if (!/\d{4}/.test(bare) || !/\d:\d{2}/.test(bare)) return NaN;
  return zone ? Date.parse(`${bare} GMT${zone[1] ? `${zone[1][0]}${zone[1].slice(1).padStart(2, "0")}${zone[2] ?? "00"}` : ""}`) : Date.parse(bare);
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

export function fromHtml(page: string): Asked[] {
  let unread = 0;
  const all = page.split(/<div class="outer-cell/).slice(1).flatMap((cell) => {
    const from = /<div class="content-cell[^"]*body-1">/.exec(cell);
    if (!from) return [];
    const rest = cell.slice(from.index + from[0].length), end = rest.search(/<\/div>\s*<div class="content-cell/), text = end < 0 ? rest : rest.slice(0, end);
    const lines = text.split(/<br\s*\/?>/i), at = lines.findIndex((l) => l.length < 90 && Number.isFinite(moment(words(l))));
    if (at < 1) { unread++; return []; }
    return [{ ts: moment(words(lines[at])), asked: words(lines.slice(0, at).join("<br>").replace(/\n/g, "<br>")), answer: words(lines.slice(at + 1).join("<br>")) }];
  });
  if (!all.length && unread) throw new Error("Mindspeck can't read the dates in this file. Make the export once more and pick JSON instead of HTML under “Multiple formats”.");
  return tidy(all);
}

const mark = (t: string) => { let h = 5381; for (const c of t.slice(0, 400)) h = (h * 33 + c.codePointAt(0)!) >>> 0; return h.toString(36); };
export function talksOf(all: Asked[]): { id: string; title: string; messages: { id: string; speaker: Speaker; ts: number; text: string }[] }[] {
  const out: ReturnType<typeof talksOf> = [];
  let last = -Infinity;
  for (const a of all) {
    // The page tells seconds and the list smaller parts, so both give one question the same name.
    const id = `takeout:${Math.floor(a.ts / 1000)}:${mark(a.asked)}`;
    if (a.ts - last > 30 * 60_000) out.push({ id, title: a.asked.replace(/\s+/g, " ").slice(0, 80), messages: [] });
    last = a.ts;
    out.at(-1)!.messages.push({ id: `${id}:me`, speaker: "me", ts: a.ts, text: a.asked }, ...(a.answer ? [{ id: `${id}:ai`, speaker: "ai" as const, ts: a.ts + 1, text: a.answer }] : []));
  }
  return out;
}
