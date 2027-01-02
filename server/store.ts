import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { BrainData, Entry, Filter, Folder, NoteLine, NoteMeta, Speaker } from "../shared/types.ts";
import { SPEAKERS } from "../shared/types.ts";
import { COLORS } from "../shared/palette.ts";
import { relinked } from "../shared/links.ts";
import { scrub } from "./scrub.ts";
import { TAGS, WORD, bare, guessTags, isStop, likely, slip, terms } from "./words.ts";
import { lang, tr } from "../shared/lang.ts";

type Row = Record<string, any>;
export interface ChangeRow { id: number; summary: string; undone: boolean; undo: Undo[] }
export type Undo = { table: string; id: number; before: Row | null } | { revert: number; text: string; /** The seal of what it was changed to. */ now?: string };
/** What taking back came to. `said` is there when something newer stood in the way, and `none` when nothing was taken back. */
export interface Back { summary: string; said?: string; none?: boolean }

export interface NewEntry {
  source: string;
  sourceId?: string;
  threadId?: number | null;
  kind?: string;
  speaker: Speaker;
  author?: string;
  ts: number;
  text: string;
  folderId?: number | null;
  tags?: string[];
  /** Another of your devices has it already, so nothing here keeps it out. */
  kept?: boolean;
}

/** One word or quoted phrase of a search, and how to ask the record for it. `begun` also takes longer words that start with it. */
export interface Term { text: string; said: string; kind: "whole" | "start" | "phrase"; match: string; begun?: string; /** Letters the text has to hold, where the index only knows the word by its stem. */ inside?: string }
export interface Hit { id: number; thread: number | null; ts: number }
export interface Sought {
  ids: number[]; rows: Hit[]; /** Only start like the last word. */ more: Hit[]; terms: Term[];
  /** The rows have all the words, and have them exactly as asked. */
  every: boolean; whole: boolean;
  /** The last word is not in the record, and may still be on its way to one that is. */
  unsure?: boolean;
  fixed?: { from: string; to: string; as: string };
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS folders(
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, color INTEGER NOT NULL, merged_into INTEGER, by TEXT, created INTEGER);
  CREATE TABLE IF NOT EXISTS threads(
    id INTEGER PRIMARY KEY, source TEXT NOT NULL, source_id TEXT NOT NULL, title TEXT, folder_id INTEGER,
    auto INTEGER NOT NULL DEFAULT 1, mine INTEGER NOT NULL DEFAULT 1, UNIQUE(source, source_id));
  CREATE TABLE IF NOT EXISTS entries(
    id INTEGER PRIMARY KEY, source TEXT NOT NULL, source_id TEXT, thread_id INTEGER, kind TEXT NOT NULL,
    speaker TEXT NOT NULL, author TEXT NOT NULL, ts INTEGER NOT NULL, added INTEGER NOT NULL, folder_id INTEGER,
    text TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, private INTEGER NOT NULL DEFAULT 0,
    tags TEXT NOT NULL DEFAULT '', UNIQUE(source, source_id));
  CREATE INDEX IF NOT EXISTS entries_ts ON entries(ts);
  CREATE INDEX IF NOT EXISTS entries_thread ON entries(thread_id);
  CREATE INDEX IF NOT EXISTS entries_folder ON entries(folder_id);
  CREATE INDEX IF NOT EXISTS entries_own ON entries(folder_id, speaker, ts);
  CREATE TABLE IF NOT EXISTS versions(
    seq INTEGER PRIMARY KEY, entry_id INTEGER NOT NULL, n INTEGER NOT NULL, text TEXT, editor TEXT NOT NULL,
    at INTEGER NOT NULL, body_hash TEXT NOT NULL, hash TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS versions_entry ON versions(entry_id);
  CREATE TABLE IF NOT EXISTS notes(
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, folder_id INTEGER, lines TEXT NOT NULL, by TEXT NOT NULL,
    created INTEGER NOT NULL, updated INTEGER NOT NULL, reviewed INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS note_versions(
    id INTEGER PRIMARY KEY, note_id INTEGER NOT NULL, title TEXT, lines TEXT, by TEXT, at INTEGER);
  CREATE INDEX IF NOT EXISTS note_versions_note ON note_versions(note_id);
  CREATE INDEX IF NOT EXISTS notes_folder ON notes(folder_id);
  CREATE INDEX IF NOT EXISTS threads_folder ON threads(folder_id);
  CREATE TABLE IF NOT EXISTS changes(
    id INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, summary TEXT NOT NULL, undo TEXT NOT NULL,
    undone INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS rules(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS cursors(path TEXT PRIMARY KEY, offset INTEGER NOT NULL, mtime REAL NOT NULL, state TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, agent TEXT, tool TEXT, detail TEXT, entries INTEGER);
  CREATE VIRTUAL TABLE IF NOT EXISTS entries_fts USING fts5(text, tokenize='porter unicode61');
`;

/** One kind is looked up by its words, so those are always kept in English. */
const told = (summary: string) => summary.replace(/^Took out (.+), (\d+) entr(?:y|ies)$/, (_, name, n) => (n === "1" ? tr("Took out {0}, {1} entry", name, n) : tr("Took out {0}, {1} entries", name, n)));
const asChange = (r: any): ChangeRow => ({ id: r.id, summary: r.summary, undone: !!r.undone, undo: JSON.parse(r.undo) });
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** The first so many letters. An emoji takes two places, and half of one would be kept as a broken sign that equals nothing. */
export const start = (s: string, n: number) => s.slice(0, n).replace(/[\uD800-\uDBFF]$/, "");
/** A project's name has room for 60 letters. A longer one ends after a whole word. */
export const fitting = (name: string) => { const s = name.trim(), cut = start(s, 60); return s.length <= 60 || /\s/.test(s[60]) ? cut.trim() : cut.replace(/\s+\S*$/, ""); };
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
/** Written without spaces between the words, so the index only knows whole sentences. */
export const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}]/u;
/** What a rule keeps out: "cat" and "cats", but not "education". German also puts the word it is about last, as in "Zahnarzt". */
const ruled = (value: string, text: string) => {
  const v = value.toLowerCase(), t = text.toLowerCase(), letter = /[\p{L}\p{N}\p{M}]/u, near = (s: string) => letter.test(s) && !UNSPACED.test(s);
  for (let i = t.indexOf(v); i >= 0; i = t.indexOf(v, i + 1)) if (!i || !near(v[0]) || !near(t[i - 1]) || (lang === "de" && !near(t[i + v.length] ?? ""))) return true;
  return false;
};
/** An entry whose making was taken back. It is hidden like a private one, and comes back when it is brought in again. */
const BACK = 2;
/** When a row was written is no part of what it says. */
const WHEN = ["updated", "reviewed"];
/** A text the way it is kept. */
export const clean = (s: string) => scrub(start(s.replace(/\r\n/g, "\n").replaceAll("\0", "").trim(), 200_000)).text;
const flat = (s: string) => s.replace(/\s+/g, " ").trim();
/** Whether a chat is only called by the first words of this text. Older versions could cut an emoji in two there. */
export const calledBy = (title: string, text: string) => { const t = flat(title).replace(/(?:…|\.{3}|[\uFFFD\uD800-\uDBFF])$/, "").trim(), w = flat(text); return !!t && (w.slice(0, 80).trim() === t || (t.length >= 20 && w.startsWith(t))); };
/** Everything that is a chat with an assistant, whoever made it. */
const CHATS = "('claude', 'claude-code', 'chatgpt', 'gemini', 'codex', 'gemini-cli', 'antigravity', 'assistant')";
const VISIBLE = "e.private = 0 AND (e.thread_id IS NULL OR t.mine = 1) AND e.text <> ''";
const FROM = "FROM entries e LEFT JOIN threads t ON t.id = e.thread_id";
const HITS = `FROM entries_fts JOIN entries e ON e.id = entries_fts.rowid LEFT JOIN threads t ON t.id = e.thread_id WHERE entries_fts MATCH ? AND ${VISIBLE}`;

export class Store {
  readonly path: string;
  private db: DatabaseSync;
  private cache = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
  private depth = 0;
  /** Something was forgotten for good, so the log beside the record is emptied as well. */
  private wipe = false;
  private undo: Undo[] | null = null;
  private brainCache: BrainData | null = null;
  private ruleCache: { kind: string; value: string }[] | null = null;

  /** Goes up with every write. */
  rev = 0;
  /** The number for a new row. A phone gives out its own, so they never clash with the PC's. */
  next: () => number | null = () => null;
  /** Hears about every row that is made, or was there already when it should have been made. */
  made: (table: string, id: number) => void = () => {};
  /** Hears when words were erased, so they can go from copies of the record as well. */
  forgot: (ts: number, sums: string[]) => void = () => {};

  constructor(path: string) {
    this.path = path;
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 4000; PRAGMA secure_delete = ON; PRAGMA cache_size = -32768;");
    this.db.exec(SCHEMA);
    // What is taken out of the index is really gone from the file, and not only marked as gone.
    if (!this.get("SELECT 1 FROM entries_fts_config WHERE k = 'secure-delete' AND v = 1")) this.db.exec("INSERT INTO entries_fts(entries_fts, rank) VALUES('secure-delete', 1)");
  }

  close() { this.db.close(); }

  private stmt(sql: string) {
    let s = this.cache.get(sql);
    if (!s) this.cache.set(sql, (s = this.db.prepare(sql)));
    return s;
  }
  all(sql: string, ...p: any[]) { return this.stmt(sql).all(...p) as Row[]; }
  get(sql: string, ...p: any[]) { return this.stmt(sql).get(...p) as Row | undefined; }
  run(sql: string, ...p: any[]) { this.rev++; return Number(this.stmt(sql).run(...p).lastInsertRowid); }

  /** A complete copy in one file, taken while the record is open. */
  copyTo(path: string) { this.db.prepare("VACUUM INTO ?").run(path); }

  tx<T>(fn: () => T): T {
    if (this.depth) return fn();
    this.db.exec("BEGIN IMMEDIATE");
    this.depth++;
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      // A full disk may have rolled it back already.
      try { this.db.exec("ROLLBACK"); } catch { /* nothing is open any more */ }
      if (/disk is full/i.test((e as Error).message)) throw Object.assign(new Error(tr("Your disk is full, so this was not saved. Make some room and try again.")), { full: true });
      throw e;
    } finally {
      this.depth--;
      this.brainCache = this.noted = null;
      this.ruleCache = null;
      if (this.wipe) { this.wipe = false; this.db.exec("PRAGMA wal_checkpoint(TRUNCATE)"); }
    }
  }

  // ---- changes that can be taken back ----

  /** Runs fn and remembers how to put every touched row back. */
  change<T>(actor: string, summary: string | ((out: T) => string), fn: () => T, /** When nothing was touched, nothing is written down. */ quiet = false): { out: T; changeId: number } {
    return this.tx(() => {
      const outer = this.undo;
      const undo: Undo[] = (this.undo = []);
      try {
        const out = fn();
        if (quiet && !undo.length) return { out, changeId: 0 };
        const text = typeof summary === "function" ? summary(out) : summary;
        const changeId = this.run("INSERT INTO changes(id, at, actor, summary, undo) VALUES(?,?,?,?,?)", this.next(), Date.now(), actor, text, JSON.stringify(undo));
        this.made("changes", changeId);
        return { out, changeId };
      } finally {
        this.undo = outer;
      }
    });
  }

  private update(table: string, id: number, set: Row) {
    const keys = Object.keys(set);
    const was = this.undo && this.get(`SELECT ${keys.join(", ")} FROM ${table} WHERE id = ?`, id), before = was && Object.entries(was).filter(([k, v]) => v !== set[k]);
    if (before?.length) this.undo!.push({ table, id, before: Object.fromEntries(before) });
    this.run(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, ...keys.map((k) => set[k]), id);
  }
  private insert(table: string, cells: Row): number {
    // The number of a folder that was taken back is never given to another one.
    const gone = table === "folders" ? +this.setting("lastFolder", "0") : 0;
    const own = table === "note_versions" ? null : this.next() ?? (gone && Math.max(gone, this.get("SELECT MAX(id) n FROM folders")?.n ?? 0) + 1), row = own ? { id: own, ...cells } : cells;
    const keys = Object.keys(row);
    const id = this.run(`INSERT INTO ${table}(${keys.join(", ")}) VALUES(${keys.map(() => "?").join(", ")})`, ...keys.map((k) => row[k]));
    this.undo?.push({ table, id, before: null });
    this.made(table, id);
    return id;
  }

  changeRows(ids: number[]): ChangeRow[] {
    return ids.length ? this.all(`SELECT * FROM changes WHERE id IN (${ids.map(() => "?").join(", ")}) ORDER BY id`, ...ids).map(asChange) : [];
  }
  changesAfter(id: number): ChangeRow[] { return this.all("SELECT * FROM changes WHERE undone = 0 AND id > ? ORDER BY id", id).map(asChange); }
  noteRow(id: number) { return this.get("SELECT title, lines, folder_id, gone FROM notes WHERE id = ?", id) as Row | undefined; }

  /** Newest changes that can't be taken back any more, so a plain undo goes on to the one before. */
  private stuck = new Set<number>();
  /** What a plain undo takes back. */
  lastChange() { return this.get(`SELECT * FROM changes WHERE undone = 0 AND id NOT IN (${[...this.stuck].join(",")}) ORDER BY id DESC LIMIT 1`); }
  /** Takes back a change, or with `only` just the steps it picks. What was changed again since stays, and like the rest it can still be taken back later. */
  undoLast(id?: number, only?: (u: Undo) => boolean): Back | null {
    const row = id ? this.get("SELECT * FROM changes WHERE id = ? AND undone = 0", id) : this.lastChange();
    if (!row) return null;
    const done = new Set<string>(), kept = new Set<string>();
    this.tx(() => {
      const steps = JSON.parse(row.undo) as Undo[], rest = only ? steps.filter((u) => !only(u)) : [], notes = new Set<number>(), again = this.since(row.id);
      for (const u of steps.filter((u) => !only || only(u)).reverse()) {
        if ("revert" in u) {
          const now = this.get("SELECT text FROM entries WHERE id = ?", u.revert)?.text, key = `entries:${u.revert}`;
          if (!now) continue;
          if (again(key, "text") || (u.now && sha(now) !== u.now)) { kept.add(key); rest.unshift(u); continue; }
          this.editEntry(u.revert, u.text, "undo"); done.add(key);
          continue;
        }
        const key = `${u.table}:${u.id}`;
        // What a note said stays in its history.
        if (u.table === "note_versions") continue;
        if (!u.before) {
          if (u.table === "notes" && again(key, "title", "lines", "folder_id", "gone")) { kept.add(key); rest.unshift(u); continue; }
          // The old name of a folder goes on leading to it for as long as the folder has the newer one.
          const to = u.table === "folders" && this.get("SELECT merged_into m FROM folders WHERE id = ? AND by = 'renamed'", u.id)?.m;
          if (to && again(`folders:${to}`, "name")) { rest.unshift(u); continue; }
          done.add(key);
          // Nothing anybody wrote is ever dropped from the record; undoing its creation hides it.
          if (u.table === "entries") this.setAside(u.id);
          else if (u.table === "notes") this.run("UPDATE notes SET gone = 1 WHERE id = ?", u.id);
          else if (u.table === "folders") this.dropFolder(u.id);
          // Hidden entries may still belong to it, and need it when they come back.
          else if (u.table === "threads" && this.get("SELECT 1 FROM entries WHERE thread_id = ? LIMIT 1", u.id)) continue;
          else this.run(`DELETE FROM ${u.table} WHERE id = ?`, u.id);
          continue;
        }
        const keys = Object.keys(u.before), late = keys.filter((k) => again(key, k)), back = keys.filter((k) => !late.includes(k)), held = late.filter((k) => !WHEN.includes(k));
        if (held.length) { kept.add(key); rest.unshift({ ...u, before: Object.fromEntries(held.map((k) => [k, u.before![k]])) }); }
        if (!back.some((k) => !WHEN.includes(k)) && held.length) continue;
        const cells = back.map((k) => (k === "folder_id" && u.before![k] && !this.get("SELECT 1 FROM folders WHERE id = ?", u.before![k]) ? null : u.before![k]));
        if (back.length) this.run(`UPDATE ${u.table} SET ${back.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, ...cells, u.id);
        done.add(key);
        // A name that only leads elsewhere again holds nothing itself.
        if (u.table === "folders" && back.includes("merged_into") && u.before.merged_into) this.empty(u.id);
        if (u.table === "notes" && back.some((k) => k === "lines" || k === "title")) notes.add(u.id);
      }
      for (const n of notes) this.run("INSERT INTO note_versions(note_id, title, lines, by, at) SELECT id, title, lines, by, ? FROM notes WHERE id = ?", Date.now(), n);
      if (rest.some((u) => !("table" in u) || u.table !== "note_versions")) this.run("UPDATE changes SET undo = ? WHERE id = ?", JSON.stringify(rest), row.id);
      else this.run("UPDATE changes SET undone = 1 WHERE id = ?", row.id);
    });
    if (!kept.size) return { summary: row.summary };
    if (done.size) return { summary: row.summary, said: kept.size === 1 ? tr("{0} of {1} taken back. One was changed again since.", done.size, done.size + 1) : tr("{0} of {1} taken back. {2} were changed again since.", done.size, done.size + kept.size, kept.size) };
    this.stuck.add(row.id);
    return { summary: row.summary, none: true, said: [...kept].every((k) => k.startsWith("notes:")) ? tr("This note was changed again since. Open it to edit.") : tr("That was changed again since, so it stays as it is.") };
  }
  /** Tells which cells of a row were changed again after a change. */
  private since(id: number) {
    const cells = new Map<string, Set<string>>();
    for (const c of this.changesAfter(id)) for (const u of c.undo) {
      const key = "revert" in u ? `entries:${u.revert}` : `${u.table}:${u.id}`, set = cells.get(key) ?? new Set<string>();
      for (const k of "revert" in u ? ["text"] : Object.keys(u.before ?? {})) set.add(k);
      cells.set(key, set);
    }
    return (key: string, ...of: string[]) => of.some((k) => cells.get(key)?.has(k));
  }
  private empty(id: number) { for (const t of ["entries", "threads", "notes"]) this.run(`UPDATE ${t} SET folder_id = NULL WHERE folder_id = ?`, id); }
  /** Takes a folder away, and the names it had before. What was in it becomes unsorted. */
  private dropFolder(id: number) {
    this.empty(id);
    if (id < 2 ** 30) this.setSetting("lastFolder", String(Math.max(this.get("SELECT MAX(id) n FROM folders WHERE id < 1073741824")!.n, +this.setting("lastFolder", "0"))));
    this.run("DELETE FROM folders WHERE merged_into = ? AND by = 'renamed'", id);
    this.run("UPDATE folders SET merged_into = NULL WHERE merged_into = ?", id);
    this.run("DELETE FROM rules WHERE kind = 'folder' AND value = ?", String(id));
    this.run("DELETE FROM folders WHERE id = ?", id);
  }

