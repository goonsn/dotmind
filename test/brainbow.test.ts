import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { findPeriod } from "../shared/period.ts";
import { buildTable } from "../shared/table.ts";
import type { View } from "../shared/types.ts";
import { ACTION, type Ctx } from "../server/actions.ts";
import { takeFile } from "../server/importers.ts";
import { act, understand } from "../server/intent.ts";
import { fillSample } from "../server/sample.ts";
import { scrub } from "../server/scrub.ts";
import { Store } from "../server/store.ts";

const fresh = () => new Store(":memory:");
const view = (): View => ({ screen: "brain", filter: {} });
const ctx = (store: Store, more: Partial<Ctx> = {}): Ctx => ({ store, actor: "You", view: view(), ...more });
const now = new Date(2026, 11, 24, 12).getTime();
const iso = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

test("periods in plain words", () => {
  const cases: [string, string, string][] = [
    ["my thesis from last spring", "2026-03-01", "2026-05-31"],
    ["in october", "2026-10-01", "2026-10-31"],
    ["march 2025", "2025-03-01", "2025-03-31"],
    ["yesterday", "2026-12-23", "2026-12-23"],
    ["last month", "2026-11-01", "2026-11-30"],
    ["2026-04-01 to 2026-04-15", "2026-04-01", "2026-04-15"],
    ["last year", "2025-01-01", "2025-12-31"],
    ["march to may 2026", "2026-03-01", "2026-05-31"],
  ];
  for (const [text, from, to] of cases) {
    const p = findPeriod(text, now);
    assert.ok(p, text);
    assert.deepEqual([iso(p.period.from), iso(p.period.to)], [from, to], text);
  }
  assert.equal(findPeriod("the filter squeals", now), null);
  assert.equal(findPeriod("I may march on", now)?.match, undefined);
});

test("a project is found by its full name before a part of it, and two can not share a name", () => {
  const s = fresh(), a = s.makeFolder("Novel ideas"), b = s.makeFolder("The novel");
  assert.equal(s.findFolder("The novel")!.id, b); assert.equal(s.findFolder("novel ideas")!.id, a); assert.equal(s.findFolder("the novel project")!.id !== undefined, true);
  assert.throws(() => ACTION.get("rename_folder")!.run(ctx(s), { folder: "Novel ideas", name: "the NOVEL " }), /already a project/);
  ACTION.get("rename_folder")!.run(ctx(s), { folder: "The novel", name: "The Novel" }); assert.equal(s.findFolder("The Novel")!.id, b);
});
test("a season is not a month", () => {
  assert.doesNotThrow(() => findPeriod("my notes from the 2024-25 season", now)); assert.equal(findPeriod("in 2024-05", now)!.period.from, new Date(2024, 4).getTime());
});

test("secrets never reach the record", () => {
  const key = `sk-ant-${"a1B2".repeat(12)}`;
  assert.ok(!scrub(`my key is ${key} ok`).text.includes(key));
  const s = fresh();
  s.add({ source: "written", speaker: "me", ts: now, text: `token ghp_${"aB3d".repeat(9)}` });
  assert.ok(!s.list({})[0].text.includes("aB3daB3d"));
});

test("editing keeps every version, and the chain notices tampering", () => {
  const s = fresh();
  const { id } = s.add({ source: "written", speaker: "me", ts: now, text: "It costs 4,000 euros." })!;
  ACTION.get("correct_entry")!.run(ctx(s), { id: `e${id}`, find: "4,000", replace: "400" });
  assert.equal(s.entry(id)!.text, "It costs 400 euros.");
  assert.deepEqual(s.history(id).map((h: any) => h.text), ["It costs 400 euros.", "It costs 4,000 euros."]);
  assert.ok(s.verify().ok);
  s.run("UPDATE versions SET text = 'It costs 9 euros.' WHERE n = 1");
  assert.equal(s.verify().ok, false);
});

test("a correction finds the number or word itself, not one it is only a part of", () => {
  const s = fresh(), put = (text: string) => s.add({ source: "written", speaker: "me", ts: now, text })!.id, fix = (id: number, find: any, replace: any) => { ACTION.get("correct_entry")!.run(ctx(s), { id: `e${id}`, find, replace }); return s.entry(id)!.text; };
  assert.equal(fix(put("I owe 14000, 24,000 and 4000"), "4000", "400"), "I owe 14000, 24,000 and 400");
  assert.equal(fix(put("I washed it as it was red"), "was", "is"), "I washed it as it is red");
  assert.equal(fix(put("It is 40km, not 140"), "40", "30"), "It is 30km, not 140");
  // One letter here is two when it is made small.
  assert.equal(fix(put("İstanbul is cold"), "COLD", "warm"), "İstanbul is warm");
  assert.equal(fix(put("room 12 costs 400"), 400, 500), "room 12 costs 500");
  // Only a part of something is never changed without asking.
  const id = put("We came first. I washed it."), r = understand("it should say is, not was", ctx(s, { selected: id }));
  assert.equal(r.steps.length, 0); assert.match(r.ask!, /in this one: “I washed it\.”/); assert.equal(r.then?.args.id, `e${id}`);
  assert.equal(understand("it should say we, not I", ctx(s, { selected: id })).steps[0].call, "correct_entry");
});

