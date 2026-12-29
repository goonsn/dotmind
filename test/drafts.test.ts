import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { LOCAL } from "../shared/ids.ts";
import { Store } from "../server/store.ts";

const disk = new Map<string, string>();
let full = false;
Object.defineProperty(globalThis, "localStorage", { value: {
  get length() { return disk.size; }, key: (i: number) => [...disk.keys()][i] ?? null, getItem: (k: string) => disk.get(k) ?? null, removeItem: (k: string) => void disk.delete(k),
  setItem: (k: string, v: string) => { if (full) throw new Error("full"); disk.set(k, v); },
} });
const { agree, draftsOf, drafted, drop, fate, flush, keep, kept, load, printOf, renumber, settle, startOver } = await import("../web/src/drafts.ts");
const text = (key: string) => kept(key)?.text;
beforeEach(() => { flush(); disk.clear(); full = false; draftsOf("sample"); draftsOf("mine"); load(); });

test("words are there after a restart", () => {
  keep("write", { title: "Letter", text: "Dear", folder: 3 });
  flush(); load();
  assert.deepEqual([kept("write")!.title, text("write"), kept("write")!.folder], ["Letter", "Dear", 3]);
});

test("someone who never stops typing loses less than a second", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    for (let i = 1; i <= 30; i++) { keep("write", { text: "a".repeat(i) }); mock.timers.tick(100); }
    load(); // as if the window was gone at once
    assert.ok(text("write")!.length >= 22, `${text("write")!.length} letters`);
  } finally { mock.timers.reset(); }
});

test("the sample and one's own record never see each other's drafts", () => {
  keep("write", { text: "mine" });
  draftsOf("sample");
  assert.equal(kept("write"), undefined);
  keep("write", { text: "theirs" }); flush(); load();
  assert.equal(text("write"), "theirs");
  draftsOf("mine");
  assert.equal(text("write"), "mine");
});

test("a quick thought is one's own, so half of one is there whichever record is open", () => {
  keep("quick", { text: "half a thought" }); draftsOf("sample");
  assert.equal(text("quick"), "half a thought");
  keep("quick", { text: "half a thought and more" }); flush(); load(); draftsOf("mine");
  assert.equal(text("quick"), "half a thought and more");
  drop("quick");
});

test("saved is gone, also after a restart, and blanks were never a draft", () => {
  keep("note:4", { text: "x" }); flush(); drop("note:4"); flush(); load();
  assert.equal(kept("note:4"), undefined);
  keep("write", { title: " ", text: "\n " }); flush();
  assert.equal(disk.size, 0);
  keep("chat", { text: "half a question" }); flush(); keep("chat", { text: "" });
  assert.equal(disk.size, 0);
});

test("two notes keep their own words", () => {
  keep("note:4", { text: "four" }); keep("note:17", { text: "seventeen" }); flush(); load();
  assert.deepEqual([text("note:4"), text("note:17"), drafted()], ["four", "seventeen", " 4 17 "]);
  drop("note:4");
  assert.deepEqual([text("note:17"), drafted()], ["seventeen", " 17 "]);
});

test("starting over can be undone, and so can the undoing", () => {
  keep("write", { text: "first" }); flush();
  const undo = startOver("write");
  assert.equal(disk.size, 0);
  keep("write", { text: "second" });
  const again = undo();
  assert.equal(text("write"), "first");
  again(); load();
  assert.equal(text("write"), "second");
});

test("undo reaches the record it came from", () => {
  keep("write", { text: "mine" });
  const undo = startOver("write");
  draftsOf("sample"); undo();
  assert.equal(kept("write"), undefined);
  draftsOf("mine");
  assert.equal(text("write"), "mine");
});

test("a full disk and a very long text are no error, the words wait in the window", () => {
  full = true; keep("write", { text: "x" }); flush();
  assert.deepEqual([text("write"), fate("write")], ["x", "full"]);
  full = false; keep("write", { text: "y".repeat(300_001) }); flush();
  assert.deepEqual([text("write")!.length, fate("write"), disk.size], [300_001, "long", 0]);
});

test("an older version on the disk says that newer words are missing", () => {
  keep("write", { text: "short" }); flush();
  keep("write", { text: "y".repeat(300_001) }); flush(); load();
  assert.deepEqual([text("write"), fate("write")], ["short", "older"]);
  keep("write", { text: "short again" }); flush(); load();
  assert.deepEqual([text("write"), fate("write")], ["short again", "kept"]);
});