  changes(limit = 40) {
    return this.all("SELECT id, at, actor, summary, undone FROM changes ORDER BY id DESC LIMIT ?", limit)
      .map((r) => ({ id: r.id, at: r.at, actor: r.actor, summary: told(r.summary), undone: !!r.undone }));
  }

  // ---- settings, rules, log ----

  /** How many entries of each project use any of these words. */
  wordsBy(words: string[]) {
    return new Map(this.all("SELECT e.folder_id f, COUNT(*) n FROM entries_fts JOIN entries e ON e.id = entries_fts.rowid WHERE entries_fts MATCH ? AND e.folder_id IS NOT NULL GROUP BY e.folder_id", words.map((w) => `"${w}"`).join(" OR ")).map((r) => [Number(r.f), Number(r.n)]));
  }
  setting(key: string, fallback = "") { return (this.get("SELECT value FROM settings WHERE key = ?", key)?.value as string) ?? fallback; }
  setSetting(key: string, value: string) {
    this.run("INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
  }

  rules() { return (this.ruleCache ??= this.all("SELECT id, kind, value FROM rules") as any) as { id: number; kind: string; value: string }[]; }
  addRule(kind: "source" | "word" | "folder", value: string) {
    return this.tx(() => this.insert("rules", { kind, value }));
  }
  dropRule(id: number) { this.tx(() => this.run("DELETE FROM rules WHERE id = ?", id)); }
  private keptOut(source: string, text: string, folderId: number | null) {
    return this.rules().some((r) => r.kind === "source" ? r.value === source
      : r.kind === "folder" ? folderId !== null && Number(r.value) === folderId
      : ruled(r.value, text));
  }

  logRequest(agent: string, tool: string, detail: string, entries: number) {
    this.run("INSERT INTO requests(at, agent, tool, detail, entries) VALUES(?,?,?,?,?)", Date.now(), agent, tool, scrub(detail).text.slice(0, 300), entries);
    this.run("DELETE FROM requests WHERE id <= (SELECT MAX(id) FROM requests) - 1000");
  }
  requests(limit = 60) { return this.all("SELECT * FROM requests ORDER BY id DESC LIMIT ?", limit).map((r) => ({ ...r })); }

  // ---- folders ----

  folders(): Folder[] {
    // What the brain already knows doesn't have to be counted again. In the middle of a change it may be behind.
    const known = this.depth ? null : this.brainCache, counts = new Map<number, number>();
    if (known) for (const f of known.folder) counts.set(f, (counts.get(f) ?? 0) + 1);
    else for (const r of this.all(`SELECT e.folder_id f, COUNT(*) n ${FROM} WHERE ${VISIBLE} GROUP BY e.folder_id`)) counts.set(r.f, r.n);
    const rows = this.all("SELECT * FROM folders");
    const old = rows.filter((r) => r.merged_into).map((r) => ({ id: r.id as number, name: r.name as string, now: this.live(r.id) }));
    return rows.filter((r) => !r.merged_into).map((r) => {
      const mine = old.filter((a) => a.now === r.id);
      return { id: r.id, name: r.name, color: r.color, count: counts.get(r.id) ?? 0, aliases: mine.map((a) => a.name).filter((n) => n.toLowerCase() !== r.name.toLowerCase()), ...(mine.length && { was: mine.map((a) => a.id) }) };
    }).sort((a, b) => b.count - a.count || a.id - b.id);
  }

  /** Follows merges to the folder that stands today. */
  live(id: number): number {
    let row = this.get("SELECT id, merged_into FROM folders WHERE id = ?", id);
    for (let hops = 0; row?.merged_into && hops < 20; hops++) row = this.get("SELECT id, merged_into FROM folders WHERE id = ?", row.merged_into);
    return row?.id ?? id;
  }

  /** Exact name first, then a name or alias that contains the words asked for. With `whole` only the name itself, now or before, for what changes something. */
  findFolder(name: string, whole = false): Folder | null {
    const want = name.trim().toLowerCase().replace(/^(?:the|my) /, "").replace(/ (?:folder|project)$/, "");
    if (!want) return null;
    const all = this.folders();
    const exact = all.find((f) => f.name.toLowerCase() === name.trim().toLowerCase());
    if (exact) return exact;
    const names = (f: Folder) => [f.name, ...f.aliases].map((n) => n.toLowerCase()), called = all.find((f) => names(f).includes(want));
    if (called || whole) return called ?? null;
    return all.find((f) => names(f).some((n) => n.startsWith(want)))
      ?? all.find((f) => names(f).some((n) => (n.length > 3 && ` ${want} `.includes(` ${n} `)) || (want.length > 3 && n.includes(want))))
      ?? null;
  }

  /** `own` is for somebody who asks for a new folder: a name that another folder only had before is free again. */
  makeFolder(name: string, by = "you", own = false): number {
    const cut = start(name.trim(), 60), called = this.folderNamed(cut) ? cut : fitting(name);
    if (!called) throw new Error(tr("Give the project a name."));
    const id = this.folderNamed(called), there = id && this.get("SELECT by, merged_into m FROM folders WHERE id = ?", id)!;
    if (there && own && there.m && there.by === "renamed") { this.made("folders", id); this.update("folders", id, { name: called, merged_into: null, by }); return id; }
    if (id) { this.made("folders", this.live(id)); return this.live(id); }
    const used = this.all("SELECT color, COUNT(*) n FROM folders WHERE merged_into IS NULL GROUP BY color");
    const times = COLORS.map((_, i) => used.find((u) => u.color === i)?.n ?? 0);
    const color = times.indexOf(Math.min(...times));
    return this.tx(() => this.insert("folders", { name: called, color, by, created: Date.now() }));
  }
  /** The folder with just this name, and else the one that had it before. The database itself only knows that English letters come in two sizes. */
  folderNamed(name: string): number | null { return this.all("SELECT id, name FROM folders ORDER BY merged_into IS NOT NULL, id").find((f) => same(f.name, name.trim()))?.id ?? null; }
  renameFolder(id: number, name: string, leads = true) {
    const now = fitting(name);
    if (!now) throw new Error(tr("Give the project a name."));
    this.tx(() => {
      const was = this.get("SELECT name, color FROM folders WHERE id = ?", id);
      this.update("folders", id, { name: now });
      // The old name keeps leading here, as after a merge. The next message of a chat would make the old folder again.
      if (leads && was && !same(was.name, now) && !this.all("SELECT name FROM folders WHERE merged_into = ?", id).some((f) => same(f.name, was.name))) {
        this.insert("folders", { name: was.name, color: was.color, merged_into: id, by: "renamed", created: Date.now() });
      }
    });
  }
  recolorFolder(id: number, color: number) { this.tx(() => this.update("folders", id, { color })); }

  mergeFolders(from: number, into: number) {
    if (from === into) throw new Error(tr("Those are already the same project."));
    this.tx(() => {
      for (const r of this.all("SELECT id FROM entries WHERE folder_id = ?", from)) this.update("entries", r.id, { folder_id: into });
      for (const r of this.all("SELECT id FROM threads WHERE folder_id = ?", from)) this.update("threads", r.id, { folder_id: into });
      for (const r of this.all("SELECT id FROM notes WHERE folder_id = ?", from)) this.update("notes", r.id, { folder_id: into });
      this.update("folders", from, { merged_into: into });
    });
  }

  file(ids: number[], folderId: number | null) {
    this.tx(() => ids.forEach((id) => this.update("entries", id, { folder_id: folderId })));
  }
  fileThread(threadId: number, folderId: number | null, auto = false) {
    this.tx(() => {
      const was = this.get("SELECT folder_id FROM threads WHERE id = ?", threadId);
      this.update("threads", threadId, { folder_id: folderId, auto: auto ? 1 : 0 });
      // Entries someone filed one by one keep their place.
      for (const r of this.all("SELECT id FROM entries WHERE thread_id = ? AND +folder_id IS ?", threadId, was?.folder_id ?? null)) {
        this.update("entries", r.id, { folder_id: folderId });
      }
    });
  }

  // ---- threads ----

  thread(source: string, sourceId: string, title = ""): number {
    const row = this.get("SELECT id FROM threads WHERE source = ? AND source_id = ?", source, sourceId);
    const id: number = row?.id ?? this.run("INSERT INTO threads(id, source, source_id, title) VALUES(?,?,?,?)", this.next(), source, sourceId, start(scrub(title).text, 160));
    this.made("threads", id);
    return id;
  }
  threadRow(id: number) { return this.get("SELECT * FROM threads WHERE id = ?", id); }
  titleThread(id: number, title: string) { this.run("UPDATE threads SET title = ? WHERE id = ?", start(scrub(title).text, 160), id); }
  /** Every wording an entry has had, where it was not erased. */
  private wordings(id: number): string[] { return this.all("SELECT text FROM versions WHERE entry_id = ? AND text IS NOT NULL", id).map((v) => v.text); }
  /** Gives a chat the name it has elsewhere. Without one it is called by the first thing asked in it that may be read. */
  nameThread(id: number, title = "", anew = false) {
    const was = (this.threadRow(id)?.title as string) ?? "";
    let name = start(scrub(title).text, 160);
    // Of an erased entry nobody knows any more what it said, so a name from elsewhere may give it away.
    if (name && this.all("SELECT id, text FROM entries WHERE thread_id = ? AND private <> 0", id).some((e) => !e.text || this.wordings(e.id).some((w) => calledBy(name, w)))) name = "";
    if (!name && was && !anew) return;
    name ||= this.firstWords(id);
    if (name !== was) this.update("threads", id, { title: name });
  }
  private firstWords(thread: number): string { return start(flat(this.get("SELECT text FROM entries WHERE thread_id = ? AND private = 0 AND text <> '' ORDER BY speaker <> 'me', ts, id LIMIT 1", thread)?.text ?? ""), 80); }
  /** A chat called by the words of an entry that was just hidden gets another name. */
  hushTitle(entryId: number) {
    const t = this.get("SELECT t.id, t.title FROM entries e JOIN threads t ON t.id = e.thread_id WHERE e.id = ?", entryId);
    if (t?.title && this.wordings(entryId).some((w) => calledBy(t.title, w))) this.nameThread(t.id, "", true);
  }
  /** The same for chats whose entries were hidden or erased by an older version. */
  mendTitles() {
    this.tx(() => {
      for (const t of this.all("SELECT DISTINCT t.id, t.title FROM threads t JOIN entries e ON e.thread_id = t.id WHERE e.private <> 0 AND t.title <> ''")) {
        const hid = this.all("SELECT id, text FROM entries WHERE thread_id = ? AND private <> 0", t.id), gone = hid.filter((e) => !e.text);
        const said = hid.some((e) => this.wordings(e.id).some((w) => calledBy(t.title, w)))
          // Of erased words only the seal is left. It tells a short text, and a long one filled a name to its last letter.
          || gone.some((e) => this.get("SELECT 1 FROM versions WHERE entry_id = ? AND body_hash = ?", e.id, sha(t.title)))
          || (gone.length > 0 && t.title.length >= 79 && t.title.length <= 80 && !this.all("SELECT text FROM entries WHERE thread_id = ? AND private = 0", t.id).some((e) => calledBy(t.title, e.text)));
        if (said) this.nameThread(t.id, "", true);
      }
    });
  }
  /** Chats that nobody has filed on purpose yet. One with anything private in it is left out whole. */
  waitingChats(): { id: number; title: string; text: string }[] {
    return this.all(`SELECT t.id, t.title, (SELECT substr(x.text, 1, 500) FROM entries x WHERE x.thread_id = t.id AND x.text <> '' ORDER BY x.speaker <> 'me', x.ts, x.id LIMIT 1) text
      FROM threads t WHERE t.auto = 1 AND t.mine = 1 AND (t.source IN ('claude', 'chatgpt', 'gemini') OR (t.source IN ${CHATS} AND t.folder_id IS NULL))
      AND EXISTS (SELECT 1 FROM entries e WHERE e.thread_id = t.id AND e.text <> '') AND NOT EXISTS (SELECT 1 FROM entries e WHERE e.thread_id = t.id AND e.private <> 0)
      ORDER BY t.id`).map((r) => ({ id: r.id as number, title: (r.title as string) ?? "", text: (r.text as string) ?? "" }));
  }
  hasFrom(source: string): number { return this.get("SELECT EXISTS(SELECT 1 FROM threads WHERE source = ? AND source_id NOT LIKE 'live:%') n", source)!.n as number; }
  /** How much was said to assistants in each folder. */
  folderChats(): { id: number; name: string; mine: number; chars: number }[] {
    return this.all(`SELECT f.id, f.name, SUM(e.speaker = 'me') mine, SUM(MIN(LENGTH(e.text), 420) + 14) chars ${FROM} JOIN folders f ON f.id = e.folder_id
      WHERE ${VISIBLE} AND e.source IN ${CHATS} GROUP BY f.id ORDER BY mine DESC`).map((r) => ({ id: r.id as number, name: r.name as string, mine: r.mine as number, chars: r.chars as number }));
  }
  chatsSince(folderId: number, entryId: number): number {
    return this.get(`SELECT COUNT(*) n ${FROM} WHERE ${VISIBLE} AND e.folder_id = ? AND e.id > ? AND e.speaker = 'me' AND e.source IN ${CHATS}`, folderId, entryId)!.n as number;
  }
  /** One folder's chats, newest first, each in the order it was said. */
  folderTalks(folderId: number): { title: string; entries: { id: number; ts: number; speaker: string; text: string }[] }[] {
    const talks = new Map<number, { title: string; entries: { id: number; ts: number; speaker: string; text: string }[] }>();
    for (const r of this.all(`SELECT e.id, e.ts, e.speaker, substr(e.text, 1, 900) text, e.thread_id, t.title ${FROM} WHERE ${VISIBLE} AND e.folder_id = ? AND e.source IN ${CHATS} AND e.thread_id IS NOT NULL ORDER BY e.ts, e.id`, folderId)) {
      if (!talks.has(r.thread_id)) talks.set(r.thread_id, { title: r.title ?? "", entries: [] });
      talks.get(r.thread_id)!.entries.push({ id: r.id, ts: r.ts, speaker: r.speaker, text: r.text });
    }
    return [...talks.values()].sort((a, b) => b.entries.at(-1)!.ts - a.entries.at(-1)!.ts);
  }
  setMine(threadId: number, mine: boolean) { this.tx(() => this.update("threads", threadId, { mine: mine ? 1 : 0 })); }
  threadIds(threadId: number): number[] { return this.all(`SELECT e.id ${FROM} WHERE e.thread_id = ? AND ${VISIBLE} ORDER BY e.ts, e.id`, threadId).map((r) => r.id); }
  threadEntries(threadId: number) { return this.entries(this.threadIds(threadId)); }

  // ---- entries ----

  /** Adds an entry, or a new version when the same source item comes back changed. Returns null if nothing was kept. */
  add(n: NewEntry): { id: number; fresh: boolean } | null {
    const text = clean(n.text);
    const folderId = n.folderId ?? null;
    if (!text || (!n.kept && this.keptOut(n.source, text, folderId))) return null;
    return this.tx(() => {
      const old = n.sourceId ? this.get("SELECT id, text, private FROM entries WHERE source = ? AND source_id = ?", n.source, n.sourceId) : undefined;
      if (old) {
        const back = old.private === BACK;
        if (back) this.setPrivate(old.id, false);
        if (!old.text || old.text === text || this.corrected(old.id, text, n.source !== "folder" && n.source !== "file")) return back ? { id: old.id, fresh: true } : null;
        this.editEntry(old.id, text, n.author ?? "you");
        return { id: old.id, fresh: false };
      }
      const author = n.author ?? (n.speaker === "me" ? "You" : n.speaker === "ai" ? "Assistant" : "Someone else");
      const id = this.insert("entries", {
        source: n.source, source_id: n.sourceId ?? null, thread_id: n.threadId ?? null, kind: n.kind ?? "message",
        speaker: n.speaker, author, ts: Math.round(n.ts), added: Date.now(), folder_id: folderId, text,
        tags: (n.tags ?? guessTags(text)).join(","),
      });
      this.run("INSERT INTO entries_fts(rowid, text) VALUES(?,?)", id, text);
      this.seal(id, 1, text, author);
      return { id, fresh: true };
    });
  }

  /** Whether somebody reworded it here, and what comes in is only an older wording, or a chat, which never changes where it was held. */
  private corrected(id: number, text: string, chat: boolean): boolean {
    const v = this.get("SELECT n, editor, at FROM versions WHERE entry_id = ? ORDER BY n DESC LIMIT 1", id)!;
    if (v.n === 1 || !(chat || this.get("SELECT 1 FROM versions WHERE entry_id = ? AND body_hash = ?", id, sha(text)))) return false;
    // Only what is done here leaves a change behind.
    return v.editor === "undo" || !!this.get("SELECT 1 FROM changes WHERE undone = 0 AND at BETWEEN ? AND ? AND undo LIKE ?", v.at, v.at + 10_000, `%"revert":${id},%`);
  }

  private seal(entryId: number, n: number, text: string | null, editor: string, bodyHash = sha(text ?? "")) {
    const prev = this.get("SELECT hash FROM versions ORDER BY seq DESC LIMIT 1")?.hash ?? "dotmind";
    const at = Date.now();
    this.run("INSERT INTO versions(entry_id, n, text, editor, at, body_hash, hash) VALUES(?,?,?,?,?,?,?)",
      entryId, n, text, editor, at, bodyHash, sha([prev, entryId, n, editor, at, bodyHash].join("|")));
  }

  editEntry(id: number, raw: string, editor: string) {
    const { text } = scrub(raw.trim());
    if (!text) throw new Error(tr("An entry can't be empty."));
    this.tx(() => {
      const row = this.get("SELECT text, version FROM entries WHERE id = ?", id);
      if (!row) throw new Error(tr("There is no entry e{0}.", id));
      if (!row.text) throw new Error(tr("That entry was erased."));
      if (row.text === text) return;
      this.undo?.push({ revert: id, text: row.text, now: sha(text) });
      const n = this.get("SELECT MAX(n) n FROM versions WHERE entry_id = ?", id)!.n + 1;
      this.run("UPDATE entries SET text = ?, version = ? WHERE id = ?", text, n, id);
      this.run("DELETE FROM entries_fts WHERE rowid = ?", id);
      this.run("INSERT INTO entries_fts(rowid, text) VALUES(?,?)", id, text);
      this.seal(id, n, text, editor);
    });
  }

  /** Says who wrote the notes in a followed folder. */
  creditFolder(path: string, speaker: Speaker) {
    const under = `${path.replace(/[\\/]+$/, "")}${path.includes("\\") ? "\\" : "/"}`;
    this.run("UPDATE entries SET speaker = ?, author = ? WHERE source = 'folder' AND substr(source_id, 1, ?) = ?",
      speaker, speaker === "me" ? "You" : "Assistant", under.length, under);
  }

  /** Forgets the words for good, wherever the record has them. The seal stays, so the chain still checks out around the gap. */
  erase(id: number) {
    const e = this.get("SELECT ts, text, thread_id FROM entries WHERE id = ?", id);
    if (!e) return;
    const said = [e.text as string, ...this.wordings(id)];
    const sums = this.all("SELECT body_hash h FROM versions WHERE entry_id = ?", id).map((v) => v.h as string);
    this.tx(() => {
      this.run("UPDATE entries SET text = '', tags = '', private = 1 WHERE id = ?", id);
      this.run("UPDATE versions SET text = NULL WHERE entry_id = ?", id);
      this.run("DELETE FROM entries_fts WHERE rowid = ?", id);
      this.unsay(id, e.thread_id, said);
    });
    this.scour();
    this.forgot(e.ts, sums);
  }
  /** Empties the log beside the record, which may still hold words that were taken out of it. */
  scour() { this.wipe = true; if (!this.depth) this.tx(() => {}); }
  /** Erases in a copy what was erased in the record. */
  eraseLike(ts: number, sums: string[]) {
    for (const e of this.all("SELECT id FROM entries WHERE ts = ? AND text <> ''", ts)) if (this.all("SELECT body_hash h FROM versions WHERE entry_id = ?", e.id).some((v) => sums.includes(v.h))) this.erase(e.id);
  }

  /** Remembers something that was forgotten elsewhere and never came here, so a device that still has it can't bring it back. */
  bury(e: Row, sums: string[]): number | null {
    if (!sums.length) return null;
    return this.tx(() => {
      const names = e.source_id ? [e.source_id, `${e.source_id}#~${sums[0].slice(0, 10)}`] : [null], name = names.find((n) => !n || !this.get("SELECT 1 FROM entries WHERE source = ? AND source_id = ?", e.source, n));
      if (name === undefined) return null;
      const id = this.insert("entries", { source: e.source, source_id: name, kind: e.kind, speaker: e.speaker, author: e.author, ts: e.ts, added: e.added, text: "", private: 1 });
      sums.forEach((h, i) => this.seal(id, i + 1, null, e.author, h));
      return id;
    });
  }

  /** Tells whether a text gives away what was erased: with a word that now stands nowhere else, or four in a row.
   *  A line that doesn't say where it is from needs more than one such word, or a number. It may well be about something else. */
  private traces(said: string[]): (text: string, loose?: boolean) => boolean {
    const cut = (t: string) => (t.toLowerCase().match(WORD) ?? []), runs = (w: string[]) => w.slice(3).map((_, i) => w.slice(i, i + 4).join(" "));
    const all = said.map((t) => cut(t).slice(0, 40_000)), four = new Set(all.flatMap(runs));
    const lost = new Set([...new Set(all.flat())].filter((w) => w.length > 2 && !isStop(w)).slice(0, 4000).filter((w) => !this.knows(`"${w}"`)));
    return (text, loose) => {
      const w = cut(text), hit = [...new Set(w)].filter((x) => lost.has(x));
      return runs(w).some((x) => four.has(x)) || (loose ? hit.some((x) => /\d/.test(x)) || (hit.length > 1 && hit.length * 2 >= new Set(w.filter((x) => !isStop(x))).size) : !!hit.length);
    };
  }
  /** Takes the words of an erased entry out of everything that was written because of it. Lines you wrote yourself stay. */
  private unsay(id: number, thread: number | null, said: string[]) {
    const tells = this.traces(said), names = (title: unknown) => typeof title === "string" && (tells(title) || said.some((w) => calledBy(title, w)));
    const without = (json: string) => {
      const lines = JSON.parse(json) as NoteLine[], left = lines.filter((l) => l.by?.startsWith("You") || !((l.cites ?? []).includes(id) && (l.cites.length === 1 || tells(l.text))) && !(l.cites?.length ? false : tells(l.text, true) && !this.said(l.text)));
      return JSON.stringify(left.map((l) => ((l.cites ?? []).includes(id) ? { ...l, cites: l.cites.filter((c) => c !== id) } : l)));
    };
    for (const t of ["notes", "note_versions"]) for (const r of this.all(`SELECT id, lines FROM ${t} WHERE lines IS NOT NULL`)) { const now = without(r.lines); if (now !== r.lines) this.run(`UPDATE ${t} SET lines = ? WHERE id = ?`, now, r.id); }
    for (const c of this.all("SELECT id, summary, undo, undone FROM changes")) {
      const undo = JSON.parse(c.undo) as Undo[];
      // Undo records hold old rows, which would keep a copy of what was just forgotten.
      const kept = undo.filter((u) => "revert" in u ? u.revert !== id : !(u.table === "entries" && u.id === id) && !(u.table === "threads" && names(u.before?.title))).map((u) => ("table" in u && typeof u.before?.lines === "string" ? { ...u, before: { ...u.before, lines: without(u.before.lines) } } : u));
      const summary = /[“”„«»‹›"]/.test(c.summary) && tells(c.summary) ? (["Kept", tr("Kept “{0}”").split("{0}")[0]].some((w) => w && c.summary.startsWith(w)) ? tr("Kept something that was erased since") : tr("Changed something that was erased since")) : c.summary, now = JSON.stringify(kept);
      if (now !== c.undo || summary !== c.summary) this.run("UPDATE changes SET undo = ?, summary = ?, undone = ? WHERE id = ?", now, summary, undo.length && !kept.length ? 1 : c.undone, c.id);
    }
    for (const r of this.all("SELECT id, detail FROM requests")) if (r.detail && tells(r.detail)) this.run("UPDATE requests SET detail = '' WHERE id = ?", r.id);
    const title = thread && this.get("SELECT title FROM threads WHERE id = ?", thread)?.title;
    if (title) { const next = this.firstWords(thread); if (!next || names(title)) this.titleThread(thread, next); }
    // That one of its lines was put off, or was never a loose end.
    try {
      const s = JSON.parse(this.setting("ends", "")), its = (k: string) => k === `e${id}` || k.startsWith(`e${id}|`), all = Object.keys(s.later).length + s.no.length;
      for (const k of Object.keys(s.later)) if (its(k)) delete s.later[k];
      s.no = s.no.filter((k: string) => !its(k));
      if (Object.keys(s.later).length + s.no.length < all) this.setSetting("ends", JSON.stringify(s));
    } catch { /* there are none */ }
    try {
      const s = JSON.parse(this.setting("swings", "")), its = (k: string) => k.split("|").includes(String(id)), n = s.kept.length + s.seen.length + s.no.length;
      for (const k of ["seen", "no"]) s[k] = s[k].filter((x: string) => !its(x));
      s.kept = s.kept.filter((k: Row) => !its(k.key));
      if (s.kept.length + s.seen.length + s.no.length < n) this.setSetting("swings", JSON.stringify(s));
    } catch { /* there are none */ }
    // What an AI made of it: connections, and notes that wait to be looked over.
    try {
      const s = JSON.parse(this.setting("next", "")), tied = (k: Row) => [k.told?.a, k.told?.b].some((l) => l?.includes(id)) || tells([k.told?.say, ...(k.next ?? []).map((q: unknown) => JSON.stringify(q))].join("\n"));
      for (const k of s.kept) { if (tied(k)) { delete k.told; k.next = []; } for (const side of [k.a, k.b]) if (side.threadId && tells(side.name)) side.name = ""; }
      this.setSetting("next", JSON.stringify(s));
    } catch { /* there are none */ }
    try { const list = JSON.parse(this.setting("checks", "")) as Row[]; this.setSetting("checks", JSON.stringify(list.filter((c) => !new RegExp(`\\b${id}\\b`).test(JSON.stringify(c)) && !tells(JSON.stringify(c))))); } catch { /* there are none */ }
  }
  /** Whether an entry that is still here says this too. */
  private said(text: string) { const w = text.toLowerCase().match(WORD) ?? []; return !!w.length && this.knows(`"${w.join(" ")}"`); }

  /** Work for a quiet moment. Clears the index of what older versions left in it, and keeps one wording a day of files that are followed. */
  tidy() {
    if (this.setting("tidied") !== "1") { this.run("INSERT INTO entries_fts(entries_fts) VALUES('optimize')"); this.setSetting("tidied", "1"); }
    this.tx(() => this.run(`UPDATE versions SET text = NULL WHERE text IS NOT NULL AND seq IN (SELECT v.seq FROM versions v JOIN entries e ON e.id = v.entry_id WHERE e.source = 'folder' AND v.n > 1 AND v.n < e.version AND v.at < ?
      AND EXISTS (SELECT 1 FROM versions w WHERE w.entry_id = v.entry_id AND w.n > v.n AND w.at / 86400000 = v.at / 86400000))`, Date.now() - 86400000));
  }
  /** Moves a great many rows of the index. Wiping each one by itself takes ten times as long, so what they leave behind goes all at once at the end. */
  reindex(fn: () => void) {
    const wipes = (on: number) => this.run("INSERT INTO entries_fts(entries_fts, rank) VALUES('secure-delete', CAST(? AS INTEGER))", on);
    this.tx(() => { wipes(0); fn(); wipes(1); this.run("INSERT INTO entries_fts(entries_fts) VALUES('optimize')"); });
  }
  /** Whether the file is sound all through. */
  sound() { try { return Object.values(this.get("PRAGMA quick_check(1)") ?? {})[0] === "ok"; } catch { return false; } }

  /** Hides an entry until the same one comes in again. */
  setAside(id: number) { this.run("UPDATE entries SET private = ? WHERE id = ? AND private = 0", BACK, id); this.hushTitle(id); }
  setPrivate(id: number, on: boolean) {
    this.tx(() => {
      this.update("entries", id, { private: on ? 1 : 0 });
      if (on) return this.hushTitle(id);
      const t = this.get("SELECT t.id, t.title FROM entries e JOIN threads t ON t.id = e.thread_id WHERE e.id = ?", id);
      if (t && (!t.title || this.all("SELECT text FROM entries WHERE thread_id = ? AND private = 0", t.id).some((e) => calledBy(t.title, e.text)))) this.nameThread(t.id, "", true);
    });
  }

  tag(ids: number[], tag: string, on = true) {
    this.tx(() => ids.forEach((id) => {
      const row = this.get("SELECT tags FROM entries WHERE id = ?", id);
      if (!row) return;
      const tags = new Set(row.tags.split(",").filter(Boolean));
      if (on) tags.add(tag); else tags.delete(tag);
      this.update("entries", id, { tags: [...tags].join(",") });
    }));
  }

  private toEntry(r: Row): Entry {
    return {
      id: r.id, threadId: r.thread_id, threadTitle: r.title ?? null, source: r.source, kind: r.kind, speaker: r.speaker,
      author: r.author, ts: r.ts, folderId: r.folder_id, text: r.text, version: r.version, private: !!r.private,
      tags: r.tags ? r.tags.split(",") : [],
    };
  }

  /** hidden: also return private and not-mine entries, for the person at the window only. */
  entry(id: number, hidden = false): Entry | null {
    const r = this.get(`SELECT e.*, t.title ${FROM} WHERE e.id = ?${hidden ? "" : ` AND ${VISIBLE}`}`, id);
    return r ? this.toEntry(r) : null;
  }
  entries(ids: number[]): Entry[] { return ids.flatMap((id) => this.entry(id) ?? []); }

  history(id: number) {
    return this.all("SELECT n, text, editor, at, hash FROM versions WHERE entry_id = ? AND text IS NOT NULL ORDER BY n DESC", id).map((r) => ({ ...r }));
  }

  private where(f: Filter): { sql: string; args: any[] } {
    const parts = [VISIBLE];
    const args: any[] = [];
    if (f.folders?.length) { const own = f.folders.filter(Boolean), at = `e.folder_id IN (${own.map(() => "?").join(",")})`; parts.push(own.length === f.folders.length ? at : own.length ? `(e.folder_id IS NULL OR ${at})` : "e.folder_id IS NULL"); args.push(...own); }
    if (f.period) { parts.push("e.ts BETWEEN ? AND ?"); args.push(f.period.from, f.period.to); }
    if (f.speaker) { parts.push("e.speaker = ?"); args.push(f.speaker); }
    return { sql: parts.join(" AND "), args };
  }

  list(f: Filter, limit = 200, offset = 0, newestFirst = true): Entry[] {
    const w = this.where(f);
    return this.db.prepare(`SELECT e.*, t.title ${FROM} WHERE ${w.sql} ORDER BY e.ts ${newestFirst ? "DESC" : "ASC"}, e.id LIMIT ? OFFSET ?`)
      .all(...w.args, limit, offset).map((r) => this.toEntry(r as Row));
  }
  count(f: Filter): number {
    const w = this.where(f);
    return (this.db.prepare(`SELECT COUNT(*) n ${FROM} WHERE ${w.sql}`).get(...w.args) as Row).n;
  }

  /** Best matches first. Every word is wanted; if nothing has them all, any will do. */
  search(query: string, f: Filter = {}, limit = 30): Entry[] { return this.entries(this.seek(query, f, limit).ids); }

  /** The same with everything the search window wants to know, and a limit of Infinity counts them all. With `typing` the last word may be only begun and slips are put right, the last word's once the typing `rested`. Nobody else gets another word than they asked for. */
  seek(query: string, f: Filter = {}, limit = 30, typing = false, rested = true): Sought {
    const { terms, whole, fixed, unsure } = this.reading(query, typing, rested), none = { ids: [], rows: [], more: [], terms, every: false, whole: false };
    if (!terms.length) return none;
    const w = this.where(f), inside = terms.flatMap((t) => t.inside ?? []);
    for (const x of inside) { w.sql += " AND instr(lower(e.text), ?)"; w.args.push(x); }
    // Only numbers are sorted. The words of thousands of entries would be carried along for nothing.
    const go = (match: string, most: number) => (limit === Infinity && !inside.length && !Object.keys(f).length ? this.wide(match) : this.db.prepare(`SELECT e.id, e.thread_id AS thread, e.ts FROM entries_fts JOIN entries e ON e.id = entries_fts.rowid
      LEFT JOIN threads t ON t.id = e.thread_id WHERE entries_fts MATCH ? AND ${w.sql} ORDER BY bm25(entries_fts), e.id LIMIT ?`).all(match, ...w.args, Math.min(most, 1e9)) as unknown as Hit[]);
    const all = (loose: boolean) => terms.map((t) => (loose && t.begun) || t.match);
    let rows = go(all(false).join(" AND "), limit), more: Hit[] = [];
    let every = !!rows.length;
    // "pain" itself comes first, then what may become of it.
    if (rows.length < Math.min(limit, 12) && terms.some((t) => t.begun)) { const had = new Set(rows.map((r) => r.id)); more = go(all(true).join(" AND "), 40).filter((r) => !had.has(r.id)); }
    if (!rows.length && !more.length && terms.length > 1) rows = go(all(true).join(" OR "), Math.min(limit, 200));
    if (!rows.length && !more.length && UNSPACED.test(query)) {
      rows = this.db.prepare(`SELECT e.id, e.thread_id AS thread, e.ts ${FROM} WHERE ${w.sql} AND ${terms.map(() => "instr(lower(e.text), ?)").join(" AND ")} ORDER BY e.ts DESC, e.id LIMIT ?`).all(...w.args, ...terms.map((t) => t.text), Math.min(limit, 1e9)) as unknown as Hit[];
      every = !!rows.length;
    }
    return { ids: [...rows, ...more].slice(0, limit).map((r) => r.id), rows, more, terms, every, whole: every && whole, ...(fixed && { fixed }), ...(unsure && { unsure }) };
  }

  private spot: { of: BrainData; at: Map<number, number> } | null = null;
  /** Every entry with these words. What may be seen is known already, so a word that is everywhere is counted without opening one. */
  private wide(match: string): Hit[] {
    const d = this.brain(), from = "FROM entries_fts WHERE entries_fts MATCH ?";
    if (this.spot?.of !== d) this.spot = { of: d, at: new Map(d.ids.map((id, i) => [id, i])) };
    // One long line of numbers is read much faster than thousands of rows.
    let ids: number[] = JSON.parse(this.get(`SELECT json_group_array(rowid) j ${from}`, match)!.j as string);
    // So common a word makes no entry fit better than another. Then the newest come first.
    const common = ids.length > 4000;
    if (!common) ids = this.all(`SELECT rowid AS id ${from} ORDER BY bm25(entries_fts), rowid`, match).map((r) => r.id);
    const out: Hit[] = [];
    for (const id of common ? ids.reverse() : ids) { const i = this.spot.at.get(id); if (i !== undefined) out.push({ id, thread: d.thread[i] || null, ts: d.ts[i] }); }
    return common ? out.sort((a, b) => b.ts - a.ts) : out;
  }

  /** What a query asks for: each word whole where the record knows it, else what starts with it, else the word that was probably meant. */
  private reading(query: string, typing: boolean, rested: boolean): { terms: Term[]; whole: boolean; fixed?: Sought["fixed"]; unsure?: boolean } {
    // The index keeps "Anna's" as two words, so what stands in quotes stays as it is.
    const q = query.normalize("NFC").replace(/[“”„]/g, '"').replace(/"[^"]*"?|(?<![\p{L}\p{N}])\p{L}+n['’]t(?!\p{L})|['’](?:s|t|re|ve|ll|d|m)(?![\p{L}\p{N}])/giu, (m) => (m[0] === '"' ? m : " ".repeat(m.length)));
    const cut = (from: string) => [...from.matchAll(/"([^"]*)("?)|[\p{L}\p{N}\p{M}]+/gu)].map((m) => ({ at: m.index, end: m.index + m[0].length, quoted: m[1] !== undefined, open: m[2] === "", said: m[1]?.trim() ?? m[0], text: m[1] === undefined ? m[0] : (m[1].match(WORD) ?? []).join(" ") })).filter((b) => b.text), bits = cut(q).length ? cut(q) : cut(query);
    const says = bits.filter((b) => b.quoted || (!isStop(b.text.toLowerCase()) && (b.text.length > 1 || !/^[a-z]$/i.test(b.text)))), use = says.length ? says : bits;
    let whole = use.length === bits.length, unsure = false, fixed: Sought["fixed"];
    const terms = use.map((b): Term => {
      const is = `"${b.text}"`, start = `${is}*`, last = typing && b.end === q.trimEnd().length && q.trimEnd() === q && (!b.quoted || b.open), said = b.said, text = b.text.toLowerCase();
      if (this.knows(is)) return { text, said, kind: b.quoted ? "phrase" : "whole", match: is, ...(last && { begun: start }) };
      if (b.quoted && !last) return { text, said, kind: "phrase", match: is };
      whole = false;
      if ((last || b.text.length > 2 || /[^\x00-\x7f]/.test(b.text)) && this.knows(start)) return { text, said, kind: "start", match: start };
      if (b.quoted) return { text, said, kind: "phrase", match: is };
      // The record keeps "painting" as "paint", so "paintin" on the way there starts nothing.
      const stub = last && b.text.match(/^(.{3,}?)(?:i|in|ie|at|ati|atio|iv|abl|ibl|m|me|men|n|ne|nes|f|fu|l|e)$/i)?.[1];
      if (stub && this.get(`SELECT 1 ${HITS} AND instr(lower(e.text), ?) LIMIT 1`, `"${stub}"*`, text)) return { text, said, kind: "start", match: `"${stub}"*`, inside: text };
      if (last && !rested) unsure = true;
      const meant = typing && !(last && !rested) && this.meant(text);
      if (!meant) return { text, said, kind: "whole", match: is };
      fixed = { from: b.text, to: query.slice(0, b.at) + meant + query.slice(b.end), as: `${query.slice(0, b.at)}"${b.text}"${query.slice(b.end)}` };
      return { text: meant, said: meant, kind: "whole", match: `"${meant}"` };
    });
    return { terms, whole, fixed, unsure };
  }
  private knows(match: string) { return !!this.get(`SELECT 1 ${HITS} LIMIT 1`, match); }

  /** The nearest word that the record does have, for each one of these that it hasn't. */
  nearest(query: string): string[] { return (query.match(WORD) ?? []).filter((w) => !isStop(w.toLowerCase()) && !this.knows(`"${w}"*`)).flatMap((w) => this.meant(w.toLowerCase()) ?? []); }

  private heard: { of: BrainData; by: Map<string, { term: string; doc: number }[]> } | null = null;
  /** The word that was meant by a slip. Never for a short one, a number, or a word that a note or a project uses. */
  private meant(word: string): string | null {
    const w = bare(word), of = this.brain();
    if (!/^\p{L}{5,}$/u.test(w) || this.get("SELECT 1 FROM notes WHERE gone = 0 AND (instr(lower(title), ?1) OR instr(lower(lines), ?1)) UNION ALL SELECT 1 FROM folders WHERE instr(lower(name), ?1) LIMIT 1", word)) return null;
    if (this.heard?.of !== of) this.heard = { of, by: new Map() };
    const first = String.fromCodePoint(w.codePointAt(0)!), most = w.length > 7 ? 2 : 1;
    let list = this.heard.by.get(first);
    if (!list) {
      this.db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS temp.heard USING fts5vocab(main, entries_fts, 'row')");
      list = this.all("SELECT term, doc FROM temp.heard WHERE term >= ? AND term < ?", first, String.fromCodePoint(first.codePointAt(0)! + 1)).filter((r) => r.term.length > 3) as { term: string; doc: number }[];
      this.heard.by.set(first, list);
    }
    // The list holds words without their endings, so it only says where to look. What was written there decides.
    const ends = [w, w.replace(/y$/, "i"), w.replace(/e?s$|ing$|ed$|e$/, "")];
    const near = list.map((r) => ({ ...r, off: Math.min(...ends.map((x) => slip(x, r.term, most))) })).filter((r) => r.off <= most).sort((a, b) => a.off - b.off || b.doc - a.doc).slice(0, 6);
    const forms = new Map<string, number>();
    for (const r of near) {
      const note = (x: string) => forms.set(x.toLowerCase(), (forms.get(x.toLowerCase()) ?? 0) + r.doc), is = new RegExp(`(?<![\\p{L}\\p{N}])${r.term.replace(/i$/, "[iy]")}\\p{L}*`, "iu");
      const seen = this.all(`SELECT e.text t ${HITS} LIMIT 12`, `"${r.term}"*`).map((h) => (h.t as string).match(is)?.[0]);
      for (const x of seen) if (x) note(x);
      // Written with an accent, or kept under a stem it doesn't start with. Then the index has to read all of it.
      if (!seen.some(Boolean)) for (const h of this.all(`SELECT highlight(entries_fts, 0, char(2), char(3)) h ${HITS} LIMIT 3`, `"${r.term}"*`)) for (const m of h.h.matchAll(/\x02([^\x03]+)\x03/g)) note(m[1]);
    }
    // "harpo" is on its way to something longer than "harp".
    // What people jump to most are projects and notes, and their names may be written nowhere else.
    for (const r of this.all("SELECT name FROM folders WHERE merged_into IS NULL UNION ALL SELECT title FROM notes WHERE gone = 0")) for (const x of (r.name as string).toLowerCase().match(WORD) ?? []) if (x.length > 3 && bare(x)[0] === first && !forms.has(x)) forms.set(x, 1);
    const fits = [...forms].map(([x, n]) => ({ x, n, off: slip(w, bare(x), most) })).filter((x) => likely(w, bare(x.x)) && !(w.startsWith(bare(x.x)) && w.at(-1) !== w.at(-2)));
    return fits.sort((a, b) => a.off - b.off || b.n - a.n)[0]?.x ?? null;
  }
  /** The words of an entry with the found ones between two marks. A number is handed over as a decimal, and the index of words overlooks `rowid = 7.0`. */
  marked(id: number, terms: Term[]): string {
    return (this.get("SELECT highlight(entries_fts, 0, char(2), char(3)) h FROM entries_fts WHERE entries_fts MATCH ? AND rowid BETWEEN ? AND ?", terms.map((t) => t.begun ?? t.match).join(" OR "), id, id)?.h as string) ?? "";
  }

  /** Every note that came from a file, and where that file is. A place outside the folders you follow here came from elsewhere, and is never opened. */
  files(): { id: number; path: string }[] {
    let under: string[] = [];
    try { under = (JSON.parse(this.setting("follow", "[]")) as { path: string }[]).map((f) => `${f.path.replace(/[\\/]+$/, "")}${f.path.includes("\\") ? "\\" : "/"}`); } catch { /* none are followed */ }
    return this.all("SELECT id, source_id AS path FROM entries WHERE source = 'folder' AND private = 0").map((r) => ({ id: r.id as number, path: r.path as string })).filter((f) => f.path && under.some((u) => f.path.startsWith(u)) && !/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(f.path));
  }

  brain(): BrainData {
    if (this.brainCache) return this.brainCache;
    const d: BrainData = { ids: [], folder: [], ts: [], speaker: [], thread: [], source: [], tags: [], size: [], sources: [], tagNames: TAGS };
    for (const r of this.all(`SELECT e.id, e.folder_id, e.ts, e.speaker, e.thread_id, e.source, e.tags, length(e.text) AS size ${FROM} WHERE ${VISIBLE} ORDER BY e.id`)) {
      let s = d.sources.indexOf(r.source);
      if (s < 0) s = d.sources.push(r.source) - 1;
      d.ids.push(r.id);
      d.folder.push(r.folder_id ?? 0);
      d.ts.push(r.ts);
      d.speaker.push(SPEAKERS.indexOf(r.speaker));
      d.thread.push(r.thread_id ?? 0);
      d.source.push(s);
      d.size.push(r.size ?? 0);
      d.tags.push(r.tags ? r.tags.split(",").reduce((m: number, t: string) => { const b = TAGS.indexOf(t); return b < 0 ? m : m | (1 << b); }, 0) : 0);
    }
    return (this.brainCache = d);
  }

  /** Seals everything from here on again, after rows got new numbers. */
  reseal(from: number) {
    let prev = this.get("SELECT hash FROM versions WHERE seq < ? ORDER BY seq DESC LIMIT 1", from)?.hash ?? "dotmind";
    for (const r of this.all("SELECT * FROM versions WHERE seq >= ? ORDER BY seq", from)) {
      prev = sha([prev, r.entry_id, r.n, r.editor, r.at, r.body_hash].join("|"));
      if (prev !== r.hash) this.run("UPDATE versions SET hash = ? WHERE seq = ?", prev, r.seq);
    }
  }

  /** Walks the whole chain and reports the first seal that does not fit. `what` says whether the history, the words that show or the whole entry is wrong. */
  verify(): { ok: boolean; seals: number; head: string; brokenAt?: number; what?: "history" | "words" | "gone" } {
    let prev = "dotmind";
    let seals = 0;
    const lost = this.get("SELECT entry_id id FROM versions WHERE entry_id NOT IN (SELECT id FROM entries) ORDER BY seq LIMIT 1");
    if (lost) return { ok: false, seals, head: prev, brokenAt: lost.id, what: "gone" };
    for (const r of this.all("SELECT * FROM versions ORDER BY seq")) {
      // Records from before the app was renamed start their chain from its old name.
      if (!seals && sha(["brainbow", r.entry_id, r.n, r.editor, r.at, r.body_hash].join("|")) === r.hash) prev = "brainbow";
      const words = r.text === null || sha(r.text) === r.body_hash;
      if (!words || sha([prev, r.entry_id, r.n, r.editor, r.at, r.body_hash].join("|")) !== r.hash) {
        return { ok: false, seals, head: prev, brokenAt: r.entry_id, what: "history" };
      }
      prev = r.hash;
      seals++;
    }
    // The words that show have to be the ones that were sealed last. An erased entry has none left in its history either.
    for (const e of this.all("SELECT e.id, e.text, v.body_hash h, length(v.text) had FROM entries e LEFT JOIN versions v ON v.seq = (SELECT max(seq) FROM versions WHERE entry_id = e.id) ORDER BY e.id")) {
      if (e.text ? sha(e.text) !== e.h : e.had) return { ok: false, seals, head: prev, brokenAt: e.id, what: "words" };
    }
    return { ok: true, seals, head: prev };
  }

  // ---- notes ----

  private noted: { rev: number; list: ReturnType<Store["notesNow"]> } | null = null;
  /** Worked out once and kept until something is written. */
  notes() { if (this.noted?.rev !== this.rev) this.noted = { rev: this.rev, list: this.notesNow() }; return this.noted!.list.map((n) => ({ ...n })); }
  notesNow(): NoteMeta[] {
    return this.all("SELECT * FROM notes WHERE gone = 0 ORDER BY updated DESC").map((r) => ({
      id: r.id, title: r.title, folderId: r.folder_id, created: r.created, updated: r.updated, reviewed: r.reviewed, by: r.by,
      stale: this.newer(r),
    }));
  }
  private counted = new Map<number, { of: BrainData; at: string; n: number }>();
  /** How many entries are newer. Counted again only when the note or the record changed. */
  private newer(note: Row): number {
    const of = this.brain(), at = `${note.updated} ${note.reviewed}`, was = this.counted.get(note.id);
    if (was?.of === of && was.at === at) return was.n;
    const n = this.newerFor(note).length;
    this.counted.set(note.id, { of, at, n });
    return n;
  }

  /** Your own newer entries that talk about the same things as the note. */
  private newerFor(note: Row, limit = 12): Entry[] {
    const lines = JSON.parse(note.lines) as NoteLine[];
    const cited = new Set(lines.flatMap((l) => l.cites));
    const topic = new Set([...terms(note.title), ...lines.flatMap((l) => terms(l.text))]);
    const title = new Set(terms(note.title));
    const f: Filter = { speaker: "me", period: { from: note.reviewed + 1, to: Date.now() + 86400000, label: "" } };
    if (note.folder_id) f.folders = [note.folder_id];
    return this.list(f, 300).filter((e) => {
      if (cited.has(e.id) || e.text.length < 25) return false;
      const own = new Set(terms(e.text.slice(0, 1500)));
      let hits = 0;
      let inTitle = false;
      for (const w of own) if (topic.has(w)) { hits++; inTitle ||= title.has(w); }
      return hits >= 4 || (inTitle && hits >= 2);
    }).slice(0, limit);
  }

  note(id: number) {
    const r = this.get("SELECT * FROM notes WHERE id = ? AND gone = 0", id);
    if (!r) return null;
    const lines = JSON.parse(r.lines) as NoteLine[];
    const all = this.all("SELECT id, title, lines FROM notes WHERE gone = 0");
    const link = `[[${r.title.toLowerCase()}]]`;
    return {
      id: r.id as number, title: r.title as string, folderId: r.folder_id as number | null, lines, by: r.by as string,
      created: r.created as number, updated: r.updated as number, reviewed: r.reviewed as number,
      newer: this.newerFor(r),
      backlinks: all.filter((n) => n.id !== id && n.lines.toLowerCase().includes(link)).map((n) => ({ id: n.id as number, title: n.title as string })),
      versions: this.all("SELECT id, by, at FROM note_versions WHERE note_id = ? ORDER BY id DESC LIMIT 20", id).map((v) => ({ ...v })),
    };
  }
  /** The lines an assistant may read. One that stands only on hidden entries says what they said. */
  open(lines: NoteLine[]): NoteLine[] {
    return lines.filter((l) => !l.cites.length || l.cites.some((id) => this.entry(id) || !this.get("SELECT 1 FROM entries WHERE id = ?", id)));
  }
  findNote(title: string): number | null {
    const want = title.trim().toLowerCase().replace(/^\[\[|\]\]$/g, "");
    const all = this.all("SELECT id, title FROM notes WHERE gone = 0");
    return (all.find((n) => n.title.toLowerCase() === want) ?? all.find((n) => want && n.title.toLowerCase().includes(want)))?.id ?? null;
  }

  saveNote(n: { id?: number; title: string; lines: NoteLine[]; folderId?: number | null; by: string; at?: number; /** False when nobody read it through, as when a square is ticked. */ looked?: boolean }): number {
    const now = n.at ?? Date.now();
    // A line that was there already stays as it is.
    const had = new Set(n.id ? (JSON.parse(this.get("SELECT lines FROM notes WHERE id = ?", n.id)?.lines ?? "[]") as NoteLine[]).map((l) => l.text) : []);
    const lines = JSON.stringify(n.lines.map((l) => ({ text: had.has(l.text) ? l.text : scrub(l.text).text, cites: l.cites ?? [], by: l.by ?? n.by })));
    return this.tx(() => {
      let id = n.id;
      // Removed in the meantime: what you wrote brings it back. A row that is gone altogether is made again.
      const was = id && this.noteRow(id);
      if (id && was) {
        if (was.title !== n.title) this.relink(id, was.title, n.title);
        const set: Row = { title: n.title, lines, updated: now, gone: 0 };
        if (n.looked !== false) set.reviewed = now;
        if (n.folderId !== undefined) set.folder_id = n.folderId;
        this.update("notes", id, set);
      } else {
        id = this.insert("notes", { title: start(n.title.trim(), 120), folder_id: n.folderId ?? null, lines, by: n.by, created: now, updated: now, reviewed: now });
      }
      this.insert("note_versions", { note_id: id, title: n.title, lines, by: n.by, at: now });
      return id;
    });
  }
  /** Links in other notes follow a note to its new title. Their date stays, for nobody wrote in them. */
  private relink(id: number, was: string, title: string) {
    const all = this.all("SELECT id, title, lines FROM notes WHERE gone = 0 AND id <> ?", id), old = `[[${was.toLowerCase()}]]`;
    // Another note has the old title too, so the links may be meant for that one.
    if (all.some((n) => n.title.toLowerCase() === was.toLowerCase())) return;
    for (const n of all) if (n.lines.toLowerCase().includes(old)) this.update("notes", n.id, { lines: JSON.stringify((JSON.parse(n.lines) as NoteLine[]).map((l) => ({ ...l, text: relinked(l.text, was, title) }))) });
  }
  holdNote(id: number) { this.tx(() => this.update("notes", id, { reviewed: Date.now() })); }
  dropNote(id: number) { this.tx(() => this.update("notes", id, { gone: 1 })); }

  // ---- import cursors ----

  cursor(path: string) {
    const r = this.get("SELECT * FROM cursors WHERE path = ?", path);
    return r ? { offset: r.offset as number, mtime: r.mtime as number, state: JSON.parse(r.state) } : null;
  }
  setCursor(path: string, offset: number, mtime: number, state: unknown) {
    this.run("INSERT INTO cursors(path, offset, mtime, state) VALUES(?,?,?,?) ON CONFLICT(path) DO UPDATE SET offset = excluded.offset, mtime = excluded.mtime, state = excluded.state",
      path, offset, mtime, JSON.stringify(state));
  }
}
