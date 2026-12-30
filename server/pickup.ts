import { inSource } from "../shared/types.ts";
import type { Entry } from "../shared/types.ts";
import { firstSentence } from "./actions.ts";
import { scrub } from "./scrub.ts";
import type { Store } from "./store.ts";
import { place, tr } from "../shared/lang.ts";

/** One thing you said, and the entry or note it stands in. */
export interface Said { id?: number; note?: number; ts: number; text: string; folderId: number | null }
export interface Pickup {
  name: string; folderId: number | null;
  /** `short` is where the words are cut at first when they are long. */
  last: { id: number; ts: number; source: string; text: string; short?: string } | null;
  answer: { id: number; ts: number; text: string } | null;
  settled: Said[]; open: Said[];
  notes: { id: number; title: string }[];
  back: { in: "Claude" | "ChatGPT"; url: string } | { run: string } | null;
  file: { id: number; title: string } | null;
  /** The words for a new chat, with nothing private in them. */
  text: string;
}

const READS = 400, DAY = 86_400_000;
const date = (t: number) => new Date(t).toLocaleDateString(place("en-GB"), { day: "numeric", month: "long", year: "numeric" });
const words = (t: string) => t.match(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu) ?? [];
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

/** Cut where a sentence ends, or a word if there is no such place. */
export function cutAt(t: string, max: number): string {
  if (t.length <= max) return t;
  const part = t.slice(0, max + 1), end = [...part.matchAll(/[.!?](?=\s)|\n/g)].filter((m) => m.index < max).at(-1);
  return end && end.index > max * 0.4 ? part.slice(0, end.index + 1).trim() : `${part.slice(0, max - 1).replace(/\s\S*$/, "")}…`;
}

