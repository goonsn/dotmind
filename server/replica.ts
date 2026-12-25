/** A device's own copy of a record that lives on another one. It works alone, remembers what was changed here, and catches up when the other is near. */
import { BLOCK, type Block, type Done, type Made, type Op, type Sheet, TABLES, asOf, pairUp } from "../shared/channel.ts";
import { LOCAL, isLocal, rename } from "../shared/ids.ts";
import { type Core, core, redo } from "./core.ts";
import { type Batch, everything, gather, renumber } from "./rows.ts";
import type { Store } from "./store.ts";
import type { Link } from "./link.ts";

type Row = Record<string, any>;
const NUMBERED = ["folders", "threads", "entries", "notes", "changes", "rules"];
/** Rows that can also change without anybody asking, when chats are brought in or put in order. */
const LOOSE = ["folders", "threads", "entries", "notes", "changes"];

export class Replica {
  readonly store: Store;
  private made: Made = [];
  private map: Map<number, number>;
  private fresh: [number, number][] = [];
  private replay: Core;
  /** Called with old and new numbers when rows of this device got the main copy's. */
  moved: (pairs: [number, number][]) => void = () => {};
  progress: (done: number, of: number) => void = () => {};
  /** Something is using the numbers rows have right now, so they can't change yet. */
  held: () => boolean = () => false;

  constructor(store: Store) {
    this.store = store;
    store.run("CREATE TABLE IF NOT EXISTS phone_kv(key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID");
    store.run("CREATE TABLE IF NOT EXISTS phone_ops(seq INTEGER PRIMARY KEY, path TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL, made TEXT NOT NULL)");
    store.run("CREATE TABLE IF NOT EXISTS phone_blocks(tbl TEXT, at INTEGER, hash TEXT NOT NULL, PRIMARY KEY(tbl, at)) WITHOUT ROWID");
    store.run("CREATE TABLE IF NOT EXISTS phone_touched(tbl TEXT, at INTEGER, PRIMARY KEY(tbl, at)) WITHOUT ROWID");
    store.run("CREATE TABLE IF NOT EXISTS phone_loose(tbl TEXT, id INTEGER, PRIMARY KEY(tbl, id)) WITHOUT ROWID");
    this.map = new Map(JSON.parse(this.kv("map") || "[]"));
    this.replay = core({ store: () => store, mine: store, send: () => {} });
    if (this.host) this.count();
  }
  /** The device with the main copy. Empty while this one stands on its own. */
  get host() { return this.kv("host"); }

  private count() {
    const { store } = this;
    // Whatever changes a row, its block is fetched again next time.
    for (const [t, [key]] of Object.entries(TABLES)) for (const [on, row] of [["INSERT", "NEW"], ["UPDATE", "NEW"], ["DELETE", "OLD"]]) {
      const loose = LOOSE.includes(t) ? ` INSERT OR IGNORE INTO phone_loose VALUES('${t}', ${row}.id);` : "";
      store.run(`CREATE TRIGGER IF NOT EXISTS phone_${t}_${on.toLowerCase()} AFTER ${on} ON ${t} BEGIN INSERT OR IGNORE INTO phone_touched VALUES('${t}', ${row}.${key} / ${BLOCK});${loose} END`);
    }
    let next = Math.max(LOCAL, +(this.kv("next") || 0), ...NUMBERED.map((t) => (store.get(`SELECT MAX(id) n FROM ${t}`)?.n ?? 0) + 1));
    store.next = () => { const n = next++; this.set("next", String(next)); return n; };
    store.made = (t, id) => { this.made.push([t, id]); };
  }
  private uncount() {
    for (const t of Object.keys(TABLES)) for (const on of ["insert", "update", "delete"]) this.store.run(`DROP TRIGGER IF EXISTS phone_${t}_${on}`);
    this.store.next = () => null; this.store.made = () => {};
  }
  private forget() {
    for (const t of ["ops", "blocks", "touched", "loose"]) this.store.run(`DELETE FROM phone_${t}`);
    this.map.clear(); this.fresh = [];
    for (const k of ["map", "rev", "behind", "seq", "next"]) this.set(k, "");
  }

