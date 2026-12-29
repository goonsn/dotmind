import assert from "node:assert/strict";
import { test } from "node:test";
import { core, redo } from "../server/core.ts";
import { Store } from "../server/store.ts";
import { drop, follow, keep, kept } from "../web/src/drafts.ts";
import { type Edit, bold, carryOn, firstLine, indent } from "../web/src/note-text.ts";

function page() {
  const s = new Store(":memory:"), sent: { type: string; data: any }[] = [];
  const at = core({ store: () => s, mine: s, send: (type, data) => { sent.push({ type, data }); } });
  const call = (path: string, a: object) => at.routes[path](a) as any;
  const write = (title: string, text: string) => s.saveNote({ title, lines: [{ text, cites: [], by: "You" }], by: "You" });
  const says = (id: number) => s.note(id)!.lines.map((l) => l.text).join("\n");
  return { s, at, sent, call, write, says };
}

test("links follow a note to its new title, in the same change and without a new date", () => {
  const { s, call, write, says, at } = page();
  const a = write("Old name", "First"), b = write("Other", "See [[old NAME]] and [[Else]]"), when = s.note(b)!.updated;
  const r = call("POST /api/note", { id: a, title: "New name", lines: [{ text: "First", cites: [] }] });
  assert.deepEqual([r.links, says(b), s.note(b)!.updated, s.note(a)!.backlinks.length], [[b], "See [[New name]] and [[Else]]", when, 1]);
  call("POST /api/undo", { id: r.changeId });
  assert.deepEqual([says(b), s.note(a)!.title], ["See [[old NAME]] and [[Else]]", "Old name"]);
  at.perform("edit_note", { title: "Old name", rename: "Third" }, "Claude", false, true);
  assert.equal(says(b), "See [[Third]] and [[Else]]");
  // With a second note of the same title nobody can say which one is meant.
  write("Third", "Twin");
  call("POST /api/note", { id: a, title: "Fourth", lines: [{ text: "First", cites: [] }] });
  assert.equal(says(b), "See [[Third]] and [[Else]]");
});

test("removing a note, and what is done with an entry, can be taken back from the message about it", () => {
  const { s, sent, call, write } = page(), n = write("Gone soon", "Words"), e = s.add({ source: "test", sourceId: "1", speaker: "me", ts: 1000, text: "An idea about bees", tags: ["idea"] })!.id;
  const last = () => sent.filter((x) => x.type === "change").at(-1)!.data;
  call("POST /api/note", { id: n, title: "Gone soon", drop: true });
  assert.equal(s.note(n), null);
  assert.equal(last().summary, "Removed the note Gone soon");
  call("POST /api/undo", { id: last().id });
  assert.ok(s.note(n));
  call("POST /api/entry", { do: "private", id: e, on: true });
  call("POST /api/undo", { id: last().id });
  assert.equal(s.count({}), 1);
  call("POST /api/entry", { do: "untag", id: e, tag: "idea" });
  call("POST /api/undo", { id: last().id });
  assert.deepEqual(s.entry(e)!.tags, ["idea"]);
});

test("a number from the sample takes nothing back in the person's own record", () => {
  const { s, call, write } = page(), a = write("A", "x"), { changeId: id } = call("POST /api/note", { id: a, title: "B", lines: [] });
  assert.throws(() => call("POST /api/undo", { id, record: "sample" }));
  assert.throws(() => call("POST /api/review", { ids: [id], undo: ["x"], record: "sample" }));
  assert.equal(s.note(a)!.title, "B");
  redo(core({ store: () => s, mine: s, send: () => {} }), s, "undo", { id, record: "mine" });
  assert.equal(s.note(a)!.title, "A");
});

test("a long conversation can be read from start to end, from the message one came from", () => {
  const { s, call } = page(), thread = s.thread("test", "t", "A long talk");
  const ids = Array.from({ length: 150 }, (_, i) => s.add({ source: "test", sourceId: `${i}`, threadId: thread, speaker: i % 2 ? "ai" : "me", ts: 1000 + i, text: `Message ${i} ${"long ".repeat(400)}` })!.id);
  const here = call("GET /api/thread", { id: ids[90] });
  assert.deepEqual([here.title, here.size, here.at, here.from, here.entries.length, here.entries[10].id], ["A long talk", 150, 90, 80, 60, ids[90]]);
  assert.ok(here.entries[0].text.length > 1900);
  const all = [0, 60, 120].flatMap((from) => call("GET /api/thread", { id: ids[90], from }).entries.map((e: any) => e.id));
  assert.deepEqual(all, ids);
  // One made private is left out, and what stands beside it can still be read.
  s.setPrivate(ids[5], true);
  assert.equal(call("GET /api/thread", { id: ids[4], from: 0 }).entries.some((e: any) => e.id === ids[5]), false);
});

test("lists go on by themselves, points move in and out, and bold comes and goes", () => {
  const does = (t: string, e: Edit | null) => (e ? t.slice(0, e.a) + e.put + t.slice(e.b) : null);
  const on = (t: string) => does(t, carryOn(t, t.length));
  assert.deepEqual(["- one", "  9. nine", "- [x] done", "plain", "- one\n- "].map(on), ["- one\n- ", "  9. nine\n  10. ", "- [x] done\n- [ ] ", null, "- one\n"]);
  const list = "- one\n- two", into = indent(list, 3, list.length, false)!;
  assert.deepEqual([does(list, into), into.from, into.to], ["  - one\n  - two", 5, 15]);
  assert.equal(does("  - one", indent("  - one", 4, 4, true)), "- one");
  assert.equal(indent("no list", 2, 2, false), null);
  assert.equal(does("a b", bold("a b", 2, 3)), "a **b**");
  assert.equal(does("a **b**", bold("a **b**", 4, 5)), "a b");
  assert.equal(firstLine("\n- [ ] **Call** the [[Plumber]] [e12]\nmore"), "Call the Plumber");
  assert.equal(firstLine("I want to remember that the workshop bench needs new clamps before the winter project starts"), "I want to remember that the workshop bench needs new clamps before the winter");
  assert.equal(firstLine("a".repeat(100)).length, 80);
});

test("what is still being written follows a note to its new title, apart for each record", () => {
  keep("write", { text: "About [[Old]]" });
  keep("note:5", { title: "B", text: "See [[old]]", of: "x" });
  keep("chat", { text: "[[Old]] stays" });
  follow("Old", "New", (id, of) => (id === 5 && of === "x" ? "y" : undefined));
  assert.deepEqual([kept("write")!.text, kept("note:5")!.text, kept("note:5")!.of, kept("chat")!.text], ["About [[New]]", "See [[New]]", "y", "[[Old]] stays"]);
  for (const k of ["write", "note:5", "chat"]) drop(k);
});
