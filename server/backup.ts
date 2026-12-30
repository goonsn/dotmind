/** Copies of the record that are made by themselves, and the way back to one of them. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isLocal, LOCAL } from "../shared/ids.ts";
import { mend } from "./mend.ts";
import { Store } from "./store.ts";
import { tr } from "../shared/lang.ts";

export interface Copy { file: string; at: number; entries: number; notes: number; size: number }
/** Why the record can't be opened. */
export type Trouble = "" | "damaged" | "gone" | "busy";

const DAY = 86_400_000, MOST = 1_000_000_000;
const NAMED = /^record (\d{4})-(\d\d)-(\d\d) (\d\d)\.(\d\d)\.(\d\d) (\d+) (\d+)\.db$/;
const two = (n: number) => String(n).padStart(2, "0");
const day = (at: number) => new Date(at).toDateString();
const damaged = (e: unknown) => /malformed|not a database|corrupt/i.test((e as Error).message);
const alone = (path: string) => { for (const end of ["", "-wal", "-shm"]) rmSync(path + end, { force: true }); };

/** What a record holds, read without changing it. The mark differs as soon as anything was written. */
function look(path: string, whole = false) {
  const db = new DatabaseSync(path, { timeout: 2000 });
  try {
    if (whole && Object.values(db.prepare("PRAGMA quick_check(1)").get()!)[0] !== "ok") throw new Error("malformed");
    const n = (sql: string) => Number(Object.values(db.prepare(sql).get()!)[0] ?? 0);
    return {
      entries: n("SELECT COUNT(*) FROM entries WHERE text <> ''"), notes: n("SELECT COUNT(*) FROM notes WHERE gone = 0"), rows: n("SELECT COUNT(*) FROM entries") + n("SELECT COUNT(*) FROM notes"),
      mark: ["SELECT MAX(seq) FROM versions", "SELECT MAX(id) FROM note_versions", "SELECT MAX(id) FROM changes", "SELECT COUNT(*) FROM entries WHERE private <> 0", "SELECT COUNT(*) FROM notes WHERE gone = 0"].map(n).join(),
    };
  } finally { db.close(); }
}

export class Copies {
  readonly dir: string;
  private home: string;
  /** Set when the record could not be copied because part of it is damaged. */
  trouble = false;
  private seen = -1;
  private quiet = Date.now();
  private same = "";

  constructor(home: string) { this.home = home; this.dir = join(home, "backup"); }

  list(): Copy[] {
    let names: string[] = [];
    try { names = readdirSync(this.dir); } catch { /* none were made yet */ }
    return names.flatMap((file) => {
      const m = file.match(NAMED);
      if (!m) return [];
      const [y, mo, d, h, mi, s, entries, notes] = m.slice(1).map(Number);
      try { return [{ file, at: +new Date(y, mo - 1, d, h, mi, s), entries, notes, size: statSync(join(this.dir, file)).size }]; } catch { return []; }
    }).sort((a, b) => b.at - a.at);
  }

