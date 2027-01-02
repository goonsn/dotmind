import { randomUUID } from "node:crypto";
import { BODIES, type BodyName, type Look, PLAIN, THEMES, colour } from "../shared/look.ts";
import { PALETTES } from "../shared/palette.ts";
import { KINDS, type KindName, type Sight } from "../shared/sight.ts";
import type { Check, Dim, Entry, Filter, Form, NoteLine, Period, Screen, View } from "../shared/types.ts";
import { SOURCE_NAMES } from "../shared/types.ts";
import { buildTable, passes } from "../shared/table.ts";
import { fileLoose, fileNew, loose, proposeFolders } from "./organise.ts";
import { type EndState, looseEnds, setEnd } from "./ends.ts";
import { lately, pickup } from "./pickup.ts";
import { count, findPeriod } from "./say.ts";
import { type Store, UNSPACED, clean, fitting } from "./store.ts";
import { markFor, marksOf, swings } from "./swings.ts";
import { TAGS } from "./words.ts";
import { key, lang, place, tr } from "../shared/lang.ts";

export interface Ctx {
  store: Store;
  /** Who is asking, as shown in the window: "Claude Code", "You". */
  actor: string;
  /** What the window shows right now. */
  view: View;
  /** The entry open in the window, for "this one". */
  selected?: number;
  /** How large the dots are now. */
  dots?: number;
  /** The person asked for it in the chat, so it may reach their own changes too. */
  asked?: boolean;
}

export interface Result {
  /** For the assistant to read. */
  text: string;
  /** One short line for the person: "Showing Synth build, spring 2026". */
  chip: string;
  view?: Partial<View>;
  /** A stretch of time to play as a short film. */
  year?: Period;
  /** Settings of the window to change. */
  look?: Partial<Look>;
  sight?: Partial<Sight>;
  /** Entries that were read, so the brain can light them. */
  read?: number[];
  changeId?: number;
  undone?: boolean;
  /** The entry a quick thought became, and the folder it went to. */
  id?: number;
  folder?: number | null;
  /** It was saved in the person's own record, while the window shows the sample. */
  own?: boolean;
  /** What the person reads instead, where the text is written for an assistant. */
  told?: string;
  /** How many entries it came to, and whether they only have some of the words. */
  count?: number;
  some?: boolean;
  /** The closest words in the record, when nothing was found. */
  near?: string[];
  /** What a view was opened on. */
  on?: string;
}

type Schema = Record<string, { type: string; description?: string; enum?: readonly string[]; items?: unknown }>;

export interface Action {
  name: string;
  kind: "read" | "window" | "write";
  about: string;
  props: Schema;
  required?: string[];
  run: (c: Ctx, a: any) => Result;
}

const DIMS = ["folder", "month", "week", "weekday", "hour", "source", "speaker", "tag"] as const;
const FORMS = ["dots", "heat", "bars", "numbers"] as const;
const SCREENS = ["brain", "table", "waves", "timeline", "notes", "write", "review", "bring-in", "connections", "next"] as const;
const DIM_WORDS: Record<Dim, string> = {
  folder: key("projects"), year: key("year"), month: key("month"), day: key("day"), week: key("week"), weekday: key("day of the week"), hour: key("hour"), source: key("source"), speaker: key("speaker"), tag: key("tag"),
};

/** What the window calls its views, in the middle of a sentence. */
const VIEWS: Record<string, string> = { brain: key("brain"), table: key("table"), timeline: key("timeline"), notes: key("notes"), write: key("write"), review: key("review"), connections: key("connections"), next: key("What's next"), "bring-in": key("Add") };
/** A name inside a sentence. In German it keeps its capital. */
export const low = (s: string) => (lang === "de" ? s : s.toLocaleLowerCase(place("en")));
const day = (t: number) => new Date(t).toLocaleDateString(place("en-GB"), { day: "numeric", month: "short", year: "numeric" });
const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
export const entries = (n: number) => count(n, key("{0} entry"), key("{0} entries"));
const notes = (n: number) => count(n, key("{0} note"), key("{0} notes")), ends = (n: number) => count(n, key("{0} loose end"), key("{0} loose ends")), newer = (n: number) => count(n, key("{0} newer entry"), key("{0} newer entries"));
const ONOFF = ["on", "off"] as const;
const S = (description: string, en?: readonly string[]) => ({ type: "string", description, ...(en ? { enum: en } : {}) });
const IDS = { type: "array", items: { type: "string" }, description: 'Entry ids, such as ["e12", "e40"].' };
const FOLDER = S("Folder name. A former or partial name works too."), INTO = S("The folder's full name. A former name works too.");
/** What has no project is called that, so no project can be. */
const nowhere = (name: unknown) => ["unsorted", tr("Unsorted").toLowerCase()].includes(String(name).trim().toLowerCase());
const notThat = (name: unknown) => { if (nowhere(name)) throw new Error(tr("There is already a project called {0}.", tr("Unsorted"))); };
const PERIOD = S('A stretch of time in plain words or dates: "last spring", "March to May 2026", "yesterday", "2026-04-01 to 2026-04-15".');
const SPEAKER = S("Whose words: me (the person), ai, or other people.", ["me", "ai", "other"]);

const toId = (v: unknown) => {
  const n = Number(String(v).replace(/^[[\s]*e?/i, "").replace(/\]$/, ""));
  if (!Number.isInteger(n) || n < 1) throw new Error(`"${v}" is not an entry id. Ids look like e12.`);
  return n;
};
/** Nobody is given another word than they asked for. They are only told what the record does have. */
const nothing = (store: Store, says: string, query: string) => { const n = store.nearest(String(query)); return { near: n, text: `${says}${n.length ? ` The closest ${n.length > 1 ? "words" : "word"} in the record: ${n.map((w) => `"${w}"`).join(", ")}.` : ""}` }; };
const toIds = (v: unknown) => (Array.isArray(v) ? v : String(v).split(/[\s,]+/).filter(Boolean)).map(toId);
/** The ones this caller can see. Only the person reaches what is private. */
function seenIds({ store, actor }: Ctx, v: unknown): number[] {
  const all = toIds(v), ids = all.filter((id) => store.entry(id, actor === "You"));
  if (all.length && !ids.length) throw new Error(all.length === 1 ? tr("There is no entry e{0}.", all[0]) : tr("None of those entries are there."));
  return ids;
}

function folderNamed(store: Store, name: string, whole = false) {
  const f = store.findFolder(String(name), whole);
  // An assistant is told every name there is. `act` in intent.ts tells a person which one they may have meant.
  if (!f) throw Object.assign(new Error(`There is no project called "${name}". Projects: ${store.folders().map((x) => x.name).join(", ") || "none yet"}.`), { noProject: name });
  return f;
}
function periodOf(text: string): Period {
  const p = findPeriod(text);
  if (!p) throw new Error(tr("\"{0}\" is not a stretch of time I can read. Try \"last spring\", \"March 2026\" or \"2026-03-01 to 2026-03-31\".", text));
  return p.period;
}
const several = (store: Store, said: string) => {
  const parts = said.split(/\s*(?:,|&|\band\b)\s*/i).filter(Boolean), names = new Set(store.folders().flatMap((f) => [f.name, ...f.aliases]).map((n) => n.toLowerCase()));
  return parts.length > 1 && !names.has(said.trim().toLowerCase()) && parts.every((p) => store.findFolder(p)) ? parts : [said];
};
function filterOf(store: Store, a: any): Filter {
  const f: Filter = {};
  // "Chess and Greenhouse" are two, unless one folder is called that.
  if (a.folder) f.folders = several(store, String(a.folder)).map((n) => (/^unsorted$/i.test(n) ? 0 : folderNamed(store, n).id));
  if (a.period) f.period = periodOf(a.period);
  if (a.speaker) f.speaker = a.speaker;
  return f;
}
/** What a table of these entries shows best, when nobody said. */
function suits(store: Store, f: Filter): { rows: Dim; cols: Dim } {
  const d = store.brain(), ids = f.ids ? new Set(f.ids) : null, folders = new Set<number>(), sources = new Set<number>(), speakers = new Set<number>();
  let from = Infinity, to = 0;
  for (let i = 0; i < d.ids.length; i++) if (passes(d, i, f, ids)) { folders.add(d.folder[i]); sources.add(d.source[i]); speakers.add(d.speaker[i]); from = Math.min(from, d.ts[i]); to = Math.max(to, d.ts[i]); }
  const days = (to - from) / 86400000;
  return { rows: folders.size > 1 ? "folder" : sources.size > 1 ? "source" : speakers.size > 1 ? "speaker" : "weekday", cols: days > 75 ? "month" : days > 10 ? "week" : folders.size > 1 || sources.size > 1 || speakers.size > 1 ? "weekday" : "hour" };
}
export function describe(store: Store, f: Filter): string {
  const names = f.folders?.map((id) => store.folders().find((x) => x.id === id)?.name ?? tr("Unsorted"));
  const who = f.speaker === "me" ? tr("your words") : f.speaker === "ai" ? tr("AI words") : f.speaker === "other" ? tr("other people's words") : "";
  return [f.label, names?.join(` ${tr("and")} `), who, f.period?.label].filter(Boolean).join(", ") || tr("everything");
}