test("what changes something needs the name itself, and Unsorted is no project", () => {
  const s = fresh(), run = (name: string, args: any, actor = "Claude") => ACTION.get(name)!.run(ctx(s, { actor }), args), at = (text: string, folder: string) => { const id = (run("remember", { text, folder }) as any).id; return s.folders().find((f) => f.id === s.entry(id)!.folderId)?.name; };
  for (const name of ["Cardio", "Boat", "Artemis launch"]) assert.equal(at("something", name), name);
  assert.equal(at("needs oil", "Car"), "Car"); assert.equal(at("insured", "Boat insurance claim"), "Boat insurance claim"); assert.equal(at("more", "the boat project"), "Boat");
  for (const [name, args] of [["rename_folder", { folder: "Card", name: "Garage" }], ["merge_folders", { from: "Art", into: "Boat" }], ["file_entries", { ids: ["e1"], folder: "Artemis" }], ["write_note", { title: "N", lines: [{ text: "x" }], folder: "Artemis" }]] as const) assert.throws(() => run(name, args), /no project called/, name);
  run("rename_folder", { folder: "Cardio", name: "Running" }); assert.equal(at("5k", "cardio"), "Running");
  // Looking may be looser.
  assert.match(run("show", { folder: "Artemis" }).chip, /Artemis launch/);
  assert.equal(at("buy soil", "Unsorted"), undefined);
  for (const actor of ["You", "Claude"]) { assert.throws(() => run("make_folder", { name: "unsorted" }, actor), /already a project/); assert.throws(() => run("rename_folder", { folder: "Boat", name: "Unsorted" }, actor), /already a project/); }
  assert.ok(!s.folders().some((f) => f.name === "Unsorted"));
});

test("the check notices words that were changed around the history", () => {
  const s = fresh();
  const { out } = s.change("You", "x", () => s.add({ source: "written", speaker: "me", ts: now, text: "It costs 4,000 euros." })!);
  const other = s.add({ source: "written", speaker: "me", ts: now, text: "Milk and eggs." })!;
  const { changeId } = s.change("You", "y", () => s.editEntry(out.id, "It costs 400 euros.", "You"));
  assert.ok(s.verify().ok);
  s.undoLast(changeId!);
  assert.ok(s.verify().ok);
  s.run("UPDATE entries SET text = 'Milk and bread.' WHERE id = ?", other.id);
  assert.deepEqual([s.verify().ok, s.verify().brokenAt], [false, other.id]);
  assert.equal(s.verify().what, "words");
  s.run("UPDATE entries SET text = '' WHERE id = ?", other.id);
  assert.deepEqual([s.verify().ok, s.verify().brokenAt], [false, other.id]);
  s.run("UPDATE entries SET text = 'Milk and eggs.' WHERE id = ?", other.id);
  assert.ok(s.verify().ok);
  s.erase(other.id);
  assert.ok(s.verify().ok);
  s.run("DELETE FROM entries WHERE id = ?", other.id);
  assert.deepEqual([s.verify().ok, s.verify().what], [false, "gone"]);
});

test("a long project name is cut at a word, and the same way when it is changed", () => {
  const s = fresh(), long = "Everything about the summer house by the lake and its old wooden roof";
  const id = s.makeFolder(long, "You", true);
  assert.equal(s.folders().find((f) => f.id === id)!.name, "Everything about the summer house by the lake and its old");
  s.renameFolder(id, "Short"); s.renameFolder(id, long);
  assert.equal(s.folders().find((f) => f.id === id)!.name, "Everything about the summer house by the lake and its old");
});

test("erasing removes the words everywhere and keeps the chain whole", () => {
  const s = fresh();
  const { out } = s.change("You", "x", () => s.add({ source: "written", speaker: "me", ts: now, text: "a pelican secret" })!);
  s.change("You", "y", () => s.editEntry(out.id, "another pelican secret", "You"));
  s.erase(out.id);
  assert.equal(s.search("pelican").length, 0);
  assert.equal(s.count({}), 0);
  assert.ok(!JSON.stringify([s.all("SELECT * FROM entries"), s.all("SELECT * FROM versions"), s.all("SELECT undo FROM changes")]).includes("pelican"));
  assert.ok(s.verify().ok);
});

test("undo steps back through changes one at a time", () => {
  const s = fresh();
  fillSample(s);
  const before = s.folders().map((f) => [f.name, f.count]);
  ACTION.get("merge_folders")!.run(ctx(s), { from: "Modular rack", into: "Synth build" });
  assert.equal(s.findFolder("modular rack")!.name, "Synth build");
  ACTION.get("rename_folder")!.run(ctx(s), { folder: "Greenhouse", name: "Garden" });
  ACTION.get("undo")!.run(ctx(s), {});
  assert.ok(s.findFolder("Greenhouse"));
  ACTION.get("undo")!.run(ctx(s), {});
  assert.deepEqual(s.folders().map((f) => [f.name, f.count]), before);
});