  /** Makes a copy now, unless the newest one says the same. It only gets its name once it was read through. */
  make(store: Store, spare = ""): Copy | null {
    mkdirSync(this.dir, { recursive: true });
    const next = join(this.dir, "next.db");
    try {
      const now = look(store.path), last = this.list()[0];
      if (!now.rows) return null;
      if (last) try { if (look(join(this.dir, last.file)).mark === now.mark) return last; } catch { /* a new one is needed all the more */ }
      const size = statSync(store.path).size, disk = statfsSync(this.dir);
      if (disk.bavail * disk.bsize < size * 2 + 200_000_000) throw new Error(tr("There is not enough room on your disk for a copy of your notes."));
      alone(next);
      store.copyTo(next);
      look(next, true);
      this.trouble = false;
      return this.name(next, Date.now(), now, spare);
    } catch (e) { alone(next); if (damaged(e)) { this.trouble = true; writeFileSync(this.mark, ""); } throw e; }
  }
  /** Lies there while the record is known to be damaged. Reading a large one through takes too long for every start. */
  private get mark() { return join(this.dir, "damaged"); }
  private name(path: string, at: number, { entries, notes }: { entries: number; notes: number }, spare = ""): Copy {
    // The clock may say the same second twice.
    for (let d = new Date(at); ; d = new Date(+d + 1000)) {
      const file = `record ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())} ${entries} ${notes}.db`;
      if (this.list().some((c) => c.file === file || Math.floor(c.at / 1000) === Math.floor(+d / 1000))) continue;
      renameSync(path, join(this.dir, file));
      this.thin(spare);
      return { file, at: +d, entries, notes, size: 0 };
    }
  }
  /** Keeps the last two, the last of each of five days and of three weeks before that, and never more than about a gigabyte. `spare` is about to be used, so it stays too. */
  private thin(spare = "") {
    const all = this.list(), days = new Set<string>(), weeks = new Set<number>(), keep: Copy[] = [];
    all.forEach((c, i) => {
      const d = day(c.at), w = Math.floor(c.at / (7 * DAY));
      if (!days.has(d) && days.size < 5) { days.add(d); keep.push(c); } else if (!days.has(d) && !weeks.has(w) && weeks.size < 3) { weeks.add(w); keep.push(c); } else if (i < 2) keep.push(c);
    });
    let size = 0;
    const stay = new Set(keep.filter((c, i) => (size += c.size) < MOST || i < 2).map((c) => c.file));
    for (const c of all) if (!stay.has(c.file) && c.file !== spare) alone(join(this.dir, c.file));
  }

  /** Looks once a minute. One copy a day, made while nothing is happening. */
  tick(store: Store, busy: boolean): "made" | "damaged" | "" {
    const now = Date.now();
    this.soon(0);
    if (store.rev !== this.seen) { this.seen = store.rev; this.quiet = now; }
    const last = this.list()[0];
    if (busy || this.same === day(now) || (last && day(last.at) === day(now))) return "";
    if (now - this.quiet < 2 * 60_000 && last && now - last.at < 1.5 * DAY) return "";
    const had = this.trouble;
    this.same = day(now);
    try { store.tidy(); const made = this.make(store); return made && made.file !== last?.file ? "made" : ""; } catch (e) { console.error(e); return this.trouble && !had ? "damaged" : ""; }
  }

  // ---- words that were erased ----

  private get waiting() { return join(this.dir, "forget.json"); }
  private toForget(): [number, string[]][] { try { return JSON.parse(readFileSync(this.waiting, "utf8")); } catch { return []; } }
  /** What was erased goes from the copies too. It is written down first, so it also happens when Mindspeck is closed in between. */
  forget(ts: number, sums: string[]) {
    if (!existsSync(this.dir) && !this.loose().length) return;
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(this.waiting, JSON.stringify([...this.toForget(), [ts, sums]]));
    this.soon(500);
  }
  /** Copies that older versions made, and records that were put aside. */
  private loose() { return readdirSync(this.home).filter((f) => /^record-.+\.db$/.test(f)).map((f) => join(this.home, f)); }
  private washing: Generator<void> | null = null;
  clean() { for (const _ of this.wash()); }
  /** One file at a time, so nothing else has to wait long. */
  private soon(ms: number) {
    if (this.washing) return;
    const w = this.washing = this.wash(), step = () => { if (w.next().done) this.washing = null; else setTimeout(step, 50).unref(); };
    if (ms) setTimeout(step, ms).unref(); else step();
  }
  private *wash(): Generator<void> {
    const list = this.toForget();
    if (!list.length) return;
    let again = false;
    for (const path of [...readdirSync(this.dir).filter((f) => f.endsWith(".db")).map((f) => join(this.dir, f)), ...this.loose()]) {
      if (!existsSync(path)) continue;
      try {
        const s = new Store(path);
        try { for (const [ts, sums] of list) s.eraseLike(ts, sums); s.tidy(); s.scour(); } finally { s.close(); }
      } catch (e) { again ||= /locked|busy/i.test((e as Error).message); }
      yield;
    }
    if (again) return;
    const more = this.toForget().slice(list.length);
    if (more.length) writeFileSync(this.waiting, JSON.stringify(more)); else rmSync(this.waiting, { force: true });
  }

