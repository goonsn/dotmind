/** What the search window and the pages around it ask: which entries and notes hold some words, and the piece of text around them. */
import type { Entry, NoteLine } from "../shared/types.ts";
import type { Store, Term } from "./store.ts";
import { says } from "./next.ts";
import { WORD, bare, stem } from "./words.ts";

/** A piece of text, and where in it the found words stand. */
export interface Piece { part: string; hits: [number, number][] }
const ON = "\x02", OFF = "\x03";

/** At most `n` letters around the place where most of the found words are together. The words stand between two marks. `more` says whether the text goes on before and after. */
export function piece(marked: string, n = 130, more = [false, false]): Piece {
  let text = "", from = 0;
  const at: [number, number][] = [];
  for (const bit of marked.replace(/\s+/g, " ").trim().split(/([\x02\x03])/)) { if (bit === ON) from = text.length; else if (bit === OFF) at.push([from, text.length]); else text += bit; }
  let start = 0, most = 0;
  for (const [a] of at.slice(0, 400)) {
    const near = new Set(at.filter(([b, c]) => b >= a && c <= a + n * 0.65).map(([b, c]) => stem(text.slice(b, c).toLowerCase()))).size;
    if (near > most) { most = near; start = a; }
  }
  // The word itself has to be in sight on a single line, so a short text may lose its first words too.
  if (start < 46 && !(more[0] && start)) start = 0; else { const gap = text.indexOf(" ", Math.min(start - 32, Math.max(0, text.length - 60))); start = gap >= 0 && gap < start ? gap + 1 : start; }
  let end = Math.min(text.length, start + n - 2);
  if (end < text.length) { const gap = text.lastIndexOf(" ", end); if (gap > start + n / 2) end = gap; }
  const lead = start || more[0] ? "…" : "", part = `${lead}${text.slice(start, end).replace(/[\s,;:]+$/, "").replace(/[\ud800-\udbff]$/, "")}${end < text.length || more[1] ? "…" : ""}`;
  return { part, hits: at.filter(([a, b]) => a >= start && b <= end).map(([a, b]) => [a - start + lead.length, b - start + lead.length]) };
}