  /** Starts to follow another device. What was here before is written down first, so it ends up on both. */
  follow(host: string) {
    const { store } = this;
    // The same one as before: it goes on where it stopped.
    if (this.host === host) { this.set("rev", ""); return; }
    store.tx(() => {
      this.uncount();
      let next = Math.max(LOCAL, ...NUMBERED.map((t) => (store.get(`SELECT MAX(id) n FROM ${t}`)?.n ?? 0) + 1));
      const maps = Object.fromEntries(NUMBERED.map((t) => [t, new Map(store.all(`SELECT id FROM ${t} WHERE id < ? ORDER BY id`, LOCAL).map((r) => [r.id as number, next++]))]));
      renumber(store, maps);
      this.forget();
      const now = Date.now();
      let seq = 0;
      for (const b of everything(store)) store.run("INSERT INTO phone_ops(seq, path, body, at, made) VALUES(?,?,?,?,?)", ++seq, "rows", JSON.stringify(b), now, "[]");
      this.set("seq", String(seq)); this.set("host", host); this.set("merging", seq ? "1" : "");
      this.set("dressed", store.setting("look") ? "1" : "");
      this.count();
    });
  }
  /** Stands on its own again, with everything that is here. */
  settle() {
    const { store } = this;
    if (!this.host) return;
    store.tx(() => {
      this.uncount();
      renumber(store, Object.fromEntries(NUMBERED.map((t) => {
        let next = store.get(`SELECT MAX(id) n FROM ${t} WHERE id < ?`, LOCAL)?.n ?? 0;
        return [t, new Map(store.all(`SELECT id FROM ${t} WHERE id >= ? ORDER BY id`, LOCAL).map((r) => [r.id as number, ++next]))];
      })));
      this.forget();
      for (const k of ["host", "merging"]) this.set(k, "");
    });
  }