  // ---- going back ----

  private get path() { return join(this.home, "record.db"); }
  /** Whether the record can be opened. An entry is never taken out of a record, so an empty one beside a full copy is not right either. */
  check(mended = false): Trouble {
    const last = this.list()[0], known = !!last?.entries;
    if (!existsSync(this.path) || !statSync(this.path).size) return known ? "gone" : "";
    try {
      const ill = existsSync(this.mark), { rows } = look(this.path, ill || statSync(this.path).size < 40_000_000);
      if (ill) rmSync(this.mark, { force: true });
      return !rows && known ? "gone" : "";
    } catch (e) {
      const m = (e as Error).message;
      if (/locked|busy|unable to open/i.test(m)) return "busy";
      // Made a moment ago and not filled yet.
      if (/no such table/i.test(m)) return known ? "gone" : "";
      if (!mended && mend(this.path)) { rmSync(this.mark, { force: true }); return this.check(true); }
      return "damaged";
    }
  }
  /** A copy the person made themselves once, or one from before two devices were joined, belongs with the others. */
  adopt() {
    const old = join(this.home, "record-before-joining.db");
    if (!existsSync(old)) return;
    try { const n = look(old), at = statSync(old).mtimeMs; mkdirSync(this.dir, { recursive: true }); this.name(old, at, n); } catch { /* it stays where it is */ }
  }
  /** Asks for a copy to be used at the next start, when nothing has the record open. */
  ask(file: string) {
    if (!this.list().some((c) => c.file === file)) throw new Error(tr("That copy is not there any more."));
    writeFileSync(join(this.dir, "use.json"), JSON.stringify({ file }));
  }
  asked(): string {
    const at = join(this.dir, "use.json");
    try { const { file } = JSON.parse(readFileSync(at, "utf8")); rmSync(at, { force: true }); return this.list().some((c) => c.file === file) ? file : ""; } catch { return ""; }
  }
  /** Puts a copy in the place of the record, or an empty one. The record that was there is put aside. */
  use(file: string, keep = true) {
    const d = new Date(), aside = join(this.home, `record-aside-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.db`), next = `${this.path}.new`;
    alone(next);
    if (file) { copyFileSync(join(this.dir, file), next); look(next, true); }
    rmSync(this.mark, { force: true });
    const had = existsSync(this.path);
    for (const end of ["", "-wal", "-shm"]) if (existsSync(this.path + end)) renameSync(this.path + end, aside + end);
    if (file) renameSync(next, this.path);
    const s = new Store(this.path);
    try {
      // The other devices see that this is not the record they knew, and send what they have before they take anything.
      s.setSetting("record", randomBytes(12).toString("hex"));
      if (had) carry(aside, s);
    } finally { s.close(); }
    // The copy that was just made says the same.
    if (!keep) try { const last = this.list()[0]; if (last && look(join(this.dir, last.file)).mark === look(aside).mark) alone(aside); } catch { /* it stays */ }
  }
}