const forms = new WeakMap<Term, { want: string; stem: string }>();
const form = (t: Term) => { let f = forms.get(t); if (!f) { const want = bare(t.text); forms.set(t, f = { want, stem: stem(want) }); } return f; };
const fits = (word: string, t: Term) => { const w = bare(word), f = form(t); return w.startsWith(f.stem) && (stem(w) === f.stem || ((t.kind === "start" || !!t.begun) && w.startsWith(f.want))); };
const mark = (text: string, terms: Term[]) => {
  const plain = text.replace(/[\x02\x03]/g, "");
  return terms.filter((t) => t.kind === "phrase").reduce((s, t) => s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${t.text.split(" ").join("[^\\p{L}\\p{N}\x02\x03]+")}(?![\\p{L}\\p{N}])`, "giu"), `${ON}$&${OFF}`),
    plain.replace(WORD, (w) => (terms.some((t) => t.kind !== "phrase" && fits(w, t)) ? `${ON}${w}${OFF}` : w)));
};
const LONG = 6000;
/** Where most of the words are together in a long text, or null when none is written there the way it is asked for. */
function spot(text: string, terms: Term[]): number | null {
  const low = text.toLowerCase().replace(/[\u00c0-\u024f]/g, (c) => { const b = bare(c); return b.length === 1 ? b : c; }), at: [number, number][] = [];
  terms.forEach((t, k) => {
    const word = form(t).stem.split(" ")[0];
    for (let i = low.indexOf(word), n = 0; word && i >= 0 && n < 400; i = low.indexOf(word, i + 1)) {
      if (/[\p{L}\p{N}]/u.test(low[i - 1] ?? "")) continue;
      if (mark(text.slice(i, i + t.text.length + 40), [t]).startsWith(ON)) { at.push([i, k]); n++; }
    }
  });
  at.sort((a, b) => a[0] - b[0]);
  let best: number | null = null, most = 0;
  for (let i = 0; i < at.length && most < terms.length; i++) {
    const near = new Set<number>(); for (let j = i; j < at.length && at[j][0] < at[i][0] + 85; j++) near.add(at[j][1]);
    if (near.size > most) { most = near.size; best = at[i][0]; }
  }
  return best;
}
/** The piece of an entry that says why it was found. Marked here, since the index reads through all of a common word for each entry. It is only asked about words it knows by another form. */
function shown(store: Store, e: Entry, terms: Term[], n?: number): Piece {
  const at = e.text.length > LONG ? spot(e.text, terms) : null;
  if (at !== null) {
    // From the start of a word, and only as much as the piece can come from.
    const gap = e.text.lastIndexOf(" ", at - 60) + 1, a = at < 200 ? 0 : at - gap > 200 ? at : gap, b = a + 1200;
    return piece(mark(e.text.slice(a, b), terms), n, [a > 0, b < e.text.length]);
  }
  const m = mark(e.text, terms);
  return piece(m.includes(ON) ? m : store.marked(e.id, terms) || e.text, n);
}
/** A line of a note without its signs. */
const bared = (s: string) => s.replace(/^\s*(?:#+|[-*])\s+/, "").replace(/\[\[|\]\]|\*\*/g, "");

interface Sheet { id: number; title: string; folderId: number | null; lines: string[]; low: string }
const sheets = new WeakMap<Store, { rev: number; list: Sheet[] }>();
function read(store: Store): Sheet[] {
  const had = sheets.get(store);
  if (had?.rev === store.rev) return had.list;
  const list = store.all("SELECT id, title, folder_id, lines FROM notes WHERE gone = 0 ORDER BY updated DESC").map((r) => {
    const lines = (JSON.parse(r.lines) as NoteLine[]).map((l) => bared(l.text)).filter((l) => l.trim());
    return { id: r.id, title: r.title, folderId: r.folder_id, lines, low: bare([r.title, ...lines].join("\n")) };
  });
  sheets.set(store, { rev: store.rev, list });
  return list;
}

export interface FoundNote extends Partial<Piece> { id: number; title: string; folderId: number | null; line: string; exact: boolean }
/** Notes that hold every word, by their title first and then by their lines. */
function notes(store: Store, terms: Term[], n = 4): FoundNote[] {
  if (!terms.length) return [];
  const has = (text: string, t: Term) => mark(text, [t]).includes(ON), out: (FoundNote & { rank: number })[] = [];
  const quick = terms.map((t) => stem(bare(t.text).split(" ")[0]));
  for (const r of read(store)) {
    if (!quick.every((q) => r.low.includes(q))) continue;
    const { lines } = r, named = terms.filter((t) => has(r.title, t)), rest = terms.filter((t) => !named.includes(t));
    if (rest.length && !rest.every((t) => lines.some((l) => has(l, t)))) continue;
    // The line that says most of it. A note whose title says it all needs none.
    const best = rest.length ? lines.map((l) => ({ l, n: terms.filter((t) => has(l, t)).length })).reduce((a, b) => (b.n > a.n ? b : a)).l : "", p = best ? piece(mark(best, terms)) : undefined;
    out.push({ id: r.id, title: r.title, folderId: r.folderId, line: p?.part ?? "", ...(p && { hits: p.hits }), exact: terms.every((t) => t.kind !== "start"), rank: rest.length ? 1 : 0 });
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, n).map(({ rank, ...o }) => o);
}

/** The newest conversations with all the words in their title. */
function called(store: Store, terms: Term[]): number[] {
  if (!terms.length) return [];
  return store.all("SELECT id, title FROM threads WHERE mine = 1 AND instr(lower(title), ?) ORDER BY id DESC LIMIT 400", stem(terms[0].text.split(" ")[0])).filter((r) => terms.every((t) => mark(r.title, [t]).includes(ON))).slice(0, 3).map((r) => r.id);
}

export interface Row extends Entry, Piece { inThread: number }
/** Everything the search window shows for a few words. `commanded` says whether the words are an order, which is never taken for a word to look for. `rested` is false while somebody is still typing. */
export function finding(store: Store, query: string, light: boolean, commanded: () => boolean, rested = true) {
  const got = store.seek(query, {}, Infinity, true, rested), by = new Map<number, number>(), all = [...got.rows, ...got.more];
  for (const h of all) if (h.thread) by.set(h.thread, (by.get(h.thread) ?? 0) + 1);
  const talks = new Set<number>(), texts = new Set<string>(), rows: Row[] = [];
  const add = (e: Entry, p: Piece, inThread: number) => { if (texts.has(e.text)) return; texts.add(e.text); rows.push({ ...e, ...p, text: e.text.length > 600 ? `${e.text.slice(0, 600)}…` : e.text, inThread }); };
  // A conversation that is called this, though nobody in it says all of the words.
  if (!got.every) for (const id of called(store, got.terms)) { const e = store.threadEntries(id)[0]; if (e) { talks.add(id); add(e, piece(e.text.slice(0, 400), undefined, [false, e.text.length > 400]), 1); } }
  const named = rows.length;
  for (const h of all) {
    if (rows.length === 12) break;
    // The best of a conversation stands for the rest of it.
    if (h.thread) { if (talks.has(h.thread)) continue; talks.add(h.thread); }
    const e = store.entry(h.id);
    if (e) add(e, shown(store, e, got.terms), h.thread ? by.get(h.thread)! : 1);
  }
  const said = got.every && got.terms.length < 3, own = got.whole && !commanded(), held = notes(store, got.terms), names = (name: string) => got.terms.every((t) => mark(name, [t]).includes(ON));
  // A slip that is put right has to lead somewhere, even if it is only to a project.
  const fixed = got.fixed && (got.every || held.length || store.all("SELECT name FROM folders WHERE merged_into IS NULL").some((f) => names(f.name))) ? got.fixed : undefined;
  return {
    entries: rows, notes: held.map((n) => ({ ...n, exact: n.exact && !got.fixed && !(got.terms.length && commanded()) })), exact: own, named, total: got.every ? all.length : 0,
    count: said ? got.rows.length : 0, first: said ? got.rows.reduce((a, h) => Math.min(a, h.ts), Infinity) : 0,
    words: got.terms.map((t) => (t.kind === "start" ? `${t.said}…` : t.said)), ...(fixed && { fixed }), ...(got.unsure && { unsure: true }), ...(light && { ids: all.map((h) => h.id) }),
  };
}

/** Other notes and entries that hold the title of a note word for word and don't link to it. */
export function mentions(store: Store, note: { id: number; title: string; lines: NoteLine[] }) {
  const parts = note.title.match(WORD) ?? [];
  if (!says(note.title) || !parts.length) return { notes: [], entries: [] };
  const link = `[[${note.title.toLowerCase()}]]`, is = new RegExp(`(?<![\\p{L}\\p{N}])${parts.join("[^\\p{L}\\p{N}\\n]+")}(?![\\p{L}\\p{N}])`, "iu"), holds = (text: string) => is.test(text) && !text.toLowerCase().includes(link);
  const cited = new Set(note.lines.flatMap((l) => l.cites));
  const others = store.all("SELECT id, title, lines FROM notes WHERE gone = 0 AND id <> ? ORDER BY updated DESC", note.id).filter((r) => holds((JSON.parse(r.lines) as NoteLine[]).map((l) => l.text).join("\n")));
  const seek = store.seek(`"${parts.join(" ")}"`, {}, 60), entries = seek.ids.flatMap((id) => (cited.has(id) ? [] : store.entry(id) ?? [])).filter((e) => holds(e.text)).slice(0, 3);
  return { notes: others.slice(0, 5).map((r) => ({ id: r.id as number, title: r.title as string })), entries: entries.map((e) => ({ ...e, text: shown(store, e, seek.terms, 230).part })) };
}
