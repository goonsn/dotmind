import { DatabaseSync } from "node:sqlite";
import type { Block } from "../shared/channel.ts";
import type { Shelf } from "../server/replica.ts";

/** Blocks of a first sync that is not finished. They lie in a file of their own, so the record and its second copy stay as they are. */
export function shelf(path: string): Shelf {
  let db: DatabaseSync | null = null;
  const open = () => { if (!db) { db = new DatabaseSync(path); db.exec("PRAGMA secure_delete = ON; CREATE TABLE IF NOT EXISTS came(tbl TEXT, at INTEGER, body TEXT NOT NULL, PRIMARY KEY(tbl, at))"); } return db; };
  // It only saves time. When it can't be used, everything is fetched again.
  const well = <T,>(run: () => T, or: T): T => { try { return run(); } catch { return or; } };
  return {
    put: (blocks) => well(() => { const d = open(); d.exec("BEGIN"); try { const s = d.prepare("INSERT OR REPLACE INTO came VALUES(?,?,?)"); for (const b of blocks) s.run(b.table, b.at, JSON.stringify(b)); d.exec("COMMIT"); } catch (e) { well(() => d.exec("ROLLBACK"), undefined); throw e; } }, undefined),
    take: () => well(() => (open().prepare("SELECT body FROM came").all() as { body: string }[]).map((r) => JSON.parse(r.body)), []),
    clear: () => well(() => { const d = open(); if (d.prepare("SELECT 1 FROM came LIMIT 1").get()) d.exec("DELETE FROM came; VACUUM"); }, undefined),
  };
}
