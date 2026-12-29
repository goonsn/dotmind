import assert from "node:assert/strict";
import { test } from "node:test";
import { rows, words } from "../shared/diff.ts";
import { ACTION, type Ctx } from "../server/actions.ts";
import { act, understand } from "../server/intent.ts";
import { review, takeBack } from "../server/review.ts";
import { Store } from "../server/store.ts";

const setup = () => {
  const store = new Store(":memory:"), ids: number[] = [], c: Ctx = { store, actor: "Claude", view: { screen: "brain", filter: {} } };
  const run = (name: string, args: any) => { const r = ACTION.get(name)!.run(c, args); if (r.changeId) ids.push(r.changeId); return r; };
  const text = (title: string) => { const id = store.findNote(title); return id && store.note(id)!.lines.map((l) => l.text).join("\n"); };
  const say = (words: string) => act(understand(words, c), c, (_, __, go) => { const r = go(); if (r.changeId) ids.push(r.changeId); return r; });
  return { store, ids, run, text, say };
};
const L = (...t: string[]) => t.map((text) => ({ text }));

test("changed lines are paired with what they were", () => {
  assert.deepEqual(rows(["a", "The oven takes 20 minutes", "b", "c"], ["a", "The oven takes 35 minutes", "b", "new", "c"]).map((r) => r.is), ["same", "reworded", "same", "added", "same"]);
  assert.deepEqual(rows(["a", "b"], ["b"]).map((r) => r.is), ["cut", "same"]);
  assert.deepEqual(rows([], ["x"]).map((r) => r.is), ["added"]);
  const w = words("The oven takes 20 minutes", "The oven takes 35 minutes");
  assert.deepEqual(w.now.filter((p) => p.new).map((p) => p.text), ["35"]);
  assert.equal(w.was.map((p) => p.text).join(""), "The oven takes 20 minutes");
});

test("a note is edited line by line and the rest stays", () => {
  const { store, ids, run, text } = setup();
  run("write_note", { title: "Bread", lines: L("# Dough", "- Flour 500 g", "- Water 300 g", "# Oven", "- 20 minutes") });
  run("edit_note", { title: "bread", change: [{ line: "Water 300 g", text: "Water 350 g" }], add: L("- Salt 10 g"), under: "Dough" });
  assert.equal(text("Bread"), "# Dough\n- Flour 500 g\n- Water 350 g\n- Salt 10 g\n# Oven\n- 20 minutes");
  run("edit_note", { title: "Bread", change: [{ line: "20 minutes" }] });
  assert.equal(text("Bread"), "# Dough\n- Flour 500 g\n- Water 350 g\n- Salt 10 g\n# Oven");
  assert.throws(() => run("edit_note", { title: "Bread", change: [{ line: "Sugar", text: "x" }] }), /no single line/);
  assert.throws(() => run("edit_note", { title: "Bread" }), /Say what to change/);
  // Everything done to one note in one go is one item.
  assert.deepEqual(review(store, ids).map((i) => [i.did, i.title, i.changes.length]), [["Added", "Bread", 3]]);
  assert.deepEqual(review(store, ids.slice(1)).map((i) => [i.did, i.before!.length, i.after!.length]), [["Updated", 5, 5]]);
});

test("each kind of change has its own word", () => {
  const { store, ids, run } = setup();
  for (const t of ["One", "Two", "Three", "Four"]) run("write_note", { title: t, lines: L("The first line of this note", "The second line of this note") });
  const e = store.add({ source: "written", kind: "memory", speaker: "me", author: "You", ts: Date.now(), text: "Lunch is at noon on Mondays" })!;
  ids.length = 0;
  run("edit_note", { title: "One", change: [{ line: "The first line of this note", text: "The first line of my note" }] });
  run("edit_note", { title: "Two", add: L("More") });
  run("remove_note", { title: "Three" });
  run("edit_note", { title: "Four", rename: "Fourth" });
  run("correct_entry", { id: `e${e.id}`, find: "noon", replace: "one" });
  run("remember", { text: "The bins go out on Thursday evening" });
  run("make_folder", { name: "House" });
  assert.deepEqual(review(store, ids).map((i) => [i.kind, i.did, i.title]), [["note", "Adjusted", "One"], ["note", "Updated", "Two"], ["note", "Removed", "Three"], ["note", "Renamed", "Fourth"], ["entry", "Adjusted", ""], ["entry", "Added", ""], ["other", "Added", "Made the project House"]]);
  assert.throws(() => run("remove_note", { title: "On" }), /no note called/);
});

