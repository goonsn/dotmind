import { DatabaseSync } from "node:sqlite";

const INDEX = "CREATE VIRTUAL TABLE entries_fts USING fts5(text, tokenize='porter unicode61')";

/** Mends a record in which only the search index or empty room is damaged. The words are all there then, and the index is made anew from them.
 *  False when it can't be, and then nothing about the notes was changed. */
export function mend(path: string): boolean {
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(path);
    (db as { enableDefensive?(on: boolean): void }).enableDefensive?.(false);
    const ok = (table?: string) => { try { return Object.values(db!.prepare(`PRAGMA quick_check${table ? `("${table}")` : "(1)"}`).get() ?? {})[0] === "ok"; } catch { return false; } };
    if (ok()) return true;
    const all = () => (db!.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string; sql: string }[]), index = all().find((t) => t.name === "entries_fts")?.sql ?? INDEX;
    const words = all().filter((t) => !t.name.startsWith("entries_fts"));
    if (!words.some((t) => t.name === "entries") || !words.every((t) => ok(t.name))) return false;
    // A damaged index can't be dropped, since that walks through it. So it is only struck off the list, in one go with the new one, and its room given back.
    db.exec("PRAGMA secure_delete = ON; BEGIN IMMEDIATE");
    try {
      db.exec("PRAGMA writable_schema = ON; DELETE FROM sqlite_master WHERE name LIKE 'entries_fts%' OR tbl_name LIKE 'entries_fts%'; PRAGMA writable_schema = RESET;");
      db.exec(`${index}; INSERT INTO entries_fts(rowid, text) SELECT id, text FROM entries WHERE text <> ''; INSERT INTO entries_fts(entries_fts, rank) VALUES('secure-delete', 1); COMMIT;`);
    } catch (e) { try { db.exec("ROLLBACK"); } catch { /* it is undone already */ } throw e; }
    // Without room for this the record is whole all the same, and the next look at it tries again.
    try { db.exec("VACUUM"); } catch { return all().every((t) => ok(t.name)); }
    return ok();
  } catch { return false; } finally { try { db?.close(); } catch { /* it never opened */ } }
}
