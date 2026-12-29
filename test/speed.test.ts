import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { core } from "../server/core.ts";
import { Store } from "../server/store.ts";

let n = 0;
const put = (s: Store, text: string, folderId: number | null = null, thread?: string) => s.add({ source: "written", sourceId: `s${++n}`, speaker: "me", text, ts: 1_700_000_000_000 + n * 1000, ...(thread && { thread: { sourceId: thread, title: thread } }), folderId } as any)!.id;
const note = (s: Store, title: string, id?: number) => s.saveNote({ id, title, lines: [{ text: "The kiln is cold.", cites: [] }], by: "you" } as any);

test("the list of notes that is kept is never an old one", () => {
  const s = new Store(":memory:"), id = note(s, "Kiln");
  assert.deepEqual(s.notes().map((x) => x.title), ["Kiln"]);
  note(s, "Oven", id); assert.deepEqual(s.notes().map((x) => x.title), ["Oven"]);
  assert.throws(() => s.tx(() => { note(s, "Never", id); assert.equal(s.notes()[0].title, "Never"); throw new Error("no"); }));
  assert.equal(s.notes()[0].title, "Oven");
  // Whoever changes what they were given changes only their own.
  s.notes()[0].title = "Mine"; assert.equal(s.notes()[0].title, "Oven");
});

test("a filter by project counts the same with and without the unsorted ones", () => {
  const s = new Store(":memory:"), a = s.makeFolder("Clay"), b = s.makeFolder("Wool");
  put(s, "one", a); put(s, "two", a); put(s, "three", b); put(s, "four");
  const file = (id: number, to: number) => s.tx(() => s.run("UPDATE entries SET folder_id = ? WHERE id = ?", to, id)), ids = s.brain().ids;
  file(ids[0], a); file(ids[1], a); file(ids[2], b);
  assert.deepEqual([[0], [a], [b], [0, a], [a, b], [0, a, b], []].map((folders) => s.count({ folders })), [1, 2, 1, 3, 3, 4, 4]);
});

test("a record from before gets the new index and keeps every word", () => {
  const dir = mkdtempSync(join(tmpdir(), "speed-")), path = join(dir, "record.db");
  try {
    let s = new Store(path); put(s, "Glaze the bowl"); s.close();
    const old = new DatabaseSync(path); old.exec("DROP INDEX entries_own"); old.close();
    s = new Store(path);
    assert.ok(s.get("SELECT 1 FROM sqlite_master WHERE name = 'entries_own'")); assert.equal(s.count({}), 1); assert.ok(s.verify().ok); s.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the window is told when the brain is another one, and only then", async () => {
  const s = new Store(":memory:"), sent: string[] = [], at = core({ store: () => s, mine: s, holds: true, send: (type) => { sent.push(type); } });
  const stamp = async () => ((await at.state()) as { stamp: string }).stamp;
  put(s, "one"); const was = await stamp();
  s.setSetting("look", "{}"); assert.equal(await stamp(), was);
  put(s, "two"); assert.notEqual(await stamp(), was);
  sent.length = 0; await at.routes["POST /api/next/seen"]({ key: "1-2" });
  assert.deepEqual(sent, []); assert.deepEqual(JSON.parse(s.setting("next", "{}")).seen, ["1-2"]);
});