test("undoing one change leaves the others", () => {
  const { store, ids, run, text } = setup();
  run("write_note", { title: "Keep", lines: L("old words here") });
  run("write_note", { title: "Gone", lines: L("still here") });
  const e = store.add({ source: "written", kind: "memory", speaker: "me", author: "You", ts: Date.now(), text: "Lunch is at noon on Mondays" })!;
  ids.length = 0;
  run("edit_note", { title: "Keep", add: L("one") });
  run("remove_note", { title: "Gone" });
  run("edit_note", { title: "Keep", add: L("two") });
  run("correct_entry", { id: `e${e.id}`, find: "noon", replace: "one" });
  run("write_note", { title: "New", lines: L("fresh") });
  const key = (t: string) => review(store, ids).find((i) => i.title === t)!.key;
  assert.equal(takeBack(store, ids, [key("Gone"), key("Keep")]).length, 2);
  assert.equal(text("Keep"), "old words here");
  assert.equal(text("Gone"), "still here");
  assert.equal(text("New"), "fresh");
  assert.equal(store.entry(e.id)!.text, "Lunch is at one on Mondays");
  assert.deepEqual(review(store, ids).map((i) => i.did), ["Adjusted", "Added"]);
  takeBack(store, ids, review(store, ids).map((i) => i.key));
  assert.equal(store.entry(e.id)!.text, "Lunch is at noon on Mondays");
  assert.equal(store.findNote("New"), null);
  assert.deepEqual(review(store, ids), []);
  assert.ok(store.verify());
});

test("one change to two notes can be undone for one of them", () => {
  const { store, run, text } = setup();
  for (const t of ["A", "B"]) run("write_note", { title: `Note ${t}`, lines: L("first") });
  const id = (t: string) => store.findNote(`Note ${t}`)!;
  const { changeId } = store.change("Claude", "Both", () => { for (const t of ["A", "B"]) store.saveNote({ id: id(t), title: `Note ${t}`, lines: [{ text: "second", cites: [], by: "Claude" }], by: "Claude" }); });
  takeBack(store, [changeId], [`note:${id("A")}`]);
  assert.deepEqual([text("Note A"), text("Note B")], ["first", "second"]);
  assert.equal(review(store, [changeId]).length, 1);
  store.undoLast(changeId);
  assert.equal(text("Note B"), "first");
});

test("something you changed since is not lost to an undo", () => {
  const { store, ids, run, text } = setup();
  run("write_note", { title: "Plan", lines: L("first") });
  const n = store.findNote("Plan")!, mine = store.change("You", "Edited", () => store.saveNote({ id: n, title: "Plan", lines: [{ text: "my own words", cites: [], by: "You" }], by: "You" })).changeId;
  assert.equal(review(store, ids)[0].later, true);
  assert.equal(takeBack(store, ids, [`note:${n}`]).length, 0);
  assert.equal(text("Plan"), "my own words");
  // An edit made inside the window belongs to it.
  assert.equal(review(store, [...ids, mine])[0].later, false);
});

test("notes can be added, added to and removed in plain words", () => {
  const { ids, say, text, store } = setup();
  say("Add a note Shopping: milk\neggs");
  assert.equal(text("Shopping"), "milk\neggs");
  say("add to my note shopping: bread");
  say("Add a new note called shopping: tea");
  assert.equal(text("Shopping"), "milk\neggs\nbread\ntea");
  assert.match(say("delete the note Holiday"), /no note called “Holiday”/);
  assert.match(say("add to the note Holiday: sun"), /no note called/);
  assert.equal(say("Remove the note shopping"), "Removed Shopping.");
  assert.equal(store.notes().length, 0);
  assert.equal(ids.length, 4);
});
