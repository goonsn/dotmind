import { randomUUID } from "node:crypto";
import { BODIES, type BodyName, type Look, PLAIN, THEMES, colour } from "../shared/look.ts";
import { PALETTES } from "../shared/palette.ts";
import { KINDS, type KindName, type Sight } from "../shared/sight.ts";
import type { Check, Dim, Entry, Filter, Form, NoteLine, Period, Screen, View } from "../shared/types.ts";
import { SOURCE_NAMES } from "../shared/types.ts";
import { findPeriod } from "../shared/period.ts";
import { buildTable, passes } from "../shared/table.ts";
import { fileLoose, loose, proposeFolders } from "./organise.ts";
import type { Store } from "./store.ts";
import { TAGS } from "./words.ts";

export interface Ctx {
  store: Store;
  /** Who is asking, as shown in the window: "Claude Code", "You". */
  actor: string;
  /** What the window shows right now. */
  view: View;
  /** The entry open in the window, for "this one". */
  selected?: number;
}

export interface Result {
  /** For the assistant to read. */
  text: string;
  /** One short line for the person: "Showing Synth build, spring 2026". */
  chip: string;
  view?: Partial<View>;
  /** Settings of the window to change. */
  look?: Partial<Look>;
  sight?: Partial<Sight>;
  /** Entries that were read, so the brain can light them. */
  read?: number[];
  changeId?: number;
  undone?: boolean;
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
  folder: "projects", year: "year", month: "month", day: "day", week: "week", weekday: "day of the week", hour: "hour", source: "source", speaker: "speaker", tag: "tag",
};

const day = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
export const entries = (n: number) => plural(n, "entry", "entries");
const ONOFF = ["on", "off"] as const;
const S = (description: string, en?: readonly string[]) => ({ type: "string", description, ...(en ? { enum: en } : {}) });
const IDS = { type: "array", items: { type: "string" }, description: 'Entry ids, such as ["e12", "e40"].' };
const FOLDER = S("Folder name. A former or partial name works too.");
const PERIOD = S('A stretch of time in plain words or dates: "last spring", "March to May 2026", "yesterday", "2026-04-01 to 2026-04-15".');
const SPEAKER = S("Whose words: me (the person), ai, or other people.", ["me", "ai", "other"]);

const toId = (v: unknown) => {
  const n = Number(String(v).replace(/^[[\s]*e?/i, "").replace(/\]$/, ""));
  if (!Number.isInteger(n) || n < 1) throw new Error(`"${v}" is not an entry id. Ids look like e12.`);
  return n;
};
const toIds = (v: unknown) => (Array.isArray(v) ? v : String(v).split(/[\s,]+/).filter(Boolean)).map(toId);

function folderNamed(store: Store, name: string) {
  const f = store.findFolder(name);
  if (!f) throw new Error(`There is no folder called "${name}". Folders: ${store.folders().map((x) => x.name).join(", ") || "none yet"}.`);
  return f;
}
function periodOf(text: string): Period {
  const p = findPeriod(text);
  if (!p) throw new Error(`"${text}" is not a stretch of time I can read. Try "last spring", "March 2026" or "2026-03-01 to 2026-03-31".`);
  return p.period;
}
function filterOf(store: Store, a: any): Filter {
  const f: Filter = {};
  if (a.folder) f.folders = /^unsorted$/i.test(a.folder) ? [0] : [folderNamed(store, a.folder).id];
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
  const names = f.folders?.map((id) => store.folders().find((x) => x.id === id)?.name ?? "Unsorted");
  const who = f.speaker === "me" ? "your words" : f.speaker === "ai" ? "AI words" : f.speaker === "other" ? "other people's words" : "";
  return [f.label, names?.join(" and "), who, f.period?.label].filter(Boolean).join(", ") || "everything";
}

const line = (store: Store, e: Entry, max = 420) => {
  const folder = e.folderId ? store.folders().find((f) => f.id === e.folderId)?.name : "Unsorted";
  const body = e.text.length > max ? `${e.text.slice(0, max)}… (${e.text.length} characters)` : e.text;
  return `[e${e.id}] ${day(e.ts)} · ${e.speaker === "me" ? "the person" : e.author} · ${folder} · ${SOURCE_NAMES[e.source] ?? e.source}${e.threadTitle ? ` · "${e.threadTitle}"` : ""}\n${body}`;
};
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
const toLines = (store: Store, raw: any[], by: string): NoteLine[] => raw.map((l) => {
  const cites = (l.cites ?? []).map(toId);
  for (const id of cites) if (!store.entry(id)) throw new Error(`Line "${l.text}" names e${id}, and there is no such entry.`);
  return { text: String(l.text), cites, by };
});

