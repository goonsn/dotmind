import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { BrainData, Entry, Filter, Folder, NoteLine, NoteMeta, Speaker } from "../shared/types.ts";
import { SPEAKERS } from "../shared/types.ts";
import { COLORS } from "../shared/palette.ts";
import { scrub } from "./scrub.ts";
import { TAGS, guessTags, terms, words } from "./words.ts";

type Row = Record<string, any>;
export interface ChangeRow { id: number; summary: string; undone: boolean; undo: Undo[] }
export type Undo = { table: string; id: number; before: Row | null } | { revert: number; text: string };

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
  CREATE TABLE IF NOT EXISTS versions(
    seq INTEGER PRIMARY KEY, entry_id INTEGER NOT NULL, n INTEGER NOT NULL, text TEXT, editor TEXT NOT NULL,
    at INTEGER NOT NULL, body_hash TEXT NOT NULL, hash TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS versions_entry ON versions(entry_id);
  CREATE TABLE IF NOT EXISTS notes(
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, folder_id INTEGER, lines TEXT NOT NULL, by TEXT NOT NULL,
    created INTEGER NOT NULL, updated INTEGER NOT NULL, reviewed INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS note_versions(
    id INTEGER PRIMARY KEY, note_id INTEGER NOT NULL, title TEXT, lines TEXT, by TEXT, at INTEGER);
  CREATE TABLE IF NOT EXISTS changes(
    id INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, summary TEXT NOT NULL, undo TEXT NOT NULL,
    undone INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS rules(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS cursors(path TEXT PRIMARY KEY, offset INTEGER NOT NULL, mtime REAL NOT NULL, state TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, agent TEXT, tool TEXT, detail TEXT, entries INTEGER);
  CREATE VIRTUAL TABLE IF NOT EXISTS entries_fts USING fts5(text, tokenize='porter unicode61');
`;

const asChange = (r: any): ChangeRow => ({ id: r.id, summary: r.summary, undone: !!r.undone, undo: JSON.parse(r.undo) });
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const VISIBLE = "e.private = 0 AND (e.thread_id IS NULL OR t.mine = 1) AND e.text <> ''";
const FROM = "FROM entries e LEFT JOIN threads t ON t.id = e.thread_id";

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

  constructor(path: string) {
    this.path = path;
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 4000; PRAGMA secure_delete = ON;");
    this.db.exec(SCHEMA);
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
      this.db.exec("ROLLBACK");
      throw e;
    } finally {
      this.depth--;
      this.brainCache = null;
      this.ruleCache = null;
      if (this.wipe) { this.wipe = false; this.db.exec("PRAGMA wal_checkpoint(TRUNCATE)"); }
    }
  }

  // ---- changes that can be taken back ----

  /** Runs fn and remembers how to put every touched row back. */
  change<T>(actor: string, summary: string | ((out: T) => string), fn: () => T): { out: T; changeId: number } {
    return this.tx(() => {
      const outer = this.undo;
      const undo: Undo[] = (this.undo = []);
      try {
        const out = fn();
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
    const before = this.undo && this.get(`SELECT ${keys.join(", ")} FROM ${table} WHERE id = ?`, id);
    if (before) this.undo!.push({ table, id, before: { ...before } });
    this.run(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, ...keys.map((k) => set[k]), id);
  }
  private insert(table: string, cells: Row): number {
    const own = table === "note_versions" ? null : this.next(), row = own ? { id: own, ...cells } : cells;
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

  /** Takes back a change, or with `only` just the steps it picks. The rest can still be taken back later. */
  undoLast(id?: number, only?: (u: Undo) => boolean): { summary: string } | null {
    const row = id ? this.get("SELECT * FROM changes WHERE id = ? AND undone = 0", id)
      : this.get("SELECT * FROM changes WHERE undone = 0 ORDER BY id DESC LIMIT 1");
    if (!row) return null;
    this.tx(() => {
      const steps = JSON.parse(row.undo) as Undo[], rest = only ? steps.filter((u) => !only(u)) : [];
      for (const u of steps.filter((u) => !only || only(u)).reverse()) {
        if ("revert" in u) { this.editEntry(u.revert, u.text, "undo"); continue; }
        if (!u.before) {
          // An entry is never dropped from the record; undoing its creation hides it.
          if (u.table === "entries") this.run("UPDATE entries SET private = 1 WHERE id = ?", u.id);
          else this.run(`DELETE FROM ${u.table} WHERE id = ?`, u.id);
          continue;
        }
        const keys = Object.keys(u.before);
        this.run(`UPDATE ${u.table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, ...keys.map((k) => u.before![k]), u.id);
      }
      if (rest.some((u) => !("table" in u) || u.table !== "note_versions")) this.run("UPDATE changes SET undo = ? WHERE id = ?", JSON.stringify(rest), row.id);
      else this.run("UPDATE changes SET undone = 1 WHERE id = ?", row.id);
    });
    return { summary: row.summary };
  }

  changes(limit = 40) {
    return this.all("SELECT id, at, actor, summary, undone FROM changes ORDER BY id DESC LIMIT ?", limit)
      .map((r) => ({ id: r.id, at: r.at, actor: r.actor, summary: r.summary, undone: !!r.undone }));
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
      : text.toLowerCase().includes(r.value.toLowerCase()));
  }

  logRequest(agent: string, tool: string, detail: string, entries: number) {
    this.run("INSERT INTO requests(at, agent, tool, detail, entries) VALUES(?,?,?,?,?)", Date.now(), agent, tool, scrub(detail).text.slice(0, 300), entries);
  }
  requests(limit = 60) { return this.all("SELECT * FROM requests ORDER BY id DESC LIMIT ?", limit).map((r) => ({ ...r })); }

  // ---- folders ----

  folders(): Folder[] {
    const counts = new Map(this.all(`SELECT e.folder_id f, COUNT(*) n ${FROM} WHERE ${VISIBLE} GROUP BY e.folder_id`).map((r) => [r.f, r.n]));
    const rows = this.all("SELECT * FROM folders");
    return rows.filter((r) => !r.merged_into).map((r) => ({
      id: r.id, name: r.name, color: r.color, count: counts.get(r.id) ?? 0,
      aliases: rows.filter((a) => a.merged_into && this.live(a.id) === r.id).map((a) => a.name),
    })).sort((a, b) => b.count - a.count || a.id - b.id);
  }

  /** Follows merges to the folder that stands today. */
  live(id: number): number {
    let row = this.get("SELECT id, merged_into FROM folders WHERE id = ?", id);
    for (let hops = 0; row?.merged_into && hops < 20; hops++) row = this.get("SELECT id, merged_into FROM folders WHERE id = ?", row.merged_into);
    return row?.id ?? id;
  }

  /** Exact name first, then a name or alias that contains the words asked for. */
  findFolder(name: string): Folder | null {
    const want = name.trim().toLowerCase().replace(/^(?:the|my) /, "").replace(/ (?:folder|project)$/, "");
    if (!want) return null;
    const all = this.folders();
    const exact = all.find((f) => f.name.toLowerCase() === name.trim().toLowerCase());
    if (exact) return exact;
    const names = (f: Folder) => [f.name, ...f.aliases].map((n) => n.toLowerCase());
    return all.find((f) => names(f).includes(want))
      ?? all.find((f) => names(f).some((n) => n.startsWith(want)))
      ?? all.find((f) => names(f).some((n) => (n.length > 3 && ` ${want} `.includes(` ${n} `)) || (want.length > 3 && n.includes(want))))
      ?? null;
  }

  makeFolder(name: string, by = "you"): number {
    const clean = name.trim().slice(0, 60);
    const same = this.get("SELECT id FROM folders WHERE lower(name) = lower(?)", clean);
    if (same) { this.made("folders", this.live(same.id)); return this.live(same.id); }
    const used = this.all("SELECT color, COUNT(*) n FROM folders WHERE merged_into IS NULL GROUP BY color");
    const times = COLORS.map((_, i) => used.find((u) => u.color === i)?.n ?? 0);
    const color = times.indexOf(Math.min(...times));
    return this.tx(() => this.insert("folders", { name: clean, color, by, created: Date.now() }));
  }
  renameFolder(id: number, name: string) { this.tx(() => this.update("folders", id, { name: name.trim().slice(0, 60) })); }
  recolorFolder(id: number, color: number) { this.tx(() => this.update("folders", id, { color })); }

  mergeFolders(from: number, into: number) {
    if (from === into) throw new Error("Those are already the same folder.");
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
      for (const r of this.all("SELECT id FROM entries WHERE thread_id = ? AND folder_id IS ?", threadId, was?.folder_id ?? null)) {
        this.update("entries", r.id, { folder_id: folderId });
      }
    });
  }

  // ---- threads ----

  thread(source: string, sourceId: string, title = ""): number {
    const row = this.get("SELECT id FROM threads WHERE source = ? AND source_id = ?", source, sourceId);
    const id: number = row?.id ?? this.run("INSERT INTO threads(id, source, source_id, title) VALUES(?,?,?,?)", this.next(), source, sourceId, scrub(title).text.slice(0, 160));
    this.made("threads", id);
    return id;
  }
  threadRow(id: number) { return this.get("SELECT * FROM threads WHERE id = ?", id); }
  titleThread(id: number, title: string) { this.run("UPDATE threads SET title = ? WHERE id = ?", scrub(title).text.slice(0, 160), id); }
  /** Chats with Claude that nobody has filed on purpose yet. One with anything private in it is left out whole. */
  waitingChats(): { id: number; title: string; text: string }[] {
    return this.all(`SELECT t.id, t.title, (SELECT substr(x.text, 1, 500) FROM entries x WHERE x.thread_id = t.id AND x.text <> '' ORDER BY x.speaker <> 'me', x.ts, x.id LIMIT 1) text
      FROM threads t WHERE t.auto = 1 AND t.mine = 1 AND (t.source = 'claude' OR (t.source = 'claude-code' AND t.folder_id IS NULL))
      AND EXISTS (SELECT 1 FROM entries e WHERE e.thread_id = t.id AND e.text <> '') AND NOT EXISTS (SELECT 1 FROM entries e WHERE e.thread_id = t.id AND e.private = 1)
      ORDER BY t.id`).map((r) => ({ id: r.id as number, title: (r.title as string) ?? "", text: (r.text as string) ?? "" }));
  }
  hasFrom(source: string): number { return this.get("SELECT EXISTS(SELECT 1 FROM threads WHERE source = ? AND source_id NOT LIKE 'live:%') n", source)!.n as number; }
  /** How much was said to Claude in each folder. */
  folderChats(): { id: number; name: string; mine: number; chars: number }[] {
    return this.all(`SELECT f.id, f.name, SUM(e.speaker = 'me') mine, SUM(MIN(LENGTH(e.text), 420) + 14) chars ${FROM} JOIN folders f ON f.id = e.folder_id
      WHERE ${VISIBLE} AND e.source IN ('claude', 'claude-code') GROUP BY f.id ORDER BY mine DESC`).map((r) => ({ id: r.id as number, name: r.name as string, mine: r.mine as number, chars: r.chars as number }));
  }
  chatsSince(folderId: number, entryId: number): number {
    return this.get(`SELECT COUNT(*) n ${FROM} WHERE ${VISIBLE} AND e.folder_id = ? AND e.id > ? AND e.speaker = 'me' AND e.source IN ('claude', 'claude-code')`, folderId, entryId)!.n as number;
  }
  /** One folder's chats with Claude, newest first, each in the order it was said. */
  folderTalks(folderId: number): { title: string; entries: { id: number; ts: number; speaker: string; text: string }[] }[] {
    const talks = new Map<number, { title: string; entries: { id: number; ts: number; speaker: string; text: string }[] }>();
    for (const r of this.all(`SELECT e.id, e.ts, e.speaker, substr(e.text, 1, 900) text, e.thread_id, t.title ${FROM} WHERE ${VISIBLE} AND e.folder_id = ? AND e.source IN ('claude', 'claude-code') AND e.thread_id IS NOT NULL ORDER BY e.ts, e.id`, folderId)) {
      if (!talks.has(r.thread_id)) talks.set(r.thread_id, { title: r.title ?? "", entries: [] });
      talks.get(r.thread_id)!.entries.push({ id: r.id, ts: r.ts, speaker: r.speaker, text: r.text });
    }
    return [...talks.values()].sort((a, b) => b.entries.at(-1)!.ts - a.entries.at(-1)!.ts);
  }
  setMine(threadId: number, mine: boolean) { this.tx(() => this.update("threads", threadId, { mine: mine ? 1 : 0 })); }
  threadEntries(threadId: number) {
    return this.entries(this.all(`SELECT e.id ${FROM} WHERE e.thread_id = ? AND ${VISIBLE} ORDER BY e.ts, e.id`, threadId).map((r) => r.id));
  }

  // ---- entries ----

  /** Adds an entry, or a new version when the same source item comes back changed. Returns null if nothing was kept. */
  add(n: NewEntry): { id: number; fresh: boolean } | null {
    const { text } = scrub(n.text.replace(/\r\n/g, "\n").replaceAll("\0", "").trim().slice(0, 200_000));
    const folderId = n.folderId ?? null;
    if (!text || (!n.kept && this.keptOut(n.source, text, folderId))) return null;
    return this.tx(() => {
      const old = n.sourceId ? this.get("SELECT id, text FROM entries WHERE source = ? AND source_id = ?", n.source, n.sourceId) : undefined;
      if (old) {
        if (old.text === text || old.text === "") return null;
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

  private seal(entryId: number, n: number, text: string, editor: string) {
    const prev = this.get("SELECT hash FROM versions ORDER BY seq DESC LIMIT 1")?.hash ?? "dotmind";
    const at = Date.now();
    const bodyHash = sha(text);
    this.run("INSERT INTO versions(entry_id, n, text, editor, at, body_hash, hash) VALUES(?,?,?,?,?,?,?)",
      entryId, n, text, editor, at, bodyHash, sha([prev, entryId, n, editor, at, bodyHash].join("|")));
  }

  editEntry(id: number, raw: string, editor: string) {
    const { text } = scrub(raw.trim());
    if (!text) throw new Error("An entry can't be empty.");
    this.tx(() => {
      const row = this.get("SELECT text, version FROM entries WHERE id = ?", id);
      if (!row) throw new Error(`There is no entry e${id}.`);
      if (row.text === text) return;
      this.undo?.push({ revert: id, text: row.text });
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

  /** Forgets the words for good. The seal stays, so the chain still checks out around the gap. */
  erase(id: number) {
    this.tx(() => {
      this.run("UPDATE entries SET text = '', tags = '', private = 1 WHERE id = ?", id);
      this.run("UPDATE versions SET text = NULL WHERE entry_id = ?", id);
      this.run("DELETE FROM entries_fts WHERE rowid = ?", id);
      // Undo records hold old rows, which would keep a copy of what was just forgotten.
      for (const c of this.all("SELECT id, undo FROM changes")) {
        const undo = JSON.parse(c.undo) as Undo[];
        const kept = undo.filter((u) => "revert" in u ? u.revert !== id : !(u.table === "entries" && u.id === id));
        if (kept.length !== undo.length) this.run("UPDATE changes SET undo = ? WHERE id = ?", JSON.stringify(kept), c.id);
      }
    });
    this.wipe = true;
    if (!this.depth) this.tx(() => {});
  }

  setPrivate(id: number, on: boolean) { this.tx(() => this.update("entries", id, { private: on ? 1 : 0 })); }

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
    return this.all("SELECT n, text, editor, at, hash FROM versions WHERE entry_id = ? ORDER BY n DESC", id).map((r) => ({ ...r }));
  }

  private where(f: Filter): { sql: string; args: any[] } {
    const parts = [VISIBLE];
    const args: any[] = [];
    if (f.folders?.length) { parts.push(`COALESCE(e.folder_id, 0) IN (${f.folders.map(() => "?").join(",")})`); args.push(...f.folders); }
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
  search(query: string, f: Filter = {}, limit = 30): Entry[] {
    const list = [...new Set(words(query))];
    const raw = list.length ? list : (query.match(/[\p{L}\p{N}]+/gu) ?? []);
    if (!raw.length) return [];
    const w = this.where(f);
    const go = (glue: string, most = limit) => this.db.prepare(
      `SELECT e.*, t.title, bm25(entries_fts) rank FROM entries_fts JOIN entries e ON e.id = entries_fts.rowid
       LEFT JOIN threads t ON t.id = e.thread_id
       WHERE entries_fts MATCH ? AND ${w.sql} ORDER BY rank LIMIT ?`,
    ).all(raw.map((x) => `"${x}"*`).join(glue), ...w.args, most).map((r) => this.toEntry(r as Row));
    const every = go(" AND ");
    return every.length || raw.length === 1 ? every : go(" OR ", Math.min(limit, 200));
  }

  /** Every note that came from a file, and where that file is. */
  files(): { id: number; path: string }[] { return this.all("SELECT id, source_id AS path FROM entries WHERE source = 'folder' AND private = 0").map((r) => ({ id: r.id as number, path: r.path as string })); }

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

  /** Walks the whole chain and reports the first seal that does not fit. */
  /** Seals everything from here on again, after rows got new numbers. */
  reseal(from: number) {
    let prev = this.get("SELECT hash FROM versions WHERE seq < ? ORDER BY seq DESC LIMIT 1", from)?.hash ?? "dotmind";
    for (const r of this.all("SELECT * FROM versions WHERE seq >= ? ORDER BY seq", from)) {
      prev = sha([prev, r.entry_id, r.n, r.editor, r.at, r.body_hash].join("|"));
      if (prev !== r.hash) this.run("UPDATE versions SET hash = ? WHERE seq = ?", prev, r.seq);
    }
  }

  verify(): { ok: boolean; seals: number; head: string; brokenAt?: number } {
    let prev = "dotmind";
    let seals = 0;
    for (const r of this.all("SELECT * FROM versions ORDER BY seq")) {
      // Records from before the app was renamed start their chain from its old name.
      if (!seals && sha(["brainbow", r.entry_id, r.n, r.editor, r.at, r.body_hash].join("|")) === r.hash) prev = "brainbow";
      const words = r.text === null || sha(r.text) === r.body_hash;
      if (!words || sha([prev, r.entry_id, r.n, r.editor, r.at, r.body_hash].join("|")) !== r.hash) {
        return { ok: false, seals, head: prev, brokenAt: r.entry_id };
      }
      prev = r.hash;
      seals++;
    }
    return { ok: true, seals, head: prev };
  }

  // ---- notes ----

  notes(): NoteMeta[] {
    return this.all("SELECT * FROM notes WHERE gone = 0 ORDER BY updated DESC").map((r) => ({
      id: r.id, title: r.title, folderId: r.folder_id, updated: r.updated, reviewed: r.reviewed, by: r.by,
      stale: this.newerFor(r).length,
    }));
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
  findNote(title: string): number | null {
    const want = title.trim().toLowerCase().replace(/^\[\[|\]\]$/g, "");
    const all = this.all("SELECT id, title FROM notes WHERE gone = 0");
    return (all.find((n) => n.title.toLowerCase() === want) ?? all.find((n) => want && n.title.toLowerCase().includes(want)))?.id ?? null;
  }

  saveNote(n: { id?: number; title: string; lines: NoteLine[]; folderId?: number | null; by: string; at?: number }): number {
    const now = n.at ?? Date.now();
    const lines = JSON.stringify(n.lines.map((l) => ({ text: scrub(l.text).text, cites: l.cites ?? [], by: l.by ?? n.by })));
    return this.tx(() => {
      let id = n.id;
      if (id) {
        const set: Row = { title: n.title, lines, updated: now, reviewed: now };
        if (n.folderId !== undefined) set.folder_id = n.folderId;
        this.update("notes", id, set);
      } else {
        id = this.insert("notes", { title: n.title.trim().slice(0, 120), folder_id: n.folderId ?? null, lines, by: n.by, created: now, updated: now, reviewed: now });
      }
      this.insert("note_versions", { note_id: id, title: n.title, lines, by: n.by, at: now });
      return id;
    });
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
