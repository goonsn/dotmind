import assert from "node:assert/strict";
import { test } from "node:test";
import { type Options, core, redo } from "../server/core.ts";
import { record } from "../phone/record.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";

/** A window that shows the sample, over an empty record of the person's own. */
function beside() {
  const mine = new Store(":memory:"), sample = new Store(":memory:"), sent: { type: string; data: any }[] = [], ops: { path: string; body: any }[] = [];
  fillSample(sample);
  const keep: Options["keep"] = (path, body, run) => { ops.push({ path, body: JSON.parse(JSON.stringify(body)) }); return run(); };
  const at = core({ store: () => sample, mine, keep, send: (type, data) => { sent.push({ type, data }); } });
  return { mine, sample, at, sent, ops, note: (b: object) => at.routes["POST /api/note"](b) as any };
}

test("a new note and a thought written beside the sample are kept in the person's own record", () => {
  const { mine, sample, at, sent, ops, note } = beside(), before = [sample.count({}), sample.notes().length];
  const own = sample.notes()[0];
  assert.deepEqual(note({ title: "Mine", folderId: sample.folders()[0].id, lines: [{ text: `See [[${own.title}]] and [[Mine]]`, cites: [1] }] }), { own: true });
  const r = at.perform("remember", { text: "I want to keep bees", folder: sample.folders()[0].name }, "You", true);
  assert.equal(r.view, undefined);
  assert.equal(r.changeId, undefined);
  assert.deepEqual([sample.count({}), sample.notes().length], before);
  assert.equal(mine.count({}), 1);
  assert.equal(mine.folders().some((f) => f.name === sample.folders()[0].name), false);
  const kept = mine.note(mine.notes()[0].id)!;
  assert.deepEqual([kept.title, kept.folderId, kept.lines[0].text, kept.lines[0].cites], ["Mine", null, `See ${own.title} and [[Mine]]`.replace("[[Mine]]", "Mine"), []]);
  assert.equal(sent.filter((s) => s.type === "view").length, 0);
  assert.deepEqual(sent.filter((s) => s.type === "change").map((s) => [s.data.own, s.data.id]), [[true, undefined], [true, undefined]]);
  // Another device of the person gets the same two, and nothing of the sample.
  const other = new Store(":memory:"), seat = core({ store: () => other, mine: other, send: () => {} });
  for (const o of ops) redo(seat, other, o.path, o.body);
  assert.deepEqual([other.count({}), other.notes().map((n) => n.title)], [1, ["Mine"]]);
});

test("changing the sample's own notes stays in the sample, and nothing of it is handed on", () => {
  const { mine, sample, at, ops, note } = beside(), n = sample.note(sample.notes()[0].id)!;
  note({ id: n.id, title: "Changed", lines: n.lines });
  at.perform("write_note", { title: "Changed", lines: [{ text: "Once more" }] }, "Claude");
  note({ id: n.id, title: "Changed", drop: true });
  at.perform("undo", {}, "You");
  assert.deepEqual([mine.count({}), mine.notes().length, ops.length], [0, 0, 0]);
  assert.equal(sample.note(n.id)!.lines[0].text, "Once more");
});

test("a note an assistant writes beside the sample never replaces one of the person's own", () => {
  const { mine, at } = beside();
  mine.saveNote({ title: "Plans", lines: [{ text: "My words", cites: [], by: "You" }], by: "You" });
  at.perform("write_note", { title: "Plans", lines: [{ text: "New words", cites: [1] }] }, "Claude");
  assert.deepEqual(mine.notes().map((n) => [n.title, mine.note(n.id)!.lines[0].text]).sort(), [["Plans 2", "New words"], ["Plans", "My words"]]);
});

test("a phone keeps them too, and writes them down for the computer it follows", async () => {
  const mine = new Store(":memory:");
  mine.setSetting("sample", "on");
  const phone = record({ store: mine, wire: { post: async () => { throw new Error("off"); }, find: async () => [] }, air: { open: async () => 1, close() {}, addresses: () => [] }, name: "Phone", id: "a".repeat(32), send: () => {} });
  phone.copy.follow("computer");
  await phone.call("POST /api/note", { title: "On the go", lines: [{ text: "Kept" }] });
  await phone.call("POST /api/act", { name: "remember", args: { text: "I want to keep bees" } });
  await phone.call("POST /api/entry", { do: "private", id: 1, on: true });
  assert.deepEqual([mine.notes().map((n) => n.title), mine.count({}), phone.copy.waiting()], [["On the go"], 1, 2]);
  phone.host.close();
});