const line = (store: Store, e: Entry, max = 420) => {
  const folder = e.folderId ? store.folders().find((f) => f.id === e.folderId)?.name : "Unsorted";
  const body = e.text.length > max ? `${e.text.slice(0, max)}… (${e.text.length} characters)` : e.text;
  return `[e${e.id}] ${day(e.ts)} · ${e.speaker === "me" ? "the person" : e.author} · ${folder} · ${SOURCE_NAMES[e.source] ?? e.source}${e.threadTitle ? ` · "${e.threadTitle}"` : ""}\n  ${body.replaceAll("\n", "\n  ")}${markFor(store, e.id, day)}`;
};
/** What an AI has to know about entries whose words it got without their numbers. */
const replaced = (store: Store, ids: (number | undefined)[]) => { const l = [...new Set(ids)].flatMap((id) => { const m = id ? markFor(store, id, day) : ""; return m ? `\n[e${id}]${m}` : []; }); return l.length ? `\n\nSome of this no longer counts:${l.join("")}` : ""; };
const lines = (store: Store, list: Entry[], max?: number) => list.map((e) => line(store, e, max)).join("\n\n");

const NOTE_LINES = {
  type: "array",
  description: "The note, line by line. Each line names the entries it came from.",
  items: {
    type: "object",
    properties: {
      text: { type: "string", description: "One line: a sentence, a '# heading' or a '- point'. [[Other note]] links to a note." },
      cites: { type: "array", items: { type: "string" }, description: 'Entry ids that back the line, such as ["e12"].' },
    },
    required: ["text"],
  },
};
const toLines = (store: Store, raw: unknown, by: string): NoteLine[] => (Array.isArray(raw) ? raw : [raw]).flatMap((l) => (typeof l === "string" ? l.split(/\r?\n/).map((text) => ({ text })) : [l])).map((l: any) => {
  if (typeof l?.text !== "string") throw new Error("Each line needs its text.");
  const cites = (l.cites ?? []).map(toId);
  for (const id of cites) if (!store.entry(id)) throw new Error(`Line "${l.text}" names e${id}, and there is no such entry.`);
  return { text: l.text, cites, by };
});

/** A whole note written anew. Whoever wrote it was not shown the lines that stand on hidden entries, so those stay at its end. */
const whole = (store: Store, was: NoteLine[], raw: any[], by: string): NoteLine[] => { const seen = new Set(store.open(was)); return [...toLines(store, raw, by), ...was.filter((l) => !seen.has(l))]; };