/** What stands in a message as its writer's own: no code, no quotes, no file that was put with it. */
export const own = (t: string) => t.replace(/^[ \t]*(```|~~~)[\s\S]*?(?:^[ \t]*\1|$(?![\s\S]))/gm, "").replace(/\n\n\[[^\]\n]+\.\w{1,8}\]\n[\s\S]*$/, "").replace(/^[ \t]*>.*$/gm, "");
// Pasted logs come through here, so nothing may look at the same run of signs twice.
export const sentences = (t: string) => own(t).split("\n").flatMap((l) => flat(l.replace(/^\s*(?:[-*•]|\d{1,3}[.)]|#{1,6})\s+/, "")).split(/(?<=[.!?]["”’)]*) /)).filter(Boolean);
const asks = (s: string) => /\?["”’)*]*$/.test(s);

const DECIDED = /\bI(?:['’]ve| have)? decided\b|\bdecided:|\bwe(?:['’]ll| will)? go with\b|\bI(?:['’]ll| will) go with\b|\bgoing with\b|\bsettled on\b|\bfrom now on\b/i;
/** Anything before it that makes it a doubt, a plan or a story. */
const DOUBT = /\b(?:not|never|\w+n['’]t|cannot|if|should|could|would|might|maybe|perhaps|whether|unless|until|before|when|once|how|where|why|suppose|imagine|thought|almost|nearly|wish|was|were)\b/i;
const OTHERS = /\b(?:he|she|they|you|it|who|what)(?:['’](?:s|re|d)| is| are| has| have)?\s*$/i;
/** Whether this one sentence settles something. In doubt it doesn't. */
export function settles(said: string): boolean {
  const s = said.replace(/[*_`]+/g, "");
  const m = s.match(DECIDED);
  if (!m || asks(s)) return false;
  // What stands before a "but" or a "so" was another thought: "I was unsure, but I decided on oak."
  const before = s.slice(0, m.index).split(/[,;] (?:and )?so |\bbut /i).at(-1)!, after = s.slice(m.index! + m[0].length);
  if (DOUBT.test(before) || /\b(?:do|does|did|shall|can)\s*$/i.test(before) || OTHERS.test(before) || /^\s*(?:nothing|yet|if|whether)\b/i.test(after)) return false;
  // Somebody else's name in front of it, or words that are only repeated here.
  if (/^(?:decided:|settled on|going with)/i.test(m[0]) && before.trim() && !/\b(?:I|we|I['’]m|we['’]re|(?:I|we) (?:am|are|have)|I['’]ve|we['’]ve)\s*$|[,;:–-]\s*$|\b(?:and|so|then)\s*$/i.test(before)) return false;
  if (/going with$/i.test(m[0]) && /^\s+(?:him|her|them|you|me|my (?:wife|husband|partner|sister|brother|mother|father|mum|mom|dad|friends?|family|kids|son|daughter))\b/i.test(after)) return false;
  return (before.match(/["“”]/g) ?? []).length % 2 === 0;
}

const NODS = /^(ok(ay)?|thanks?|thank you|yes|no|great|perfect|nice|that worked|go on|continue)\b[^.?!]*[.!]?$/i;
const like = (t: string) => words(t.slice(0, 2000).toLowerCase()).join(" ").slice(0, 200);
/** The newest of your entries that says something. They come newest first. */
export function lastReal<E extends { text: string }>(entries: E[]): E | undefined {
  const same = new Map<string, number>();
  for (const e of entries) { const k = like(e.text); same.set(k, (same.get(k) ?? 0) + 1); }
  return entries.find((e) => {
    const n = words(e.text).length;
    if (sentences(e.text).some(settles)) return true;
    // A long “yes, and …” says something. A short one only nods.
    return n >= 4 && !(n <= 10 && NODS.test(e.text.trim())) && same.get(like(e.text))! < 3;
  }) ?? entries[0];
}

type Mine = Pick<Entry, "id" | "threadId" | "ts" | "text" | "folderId">;
/** What you decided in the last 90 days, newest first and once for each conversation. */
export function settled(entries: Mine[], now = Date.now(), each = true): Said[] {
  const talks = new Set<number>(), out: Said[] = [];
  for (const e of entries) {
    if (e.ts < now - 90 * DAY || (each && e.threadId && talks.has(e.threadId))) continue;
    const s = sentences(e.text).filter(settles).at(-1);
    if (!s) continue;
    if (e.threadId) talks.add(e.threadId);
    out.push({ id: e.id, ts: e.ts, folderId: e.folderId, text: firstSentence(s, 240) });
  }
  return out;
}
/** The question an entry ends with, if it ends with one. */
export function asked(t: string): string | null {
  const s = sentences(t).filter((x) => !/^(?:thanks?|thank you|please|cheers)\b/i.test(x)).at(-1);
  return s && asks(s) && words(s).length > 2 ? firstSentence(s, 240) : null;
}
/** What is still to be ticked off. */
export const boxes = (t: string) => own(t).split("\n").flatMap((l) => { const m = l.match(/^\s*(?:[-*•]|\d{1,3}[.)])\s+\[ \]\s+(\S.*)$/); return m ? [firstSentence(m[1], 240)] : []; });

const ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
/** The way back into the conversation, where its number is one that leads there. */
export function wayBack(source: string, id: unknown): Pickup["back"] {
  if (typeof id !== "string" || !ID.test(id)) return null;
  return source === "claude" ? { in: "Claude", url: `https://claude.ai/chat/${id}` } : source === "chatgpt" ? { in: "ChatGPT", url: `https://chatgpt.com/c/${id}` } : source === "claude-code" ? { run: `claude --resume ${id}` } : null;
}

// Only what the person wrote: not a file, not what an assistant kept in their name, and not what one reworded.
export const MINE = `e.speaker = 'me' AND e.author NOT LIKE 'You, through%' AND (e.version = 1 OR lower((SELECT editor FROM versions v WHERE v.entry_id = e.id ORDER BY v.n DESC LIMIT 1)) IN ('you', 'undo'))`;
const OPEN = `e.private = 0 AND e.text <> '' AND (e.thread_id IS NULL OR t.mine = 1)`;
export const ids = (store: Store, where: string, n: number, ...args: (number | string)[]) => store.all(`SELECT e.id FROM entries e LEFT JOIN threads t ON t.id = e.thread_id WHERE ${OPEN} AND ${where} ORDER BY e.ts DESC, e.id DESC LIMIT ${n}`, ...args).map((r) => r.id as number);

/** The project you wrote in last. */
export function lately(store: Store): number | null {
  const [id] = ids(store, `${MINE} AND e.kind <> 'file' AND e.folder_id IS NOT NULL`, 1);
  return id ? store.entry(id)?.folderId ?? null : null;
}

export function pickup(store: Store, at: { folder?: number; thread?: number }, now = Date.now()): Pickup {
  const talk = at.thread ? store.threadRow(at.thread) : null, folder = talk ? talk.folder_id as number | null : at.folder ?? null, project = store.folders().find((f) => f.id === folder);
  if (talk ? !talk.mine : !project) throw new Error(tr("That project is gone."));
  const here = talk ? "e.thread_id = ?" : "e.folder_id = ?", key = talk ? at.thread! : folder!;
  const mine = store.entries(ids(store, `${here} AND ${MINE} AND e.kind <> 'file'`, READS, key)), last = lastReal(mine);
  // What stands next in the conversation, also when it is hidden. Something hidden in between means nobody can say what was answered.
  const next = (e: { threadId: number | null; ts: number; id: number }) => (e.threadId ? store.get("SELECT id, speaker FROM entries WHERE thread_id = ? AND (ts > ? OR (ts = ? AND id > ?)) ORDER BY ts, id LIMIT 1", e.threadId, e.ts, e.ts, e.id) : undefined);
  const after = last && next(last), answer = after?.speaker === "ai" ? store.entry(after.id) : null;
  const name = scrub(talk ? flat(talk.title ?? "") || tr("this conversation") : project!.name).text;

  // The same words are said once, and not again when they already stand on top.
  const news = (list: Said[]) => { const once = new Set(last && last.text.length <= 400 ? [like(last.text)] : []); return list.filter((l) => (l.id !== last?.id || last!.text.length > 400) && !once.has(like(l.text)) && once.add(like(l.text))).slice(0, 3); };
  const done = news(settled(mine, now, !talk));
  const notes = talk ? [] : store.notes().filter((n) => n.folderId === folder).sort((a, b) => b.updated - a.updated).slice(0, 4);
  const open: Said[] = [];
  for (const e of mine) {
    for (const text of boxes(e.text)) open.push({ id: e.id, ts: e.ts, folderId: e.folderId, text });
    const q = e.threadId && !next(e) ? asked(e.text) : null;
    if (q) open.push({ id: e.id, ts: e.ts, folderId: e.folderId, text: q });
  }
  if (!talk) {
    for (const e of store.entries(ids(store, `${here} AND ${MINE} AND e.source = 'folder' AND e.kind = 'file' AND e.text LIKE '%[ ]%'`, 40, key))) for (const text of boxes(e.text)) open.push({ id: e.id, ts: e.ts, folderId: e.folderId, text });
    for (const n of notes) for (const l of store.open(store.note(n.id)!.lines)) if (l.by === "You") for (const text of boxes(l.text)) open.push({ note: n.id, ts: n.updated, folderId: folder, text });
  }
  const still = news(open.sort((a, b) => b.ts - a.ts));

  const thread = last?.threadId ? store.threadRow(last.threadId) : null;
  const [paper] = mine.length || talk ? [] : store.entries(ids(store, `${here} AND e.kind = 'file'`, 1, key));
  const first = answer && answer.text.trim().split(/\n\s*\n/).find((p) => !/^\s*(?:```|~~~|#{1,6}\s[^\n]*$|(?:-\s*){3,}$|\|)/.test(p));
  return {
    name, folderId: folder,
    last: last ? { id: last.id, ts: last.ts, source: last.source, text: last.text, ...(last.text.length > 400 && { short: cutAt(last.text, 400) }) } : null,
    answer: answer && first ? { id: answer.id, ts: answer.ts, text: cutAt(first.trim(), 300) } : null,
    settled: done, open: still,
    notes: notes.map((n) => ({ id: n.id, title: n.title })),
    back: thread ? wayBack(thread.source, thread.source_id) : null,
    file: paper ? { id: paper.id, title: firstSentence(paper.text.trim().split("\n")[0].replace(/^#+\s+/, ""), 80) } : null,
    text: forChat(),
  };

  function forChat(): string {
    // A key is taken out of the whole words, before a cut could leave half of it.
    const clean = (t: string, max: number) => { const s = scrub(t.trim()).text; return s.length > max ? `${cutAt(s, max - 2).replace(/…$/, "").trimEnd()} …` : s; };
    let out = tr("Here is where I was with {0}.", name);
    const add = (t: string) => { if (out.length + t.length > 3900) return false; out += t; return true; };
    if (last) add(`\n\n${tr("I last wrote, on {0}{1}:", date(last.ts), inSource(last.source))}\n${clean(last.text, 1900)}`);
    if (answer) add(`\n\n${tr("The answer, on {0}:", date(answer.ts))}\n${clean(answer.text, 1200)}`);
    const list = (head: string, some: string[]) => { let begun = false; for (const s of some) if (add(`${begun ? "" : `\n\n${head}`}\n${s}`)) begun = true; else break; };
    list(tr("Settled:"), done.map((l) => `- ${clean(l.text, 240)} (${date(l.ts)})`));
    list(tr("Still open:"), still.map((l) => `- ${clean(l.text, 240)} (${date(l.ts)})`));
    const [n] = notes, some = n ? store.open(store.note(n.id)!.lines).filter((l) => l.text.trim() && !/^#\s/.test(l.text)).slice(0, 8) : [];
    if (some.length) list(tr("From the note “{0}”:", clean(n.title, 160)), some.map((l) => clean(l.text, 400)));
    return scrub(out).text.slice(0, 4000);
  }
}