test("a draft stays with its own note when the number goes to another one", () => {
  const alpha = { id: 10, created: 1000 }, beta = { id: 10, created: 2000 };
  settle([alpha]);
  keep("note:10", { title: "Alpha", text: "private" }); flush();
  assert.equal(settle([]).size, 0); // taken back, and it may still return
  assert.equal(settle([alpha]).size, 0);
  assert.deepEqual([...settle([beta])], [[10, -1000]]);
  load();
  assert.deepEqual([kept("note:10"), text("note:-1000"), drafted()], [undefined, "private", " -1000 "]);
  keep("note:10", { text: "for beta" }); settle([beta]);
  assert.deepEqual([text("note:10"), text("note:-1000")], ["for beta", "private"]);
});

test("the sample is made anew at every start, and its drafts stay", () => {
  draftsOf("sample"); settle([{ id: 4, created: 1 }]); keep("note:4", { text: "x" }); flush(); load();
  assert.equal(settle([{ id: 4, created: 2 }]).size, 0);
  assert.equal(text("note:4"), "x");
});

test("old and broken ones are cleared at the start, other things on the disk are left alone", () => {
  disk.set("look", "{}"); disk.set("dotmind.draft.own.write", "{oops");
  disk.set("dotmind.draft.own.note:1", JSON.stringify({ title: "", text: "old", folder: 0, of: "", at: Date.now() - 61 * 864e5 }));
  disk.set("dotmind.draft.own.note:2", JSON.stringify({ title: "", text: "new", folder: 0, of: "", at: Date.now() - 59 * 864e5 }));
  load();
  assert.deepEqual([...disk.keys()], ["look", "dotmind.draft.own.note:2"]);
});

test("a draft moves along when its note gets its real number", () => {
  keep("note:" + (LOCAL + 1), { text: `see [e${LOCAL + 2}]`, of: "a.b" }); keep("write", { text: "stays" }); flush();
  renumber((id) => ({ [LOCAL + 1]: 9, [LOCAL + 2]: 40 })[id]);
  load();
  assert.deepEqual([kept(`note:${LOCAL + 1}`), text("note:9"), kept("note:9")!.of, text("write")], [undefined, "see [e40]", "a.b", "stays"]);
});

test("a note that says something else has another print", () => {
  const n = { title: "Tea", text: "Green", folder: 2 };
  assert.equal(printOf(n), printOf({ ...n }));
  for (const other of [{ title: "Teas" }, { text: "green" }, { folder: 3 }]) assert.notEqual(printOf(n), printOf({ ...n, ...other }));
});

test("a note counts as the same after its numbers changed at a sync", () => {
  const to = (id: number) => ({ [LOCAL + 2]: 40, [LOCAL + 3]: 12 })[id];
  for (const [n, after] of [
    [{ title: "Tea", text: `Green [e${LOCAL + 2}]\nBlack`, folder: 0 }, { title: "Tea", text: "Green [e40]\nBlack", folder: 0 }],
    [{ title: "Tea", text: "Green", folder: LOCAL + 3 }, { title: "Tea", text: "Green", folder: to(LOCAL + 3)! }],
  ]) {
    assert.ok(agree(printOf(n), printOf(after)));
    assert.ok(!agree(printOf(n), printOf({ ...after, text: after.text + "." })));
  }
  const cited = { title: "Tea", text: "Green [e4]", folder: 0 };
  for (const text of ["Green [e5]", "Green [e4, e5]", "Green"]) assert.ok(!agree(printOf(cited), printOf({ ...cited, text })));
});

test("a merged folder is no change to the note, and the record says where it went", () => {
  const s = new Store(":memory:"), a = s.makeFolder("Greenhouse"), b = s.makeFolder("Garden"), c = s.makeFolder("Outside");
  const n = { title: "Tea", text: "Green", folder: a };
  s.mergeFolders(a, b); s.mergeFolders(b, c);
  const now = (id: number) => s.folders().find((f) => f.id === id || f.was?.includes(id))?.id ?? 0;
  assert.equal(now(a), c);
  assert.ok(agree(printOf(n), printOf({ ...n, folder: c }), now));
  assert.ok(!agree(printOf(n), printOf({ ...n, folder: 0 }), now));
});