/** How a note reads once some of its lines are changed, taken out or added. `lines` stands in for the note as it is, when a check already changed it. */
function edited(store: Store, a: any, actor: string, lines?: NoteLine[]) {
  const id = store.findNote(a.title), n = id && store.note(id);
  if (!n) throw new Error(`There is no note called "${a.title}". Notes: ${store.notes().map((x) => x.title).join(", ") || "none yet"}.`);
  const bare = (s: unknown) => String(s).replace(/^\s*(?:#+|[-*])\s+/, "").replace(/\s+/g, " ").trim().toLowerCase();
  const find = (list: NoteLine[], s: unknown) => {
    let at = list.findIndex((l) => bare(l.text) === bare(s));
    if (at < 0 && bare(s)) { const some = list.flatMap((l, i) => (bare(l.text).includes(bare(s)) ? [i] : [])); if (some.length === 1) at = some[0]; }
    if (at < 0) throw new Error(`"${n.title}" has no single line that says "${s}". It reads:\n${list.map((l) => l.text).join("\n")}`);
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
  const after = a.verdict === "updated" ? toLines(store, a.lines, actor) : null;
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
        chip: "Looking around your record",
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
        chip: `Searching for ${a.query}`, read: ids,
        view: hits.length ? { screen: "brain", filter: { ids, label: `“${a.query}”` } } : undefined,
        text: hits.length ? lines(store, hits) : `Nothing matches "${a.query}"${a.folder || a.period ? " there" : ""}.`,
      };
    },
  },
  {
    name: "first_mention", kind: "read",
    about: "When the person first raised a topic, and the entries that followed.",
    props: { topic: S("The idea, name or thing.") }, required: ["topic"],
    run: ({ store }, a) => {
      const hits = store.search(a.topic, {}, 100000).sort((x, y) => x.ts - y.ts);
      const first = hits.find((e) => e.speaker === "me") ?? hits[0];
      if (!first) return { chip: `Looking for the first mention of ${a.topic}`, text: `Nothing in the record mentions "${a.topic}".` };
      const shown = [first, ...hits.filter((e) => e.ts > first.ts).slice(0, 4)];
      return {
        chip: `Looking for the first mention of ${a.topic}`, read: hits.map((e) => e.id),
        view: { screen: "brain", filter: { ids: hits.map((e) => e.id), label: `“${a.topic}”` }, entry: first.id },
        text: `First raised on ${day(first.ts)}. ${entries(hits.length)} mention it.\n\n${lines(store, shown)}`,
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
      const list = a.thread && e.threadId ? store.threadEntries(e.threadId).slice(0, 80) : [e];
      const history = store.history(e.id).slice(1).map((h) => `Version ${h.n}, ${day(h.at)}, by ${h.editor}: ${h.text}`);
      return {
        chip: a.thread ? "Reading a conversation" : "Reading an entry", read: list.map((x) => x.id), view: { entry: e.id },
        text: lines(store, list, a.thread ? 1500 : 20000) + (history.length ? `\n\nEarlier wording:\n${history.join("\n")}` : ""),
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
        chip: `Opening the timeline on ${describe(store, f)}`, read: list.map((e) => e.id), view: { screen: "timeline", filter: f },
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
        chip: `Reading ${n.title}`, view: { screen: "notes", note: n.id }, read: n.newer.map((e) => e.id),
        text: `# ${n.title}\nUpdated ${day(n.updated)}.\n${n.lines.map((l) => `${l.text}${l.cites.length ? ` (${l.cites.map((c) => `e${c}`).join(", ")})` : ""}`).join("\n")}`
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
        chip: "Checking which notes may be out of date",
        text: stale.length ? stale.map((n) => `${n.title}: ${plural(n.stale, "newer entry", "newer entries")}, last checked ${day(n.reviewed)}`).join("\n") : "Every note is up to date.",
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
        chip: "Reading what waits to be filed", read: g.slice(0, a.limit ?? 30).flatMap((x) => x.ids),
        text: g.length ? `${plural(g.length, "conversation")} without a folder.\n\n${g.slice(0, a.limit ?? 30).map((x) => `[e${x.ids[0]}] ${x.title || "Single entry"} (${entries(x.ids.length)})\n${x.text.slice(x.title.length).trim().slice(0, 240)}`).join("\n\n")}` : "Everything has a folder.",
      };
    },
  },

  {
    name: "show", kind: "window",
    about: "Light entries in the brain by folder, period, speaker, words or ids, and say how many there are. Use for \"show me everything about X\".",
    props: { query: S("Words the entries must contain. Leave out to show a whole folder or period."), folder: FOLDER, period: PERIOD, speaker: SPEAKER, ids: IDS, label: S("Short name for what is shown, used with ids.") },
    run: ({ store }, a) => {
      const f = filterOf(store, a);
      if (a.ids?.length) { f.ids = toIds(a.ids); f.label = a.label ?? "a selection"; }
      else if (a.query) { f.ids = store.search(a.query, f, 2000).map((e) => e.id); f.label = `“${a.query}”`; }
      const n = f.ids?.length ?? store.count(f);
      if (!n) return { chip: `Looking for ${describe(store, f)}`, text: "No entries match, so the window was left as it was." };
      return { chip: `Showing ${describe(store, f)}`, view: { screen: "brain", filter: f }, text: `${entries(n)} lit: ${describe(store, f)}.` };
    },
  },
  {
    name: "table", kind: "window",
    about: "Build a table and open it in the window, with a dot for every entry. Use it whenever they ask for a table, of everything or of one subject: it is the only thing that opens one. Returns the counts, for you to read.",
    props: { rows: S("Down the side. Leave out for what suits it.", DIMS), cols: S("Across the top. Leave out for what suits it.", DIMS), about: S("Only entries about this subject, name or project, such as Mindspeck. Leave out for a table of everything."), form: S("Leave out for dots. Only if they ask for one of the others by name.", FORMS), folder: FOLDER, period: PERIOD, speaker: SPEAKER },
    run: ({ store }, a) => {
      const about = String(a.about ?? "").trim(), named = about || (a.folder && !/^unsorted$/i.test(a.folder) && !store.findFolder(a.folder) ? String(a.folder) : ""), own = named ? store.findFolder(named) : null;
      const f = filterOf(store, { ...a, folder: named ? own?.name ?? (about ? a.folder : undefined) : a.folder });
      if (named && !own) { f.ids = store.search(named, f, 20000).map((e) => e.id); f.label = `“${named}”`; }
      const best = suits(store, f);
      if (a.rows === undefined || a.rows === "") a = { ...a, rows: a.cols === best.rows ? best.cols : best.rows };
      if (a.cols === undefined || a.cols === "") a = { ...a, cols: a.rows === best.cols ? best.rows : best.cols };
      if (!DIMS.includes(a.rows) || !DIMS.includes(a.cols)) throw new Error(`Rows and cols must be one of: ${DIMS.join(", ")}.`);
      const t = buildTable(store.brain(), store.folders(), a.rows, a.cols, f);
      if (!t.total && named) return { chip: `Looking for ${describe(store, f)}`, text: `No entries match ${describe(store, f)}, so no table was opened.` };
      const form = (a.form ?? "dots") as Form;
      return {
        chip: `Building a table of ${DIM_WORDS[a.rows as Dim]} by ${DIM_WORDS[a.cols as Dim]}${named ? ` for ${own?.name ?? named}` : ""}`,
        view: { screen: "table", filter: f, table: { rows: a.rows, cols: a.cols, form } },
        text: t.total ? [`The table is open in the window with ${entries(t.total)}: ${describe(store, f)}, ${DIM_WORDS[a.rows as Dim]} by ${DIM_WORDS[a.cols as Dim]}.${form === "dots" ? " Every dot is one entry." : ""}`, ["", ...t.cols.map((c) => c.label)].join(" | "), ...t.rows.map((r, i) => [r.label, ...t.cells[i].map((c) => c.length)].join(" | "))].join("\n") : "No entries match.",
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
      stem: S("The brain stem.", ONOFF), back: S("Notes all over the back of the nervous system, or only in its head and spine.", ONOFF), connections: S("Strings between related dots, always there.", ONOFF), mixed: S("Projects mixed through each other, or each in its own part.", ONOFF), names: S("The name of every part of the brain, written beside it.", ONOFF), topic_names: S("Small names of topics at the points where their connections meet.", ONOFF), hover_connections: S("What a dot is connected to, while the mouse rests on it.", ONOFF), heartbeat: S("A real heartbeat for the heart, in place of its pulses.", ONOFF), heart_sound: S("Hear the heart beat.", ONOFF), sounds: S("Sound effects of the exploded view, of zooming into cells and of dots that move.", ONOFF), pulses: S("Pulses along the nerves.", ONOFF), turning: S("Slow turning.", ONOFF), eye_follows: S("The eye looks at the mouse.", ONOFF), eye_pupil: S("The pupil of the eye reacts to how bright the page is.", ONOFF), grab_points: S("Points on the skeleton to take hold of and move its arms, legs and head.", ONOFF), busy_heart: S("The heart beats faster on days with many entries.", ONOFF), tilt: S("Flat graphs lean with the mouse.", ONOFF), reset: S("Back to the plain look first.", ONOFF),
    },
    run: (_c, a) => {
      const look: any = a.reset === "on" ? { ...PLAIN } : {}, said: string[] = a.reset === "on" ? ["the plain look"] : [];
      if (a.theme) { const t = Object.keys(THEMES).find((k) => k.toLowerCase() === String(a.theme).toLowerCase()); if (!t) throw new Error(`Themes: ${Object.keys(THEMES).join(", ")}.`); Object.assign(look, THEMES[t], { one: "" }); said.push(`the ${t} theme`); }
      if (a.shape) { if (!Object.hasOwn(BODIES, a.shape)) throw new Error(`Shapes: ${Object.keys(BODIES).join(", ")}.`); look.body = a.shape; said.push(BODIES[a.shape as BodyName].toLowerCase()); }
      if (a.palette) { if (!Object.hasOwn(PALETTES, a.palette)) throw new Error(`Palettes: ${Object.keys(PALETTES).join(", ")}.`); look.palette = a.palette; look.own = {}; look.one = ""; said.push(`${a.palette} colours`); }
      if (a.one_colour) { const c = a.one_colour === "off" ? "" : colour(a.one_colour); if (c === null) throw new Error(`I don't know the colour “${a.one_colour}”. A code like #1a2b3c works too.`); look.one = c; said.push(c ? `shades of ${a.one_colour}` : "a colour for each project"); }
      const mode = a.big_folders ? (a.big_folders === "on" ? "groups" as const : "table" as const) : null;
      if (mode) said.push(mode === "groups" ? "big folders" : "every project on its own");
      for (const [k, to, name] of [["background", "page", "background"], ["menu", "menu", "menu"], ["chat", "chat", "chat"], ["text", "text", "text"], ["borders", "lines", "borders"], ["nerves", "nerveColor", "nerves"], ["pulse", "pulseColor", "pulse"]] as const) {
        if (!a[k]) continue;
        const c = colour(a[k]);
        if (!c) throw new Error(`I don't know the colour “${a[k]}”. A code like #1a2b3c works too.`);
        look[to] = c; said.push(`${name} ${a[k]}`);
      }
      for (const [k, to, name] of [["stem", "stem", "brain stem"], ["back", "back", "notes over the back"], ["connections", "links", "connections"], ["heartbeat", "heartbeat", "heartbeat"], ["heart_sound", "heartSound", "heartbeat sound"], ["sounds", "sounds", "sound effects"], ["pulses", "pulse", "pulses"], ["turning", "turning", "turning"], ["eye_follows", "follow", "the eye following the mouse"], ["eye_pupil", "pupil", "the pupil reacting to light"], ["grab_points", "grab", "points to grab"], ["busy_heart", "busy", "a faster heart on busy days"], ["tilt", "tilt", "tilt"], ["names", "names", "names"], ["mixed", "mixed", "projects mixed together"], ["hover_connections", "ties", "connections on hover"], ["topic_names", "tags", "name tags"]] as const) if (a[k]) { look[to] = a[k] === "on"; said.push(`${name} ${a[k]}`); }
      if (look.stem) look.body = "brain";
      if (a.back) look.body = "nerves";
      if (!said.length) throw new Error("Say what to change.");
      return { chip: `Changing the look: ${said.join(", ")}`, look, ...((look.body || mode) && { sight: { ...(look.body && { mix: 0 }), ...(mode && { mode }) }, view: { screen: "brain" as Screen } }), text: `Changed: ${said.join(", ")}.` };
    },
  },
  {
    name: "graph", kind: "window",
    about: "Arrange the dots of the brain into a graph or form, such as candles, flow, clock, calendar, lifelines or planets (spheres). " + Object.entries(KINDS).map(([k, v]) => `${k}: ${v.ask}`).join(" "),
    props: { kind: S("Which one, or off for the brain.", ["off", ...Object.keys(KINDS)]), look: S("Drawn flat like on paper (2d) or as a solid shape (3d). Leave out to keep what the person has.", ["2d", "3d"]), first: S("Property for the first axis. Leave out for what suits it.", DIMS), then: S("Property for the second axis.", DIMS), folder: FOLDER, period: PERIOD, speaker: SPEAKER }, required: ["kind"],
    run: ({ store }, a) => {
      if (a.kind === "off") return { chip: "Back to the brain", sight: { on: false, mix: 0 }, view: { screen: "brain" as Screen }, text: "The window shows the brain again." };
      if (!Object.hasOwn(KINDS, a.kind)) throw new Error(`Graphs: ${Object.keys(KINDS).join(", ")}.`);
      const k = KINDS[a.kind as KindName], f = filterOf(store, a);
      return { chip: `Showing ${k.name.toLowerCase()}`, sight: { on: true, mix: 1, kind: a.kind, ...(a.look && { flat: a.look === "2d" }), first: a.first ?? "", then: a.then ?? "", firstOrder: "", thenOrder: "", merge: [] }, view: { screen: "brain" as Screen, filter: f }, text: `${k.name}: ${k.ask}` };
    },
  },
  {
    name: "open_view", kind: "window",
    about: "Open any view in the window, optionally on a folder or period. waves shows how much was written about each project week by week.",
    props: { view: S("Which view.", SCREENS), folder: FOLDER, period: PERIOD }, required: ["view"],
    run: ({ store }, a) => {
      if (!SCREENS.includes(a.view)) throw new Error(`Views: ${SCREENS.join(", ")}.`);
      const f = filterOf(store, a);
      const about = f.folders || f.period ? ` on ${describe(store, f)}` : "";
      return { chip: a.view === "waves" ? `Showing your focus over time${about}` : `Opening ${a.view}${about}`, view: { screen: a.view as Screen, filter: f }, text: `The window shows ${a.view}${about}.` };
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
      if (store.setting(`live:${from}`) === "off") return { chip: "Not saving", text: "The person has switched saving off. Do not call this again in this conversation." };
      const old = store.threadRow(Number(/^c(\d+)$/.exec(String(a.chat ?? "").trim())?.[1] ?? 0));
      const source = actor === "Claude" ? "claude" : actor === "Antigravity" ? "antigravity" : "assistant";
      const threadId = old && old.source === source ? old.id as number : store.thread(source, `live:${randomUUID()}`, a.title || String(a.asked).replace(/\s+/g, " ").slice(0, 80));
      const row = store.threadRow(threadId)!, id = `c${threadId}`;
      const last = store.threadEntries(threadId).filter((e) => e.speaker === "me").at(-1);
      const now = Date.now(), key = `live:${randomUUID()}`;
      // The same message twice in a moment is one message.
      if (last && last.text === String(a.asked).trim() && now - last.ts < 60_000) return { chip: "Already saved", text: `Already saved. This conversation is ${id}.` };
      const one = (speaker: "me" | "ai", text: string, ts: number) => store.add({ source, sourceId: `${key}:${speaker}`, threadId, speaker, author: speaker === "me" ? "You" : actor, ts, text, folderId: row.folder_id });
      const kept = store.tx(() => [one("me", String(a.asked), now - 1), one("ai", String(a.answer), now)].filter(Boolean).length);
      if (kept && !row.folder_id) fileLoose(store);
      if (kept) store.setSetting(`saved:${from}`, String(now));
      return { chip: "Saving this chat", text: kept ? `Saved. This conversation is ${id}: pass chat "${id}" next time.` : "Nothing was saved: one of the person's rules keeps it out." };
    },
  },
  {
    name: "remember", kind: "write",
    about: "Keep something the person said, decided or learned, in their record. Write it so it makes sense on its own later. Use speaker me only for the person's own words.",
    props: { text: S("What to keep."), folder: S("Folder to file it in. Made if it does not exist."), speaker: SPEAKER, tag: S("Optional tag.", TAGS) }, required: ["text"],
    run: ({ store, actor }, a) => {
      const you = actor === "You";
      const { out, changeId } = store.change(actor, (r) => r ? `Kept “${String(a.text).slice(0, 60)}”` : "Kept nothing", () => {
        const folderId = a.folder ? store.findFolder(a.folder)?.id ?? store.makeFolder(a.folder, actor) : null;
        const speaker = a.speaker ?? (you ? "me" : "ai");
        const r = store.add({
          source: you ? "written" : "assistant", kind: "memory", speaker, ts: Date.now(), text: a.text, folderId,
          author: speaker === "me" ? (you ? "You" : `You, through ${actor}`) : actor,
        });
        if (r && a.tag) store.tag([r.id], a.tag);
        if (r && !folderId) fileLoose(store);
        return r;
      });
      if (!out) return { chip: "Kept out by a rule", text: "Nothing was kept: it is empty or one of the person's rules keeps it out." };
      const e = store.entry(out.id)!;
      const where = store.folders().find((f) => f.id === e.folderId)?.name;
      return { chip: where ? `Keeping this in ${where}` : "Keeping this", changeId, view: { entry: out.id }, text: `Kept as e${out.id}${where ? ` in ${where}` : ", without a folder"}.` };
    },
  },
  {
    name: "correct_entry", kind: "write",
    about: "Fix something wrong in an entry. The first wording stays in its history. Give find and replace for a small fix, or text for the whole new wording.",
    props: { id: S("Entry id."), find: S("Exact words to change."), replace: S("What they should say."), text: S("The whole corrected entry.") }, required: ["id"],
    run: ({ store, actor }, a) => {
      const e = store.entry(toId(a.id));
      if (!e) throw new Error(`There is no entry ${a.id}.`);
      const at = a.find ? e.text.toLowerCase().indexOf(String(a.find).toLowerCase()) : -1;
      if (a.find && at < 0) throw new Error(`e${e.id} does not say "${a.find}".`);
      if (!a.find && !a.text) throw new Error("Say what to change: find and replace, or text.");
      const next = a.find ? e.text.slice(0, at) + (a.replace ?? "") + e.text.slice(at + a.find.length) : a.text;
      const { changeId } = store.change(actor, a.find ? `Corrected “${a.find}” to “${a.replace ?? ""}”` : `Reworded an entry`, () => store.editEntry(e.id, next, actor));
      return { chip: "Correcting the entry", changeId, view: { entry: e.id }, text: `e${e.id} now reads:\n${next}\nThe earlier wording is in its history.` };
    },
  },
  {
    name: "make_folder", kind: "write",
    about: "Make a folder named for something the person works on, optionally filing entries in it. File whole conversations by giving one id from each and conversations: true.",
    props: { name: S("Folder name."), ids: IDS, conversations: { type: "boolean" } }, required: ["name"],
    run: ({ store, actor }, a) => {
      const { changeId } = store.change(actor, `Made the folder ${a.name}`, () => {
        const id = store.makeFolder(a.name, actor);
        if (a.ids?.length) fileThem(store, toIds(a.ids), id, a.conversations);
      });
      return { chip: `Making the folder ${a.name}`, changeId, text: `${a.name} holds ${entries(store.findFolder(a.name)?.count ?? 0)}.` };
    },
  },
  {
    name: "file_entries", kind: "write",
    about: "Move entries into a folder. With conversations: true, each id moves its whole conversation.",
    props: { ids: IDS, folder: FOLDER, conversations: { type: "boolean" } }, required: ["ids", "folder"],
    run: ({ store, actor }, a) => {
      const f = folderNamed(store, a.folder);
      const { out: n, changeId } = store.change(actor, (n) => `Filed ${entries(n)} in ${f.name}`, () => fileThem(store, toIds(a.ids), f.id, a.conversations));
      return { chip: `Filing ${entries(n)} in ${f.name}`, changeId, text: `Filed ${entries(n)} in ${f.name}.` };
    },
  },
  {
    name: "merge_folders", kind: "write",
    about: "Two folders are the same project: make one part of the other. The old name keeps working as another name.",
    props: { from: S("The folder that disappears."), into: S("The folder that stays.") }, required: ["from", "into"],
    run: ({ store, actor }, a) => {
      const from = folderNamed(store, a.from);
      const into = folderNamed(store, a.into);
      const { changeId } = store.change(actor, `Merged ${from.name} into ${into.name}`, () => store.mergeFolders(from.id, into.id));
      return { chip: `Merging ${from.name} into ${into.name}`, changeId, view: { screen: "brain", filter: { folders: [into.id] } }, text: `${from.name} is now part of ${into.name}, which holds ${entries(from.count + into.count)}. The old name still finds it.` };
    },
  },
  {
    name: "rename_folder", kind: "write", about: "Give a folder a better name.",
    props: { folder: FOLDER, name: S("The new name.") }, required: ["folder", "name"],
    run: ({ store, actor }, a) => {
      const f = folderNamed(store, a.folder);
      if (store.folders().some((x) => x.id !== f.id && x.name.toLowerCase() === String(a.name).trim().toLowerCase())) throw new Error(`There is already a folder called ${String(a.name).trim()}.`);
      const { changeId } = store.change(actor, `Renamed ${f.name} to ${a.name}`, () => store.renameFolder(f.id, a.name));
      return { chip: `Renaming ${f.name} to ${a.name}`, changeId, text: `${f.name} is now called ${a.name}.` };
    },
  },
  {
    name: "tidy_folders", kind: "write",
    about: "File everything unsorted by its words alone, making folders for subjects that several conversations share. Quick and rough. For better names, use unsorted and make_folder yourself.",
    props: {},
    run: ({ store, actor }) => {
      const { out, changeId } = store.change(actor, (r) => `Filed ${entries(r.moved)}${r.made.length ? ` and made ${plural(r.made.length, "folder")}` : ""}`, () => {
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
        chip: "Filing what has no folder", changeId, view: { screen: "brain", filter: {} },
        text: out.moved ? `Filed ${entries(out.moved)}.${out.made.length ? ` New folders: ${out.made.join(", ")}.` : ""}` : "Nothing else could be filed with confidence, so it stays unsorted.",
      };
    },
  },
  {
    name: "tag_entries", kind: "write", about: "Put a tag on entries.",
    props: { ids: IDS, tag: S("The tag.", TAGS) }, required: ["ids", "tag"],
    run: ({ store, actor }, a) => {
      if (!TAGS.includes(a.tag)) throw new Error(`Tags: ${TAGS.join(", ")}.`);
      const ids = toIds(a.ids);
      const { changeId } = store.change(actor, `Tagged ${entries(ids.length)} as ${a.tag}`, () => store.tag(ids, a.tag));
      return { chip: `Tagging ${entries(ids.length)} as ${a.tag}`, changeId, text: "Tagged." };
    },
  },
  {
    name: "not_mine", kind: "write",
    about: "A conversation is not the person's (someone else used their account). Its words leave the brain, search and notes. Only use when they say so.",
    props: { id: S("Any entry in the conversation.") }, required: ["id"],
    run: ({ store, actor }, a) => {
      const e = store.entry(toId(a.id));
      if (!e?.threadId) throw new Error("That entry is not part of a conversation.");
      const n = store.threadEntries(e.threadId).length;
      const { changeId } = store.change(actor, `Marked “${e.threadTitle || "a conversation"}” as someone else's`, () => store.setMine(e.threadId!, false));
      return { chip: "Marking the conversation as someone else's", changeId, view: { entry: undefined }, text: `Done. ${entries(n)} left the brain, search and notes. Undo brings them back.` };
    },
  },
  {
    name: "keep_out", kind: "write",
    about: "From now on, keep a source or anything containing certain words out of the record. Only use when the person asks.",
    props: { kind: S("What to keep out.", ["source", "word"]), value: S(`A source (${Object.keys(SOURCE_NAMES).filter((s) => s !== "sample").join(", ")}) or the words.`) }, required: ["kind", "value"],
    run: ({ store, actor }, a) => {
      const key = a.kind === "source" ? Object.entries(SOURCE_NAMES).find(([k, v]) => [k, v.toLowerCase()].includes(String(a.value).toLowerCase()))?.[0] : String(a.value).trim();
      if (!key || !["source", "word"].includes(a.kind)) throw new Error(`Sources: ${Object.values(SOURCE_NAMES).join(", ")}.`);
      const name = a.kind === "source" ? SOURCE_NAMES[key] : `“${key}”`;
      const { changeId } = store.change(actor, `Keeping ${name} out`, () => store.addRule(a.kind, key));
      return { chip: `Keeping ${name} out from now on`, changeId, text: `New entries ${a.kind === "source" ? "from" : "containing"} ${name} will not be kept. What is already in the record stays.` };
    },
  },
  {
    name: "write_note", kind: "write",
    about: "Write a new note, or replace one of the same title. Every line that states something should cite the entries it came from.",
    props: { title: S("Note title."), lines: NOTE_LINES, folder: FOLDER }, required: ["title", "lines"],
    run: ({ store, actor }, a) => {
      const old = store.notes().find((n) => n.title.toLowerCase() === String(a.title).trim().toLowerCase());
      const folderId = a.folder ? folderNamed(store, a.folder).id : undefined;
      const { out: id, changeId } = store.change(actor, `${old ? "Rewrote" : "Wrote"} the note ${a.title}`, () => store.saveNote({ id: old?.id, title: a.title, lines: toLines(store, a.lines, actor), folderId, by: actor }));
      return { chip: `Writing ${a.title}`, changeId, view: { screen: "notes", note: id }, text: `Saved "${a.title}".` };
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
      const { changeId } = store.change(actor, a.verdict === "holds" ? `Checked ${n.title}: still holds` : `Updated the note ${n.title}`, () =>
        a.verdict === "holds" ? store.holdNote(n.id) : store.saveNote({ id: n.id, title: n.title, lines: toLines(store, a.lines, actor), by: actor }));
      return { chip: a.verdict === "holds" ? `${n.title} still holds` : `Updating ${n.title}`, changeId, text: "Saved." };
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
      const title = String(a.rename ?? "").trim() || n.title, folderId = a.folder ? folderNamed(store, a.folder).id : undefined;
      if (title === n.title && folderId === undefined && JSON.stringify(next) === JSON.stringify(n.lines)) throw new Error("Say what to change: change, add, rename or folder.");
      const { changeId } = store.change(actor, `Changed the note ${n.title}`, () => store.saveNote({ id: n.id, title, lines: next, folderId, by: actor }));
      return { chip: `Changing ${title}`, changeId, view: { screen: "notes", note: n.id }, text: `Saved. "${title}" now reads:\n${next.map((l) => l.text).join("\n")}` };
    },
  },
  {
    name: "remove_note", kind: "write",
    about: "Remove a note. Only when the person asks for it, or when they agreed that its content now lives in another note.",
    props: { title: S("The note's full title.") }, required: ["title"],
    run: ({ store, actor }, a) => {
      const want = String(a.title).trim().toLowerCase(), n = store.notes().find((x) => x.title.toLowerCase() === want);
      if (!n) throw new Error(`There is no note called "${a.title}". Notes: ${store.notes().map((x) => x.title).join(", ") || "none yet"}.`);
      const { changeId } = store.change(actor, `Removed the note ${n.title}`, () => store.dropNote(n.id));
      return { chip: `Removing ${n.title}`, changeId, view: { screen: "notes", note: undefined }, text: `Removed "${n.title}". The person can put it back.` };
    },
  },
  {
    name: "freshen_notes", kind: "write",
    about: "Update every out-of-date note without an AI, by adding the person's newest words on the subject under it, each cited. Assistants should use stale_notes and review_note instead.",
    props: {},
    run: ({ store, actor }) => {
      const stale = store.notes().filter((n) => n.stale);
      if (!stale.length) return { chip: "Checking the notes", text: "Every note is up to date." };
      const { changeId } = store.change(actor, `Brought ${plural(stale.length, "note")} up to date`, () => {
        for (const m of stale) store.saveNote({ id: m.id, title: m.title, lines: freshened(store, m.id, actor), by: actor });
      });
      return { chip: `Reviewing ${plural(stale.length, "note")}`, changeId, text: `${plural(stale.length, "note")} updated with your newest words on each subject. Every new line names the entry it came from.` };
    },
  },
  {
    name: "undo", kind: "write", about: "Take back the last change to the record. Each call goes one step further back.",
    props: {},
    run: ({ store }) => {
      const u = store.undoLast();
      return { chip: u ? `Undoing: ${u.summary}` : "Nothing to undo", undone: true, text: u ? `Taken back: ${u.summary}.` : "There is nothing left to undo." };
    },
  },
];

export function firstSentence(t: string, max = 180) {
  const s = t.replace(/\s+/g, " ").trim().match(/^.{20,}?[.!?](?=\s|$)/)?.[0] ?? t.replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max).replace(/\s\S*$/, "")}…` : s;
}

function fileThem(store: Store, ids: number[], folderId: number, whole?: boolean): number {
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

/** The shape both MCP and local models expect. */
export const toolSpec = (a: Action) => ({
  name: a.name, description: a.about,
  inputSchema: { type: "object" as const, properties: a.props, required: a.required ?? [] },
});