test("private and not-mine entries are out of reach for assistants", () => {
  const s = fresh();
  const t = s.thread("chatgpt", "1", "Borrowed laptop");
  const a = s.add({ source: "chatgpt", sourceId: "a", threadId: t, speaker: "me", ts: now, text: "pelican one" })!;
  const b = s.add({ source: "written", speaker: "me", ts: now, text: "pelican two" })!;
  s.setPrivate(b.id, true);
  ACTION.get("not_mine")!.run(ctx(s), { id: `e${a.id}` });
  assert.match(ACTION.get("search")!.run(ctx(s, { actor: "Claude" }), { query: "pelican" }).text, /Nothing matches/);
  assert.throws(() => ACTION.get("read_entry")!.run(ctx(s), { id: `e${b.id}` }));
  ACTION.get("undo")!.run(ctx(s), {});
  assert.equal(s.search("pelican").length, 1);
});

test("tables count every entry once per cell", () => {
  const s = fresh();
  fillSample(s);
  const t = buildTable(s.brain(), s.folders(), "folder", "month");
  assert.equal(t.cells.flat(2).length, s.count({}));
  assert.equal(t.rows.at(-1)!.label, "Unsorted");
});

test("plain sentences without an AI", () => {
  const s = fresh();
  fillSample(s);
  const picked = s.search("filter")[0].id;
  const cases: [string, string, Record<string, unknown>][] = [
    ["Show me everything about my greenhouse from last spring", "show", { folder: "Greenhouse", period: "last spring" }],
    ["show me everything about the rain barrel", "show", { query: "rain barrel" }],
    ["Make a table of projects by month", "table", { rows: "folder", cols: "month" }],
    ["make a heat map of weekday by hour", "table", { rows: "weekday", cols: "hour", form: "heat" }],
    ["Open the timeline on October", "open_view", { view: "timeline", period: "october" }],
    ["When did I first raise the ferryman?", "first_mention", { topic: "ferryman" }],
    ["This is wrong, it should say 400, not 4,000", "correct_entry", { find: "4,000", replace: "400" }],
    ["Synth build and Modular rack are the same project", "merge_folders", { from: "Modular rack", into: "Synth build" }],
    ["This conversation isn't mine", "not_mine", { id: `e${picked}` }],
    ["Keep my ChatGPT messages out of my record", "keep_out", { kind: "source", value: "ChatGPT" }],
    ["Which notes are out of date?", "stale_notes", {}],
    ["update my notes", "freshen_notes", {}],
    ["Make my folders", "tidy_folders", {}],
    ["Remember that the barrel holds 200 litres", "remember", { text: "the barrel holds 200 litres" }],
    ["undo that", "undo", {}],
    ["rename Bike repair to Workshop", "rename_folder", { folder: "Bike repair", name: "Workshop" }],
  ];
  for (const [text, call, args] of cases) {
    const step = understand(text, ctx(s, { selected: picked })).steps[0];
    assert.equal(step?.call, call, text);
    for (const [k, v] of Object.entries(args)) assert.ok(String(step.args[k]).toLowerCase().endsWith(String(v).toLowerCase()), `${text} → ${k}: ${step.args[k]}`);
  }
  const said = act(understand("show me everything about the greenhouse", ctx(s)), ctx(s), (_c, _a, run) => run());
  assert.match(said, /entries are lit/);
});

test("ChatGPT and Claude exports come in once", () => {
  const chatgpt = [{
    id: "c1", title: "Kites", create_time: 1760000000, current_node: "n2",
    mapping: {
      n0: { id: "n0", message: null, parent: null, children: ["n1"] },
      n1: { id: "n1", parent: "n0", children: ["n2"], message: { id: "n1", author: { role: "user" }, create_time: 1760000000, content: { content_type: "text", parts: ["How long is a kite tail?"] } } },
      n2: { id: "n2", parent: "n1", children: [], message: { id: "n2", author: { role: "assistant" }, create_time: 1760000060, content: { content_type: "text", parts: ["About eight times the height."] } } },
    },
  }];
  const claude = [{
    uuid: "k1", name: "Boats", created_at: "2026-02-01T10:00:00Z",
    chat_messages: [
      { uuid: "m1", sender: "human", text: "Which knot holds a boat?", created_at: "2026-02-01T10:00:00Z" },
      { uuid: "m2", sender: "assistant", text: "A bowline.", created_at: "2026-02-01T10:01:00Z" },
    ],
  }];
  for (const data of [chatgpt, claude]) {
    const s = fresh();
    const zip = zipSync({ "conversations.json": strToU8(JSON.stringify(data)) });
    takeFile(s, "export.zip", Buffer.from(zip));
    assert.equal(s.count({}), 2);
    assert.equal(s.count({ speaker: "me" }), 1);
    takeFile(s, "export.zip", Buffer.from(zip));
    assert.equal(s.count({}), 2);
  }
});
