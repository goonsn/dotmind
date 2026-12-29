/** The phone's own care for its record: damage, the second copy, and long syncs that are cut off. */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { shelf } from "../phone/shelf.ts";
import { mend } from "../server/mend.ts";
import { Copies } from "../server/backup.ts";
import { Store } from "../server/store.ts";
import * as shim from "../phone/shims/sqlite.ts";

const homes: string[] = [];
const home = () => { const h = mkdtempSync(join(tmpdir(), "mindspeck-second-")); homes.push(h); return h; };
after(() => { for (const h of homes) try { rmSync(h, { recursive: true, force: true }); } catch { /* still open */ } });

function filled(path: string) {
  const s = new Store(path);
  s.tx(() => { for (let i = 0; i < 600; i++) s.add({ source: "written", speaker: "me", ts: i + 1, text: `river number${i} ${Array.from({ length: 40 }, (_, k) => `word${(i * 31 + k * 977) % 5000}`).join(" ")}` }); });
  s.erase(7);
  s.saveNote({ title: "Newest", lines: [{ text: "Written a moment ago", cites: [], by: "You" }], by: "You" });
  s.scour(); s.close();
}
/** Spoils one page of a table, as a bad piece of storage would. */
function spoil(path: string, table: string) {
  const db = new DatabaseSync(path), size = db.prepare("PRAGMA page_size").get()!.page_size as number;
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  const pages = db.prepare("SELECT pageno n FROM dbstat WHERE name = ? AND pagetype = 'leaf' ORDER BY pageno").all(table) as { n: number }[];
  db.close();
  const b = readFileSync(path), at = (pages[pages.length >> 1].n - 1) * size;
  b.fill(7, at, at + size); writeFileSync(path, b);
}

test("a damaged search index costs nothing, and is made anew", () => {
  for (const table of ["entries_fts_data", "entries_fts_content"]) {
    const h = home(), path = join(h, "record.db");
    filled(path); spoil(path, table);
    assert.equal(new Copies(h).check(), "", "the computer opens it as well");
    assert.equal(mend(path), true);
    const s = new Store(path);
    assert.ok(s.sound());
    assert.equal(s.get("SELECT COUNT(*) n FROM entries WHERE text <> ''")!.n, 599);
    assert.equal(s.get("SELECT COUNT(*) n FROM entries_fts")!.n, 599, "what was erased is not in it");
    assert.equal(s.search("number300", {}, 5).length, 1);
    assert.equal(s.search("number6", {}, 5).filter((e) => e.text.includes("number6 ")).length, 0);
    assert.deepEqual(s.notes().map((n) => n.title), ["Newest"]);
    s.erase(9); assert.equal(s.search("number8", {}, 50).filter((e) => e.text.includes("number8 ")).length, 0);
    s.close();
  }
});

test("a record that lost its search index in the middle of that gets it back", () => {
  const path = join(home(), "record.db");
  filled(path);
  const db = new DatabaseSync(path);
  (db as any).enableDefensive?.(false);
  db.exec("PRAGMA writable_schema = ON; DELETE FROM sqlite_master WHERE name LIKE 'entries_fts%' OR tbl_name LIKE 'entries_fts%'; PRAGMA writable_schema = RESET;"); db.close();
  assert.equal(mend(path), true);
  const s = new Store(path);
  assert.equal(s.search("number300", {}, 5).length, 1); assert.ok(s.sound()); s.close();
});

test("a record with damaged words is left as it is", () => {
  const path = join(home(), "record.db");
  filled(path); spoil(path, "entries");
  const was = readFileSync(path);
  assert.equal(mend(path), false);
  assert.ok(readFileSync(path).equals(was));
});

test("blocks of a cut off sync wait in their own file and are gone afterwards", () => {
  const path = join(home(), "coming.db"), b = (at: number, text: string) => ({ table: "entries", at, hash: `h${at}`, rows: [[at, text]] });
  shelf(path).put([b(1, "one"), b(2, "two")]);
  const again = shelf(path);
  assert.deepEqual(again.take(), [b(1, "one"), b(2, "two")]);
  again.clear();
  assert.deepEqual(shelf(path).take(), []);
  assert.ok(!readFileSync(path).includes("two"));
});

test("the phone gives statements back, and never one that is in use", async () => {
  const { default: init } = await import("@sqlite.org/sqlite-wasm"), sqlite: any = await init();
  let raw: any;
  shim.use({ sqlite, open: () => (raw = new sqlite.oo1.DB(":memory:")) });
  const db = new shim.DatabaseSync("x"), open = () => { let n = 0, p = 0; while ((p = sqlite.capi.sqlite3_next_stmt(raw.pointer, p))) n++; return n; };
  db.exec("CREATE TABLE t(a INTEGER PRIMARY KEY, b TEXT)");
  const put = db.prepare("INSERT INTO t(b) VALUES(?)"), first = db.prepare("SELECT b FROM t WHERE a = ?");
  assert.equal(put.run("one").lastInsertRowid, 1);
  for (let i = 0; i < 500; i++) assert.equal(db.prepare(`SELECT ${i} + a AS n FROM t`).get()!.n, i + 1);
  assert.ok(open() <= 82, `${open()} are open`);
  assert.equal(first.get(1)!.b, "one"); assert.equal(put.run("two").lastInsertRowid, 2);
  assert.throws(() => db.prepare("SELECT nothing FROM t").get(), /nothing/);
  assert.deepEqual(db.prepare("SELECT b FROM t").all().map((r) => r.b), ["one", "two"]);
  db.close();
});
