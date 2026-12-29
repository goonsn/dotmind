/** The part of node:sqlite the record uses, on top of the SQLite that runs in a web page. */
import type { Database, PreparedStatement, Sqlite3Static } from "@sqlite.org/sqlite-wasm";

let lib: { sqlite: Sqlite3Static; open(path: string): Database };
export const use = (l: typeof lib) => { lib = l; };

/** SQLite holds about 12 KB for every statement until it is given back. The ones used last stay, the others are made again when they are needed. */
const KEEP = 80, warm = new Set<Statement>();
class Statement {
  private made: PreparedStatement | null = null;
  private busy = false;
  readonly db: Database;
  private sql: string;
  constructor(db: Database, sql: string) { this.db = db; this.sql = sql; }
  private get s(): PreparedStatement {
    warm.delete(this); warm.add(this);
    if (this.made) return this.made;
    if (warm.size > KEEP) for (const old of warm) if (!old.busy && old !== this) { old.rest(); break; }
    return (this.made = this.db.prepare(this.sql));
  }
  rest() { warm.delete(this); this.made?.finalize(); this.made = null; }
  private bind(p: any[]) {
    this.s.reset();
    if (!this.s.parameterCount) return;
    this.s.clearBindings();
    p.forEach((v, i) => this.s.bind(i + 1, v === undefined ? null : v));
  }
  /** Starting over must not hide what went wrong. */
  private done() { this.busy = false; try { this.made?.reset(); } catch { /* it was said already */ } }
  private row() {
    const names = this.s.getColumnNames(), out: Record<string, any> = {};
    names.forEach((n, i) => { out[n] = this.s.get(i); });
    return out;
  }
  all(...p: any[]) {
    this.busy = true;
    const out = [];
    try { this.bind(p); while (this.s.step()) out.push(this.row()); } finally { this.done(); }
    return out;
  }
  get(...p: any[]) {
    this.busy = true;
    try { this.bind(p); return this.s.step() ? this.row() : undefined; } finally { this.done(); }
  }
  run(...p: any[]) {
    this.busy = true;
    try { this.bind(p); while (this.s.step()); } finally { this.done(); }
    return { lastInsertRowid: Number(lib.sqlite.capi.sqlite3_last_insert_rowid(this.db)), changes: this.db.changes() };
  }
}
export class DatabaseSync {
  readonly db: Database;
  constructor(path: string) { this.db = lib.open(path); }
  exec(sql: string) { this.db.exec(sql); }
  prepare(sql: string) { return new Statement(this.db, sql); }
  close() { for (const s of [...warm]) if (s.db === this.db) s.rest(); this.db.close(); }
}
