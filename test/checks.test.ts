import assert from "node:assert/strict";
import { test } from "node:test";
import { core, redo } from "../server/core.ts";
import { Store } from "../server/store.ts";

const setup = () => {
  const store = new Store(":memory:"), sent: { type: string; data: any }[] = [];
  const at = core({ store: () => store, mine: store, holds: true, send: (type, data) => { sent.push({ type, data }); } });
  at.perform("write_note", { title: "Bread", lines: [{ text: "# Dough" }, { text: "- Flour 500 g" }] }, "You");
  at.perform("write_note", { title: "Start here", lines: [{ text: "Read this first." }] }, "You");
  const text = (title: string) => store.note(store.findNote(title)!)!.lines.map((l) => l.text).join("\n");
  sent.length = 0;
  return { store, sent, at, text };
};
const last = (sent: { type: string; data: any }[]) => sent.filter((s) => s.type === "checks").at(-1)!.data;

test("checked notes wait for a yes and the window stays where it is", () => {
  const { store, sent, at, text } = setup();
  at.begin();
  at.perform("stale_notes", {}, "Claude", true);
  at.perform("review_note", { title: "Bread", verdict: "updated", lines: [{ text: "# Dough" }, { text: "- Flour 600 g" }] }, "Claude", true);
  assert.equal(last(sent).working, true);
  at.perform("review_note", { title: "Start here", verdict: "holds" }, "Claude", true);
  at.finish(1);
  assert.equal(text("Bread"), "# Dough\n- Flour 500 g");
  assert.deepEqual(last(sent).items.map((i: any) => [i.title, i.holds]), [["Bread", false], ["Start here", true]]);
  assert.equal(last(sent).working, false);
  assert.ok(!sent.some((s) => s.type === "view"), "nobody is sent to another screen");
  assert.equal(at.state().checks.length, 2);
  const done = at.routes["POST /api/checks"]({ items: last(sent).items }) as any;
  assert.deepEqual([done.updated, done.held, done.missed.length], [1, 1, 0]);
  assert.equal(text("Bread"), "# Dough\n- Flour 600 g");
  assert.equal(at.state().checks.length, 0);
  at.routes["POST /api/review"]({ ids: done.ids, undo: last(sent).items.map((i: any) => `note:${i.id}`) });
  assert.equal(text("Bread"), "# Dough\n- Flour 500 g");
  store.close?.();
});

test("a note left out stays, and one that changed meanwhile is not overwritten", async () => {
  const { sent, at, text } = setup();
  at.perform("review_note", { title: "Bread", verdict: "updated", lines: [{ text: "- Flour 600 g" }] }, "Codex");
  at.perform("review_note", { title: "Start here", verdict: "updated", lines: [{ text: "Skip this." }] }, "Codex");
  const [bread, start] = last(sent).items;
  await new Promise((r) => setTimeout(r, 5));
  at.perform("edit_note", { title: "Start here", add: [{ text: "By hand." }] }, "You");
  assert.deepEqual(at.state().checks.map((c) => c.title), ["Bread"]);
  const done = at.routes["POST /api/checks"]({ items: [start] }) as any;
  assert.deepEqual(done.missed, ["Start here"]);
  assert.equal(text("Start here"), "Read this first.\nBy hand.");
  assert.equal(text("Bread"), "# Dough\n- Flour 500 g");
  assert.equal(bread.title, "Bread");
});

test("an edit in the middle of a check joins it, and another time it is written at once", () => {
  const { sent, at, text } = setup();
  at.perform("edit_note", { title: "Bread", add: [{ text: "- Salt" }] }, "Claude", true);
  assert.equal(text("Bread"), "# Dough\n- Flour 500 g\n- Salt");
  at.begin();
  at.perform("stale_notes", {}, "Claude", true);
  at.perform("edit_note", { title: "Bread", add: [{ text: "- Water" }] }, "Claude", true);
  at.perform("edit_note", { title: "Bread", add: [{ text: "- Yeast" }] }, "Claude", true);
  at.finish(1);
  assert.equal(text("Bread"), "# Dough\n- Flour 500 g\n- Salt");
  assert.equal(last(sent).items[0].after.map((l: any) => l.text).join("\n"), "# Dough\n- Flour 500 g\n- Salt\n- Water\n- Yeast");
});

test("what was confirmed on one device is written on the other without asking again", () => {
  const { store, at, text } = setup();
  redo(at, store, "act", { name: "review_note", args: { title: "Bread", verdict: "updated", lines: [{ text: "- Rye" }] }, actor: "Claude", view: at.view });
  assert.equal(text("Bread"), "- Rye");
});