/** What was private, forgotten or kept out stays so, also when the copy is from before that. */
function carry(from: string, to: Store) {
  let old: DatabaseSync | undefined;
  // One that follows another device numbers its own rows apart. The next free number here is long taken over there.
  const kv = (key: string) => { try { return to.get("SELECT value FROM phone_kv WHERE key = ?", key)?.value as string | undefined; } catch { return; } }, was = to.next;
  if (kv("host")) to.next = () => { const n = Math.max(+(kv("next") ?? 0), LOCAL, ...["entries", "changes", "folders", "threads", "notes"].map((t) => (to.get(`SELECT MAX(id) n FROM ${t}`)?.n ?? 0) + 1)); to.run("INSERT INTO phone_kv(key, value) VALUES('next', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(n + 1)); return n; };
  // Its other old rows must not go over the newer ones there. Only what is said here in so many words goes along.
  const loose = () => { try { return to.all("SELECT tbl || ':' || id k FROM phone_loose").map((r) => r.k as string); } catch { return []; } }, before = new Set(kv("host") ? loose() : []);
  const tell = (path: string, body: unknown) => {
    if (!kv("host")) return;
    const seq = Math.max(+(kv("seq") || 0) + 1, Date.now());
    to.run("INSERT INTO phone_kv(key, value) VALUES('seq', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(seq));
    to.run("INSERT INTO phone_ops(seq, path, body, at, made) VALUES(?,?,?,?,'[]')", seq, path, JSON.stringify(body), Date.now());
  };
  try {
    old = new DatabaseSync(from, { timeout: 2000 });
    const all = (sql: string) => { try { return old!.prepare(sql).all() as Record<string, any>[]; } catch { return []; } };
    const said = new Map<number, string[]>();
    for (const v of all("SELECT v.entry_id id, v.body_hash h FROM versions v JOIN entries e ON e.id = v.entry_id WHERE e.text = ''")) said.set(v.id, [...(said.get(v.id) ?? []), v.h]);
    for (const e of all("SELECT * FROM entries WHERE text = ''")) {
      const sums = said.get(e.id) ?? [];
      to.eraseLike(e.ts, sums);
      if (!to.all("SELECT v.body_hash h FROM entries e JOIN versions v ON v.entry_id = e.id WHERE e.ts = ?", e.ts).some((v) => sums.includes(v.h))) to.bury(e, sums);
    }
    to.tx(() => {
      for (const e of all("SELECT id, ts FROM entries WHERE private = 1")) {
        if (!to.get("SELECT 1 FROM entries WHERE id = ? AND ts = ? AND private <> 1", e.id, e.ts)) continue;
        to.run("UPDATE entries SET private = 1 WHERE id = ?", e.id);
        if (!isLocal(e.id)) tell("entry", { id: e.id, do: "private", on: true });
      }
      for (const t of all("SELECT source, source_id FROM threads WHERE mine = 0")) {
        const had = to.get("SELECT id, (SELECT MIN(id) FROM entries WHERE thread_id = threads.id) e FROM threads WHERE source = ? AND source_id = ? AND mine = 1", t.source, t.source_id);
        if (!had) continue;
        to.run("UPDATE threads SET mine = 0 WHERE id = ?", had.id);
        if (!isLocal(had.id) && had.e) tell("act", { name: "not_mine", args: { id: `e${had.e}` }, view: { screen: "brain", filter: {} } });
      }
      const folders = new Set(to.folders().map((f) => String(f.id)));
      for (const r of all("SELECT kind, value FROM rules")) if ((r.kind !== "folder" || folders.has(r.value)) && !to.rules().some((x) => x.kind === r.kind && x.value === r.value)) to.addRule(r.kind, r.value);
      // Whether assistants may read is what it was a moment ago. When that can't be told, they may not.
      to.setSetting("reading", all("SELECT value FROM settings WHERE key = 'reading'")[0]?.value === "on" ? "on" : "off");
      if (kv("host")) for (const k of loose()) {
        const [table, id] = k.split(":");
        if (!before.has(k) && !isLocal(+id) && !(table === "entries" && to.get("SELECT text FROM entries WHERE id = ?", +id)?.text === "")) to.run("DELETE FROM phone_loose WHERE tbl = ? AND id = ?", table, +id);
      }
    });
  } catch { to.setSetting("reading", "off"); } finally { to.next = was; try { old?.close(); } catch { /* it never opened */ } }
}