  kv(key: string, fallback = ""): string { return this.store.get("SELECT value FROM phone_kv WHERE key = ?", key)?.value ?? fallback; }
  set(key: string, value: string) { this.store.run("INSERT INTO phone_kv(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value); }
  /** How many changes the main copy does not have yet. */
  waiting(): number { return this.store.get("SELECT COUNT(*) n FROM phone_ops")!.n + (this.store.get("SELECT 1 FROM phone_loose LIMIT 1") ? 1 : 0); }
  get merging() { return this.kv("merging") === "1"; }
  /** What a row that had a number of this device is called now. */
  now = <T,>(v: T): T => (this.map.size ? rename(v, (id) => this.map.get(id)) : v);

  private note(path: string, body: unknown, made: Made) {
    const seq = +(this.kv("seq") || 0) + 1;
    this.set("seq", String(seq));
    this.store.run("INSERT INTO phone_ops(seq, path, body, at, made) VALUES(?,?,?,?,?)", seq, path, JSON.stringify(body), Date.now(), JSON.stringify(made));
  }
  /** Writes down what changed without passing through keep, such as chats that were brought in. */
  collect() {
    const { store } = this;
    store.tx(() => {
      const loose = store.all("SELECT tbl, id FROM phone_loose").map((r) => [r.tbl, r.id] as [string, number]);
      if (!loose.length) return;
      for (const b of gather(store, loose)) {
        // A long import goes over in pieces.
        const { entries = [], ...rest } = b;
        let part: Batch["entries"] = [], size = 0;
        const parts = [part];
        for (const e of entries) { part.push(e); if (!b.change && (size += e.text.length + 200) > 900_000) { parts.push((part = [])); size = 0; } }
        parts.forEach((entries, i) => { if (!i || entries.length) this.note("rows", i ? { entries } : { ...rest, entries }, []); });
      }
      store.run("DELETE FROM phone_loose");
    });
  }

  /** Makes a change here and writes it down for the main copy, both or neither. */
  keep = <T,>(path: string, body: any, run: () => T): T => {
    const { store } = this;
    if (!this.host) return run();
    if (path === "act" && body.name === "undo") {
      // The last change here may not be the last one there, so it is named.
      const id = store.get("SELECT id FROM changes WHERE undone = 0 ORDER BY id DESC LIMIT 1")?.id;
      if (!id) return run();
      path = "undo"; body = { id };
    } else if (path === "undo" && !body.id) body = { id: store.get("SELECT id FROM changes WHERE undone = 0 ORDER BY id DESC LIMIT 1")?.id };
    return store.tx(() => {
      this.collect();
      this.made = [];
      const out = run();
      this.note(path, body, this.made);
      store.run("DELETE FROM phone_loose");
      return out;
    });
  };
  private ops(limit = 6_000_000): Op[] {
    const out: Op[] = [];
    let size = 0;
    for (const { seq, n } of this.store.all("SELECT seq, length(body) n FROM phone_ops ORDER BY seq")) {
      if (out.length && limit !== Infinity && (size + n > limit || out.length >= 200)) break;
      size += n;
      const r = this.store.get("SELECT * FROM phone_ops WHERE seq = ?", seq)!;
      out.push({ seq: r.seq, path: r.path, body: JSON.parse(r.body), at: r.at, made: JSON.parse(r.made) });
    }
    return out;
  }
  private named = (o: Op) => (this.map.size ? rename(o.body, (id) => this.map.get(id), o.path === "rows") : o.body);
  private learn(pairs: [number, number][]) {
    if (!pairs.length) return;
    const now = new Map(pairs);
    for (const [k, v] of this.map) if (now.has(v)) this.map.set(k, now.get(v)!);
    for (const [from, to] of pairs) this.map.set(from, to);
    this.fresh.push(...pairs);
    if (!this.merging) while (this.map.size > 4000) this.map.delete(this.map.keys().next().value!);
    this.set("map", JSON.stringify([...this.map]));
  }

  /** Hands over what was changed here. Gives back what the main copy could not do. */
  async push(link: Link): Promise<string[]> {
    const wrong: string[] = [], all = this.waiting();
    this.collect();
    for (let ops = this.ops(); ops.length; ops = this.ops()) {
      const { done } = await link.ask<{ done: Done[] }>("ops", { ops: ops.map((o) => ({ ...o, body: this.named(o) })), acked: ops[0].seq - 1 }, 90_000), stopped = done.find((d) => d.stop);
      this.store.tx(() => {
        for (const d of done) {
          const op = ops.find((o) => o.seq === d.seq);
          if (!op || d.stop) continue;
          if (d.error) wrong.push(d.error);
          this.learn(d.pairs ?? pairUp(op.made, d.made));
          this.store.run("DELETE FROM phone_ops WHERE seq = ?", d.seq);
        }
        this.set("behind", "1");
      });
      // Rows that were not taken are still only here, so nothing may be replaced yet.
      if (stopped) throw new Error(stopped.error);
      if (this.merging) this.progress(all - this.waiting(), all);
      if (!done.length) break;
    }
    return wrong;
  }

  private touched() { return new Set(this.store.all("SELECT tbl, at FROM phone_touched").map((r) => `${r.tbl}:${r.at}`)); }
  /** Brings this copy up to the main one. Gives back whether anything came in. */
  async pull(link: Link): Promise<boolean> {
    const { store } = this, got = new Map<string, Block>();
    const clean = !this.touched().size && this.kv("behind") !== "1";
    const sheet = await link.ask<Sheet>("sheet", { rev: clean ? this.kv("rev") : "" });
    if (sheet.same) return false;
    for (let round = 0; ; round++) {
      const have = new Map(store.all("SELECT tbl, at, hash FROM phone_blocks").map((r) => [`${r.tbl}:${r.at}`, r.hash])), touched = this.touched();
      const need = Object.entries(sheet.blocks).flatMap(([t, list]) => list.filter(([b, h]) => TABLES[t] && !got.has(`${t}:${b}`) && (touched.has(`${t}:${b}`) || have.get(`${t}:${b}`) !== h)).map(([b]) => [t, b] as [string, number]));
      if (!need.length) {
        for (let i = 0; this.held(); i++) { if (i > 240) return false; await new Promise((r) => setTimeout(r, 250)); }
        this.collect();
        store.tx(() => this.apply(sheet, got));
        return true;
      }
      if (round > 5) throw new Error("The record keeps changing. It will be tried again.");
      for (const all = need.length; need.length;) {
        const { blocks } = await link.ask<{ blocks: Block[] }>("blocks", { want: need });
        if (!blocks.length) break;
        for (const b of blocks) got.set(`${b.table}:${b.at}`, b);
        need.splice(0, blocks.length);
        this.progress(all - need.length, all);
      }
    }
  }
  private apply(sheet: Sheet, got: Map<string, Block>) {
    const { store } = this, blocks = [...got.values()], ops = this.ops(Infinity);
    const drop = (t: string, from: number, to: number) => {
      store.run(`DELETE FROM ${t} WHERE ${TABLES[t][0]} BETWEEN ? AND ?`, from, to);
      if (t === "entries") store.run("DELETE FROM entries_fts WHERE rowid BETWEEN ? AND ?", from, to);
    };
    for (const [t, [key]] of Object.entries(TABLES)) {
      const there = new Set((sheet.blocks[t] ?? []).map(([b]) => b));
      for (const { b } of store.all(`SELECT DISTINCT ${key} / ${BLOCK} b FROM ${t}`)) if (!there.has(b)) drop(t, b * BLOCK, b * BLOCK + BLOCK - 1);
    }
    // All the old rows go first, so a row that moved can't clash with itself.
    for (const b of blocks) drop(b.table, b.at * BLOCK, b.at * BLOCK + BLOCK - 1);
    for (const b of blocks) {
      const cols = TABLES[b.table], put = `INSERT OR REPLACE INTO ${b.table}(${cols.map((c) => `"${c}"`).join(", ")}) VALUES(${cols.map(() => "?").join(", ")})`;
      for (const r of b.rows) {
        store.run(put, ...r);
        if (b.table === "entries" && r[10]) store.run("INSERT INTO entries_fts(rowid, text) VALUES(?,?)", r[0], r[10]);
      }
    }
    store.run("DELETE FROM phone_blocks");
    let exact = true;
    for (const [t, list] of Object.entries(sheet.blocks)) for (const [b, h] of list) {
      const real = got.get(`${t}:${b}`)?.hash ?? h;
      exact &&= real === h;
      store.run("INSERT INTO phone_blocks(tbl, at, hash) VALUES(?,?,?)", t, b, real);
    }
    store.run("DELETE FROM phone_touched");
    for (const [k, v] of Object.entries(sheet.settings)) {
      // The look is yours to choose on each screen. The first time it comes along.
      if ((k === "look" || k === "sight") && this.kv("dressed") === "1") continue;
      store.setSetting(k, v);
    }
    this.set("dressed", "1");
    // A block can be newer than the sheet. The next look will settle it.
    this.set("rev", exact ? sheet.rev : "");
    this.set("behind", "0");
    // What was done here in the meantime is done again on top.
    for (const op of ops) {
      const body = this.named(op);
      this.made = [];
      let pairs: [number, number][] | void = undefined;
      try { pairs = asOf(op.at, () => redo(this.replay, store, op.path, body)); } catch { /* the main copy will say so too */ }
      store.run("UPDATE phone_ops SET body = ?, made = ? WHERE seq = ?", JSON.stringify(body), JSON.stringify(this.made), op.seq);
      this.learn(pairs ?? pairUp(op.made, this.made));
    }
    store.run("DELETE FROM phone_loose");
    if (!ops.length) this.set("merging", "");
    const pairs = this.fresh.splice(0);
    if (pairs.length) queueMicrotask(() => this.moved(pairs));
  }
}
