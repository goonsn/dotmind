/** The part of node:sqlite the record uses, on top of the SQLite that runs in a web page. */
import type { Database, PreparedStatement, Sqlite3Static } from "@sqlite.org/sqlite-wasm";

let lib: { sqlite: Sqlite3Static; open(path: string): Database };
export const use = (l: typeof lib) => { lib = l; };

class Statement {
  private s: PreparedStatement;
  private db: Database;
  constructor(db: Database, s: PreparedStatement) { this.db = db; this.s = s; }
  private bind(p: any[]) {
    this.s.reset();
    if (!this.s.parameterCount) return;
    this.s.clearBindings();
    p.forEach((v, i) => this.s.bind(i + 1, v === undefined ? null : v));
  }
  private row() {
    const names = this.s.getColumnNames(), out: Record<string, any> = {};
    names.forEach((n, i) => { out[n] = this.s.get(i); });
    return out;
  }
  all(...p: any[]) {
    this.bind(p);
    const out = [];
    try { while (this.s.step()) out.push(this.row()); } finally { this.s.reset(); }
    return out;
  }
  get(...p: any[]) {
    this.bind(p);
    try { return this.s.step() ? this.row() : undefined; } finally { this.s.reset(); }
  }
  run(...p: any[]) {
    this.bind(p);
    try { while (this.s.step()); } finally { this.s.reset(); }
    return { lastInsertRowid: Number(lib.sqlite.capi.sqlite3_last_insert_rowid(this.db)), changes: this.db.changes() };
  }
}
export class DatabaseSync {
  readonly db: Database;
  constructor(path: string) { this.db = lib.open(path); }
  exec(sql: string) { this.db.exec(sql); }
  prepare(sql: string) { return new Statement(this.db, this.db.prepare(sql)); }
  close() { this.db.close(); }
}