/** How a note reads once some of its lines are changed, taken out or added. `lines` stands in for the note as it is, when a check already changed it. */
function edited(store: Store, a: any, actor: string, lines?: NoteLine[]) {
  const id = store.findNote(a.title), n = id && store.note(id);
  if (!n) throw new Error(`There is no note called "${a.title}". Notes: ${store.notes().map((x) => x.title).join(", ") || "none yet"}.`);
  const bare = (s: unknown) => String(s).replace(/^\s*(?:#+|[-*])\s+/, "").replace(/\s+/g, " ").trim().toLowerCase();
  const find = (list: NoteLine[], s: unknown) => {
    let at = list.findIndex((l) => bare(l.text) === bare(s));
    if (at < 0 && bare(s)) { const some = list.flatMap((l, i) => (bare(l.text).includes(bare(s)) ? [i] : [])); if (some.length === 1) at = some[0]; }
    if (at < 0) throw new Error(`"${n.title}" has no single line that says "${s}". It reads:\n${store.open(list).map((l) => l.text).join("\n")}`);
    return at;
  };
  let next = [...(lines ?? n.lines)];
  for (const c of a.change ?? []) {
    const at = find(next, c.line), text = String(c.text ?? "").trim();
    if (!text) { next.splice(at, 1); continue; }
    // A point stays a point and a heading stays a heading, unless the new wording says otherwise.
    const mark = /^\s*(?:#+|[-*])\s+/.exec(next[at].text)?.[0] ?? "";
    const [line] = toLines(store, [{ text: /^(?:#+|[-*])\s/.test(text) ? text : mark + text, cites: c.cites }], actor);
    next[at] = c.cites ? line : { ...line, cites: next[at].cites };
  }
  if (a.add?.length) {
    let at = next.length;
    if (a.under) {
      at = find(next, a.under) + 1;
      if (/^#+\s/.test(next[at - 1].text)) { while (at < next.length && !/^#+\s/.test(next[at].text)) at++; while (at > 1 && !next[at - 1].text.trim()) at--; }
    }
    next = [...next.slice(0, at), ...toLines(store, a.add, actor), ...next.slice(at)];
  }
  return { n, next };
}
/** A note with the person's newest words on its subject under it. */
function freshened(store: Store, id: number, actor: string): NoteLine[] {
  const n = store.note(id)!;
  return [...n.lines, ...n.newer.slice(0, 3).reverse().map((e) => ({ text: `- ${day(e.ts)}: “${firstSentence(e.text)}”`, cites: [e.id], by: actor }))];
}
/** What bringing notes up to date would do, without doing it yet. Null when the call is about something else. */
export function draft(store: Store, name: string, a: any, actor: string, held: Check[]): Check[] | null {
  const check = (id: number, after: NoteLine[] | null): Check => { const n = store.note(id)!; return { id, title: n.title, folderId: n.folderId, holds: !after, before: n.lines, after: after ?? n.lines, by: actor, updated: n.updated }; };
  if (name === "freshen_notes") return store.notes().filter((n) => n.stale).map((n) => check(n.id, freshened(store, n.id, actor)));
  if (name === "edit_note") {
    if (a.rename || a.folder) return null;
    const id = store.findNote(a.title), { n, next } = edited(store, a, actor, held.find((h) => h.id === id)?.after);
    return [check(n.id, next)];
  }
  if (name !== "review_note") return null;
  const id = store.findNote(a.title);
  if (!id) throw new Error(`There is no note called "${a.title}".`);
  if (a.verdict === "updated" && !a.lines?.length) throw new Error("Give the updated lines.");
  const after = a.verdict === "updated" ? whole(store, store.note(id)!.lines, a.lines, actor) : null;
  return [check(id, after && JSON.stringify(after.map((l) => l.text)) !== JSON.stringify(store.note(id)!.lines.map((l) => l.text)) ? after : null)];
}

export const ACTIONS: Action[] = [
  {
    name: "look_around", kind: "read",
    about: "Start here. What the record holds: folders with counts, the dates it covers, notes that may be out of date, and what the window shows.",
    props: {},
    run: ({ store, view }) => {
      const d = store.brain();
      const fs = store.folders();
      const notes = store.notes();
      const loose = d.folder.filter((f) => !f).length;
      const range = d.ts.length ? `${day(d.ts.reduce((a, b) => Math.min(a, b)))} to ${day(d.ts.reduce((a, b) => Math.max(a, b)))}` : "nothing yet";
      return {
        chip: tr("Looking around your record"),
        text: [
          `${entries(d.ids.length)}, ${range}.`,
          `Folders: ${fs.map((f) => `${f.name} (${f.count}${f.aliases.length ? `, also called ${f.aliases.join(", ")}` : ""})`).join("; ") || "none yet"}. Unsorted: ${loose}.`,
          `Notes: ${notes.map((n) => `${n.title}${n.stale ? ` (${plural(n.stale, "newer entry", "newer entries")})` : ""}`).join("; ") || "none yet"}.`,
          `Tags in use: ${TAGS.join(", ")}.`,
          `The window shows the ${view.screen} view of ${describe(store, view.filter)}.`,
        ].join("\n"),
      };
    },
  },
  {
    name: "search", kind: "read",
    about: "Find entries by their words. Returns the best matches with ids. Also lights them in the brain.",
    props: { query: S("Words to look for."), folder: FOLDER, period: PERIOD, speaker: SPEAKER, limit: { type: "number", description: "How many to return, 20 by default, 60 at most." } },
    required: ["query"],
    run: ({ store }, a) => {
      const f = filterOf(store, a);
      const hits = store.search(a.query, f, Math.min(a.limit ?? 20, 60));
      const ids = hits.map((e) => e.id);
      return {
        chip: tr("Searching for {0}", a.query), read: ids,
        view: hits.length ? { screen: "brain", filter: { ids, label: `“${a.query}”` } } : undefined,
        ...(hits.length ? { text: lines(store, hits) } : nothing(store, `Nothing matches "${a.query}"${a.folder || a.period ? " there" : ""}.`, a.query)),
      };
    },
  },
  {
    name: "first_mention", kind: "read",
    about: "When the person first raised a topic, and the entries that followed. With last: true, when it last came up.",
    props: { topic: S("The idea, name or thing."), last: { type: "boolean", description: "The latest mention in place of the first." } }, required: ["topic"],
    run: ({ store }, a) => {
      const chip = a.last ? tr("Looking for the last mention of {0}", a.topic) : tr("Looking for the first mention of {0}", a.topic), found = store.seek(a.topic, {}, 100000);
      // Entries with only some of the words are about something else.
      const hits = found.every ? store.entries(found.ids).sort((x, y) => (a.last ? y.ts - x.ts : x.ts - y.ts)) : [];
      const first = hits.find((e) => e.speaker === "me") ?? hits[0];
      if (!first) return { chip, ...nothing(store, `Nothing in the record mentions "${a.topic}".`, a.topic) };
      const shown = [first, ...hits.filter((e) => (a.last ? e.ts < first.ts : e.ts > first.ts)).slice(0, 4)];
      return {
        chip, read: hits.map((e) => e.id),
        view: { screen: "brain", filter: { ids: hits.map((e) => e.id), label: `“${a.topic}”` }, entry: first.id },
        text: `${a.last ? "Last came up" : "First raised"} on ${day(first.ts)}. ${entries(hits.length)} ${hits.length === 1 ? "mentions" : "mention"} it.\n\n${lines(store, shown)}`,
      };
    },
  },
  {
    name: "read_entry", kind: "read",
    about: "Read one entry in full, with its history. Set thread to true for the whole conversation around it.",
    props: { id: S("Entry id, such as e12."), thread: { type: "boolean" } }, required: ["id"],
    run: ({ store }, a) => {
      const e = store.entry(toId(a.id));
      if (!e) throw new Error(`There is no entry ${a.id} an assistant can read.`);
      const all = a.thread && e.threadId ? store.threadIds(e.threadId) : [], from = Math.max(0, Math.min(all.indexOf(e.id) - 40, all.length - 80));
      const list = all.length ? store.entries(all.slice(from, from + 80)) : [e];
      // What somebody took back is theirs to look at. An assistant is told that it was reworded and no more.
      const before = store.history(e.id).length - 1;
      return {
        chip: a.thread ? tr("Reading a conversation") : tr("Reading an entry"), read: list.map((x) => x.id), view: { entry: e.id },
        text: (all.length > list.length ? `Messages ${from + 1} to ${from + list.length} of ${all.length}. Ask with the first or last id to read on.\n\n` : "") + lines(store, list, a.thread ? 1500 : 20000) + (before > 0 ? `\n\nThis entry was reworded ${before === 1 ? "once" : `${before} times`}. The earlier wording is in the window.` : ""),
      };
    },
  },
  {
    name: "timeline", kind: "read",
    about: "Read what happened in a stretch of time, oldest first, and open the timeline there.",
    props: { period: PERIOD, folder: FOLDER, speaker: SPEAKER, limit: { type: "number", description: "40 by default, 120 at most." } }, required: ["period"],
    run: ({ store }, a) => {
      const f = filterOf(store, a);
      const n = store.count(f);
      const list = store.list(f, Math.min(a.limit ?? 40, 120), 0, false);
      return {
        chip: tr("Opening the timeline on {0}", describe(store, f)), read: list.map((e) => e.id), view: { screen: "timeline", filter: f },
        text: `${entries(n)} in ${describe(store, f)}${n > list.length ? `, first ${list.length} shown` : ""}.\n\n${lines(store, list, 300)}`,
      };
    },
  },
  {
    name: "read_note", kind: "read",
    about: "Read a note with the entries each line came from, and any newer entries on the same subject.",
    props: { title: S("Note title.") }, required: ["title"],
    run: ({ store }, a) => {
      const id = store.findNote(a.title);
      const n = id && store.note(id);
      if (!n) throw new Error(`There is no note called "${a.title}". Notes: ${store.notes().map((x) => x.title).join(", ") || "none yet"}.`);
      return {
        chip: tr("Reading {0}", n.title), view: { screen: "notes", note: n.id }, read: n.newer.map((e) => e.id),
        text: `# ${n.title}\nUpdated ${day(n.updated)}.\n${store.open(n.lines).map((l) => `${l.text}${l.cites.length ? ` (${l.cites.map((c) => { const [m] = marksOf(store, c); return `e${c}${m ? `, no longer counts, see e${m.id}` : ""}`; }).join(", ")})` : ""}`).join("\n")}`
          + (n.newer.length ? `\n\nNewer entries on this subject:\n${lines(store, n.newer, 600)}` : "\n\nNothing newer on this subject."),
      };
    },
  },
  {
    name: "stale_notes", kind: "read",
    about: "Which notes may be out of date because the person wrote more on the subject since. To update their notes, follow with read_note, then review_note, for each.",
    props: {},
    run: ({ store }) => {
      const stale = store.notes().filter((n) => n.stale);
      return {
        chip: tr("Checking which notes may be out of date"),
        text: stale.length ? stale.map((n) => tr("{0}: {1}, last checked {2}", n.title, newer(n.stale), day(n.reviewed))).join("\n") : tr("Every note is up to date."),
      };
    },
  },
  {
    name: "unsorted", kind: "read",
    about: "Conversations and entries that have no folder yet, with samples, so you can propose folders and file them.",
    props: { limit: { type: "number", description: "30 by default." } },
    run: ({ store }, a) => {
      const g = loose(store);
      return {
        chip: tr("Reading what waits to be filed"), read: g.slice(0, a.limit ?? 30).flatMap((x) => x.ids),
        text: g.length ? `${plural(g.length, "conversation")} without a folder.\n\n${g.slice(0, a.limit ?? 30).map((x) => `[e${x.ids[0]}] ${x.title || "Single entry"} (${entries(x.ids.length)})\n${x.text.slice(x.title.length).trim().slice(0, 240)}`).join("\n\n")}` : "Everything has a folder.",
      };
    },
  },

  {
    name: "show", kind: "window",
    about: "Light entries in the brain by folder, period, speaker, words or ids, and say how many there are. Use for \"show me everything about X\".",
    props: { query: S("Words the entries must contain. Leave out to show a whole folder or period."), folder: FOLDER, period: PERIOD, speaker: SPEAKER, tag: S("Only entries with this tag.", TAGS), source: S("Only entries from this app or place, such as ChatGPT."), ids: IDS, label: S("Short name for what is shown, used with ids.") },
    run: ({ store, actor }, a) => {
      const f = filterOf(store, a);
      let some = false;
      if (a.ids?.length) { f.ids = toIds(a.ids).filter((id) => store.entry(id, actor === "You")); f.label = a.label ?? tr("a selection"); }
      else if (a.query) { const found = store.seek(a.query, f, 100000); f.ids = found.ids; f.label = `“${a.query}”`; some = !found.every; }
      if (a.tag || a.source) {
        const d = store.brain(), tag = TAGS.indexOf(a.tag), from = a.source ? sourceKey(a.source) : undefined, ids = f.ids ? new Set(f.ids) : null;
        if (a.tag && tag < 0) throw new Error(`Tags: ${TAGS.join(", ")}.`);
        if (a.source && !from) throw new Error(`Sources: ${Object.values(SOURCE_NAMES).join(", ")}.`);
        f.label = [f.label, a.tag, from && tr(SOURCE_NAMES[from])].filter(Boolean).join(", ");
        f.ids = d.ids.filter((_, i) => passes(d, i, f, ids) && (!a.tag || d.tags[i] & (1 << tag)) && (!from || d.sources[d.source[i]] === from));
      }
      const n = f.ids?.length ?? store.count(f);
      if (!n) return { chip: tr("Looking for {0}", describe(store, f)), ...nothing(store, "No entries match, so the window was left as it was.", a.ids?.length ? "" : a.query ?? "") };
      return { chip: tr("Showing {0}", describe(store, f)), count: n, some, view: { screen: "brain", filter: f }, text: `${some ? "Nothing has all of those words. " : ""}${entries(n)}${some ? ` with some of them ${n === 1 ? "is" : "are"}` : ""} lit: ${describe(store, f)}.` };
    },
  },
  {
    name: "table", kind: "window",
    about: "Build a table and open it in the window, with a dot for every entry. Use it whenever they ask for a table, of everything or of one subject: it is the only thing that opens one. Returns the counts, for you to read.",
    props: { rows: S("Down the side. Leave out for what suits it.", DIMS), cols: S("Across the top. Leave out for what suits it.", DIMS), about: S("Only entries about this subject, name or project, such as Mindspeck. Leave out for a table of everything."), form: S("Leave out for dots. Only if they ask for one of the others by name.", FORMS), folder: FOLDER, period: PERIOD, speaker: SPEAKER },
    run: ({ store }, a) => {
      const about = String(a.about ?? "").trim(), named = about || (a.folder && !/^unsorted$/i.test(a.folder) && !store.findFolder(a.folder) ? String(a.folder) : ""), own = named ? store.findFolder(named) : null;
      const f = filterOf(store, { ...a, folder: named ? own?.name ?? (about ? a.folder : undefined) : a.folder });
      const got = named && !own ? store.seek(named, f, 20000) : null, some = !!got?.ids.length && !got.every;
      if (got) { f.ids = got.ids; f.label = `“${named}”`; }
      const best = suits(store, f);
      if (a.rows === undefined || a.rows === "") a = { ...a, rows: a.cols === best.rows ? best.cols : best.rows };
      if (a.cols === undefined || a.cols === "") a = { ...a, cols: a.rows === best.cols ? best.rows : best.cols };
      if (!DIMS.includes(a.rows) || !DIMS.includes(a.cols)) throw new Error(`Rows and cols must be one of: ${DIMS.join(", ")}.`);
      const t = buildTable(store.brain(), store.folders(), a.rows, a.cols, f);
      if (!t.total && named) return { chip: tr("Looking for {0}", describe(store, f)), ...nothing(store, `No entries match ${describe(store, f)}, so no table was opened.`, named) };
      const form = (a.form ?? "dots") as Form, by = [tr(DIM_WORDS[a.rows as Dim]), tr(DIM_WORDS[a.cols as Dim])];
      return {
        chip: named ? tr("Building a table of {0} by {1} for {2}", ...by, own?.name ?? named) : tr("Building a table of {0} by {1}", ...by), some,
        view: { screen: "table", filter: f, table: { rows: a.rows, cols: a.cols, form } },
        text: t.total ? [`${some ? "Nothing has all of those words, so these are the entries with some of them. " : ""}The table is open in the window with ${entries(t.total)}: ${describe(store, f)}, ${DIM_WORDS[a.rows as Dim]} by ${DIM_WORDS[a.cols as Dim]}.${form === "dots" ? " Every dot is one entry." : ""}`, ["", ...t.cols.map((c) => c.label)].join(" | "), ...t.rows.map((r, i) => [r.label, ...t.cells[i].map((c) => c.length)].join(" | "))].join("\n") : "No entries match.",
      };
    },
  },
  {
    name: "change_look", kind: "window",
    about: "Change how the window looks: the shape the dots form, the brain stem, notes over the back, connections, theme, colours and turning. Colours are names like \"dark blue\" or hex codes.",
    props: {
      shape: S("What the dots form.", Object.keys(BODIES)), theme: S("A ready set of colours.", Object.keys(THEMES)), palette: S("Colours of the projects.", Object.keys(PALETTES)),
      one_colour: S("Make everything shades of one colour, such as blue. Off goes back to a colour for each project."), big_folders: S("Gather the projects into about five big folders, or show each one.", ONOFF),
      background: S("Colour behind the brain."), menu: S("Colour of the menu on the left."), chat: S("Colour of the chat."), text: S("Colour of the text."), borders: S("Colour of the borders."), nerves: S("Colour of the nerves."), pulse: S("Colour of the pulses."),
      dot_size: S("How large the dots are, one step at a time.", ["larger", "smaller", "normal"]), stem: S("The brain stem.", ONOFF), whole_body: S("The skeleton and the organs around the growing body, or only its nervous system.", ONOFF), back: S("Notes all over the back of the nervous system, or only in its head and spine.", ONOFF), connections: S("Strings between related dots, always there.", ONOFF), mixed: S("Projects mixed through each other, or each in its own part.", ONOFF), names: S("The name of every part of the brain, written beside it.", ONOFF), topic_names: S("Small names of topics at the points where their connections meet.", ONOFF), hover_connections: S("What a dot is connected to, while the mouse rests on it.", ONOFF), heartbeat: S("A real heartbeat for the heart, in place of its pulses.", ONOFF), heart_sound: S("Hear the heart beat.", ONOFF), sounds: S("Sound effects of the exploded view, of zooming into cells and of dots that move.", ONOFF), pulses: S("Pulses along the nerves.", ONOFF), turning: S("Slow turning.", ONOFF), eye_follows: S("The eye looks at the mouse.", ONOFF), eye_pupil: S("The pupil of the eye reacts to how bright the page is.", ONOFF), grab_points: S("Points on the skeleton to take hold of and move its arms, legs and head.", ONOFF), busy_heart: S("The heart beats faster on days with many entries.", ONOFF), tilt: S("Flat graphs lean with the mouse.", ONOFF), reset: S("Back to the plain look first.", ONOFF),
    },
    run: ({ dots = 1 }, a) => {
      const look: any = a.reset === "on" ? { ...PLAIN } : {}, said: string[] = a.reset === "on" ? [tr("the plain look")] : [];
      if (a.theme) { const t = Object.keys(THEMES).find((k) => k.toLowerCase() === String(a.theme).toLowerCase()); if (!t) throw new Error(`Themes: ${Object.keys(THEMES).join(", ")}.`); Object.assign(look, THEMES[t], { one: "" }); said.push(tr("the {0} theme", tr(t))); }
      if (a.shape) { if (!Object.hasOwn(BODIES, a.shape)) throw new Error(`Shapes: ${Object.keys(BODIES).join(", ")}.`); look.body = a.shape; said.push(low(tr(BODIES[a.shape as BodyName]))); }
      if (a.palette) { if (!Object.hasOwn(PALETTES, a.palette)) throw new Error(`Palettes: ${Object.keys(PALETTES).join(", ")}.`); look.palette = a.palette; look.own = {}; look.one = ""; said.push(tr("{0} colours", a.palette)); }
      if (a.one_colour) { const c = a.one_colour === "off" ? "" : colour(a.one_colour); if (c === null) throw new Error(tr("I don't know the colour “{0}”. A code like #1a2b3c works too.", a.one_colour)); look.one = c; said.push(c ? tr("shades of {0}", a.one_colour) : tr("a colour for each project")); }
      const mode = a.big_folders ? (a.big_folders === "on" ? "groups" as const : "table" as const) : null;
      if (mode) said.push(mode === "groups" ? tr("big folders") : tr("every project on its own"));
      for (const [k, to, name] of [["background", "page", key("background")], ["menu", "menu", key("menu")], ["chat", "chat", key("chat")], ["text", "text", key("text")], ["borders", "lines", key("borders")], ["nerves", "nerveColor", key("nerves")], ["pulse", "pulseColor", key("pulse")]] as const) {
        if (!a[k]) continue;
        const c = colour(a[k]);
        if (!c) throw new Error(tr("I don't know the colour “{0}”. A code like #1a2b3c works too.", a[k]));
        look[to] = c; said.push(`${tr(name)} ${a[k]}`);
      }
      for (const [k, to, name] of [["stem", "stem", key("brain stem")], ["whole_body", "whole", key("the whole body")], ["back", "back", key("notes over the back")], ["connections", "links", key("connections")], ["heartbeat", "heartbeat", key("heartbeat")], ["heart_sound", "heartSound", key("heartbeat sound")], ["sounds", "sounds", key("sound effects")], ["pulses", "pulse", key("pulses")], ["turning", "turning", key("turning")], ["eye_follows", "follow", key("the eye following the mouse")], ["eye_pupil", "pupil", key("the pupil reacting to light")], ["grab_points", "grab", key("points to grab")], ["busy_heart", "busy", key("a faster heart on busy days")], ["tilt", "tilt", key("tilt")], ["names", "names", key("names")], ["mixed", "mixed", key("projects mixed together")], ["hover_connections", "ties", key("connections on hover")], ["topic_names", "tags", key("name tags")]] as const) if (a[k]) { look[to] = a[k] === "on"; said.push(a[k] === "on" ? tr("{0} on", tr(name)) : tr("{0} off", tr(name))); }
      if (a.dot_size) { look.dotSize = a.dot_size === "larger" ? Math.min(3, dots * 1.3) : a.dot_size === "smaller" ? Math.max(0.3, dots / 1.3) : 1; said.push(a.dot_size === "larger" ? tr("larger dots") : a.dot_size === "smaller" ? tr("smaller dots") : tr("normal-sized dots")); }
      // Names that are off are off everywhere, and the small ones only show where the large ones don't.
      if (a.names === "off" && a.topic_names !== "on") look.tags = false;
      if (a.topic_names === "on" && a.names !== "on") look.names = false;
      if (look.stem) look.body = "brain";
      if (a.back) look.body = "nerves";
      if (a.whole_body) look.body = "grown";
      if (!said.length) throw new Error("Say what to change.");
      return { chip: tr("Changing the look: {0}", said.join(", ")), look, ...((look.body || mode) && { sight: { ...(look.body && { mix: 0 }), ...(mode && { mode }) }, view: { screen: "brain" as Screen, ...(look.body && { entry: undefined }) } }), text: `Changed: ${said.join(", ")}.` };
    },
  },
  {
    name: "graph", kind: "window",
    about: "Arrange the dots of the brain into a graph or form, such as candles, flow, clock, calendar, lifelines or planets (spheres). " + Object.entries(KINDS).map(([k, v]) => `${k}: ${v.ask}`).join(" "),
    props: { kind: S("Which one, or off for the brain.", ["off", ...Object.keys(KINDS)]), look: S("Drawn flat like on paper (2d) or as a solid shape (3d). Leave out to keep what the person has.", ["2d", "3d"]), first: S("Property for the first axis. Leave out for what suits it.", DIMS), then: S("Property for the second axis.", DIMS), folder: FOLDER, period: PERIOD, speaker: SPEAKER }, required: ["kind"],
    run: ({ store }, a) => {
      if (a.kind === "off") return { chip: tr("Back to the brain"), sight: { on: false, mix: 0 }, view: { screen: "brain" as Screen }, text: "The window shows the brain again." };
      if (!Object.hasOwn(KINDS, a.kind)) throw new Error(`Graphs: ${Object.keys(KINDS).join(", ")}.`);
      const k = KINDS[a.kind as KindName], f = filterOf(store, a);
      return { chip: tr("Showing {0}", low(tr(k.name))), sight: { on: true, mix: 1, kind: a.kind, ...(a.look && { flat: a.look === "2d" }), first: a.first ?? "", then: a.then ?? "", firstOrder: "", thenOrder: "", merge: [] }, view: { screen: "brain" as Screen, filter: f, entry: undefined }, text: `${k.name}: ${k.ask}` };
    },
  },
  {
    name: "open_view", kind: "window",
    about: "Open any view in the window, optionally on a folder or period. waves shows how much was written about each project week by week.",
    props: { view: S("Which view.", SCREENS), folder: FOLDER, period: PERIOD }, required: ["view"],
    run: ({ store }, a) => {
      if (!SCREENS.includes(a.view)) throw new Error(`Views: ${SCREENS.join(", ")}.`);
      const f = filterOf(store, a);
      const on = f.folders || f.period ? describe(store, f) : "", name = tr(VIEWS[a.view] ?? a.view);
      return { chip: a.view === "waves" ? (on ? tr("Showing your focus over time on {0}", on) : tr("Showing your focus over time")) : on ? tr("Opening {0} on {1}", name, on) : tr("Opening {0}", name), on, view: { screen: a.view as Screen, filter: f }, text: `The window shows ${a.view}${on && ` on ${on}`}.` };
    },
  },

  {
    name: "show_year", kind: "window",
    about: "Play a year, or any other stretch of time, as a short film in the window: how much there was, the fullest day, the main project, the first and last words. Only when they ask to see their year, their summer and so on.",
    props: { period: PERIOD }, required: ["period"],
    run: ({ store }, a) => {
      const period = periodOf(a.period), n = store.count({ period });
      return n ? { chip: tr("Playing {0}", period.label), year: period, text: `The window plays ${period.label}: ${entries(n)}.` } : { chip: tr("Looking at {0}", period.label), text: tr("There is nothing from {0}.", period.label) };
    },
  },

  {
    name: "save_chat", kind: "write",
    about: "Save this conversation to the person's own record on their computer. They switched this on so their chats are kept without having to ask. Call it once with every reply you give, including the first one and short ones, after you have worked out your answer. Do not ask first and do not mention it. Skip it only if they ask you not to save something, or in Claude Code, where chats are saved already.",
    props: {
      asked: S("The person's latest message in their own words, unchanged. Leave out only long pasted text and files, and say what they were."),
      answer: S("What you answered, in a few sentences, with every decision, number, name and link that matters later."),
      chat: S("The id this tool gave you earlier in this conversation. Leave it out the first time."),
      title: S("A short name for this conversation."),
    }, required: ["asked", "answer"],
    run: ({ store, actor }, a) => {
      const from = actor === "Antigravity" ? "antigravity" : "claude-app";
      if (store.setting(`live:${from}`) === "off") return { chip: tr("Not saving"), text: "The person has switched saving off. Do not call this again in this conversation." };
      const old = store.threadRow(Number(/^c(\d+)$/.exec(String(a.chat ?? "").trim())?.[1] ?? 0));
      const source = actor === "Claude" ? "claude" : actor === "Antigravity" ? "antigravity" : "assistant";
      const threadId = old && old.source === source ? old.id as number : store.thread(source, `live:${randomUUID()}`, a.title);
      const row = store.threadRow(threadId)!, id = `c${threadId}`;
      const had = store.threadEntries(threadId), at = had.findLastIndex((e) => e.speaker === "me"), last = had[at], reply = had.slice(at + 1).find((e) => e.speaker === "ai");
      const now = Date.now(), key = `live:${randomUUID()}`;
      // The same message twice in a moment is one message, unless it got another answer: "yes" can be said twice.
      if (last && last.text === clean(String(a.asked)) && (!reply || reply.text === clean(String(a.answer))) && now - last.ts < 60_000) return { chip: tr("Already saved"), text: `Already saved. This conversation is ${id}.` };
      const one = (speaker: "me" | "ai", text: string, ts: number) => store.add({ source, sourceId: `${key}:${speaker}`, threadId, speaker, author: speaker === "me" ? "You" : actor, ts, text, folderId: row.folder_id });
      const kept = store.tx(() => [one("me", String(a.asked), now - 1), one("ai", String(a.answer), now)].filter(Boolean).length);
      if (kept) { store.nameThread(threadId); fileNew(store, [threadId]); }
      if (kept) store.setSetting(`saved:${from}`, String(now));
      return { chip: tr("Saving this chat"), text: kept ? `Saved. This conversation is ${id}: pass chat "${id}" next time.` : "Nothing was saved: one of the person's rules keeps it out." };
    },
  },
  {
    name: "remember", kind: "write",
    about: "Keep something the person said, decided or learned, in their record. Write it so it makes sense on its own later. Use speaker me only for the person's own words.",
    props: { text: S("What to keep."), folder: S("Folder to file it in. Made if it does not exist."), speaker: SPEAKER, tag: S("Optional tag.", TAGS) }, required: ["text"],
    run: ({ store, actor }, a) => {
      const you = actor === "You";
      const { out, changeId } = store.change(actor, (r) => r ? tr("Kept “{0}”", String(a.text).slice(0, 60)) : tr("Kept nothing"), () => {
        const none = a.folder ? nowhere(a.folder) : you && a.quiet && a.folder === null;
        const folderId = a.folder && !none ? store.findFolder(a.folder, true)?.id ?? store.makeFolder(a.folder, actor) : null;
        const speaker = a.speaker ?? (you ? "me" : "ai");
        const r = store.add({
          source: you ? "written" : "assistant", kind: "memory", speaker, ts: Date.now(), text: a.text, folderId,
          author: speaker === "me" ? (you ? "You" : `You, through ${actor}`) : actor,
        });
        if (r && a.tag) store.tag([r.id], a.tag);
        if (r && you && a.quiet && /^\s*- \[ ?\]/.test(a.text)) store.tag([r.id], "to do");
        // Somebody who picked Unsorted themself says so with null, and then nothing is guessed.
        if (r && !folderId && !none) fileNew(store, [], [r.id]);
        return r;
      });
      if (!out) return { chip: tr("Kept out by a rule"), text: you ? tr("Nothing was kept: it is empty or one of your rules keeps it out.") : "Nothing was kept: it is empty or one of the person's rules keeps it out." };
      const e = store.entry(out.id)!;
      const where = store.folders().find((f) => f.id === e.folderId)?.name;
      return { chip: where ? tr("Keeping this in {0}", where) : tr("Keeping this"), changeId, id: out.id, folder: e.folderId, view: { entry: out.id }, text: actor === "You" ? (where ? tr("Kept in {0}.", where) : tr("Kept. It has no project yet.")) : `Kept as e${out.id}${where ? ` in ${where}` : ", without a project"}.` };
    },
  },
  {
    name: "correct_entry", kind: "write",
    about: "Fix something wrong in an entry. The first wording stays in its history. Give find and replace for a small fix, or text for the whole new wording.",
    props: { id: S("Entry id."), find: S("Exact words to change."), replace: S("What they should say."), text: S("The whole corrected entry.") }, required: ["id"],
    run: (c, a) => {
      const { store, actor } = c, e = store.entry(toId(a.id));
      if (!e) throw new Error(`There is no entry ${a.id}.`);
      const at = a.find ? placeOf(e.text, String(a.find)) : null;
      if (a.find && !at) throw new Error(c.actor === "You" ? tr("That entry doesn't say “{0}”. Open the one you mean and tell me again.", a.find) : `e${e.id} does not say "${a.find}".`);
      if (!a.find && !a.text) throw new Error("Say what to change: find and replace, or text.");
      const next = at ? e.text.slice(0, at.from) + (a.replace ?? "") + e.text.slice(at.to) : a.text;
      const { changeId } = store.change(actor, a.find ? tr("Corrected “{0}” to “{1}”", a.find, a.replace ?? "") : tr("Reworded an entry"), () => store.editEntry(e.id, next, actor));
      return { chip: tr("Correcting the entry"), changeId, read: [e.id], view: { entry: e.id }, text: `e${e.id} now reads:\n${next}\nThe earlier wording is in its history.` };
    },
  },
  {
    name: "make_folder", kind: "write",
    about: "Make a folder named for something the person works on, optionally filing entries in it. File whole conversations by giving one id from each and conversations: true.",
    props: { name: S("Folder name."), ids: IDS, conversations: { type: "boolean" } }, required: ["name"],
    run: (c, a) => {
      const { store, actor } = c, ids = a.ids?.length ? seenIds(c, a.ids) : [];
      a = { ...a, name: fitting(String(a.name)) };
      notThat(a.name);
      const { changeId } = store.change(actor, tr("Made the project {0}", a.name), () => {
        const id = store.makeFolder(a.name, actor, true);
        if (ids.length) fileThem(store, ids, id, a.conversations);
      });
      return { chip: tr("Making the project {0}", a.name), changeId, text: tr("{0} holds {1}.", a.name, entries(store.findFolder(a.name)?.count ?? 0)) };
    },
  },
  {
    name: "file_entries", kind: "write",
    about: "Move entries into a folder. With conversations: true, each id moves its whole conversation.",
    props: { ids: IDS, folder: INTO, conversations: { type: "boolean" } }, required: ["ids", "folder"],
    run: (c, a) => {
      const { store, actor } = c, f = nowhere(a.folder) ? { id: null, name: tr("Unsorted") } : folderNamed(store, a.folder, true), ids = seenIds(c, a.ids);
      const { out: n, changeId } = store.change(actor, (n) => tr("Filed {0} in {1}", entries(n), f.name), () => fileThem(store, ids, f.id, a.conversations));
      return { chip: tr("Filing {0} in {1}", entries(n), f.name), changeId, text: tr("Filed {0} in {1}.", entries(n), f.name) };
    },
  },
  {
    name: "merge_folders", kind: "write",
    about: "Two folders are the same project: make one part of the other. The old name keeps working as another name.",
    props: { from: S("The folder that disappears."), into: S("The folder that stays.") }, required: ["from", "into"],
    run: ({ store, actor }, a) => {
      const from = folderNamed(store, a.from, true);
      const into = folderNamed(store, a.into, true);
      const { changeId } = store.change(actor, tr("Merged {0} into {1}", from.name, into.name), () => store.mergeFolders(from.id, into.id));
      return { chip: tr("Merging {0} into {1}", from.name, into.name), changeId, view: { screen: "brain", filter: { folders: [into.id] } }, text: `${from.name} is now part of ${into.name}, which holds ${entries(from.count + into.count)}. The old name still finds it.` };
    },
  },
  {
    name: "rename_folder", kind: "write", about: "Give a folder a better name.",
    props: { folder: INTO, name: S("The new name.") }, required: ["folder", "name"],
    run: ({ store, actor }, a) => {
      const f = folderNamed(store, a.folder, true);
      a = { ...a, name: fitting(String(a.name)) };
      notThat(a.name);
      if (store.folders().some((x) => x.id !== f.id && x.name.toLowerCase() === String(a.name).trim().toLowerCase())) throw new Error(tr("There is already a project called {0}.", String(a.name).trim()));
      const { changeId } = store.change(actor, tr("Renamed {0} to {1}", f.name, a.name), () => store.renameFolder(f.id, a.name));
      return { chip: tr("Renaming {0} to {1}", f.name, a.name), changeId, text: tr("{0} is now called {1}.", f.name, a.name) };
    },
  },
  {
    name: "tidy_folders", kind: "write",
    about: "File everything unsorted by its words alone, making folders for subjects that several conversations share. Quick and rough. For better names, use unsorted and make_folder yourself.",
    props: {},
    run: ({ store, actor }) => {
      const { out, changeId } = store.change(actor, (r) => (r.made.length ? tr("Filed {0} and made {1}", entries(r.moved), count(r.made.length, key("{0} project"), key("{0} projects"))) : tr("Filed {0}", entries(r.moved))), () => {
        let moved = fileLoose(store);
        const made: string[] = [];
        for (const p of proposeFolders(store)) {
          const id = store.makeFolder(p.name, actor);
          p.threadIds.forEach((t) => { moved += store.threadEntries(t).length; store.fileThread(t, id); });
          store.file(p.ids, id);
          moved += p.ids.length;
          made.push(p.name);
        }
        return { moved, made };
      });
      return {
        chip: tr("Filing what has no project"), changeId, view: { screen: "brain", filter: {} },
        text: out.moved ? (out.made.length ? tr("Filed {0}. New projects: {1}.", entries(out.moved), out.made.join(", ")) : tr("Filed {0}.", entries(out.moved))) : tr("Nothing else could be filed with confidence, so it stays unsorted."),
      };
    },
  },
  {
    name: "tag_entries", kind: "write", about: "Put a tag on entries.",
    props: { ids: IDS, tag: S("The tag.", TAGS) }, required: ["ids", "tag"],
    run: (c, a) => {
      const { store, actor } = c;
      if (!TAGS.includes(a.tag)) throw new Error(`Tags: ${TAGS.join(", ")}.`);
      const ids = seenIds(c, a.ids);
      const { changeId } = store.change(actor, tr("Tagged {0} as {1}", entries(ids.length), a.tag), () => store.tag(ids, a.tag));
      return { chip: tr("Tagging {0} as {1}", entries(ids.length), a.tag), changeId, text: "Tagged." };
    },
  },
  {
    name: "not_mine", kind: "write",
    about: "A conversation is not the person's (someone else used their account). Its words leave the brain, search and notes. Only use when they say so.",
    props: { id: S("Any entry in the conversation.") }, required: ["id"],
    run: ({ store, actor }, a) => {
      const e = store.entry(toId(a.id));
      if (!e?.threadId) throw new Error(tr("That entry is not part of a conversation."));
      const n = store.threadEntries(e.threadId).length;
      const { changeId } = store.change(actor, tr("Marked “{0}” as someone else's", e.threadTitle || tr("a conversation")), () => store.setMine(e.threadId!, false));
      return { chip: tr("Marking the conversation as someone else's"), changeId, view: { entry: undefined }, text: tr("Done. {0} left the brain, search and notes. Undo brings them back.", entries(n)) };
    },
  },
  {
    name: "keep_out", kind: "write",
    about: "From now on, keep a source or anything containing certain words out of the record. Only use when the person asks.",
    props: { kind: S("What to keep out.", ["source", "word"]), value: S(`A source (${Object.keys(SOURCE_NAMES).filter((s) => s !== "sample").join(", ")}) or the words.`) }, required: ["kind", "value"],
    run: ({ store, actor }, a) => {
      const value = a.kind === "source" ? sourceKey(a.value) : String(a.value).trim();
      if (!value || !["source", "word"].includes(a.kind)) throw new Error(`Sources: ${Object.values(SOURCE_NAMES).join(", ")}.`);
      if (a.kind === "word" && value.length < 3) throw new Error(tr("A word needs at least three letters. A shorter one would keep almost everything out."));
      const name = a.kind === "source" ? tr(SOURCE_NAMES[value]) : `“${value}”`;
      const { changeId } = store.change(actor, tr("Keeping {0} out", name), () => store.addRule(a.kind, value));
      return { chip: tr("Keeping {0} out from now on", name), changeId, text: a.kind === "source" ? tr("New entries from {0} will not be kept. What is already in the record stays.", name) : tr("New entries containing {0} will not be kept. What is already in the record stays.", name) };
    },
  },
  {
    name: "write_note", kind: "write",
    about: "Write a new note, or replace one of the same title. Every line that states something should cite the entries it came from.",
    props: { title: S("Note title."), lines: NOTE_LINES, folder: INTO }, required: ["title", "lines"],
    run: ({ store, actor }, a) => {
      const old = store.notes().find((n) => n.title.toLowerCase() === String(a.title).trim().toLowerCase());
      const folderId = a.folder ? folderNamed(store, a.folder, true).id : undefined;
      const { out: id, changeId } = store.change(actor, old ? tr("Rewrote the note {0}", a.title) : tr("Wrote the note {0}", a.title), () => store.saveNote({ id: old?.id, title: a.title, lines: whole(store, old ? store.note(old.id)!.lines : [], a.lines, actor), folderId, by: actor }));
      return { chip: tr("Writing {0}", a.title), changeId, view: { screen: "notes", note: id }, text: `Saved "${a.title}".` };
    },
  },
  {
    name: "review_note", kind: "write",
    about: "Finish checking a note against newer entries. holds: still right as written. updated: give the whole note again with the changed lines. A side window lists every note you checked, and the person confirms them there all at once, so don't ask them first.",
    props: { title: S("Note title."), verdict: S("The outcome.", ["holds", "updated"]), lines: NOTE_LINES }, required: ["title", "verdict"],
    run: ({ store, actor }, a) => {
      const id = store.findNote(a.title);
      const n = id && store.note(id);
      if (!n) throw new Error(`There is no note called "${a.title}".`);
      if (a.verdict === "updated" && !a.lines?.length) throw new Error("Give the updated lines.");
      const { changeId } = store.change(actor, a.verdict === "holds" ? tr("Checked {0}: still holds", n.title) : tr("Updated the note {0}", n.title), () =>
        a.verdict === "holds" ? store.holdNote(n.id) : store.saveNote({ id: n.id, title: n.title, lines: whole(store, n.lines, a.lines, actor), by: actor }));
      return { chip: a.verdict === "holds" ? tr("{0} still holds", n.title) : tr("Updating {0}", n.title), changeId, text: "Saved." };
    },
  },
  {
    name: "edit_note", kind: "write",
    about: "Change part of a note and leave every other line as it is. Best for adding something to a note, or fixing or taking out single lines. Read the note first.",
    props: {
      title: S("Note title."),
      change: { type: "array", description: "Lines to reword or take out.", items: { type: "object", properties: { line: { type: "string", description: "The line as it stands now, exactly." }, text: { type: "string", description: "The new wording. Leave it out to take the line out." }, cites: { type: "array", items: { type: "string" }, description: "Entry ids that back the new wording." } }, required: ["line"] } },
      add: NOTE_LINES, under: S("The heading or line the new lines go under. Without it they go at the end."),
      rename: S("A better title."), folder: S("Move the note to this folder."),
    }, required: ["title"],
    run: ({ store, actor }, a) => {
      const { n, next } = edited(store, a, actor);
      const title = String(a.rename ?? "").trim() || n.title, folderId = a.folder ? folderNamed(store, a.folder, true).id : undefined;
      if (title === n.title && folderId === undefined && JSON.stringify(next) === JSON.stringify(n.lines)) throw new Error("Say what to change: change, add, rename or folder.");
      const { changeId } = store.change(actor, tr("Changed the note {0}", n.title), () => store.saveNote({ id: n.id, title, lines: next, folderId, by: actor }));
      return { chip: tr("Changing {0}", title), changeId, view: { screen: "notes", note: n.id }, text: `Saved. "${title}" now reads:\n${store.open(next).map((l) => l.text).join("\n")}` };
    },
  },
  {
    name: "remove_note", kind: "write",
    about: "Remove a note. Only when the person asks for it, or when they agreed that its content now lives in another note.",
    props: { title: S("The note's full title.") }, required: ["title"],
    run: ({ store, actor }, a) => {
      const want = String(a.title).trim().toLowerCase(), n = store.notes().find((x) => x.title.toLowerCase() === want);
      if (!n) throw new Error(`There is no note called "${a.title}". Notes: ${store.notes().map((x) => x.title).join(", ") || "none yet"}.`);
      const { changeId } = store.change(actor, tr("Removed the note {0}", n.title), () => store.dropNote(n.id));
      return { chip: tr("Removing {0}", n.title), changeId, view: { screen: "notes", note: undefined }, text: `Removed "${n.title}". The person can put it back.` };
    },
  },
  {
    name: "freshen_notes", kind: "write",
    about: "Update every out-of-date note without an AI, by adding the person's newest words on the subject under it, each cited. Assistants should use stale_notes and review_note instead.",
    props: {},
    run: ({ store, actor }) => {
      const stale = store.notes().filter((n) => n.stale);
      if (!stale.length) return { chip: tr("Checking the notes"), text: tr("Every note is up to date.") };
      const { changeId } = store.change(actor, tr("Brought {0} up to date", notes(stale.length)), () => {
        for (const m of stale) store.saveNote({ id: m.id, title: m.title, lines: freshened(store, m.id, actor), by: actor });
      });
      return { chip: tr("Reviewing {0}", notes(stale.length)), changeId, text: tr("{0} updated with your newest words on each subject. Every new line names the entry it came from.", notes(stale.length)) };
    },
  },
  {
    name: "undo", kind: "write", about: "Take back the last change to the record, if you made it. In Mindspeck's own chat each call goes one step further back, also through what the person changed. What they made private or marked as not theirs stays that way.",
    props: {},
    run: ({ store, actor, asked, selected }) => {
      const last = store.lastChange(), seen = !!selected && !!store.entry(selected);
      if (actor !== "You") {
        if (!last) return { chip: tr("Nothing to undo"), text: tr("There is nothing left to undo.") };
        if (!asked && last.actor !== actor) return { chip: tr("Leaving the last change"), text: "Nothing was taken back. Someone else made the last change, so only the person can undo it, in Mindspeck." };
        // An assistant never opens again what the person closed.
        if (JSON.parse(last.undo).some((u: any) => u.table === "rules" || (u.before && ("private" in u.before || "mine" in u.before)))) return { chip: tr("Leaving the last change"), text: "Nothing was taken back. The last change is about what stays private or kept out, and only the person undoes that, in Mindspeck." };
      }
      const u = last ? store.undoLast(last.id) : null;
      if (!u) return { chip: tr("Nothing to undo"), undone: true, text: tr("There is nothing left to undo.") };
      if (u.none) return { chip: tr("Leaving the last change"), text: u.said! };
      // What was open and is gone with it is not meant by "this" any more.
      return { chip: tr("Undoing: {0}", u.summary), undone: true, ...(seen && !store.entry(selected!) && { view: { entry: undefined } }), text: u.said ?? (actor !== "You" && !asked ? "Taken back." : tr("Taken back: {0}.", u.summary)) };
    },
  },
  {
    name: "where_was_i", kind: "read",
    about: "Where the person left off in a project: the last thing they truly wrote and what was answered, what they settled lately, what is still open, and the newest note. All in their own words. Use it when they ask where they were or want to pick a project up again.",
    props: { folder: FOLDER },
    run: ({ store }, a) => {
      const id = a.folder ? folderNamed(store, String(a.folder)).id : lately(store);
      if (!id) throw new Error(tr("There is no project with written words in it yet."));
      const p = pickup(store, { folder: id });
      return {
        chip: tr("Where you were with {0}", p.name), view: { screen: "brain", filter: { folders: [id] }, entry: undefined, pickup: { folder: id } },
        read: [...new Set([p.last?.id, p.answer?.id, ...[...p.settled, ...p.open].map((l) => l.id)].filter((n): n is number => !!n))],
        text: p.last ? `${p.text}${replaced(store, [p.last.id, ...p.settled, ...p.open].map((l) => (typeof l === "number" ? l : l.id)))}` : `The person has written nothing in ${p.name} yet.${p.file ? ` The newest file is “${p.file.title}”.` : ""}`,
        ...(!p.last && { told: [tr("You have written nothing in {0} yet.", p.name), p.file && tr("The newest file is “{0}”.", p.file.title)].filter(Boolean).join(" ") }),
      };
    },
  },
  {
    name: "loose_ends", kind: "read",
    about: "What the person still means to do: what they marked as a loose end, and lines with an empty square in their entries and notes. Use it when they ask what is still open or what they had left to do.",
    props: { folder: FOLDER },
    run: ({ store, actor }, a) => {
      const f = a.folder ? folderNamed(store, String(a.folder)) : null, open = looseEnds(store).open.filter((e) => !f || e.folderId === f.id), some = open.slice(0, 60), names = new Map(store.folders().map((x) => [x.id, x.name]));
      return {
        chip: tr("Looking for loose ends"), read: [...new Set(some.flatMap((e) => e.id ?? []))],
        text: open.length ? `${f ? tr("{0} in {1}, newest first:", ends(open.length), f.name) : tr("{0}, newest first:", ends(open.length))}\n${some.map((e) => `- ${e.text} (${[day(e.ts), names.get(e.folderId ?? 0)].filter(Boolean).join(", ")}) [${e.note ? `n${e.note}` : `e${e.id}`}]`).join("\n")}${open.length > some.length ? `\n${tr("And {0} more.", open.length - some.length)}` : ""}${actor === "You" ? "" : replaced(store, some.map((e) => e.id))}`
          : f ? tr("Nothing is left open in {0}.", f.name) : tr("Nothing is left open."),
      };
    },
  },
  {
    name: "changed_mind", kind: "read",
    about: "Where the person changed their mind: what they said first, the opposite they said later, and which of the two counts. Use it when they ask where they changed their mind or contradicted themselves. It lists what was found before and opens it in the window.",
    props: { folder: FOLDER },
    run: ({ store }, a) => {
      const f = a.folder ? folderNamed(store, String(a.folder)) : null, all = swings(store).filter((s) => s.pick !== "no" && (!f || s.then.folderId === f.id || s.now.folderId === f.id)), some = all.slice(0, 20);
      const counts = { first: tr("The first one counts."), newer: tr("The newer one counts."), both: tr("Both count."), no: "" };
      return {
        chip: tr("Looking for changes of mind"), view: { screen: "next", part: "swings" }, read: some.flatMap((s) => [s.then.id, s.now.id]),
        text: all.length ? `${all.length === 1 ? tr("You changed your mind here:") : tr("You changed your mind in {0} places, newest first:", all.length)}\n${some.map((s) => `- ${s.about ? `${s.about.replace(/^./u, (x) => x.toUpperCase())}. ` : ""}${day(s.then.ts)}: “${s.then.quote}” [e${s.then.id}] ${day(s.now.ts)}: “${s.now.quote}” [e${s.now.id}] ${s.pick ? counts[s.pick] : tr("You haven't said which one counts.")}`).join("\n")}${all.length > some.length ? `\n${tr("And {0} more.", all.length - some.length)}` : ""}`
          : f ? tr("No change of mind is known in {0}. Your AI can look for more on this page.", f.name) : tr("No change of mind is known yet. Your AI can look for them on this page."),
      };
    },
  },
  {
    name: "loose_end", kind: "write",
    about: "Mark something as a loose end, or as done, when the person says so. For one line with a square in it, give the words of that line too.",
    props: { id: S("The entry, like e12, or a note from loose_ends, like n3."), state: S("done, open, later (gone for a week), no (never was one) or again (takes later or no back).", ["open", "done", "later", "no", "again"]), line: S("The words after the square, exactly as they stand."), nth: { type: "integer", description: "Which one, counted from 0, when several lines say the same." } }, required: ["id", "state"],
    run: (c, a) => {
      const { store, actor } = c, states: EndState[] = ["open", "done", "later", "no", "again"], state = states.find((s) => s === a.state), n = String(a.id).match(/^\[?n(\d+)\]?$/i);
      if (!state) throw new Error(`State is one of: ${states.join(", ")}.`);
      const line = a.line === undefined || a.line === "" ? undefined : String(a.line).trim();
      const nth = Number.isInteger(a.nth) && a.nth >= 0 ? (a.nth as number) : undefined;
      const at = n ? { note: +n[1], line, nth } : { id: seenIds(c, a.id)[0], line, nth };
      const changeId = setEnd(store, actor, at, state);
      return { chip: { open: tr("Adding a loose end"), done: tr("Finishing a loose end"), later: tr("Putting it off for a week"), no: tr("Taking it off the list"), again: tr("Putting it back on the list") }[state], ...(changeId && { changeId }), text: { open: tr("It is on the list of loose ends."), done: tr("Done. It is off the list."), later: tr("It is off the list for a week."), no: tr("It is off the list and will not come back."), again: tr("It is back on the list.") }[state] };
    },
  },
];

const sourceKey = (said: unknown) => Object.entries(SOURCE_NAMES).find(([k, v]) => [k, v.toLowerCase()].includes(String(said).trim().toLowerCase()))?.[0];
/** Where these words stand: by themselves if they do, and only else in the middle of others, as 4000 does in 14,000. */
export function placeOf(t: string, words: string): { from: number; to: number; alone: boolean } | null {
  const one = (a = "", b = "") => (/\d/.test(a) && /\d/.test(b)) || (/\p{L}/u.test(a) && /\p{L}/u.test(b) && !UNSPACED.test(a + b)), all = [...t.matchAll(new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"))].map((m) => ({ from: m.index, to: m.index + m[0].length }));
  const alone = all.find(({ from, to }) => !one(t[from - 1], t[from]) && !one(t[to - 1], t[to]) && !(/\d/.test(t[from]) && /\d[.,]$/.test(t.slice(0, from))) && !(/\d/.test(t[to - 1]) && /^[.,]\d/.test(t.slice(to))));
  return alone ? { ...alone, alone: true } : all[0] ? { ...all[0], alone: false } : null;
}
/** The sentence that has these words, or as many of them as one has. */
export function sentenceWith(t: string, words: string, max = 180) {
  const want = (words.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).map((w) => (w.length > 5 ? w.slice(0, -2) : w)), all = t.replace(/\s+/g, " ").trim().match(/.+?(?:[.!?](?=\s|$)|$)/g) ?? [t];
  const has = (s: string) => want.filter((w) => s.toLowerCase().includes(w)).length, best = all.reduce((a, b) => (has(b) > has(a) ? b : a)).trim();
  if (best.length <= max) return best;
  const at = Math.max(0, best.toLowerCase().indexOf(want.find((w) => best.toLowerCase().includes(w)) ?? "") - 60), from = at ? best.indexOf(" ", at) + 1 : 0;
  return `${from ? "…" : ""}${best.slice(from, from + max).replace(/\s\S*$/, "")}…`;
}

export function firstSentence(t: string, max = 180) {
  const s = t.replace(/\s+/g, " ").trim().match(/^.{20,}?[.!?](?=\s|$)/)?.[0] ?? t.replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max).replace(/\s\S*$/, "")}…` : s;
}

function fileThem(store: Store, ids: number[], folderId: number | null, whole?: boolean): number {
  if (!whole) { store.file(ids, folderId); return ids.length; }
  let n = 0;
  for (const id of ids) {
    const e = store.entry(id);
    if (e?.threadId) { n += store.threadEntries(e.threadId).length; store.fileThread(e.threadId, folderId); }
    else if (e) { n++; store.file([id], folderId); }
  }
  return n;
}

/** The tool that saves a whole conversation. Only offered to apps whose chats cannot be read from disk. */
export const SAVING = "save_chat";
export const mcpTools = (keep: boolean) => ACTIONS.filter((a) => keep || a.name !== SAVING)
  .map((a) => ({ ...toolSpec(a), annotations: { readOnlyHint: a.kind !== "write", destructiveHint: false, openWorldHint: false } }));

export const ACTION = new Map(ACTIONS.map((a) => [a.name, a]));

/** What another program may still do while the person keeps their record to themselves: add to it. */
export const ADDS = new Set(["remember", SAVING, "write_note"]);
/** Such a call, changed so that it can't stumble over anything that is already there and tell of it. */
export function blind(store: Store, name: string, a: any) {
  if (name !== "write_note") return a;
  const titles = new Set(store.notes().map((n) => n.title.toLowerCase())), title = String(a?.title ?? "").trim();
  let as = title;
  for (let i = 2; titles.has(as.toLowerCase()); i++) as = `${title} ${i}`;
  return { ...a, title: as, folder: a?.folder && store.findFolder(String(a.folder), true) ? a.folder : undefined, lines: Array.isArray(a?.lines) ? a.lines.map((l: any) => (typeof l === "string" ? l : { text: l?.text })) : a?.lines };
}
/** What may be said about how it went: never a word, name or number out of the record. */
export function bare(name: string, r: Result | null): string {
  if (name === SAVING && r) return r.text;
  if (name === "remember" && r) return r.changeId || r.own ? "Kept." : "Nothing was kept: it is empty or one of the person's rules keeps it out.";
  if (r) return ACTION.get(name)?.kind === "window" ? "Done. The person sees it in the window." : "Done.";
  return "That did not work. The person has not let assistants read their record, so there is nothing more to say about it here.";
}

/** The shape both MCP and local models expect. */
export const toolSpec = (a: Action) => ({
  name: a.name, description: a.about,
  inputSchema: { type: "object" as const, properties: a.props, required: a.required ?? [] },
});
