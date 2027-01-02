import assert from "node:assert/strict";
import { test } from "node:test";
import { core } from "../server/core.ts";
import { understand } from "../server/intent.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";
import { buildTable } from "../shared/table.ts";

const setup = () => {
  const store = new Store(":memory:"), sent: { type: string; data: any }[] = [];
  fillSample(store);
  const at = core({ store: () => store, mine: store, send: (type, data) => { sent.push({ type, data }); } });
  return { store, sent, at, ctx: { store, actor: "You", view: at.view } as any };
};

test("a table is understood however it is asked for", () => {
  const { ctx } = setup();
  const cases: [string, Record<string, unknown> | null][] = [
    ["build a table of everything", { form: "dots" }],
    ["Build me a table of everything on Greenhouse.", { about: "Greenhouse", form: "dots" }],
    ["can you make a table about the rain barrel", { about: "rain barrel" }],
    ["show me a table of my synth build with numbers", { about: "synth build", form: "numbers" }],
    ["make a table", { form: "dots" }],
    ["I want a table of everything I said about the greenhouse last spring", { about: "greenhouse", period: "last spring" }],
    ["make a table of projects by month", { rows: "folder", cols: "month", form: "dots" }],
    ["remember that I want to build a wooden table", null],
    ["how do I build a wooden table", null],
    ["open the table", null],
  ];
  for (const [text, args] of cases) {
    const step = understand(text, ctx).steps[0];
    if (!args) { assert.notEqual(step?.call, "table", text); continue; }
    assert.equal(step?.call, "table", text);
    for (const [k, v] of Object.entries(args)) assert.equal(step.args[k], v, `${text}: ${k}`);
    if (!args.about) assert.equal(step.args.about, undefined, text);
  }
});

test("a table opens with dots, on one subject too", () => {
  const { store, at } = setup();
  at.begin("build a table of everything");
  at.perform("table", { rows: "folder", cols: "month", form: "numbers" }, "Claude", true);
  assert.deepEqual([at.view.screen, at.view.table!.form], ["table", "dots"], "an assistant's own taste for numbers doesn't count");
  at.finish(1);
  at.begin("make a table of projects by month with numbers");
  at.perform("table", { rows: "folder", cols: "month" }, "Claude", true);
  assert.equal(at.view.table!.form, "numbers");
  at.finish(2);
  at.perform("table", { about: "Greenhouse" }, "Claude");
  assert.deepEqual(at.view.filter.folders, [store.findFolder("Greenhouse")!.id]);
  assert.notEqual(at.view.table!.rows, "folder", "one project needs no list of projects");
  at.perform("table", { folder: "rain barrel" }, "Claude");
  assert.ok(at.view.filter.ids!.length > 0, "a folder that isn't one is looked for by its words");
  const was = at.view;
  assert.match(at.perform("table", { about: "zeppelin hangar" }, "Claude").text, /no table was opened/);
  assert.equal(at.view, was);
});

test("whoever asks for a table sees one, whatever the assistant does", () => {
  const { at, sent } = setup();
  at.begin("build a table of everything on Greenhouse");
  at.perform("table", { about: "Greenhouse" }, "Claude", true);
  at.perform("search", { query: "greenhouse" }, "Claude", true);
  at.perform("show", { folder: "Greenhouse" }, "Claude", true);
  at.finish(1);
  assert.equal(at.view.screen, "table", "looking something up afterwards leaves it open");
  at.perform("open_view", { view: "brain" }, "You");
  at.begin("build a table of everything on Greenhouse");
  at.perform("search", { query: "greenhouse" }, "Claude", true);
  assert.equal(at.view.screen, "brain");
  sent.length = 0;
  at.finish(2);
  assert.deepEqual([at.view.screen, at.view.table!.form], ["table", "dots"]);
  assert.equal(sent.filter((s) => s.type === "view").length, 1);
  at.perform("open_view", { view: "brain" }, "You");
  at.begin("show me everything about the greenhouse");
  at.perform("show", { folder: "Greenhouse" }, "Claude", true);
  at.finish(3);
  assert.equal(at.view.screen, "brain", "nobody asked for one here");
});

test("weeks by months also hold a record of many years", () => {
  const store = new Store(":memory:"), DAY = 864e5, from = Date.UTC(2006, 0, 2, 12);
  for (let i = 0; i < 20 * 52; i++) store.add({ source: "written", speaker: "me", ts: from + i * 7 * DAY, text: `Week ${i}` });
  store.add({ source: "written", speaker: "me", ts: from, text: "A second one in the first week" });
  const t = buildTable(store.brain(), store.folders(), "week", "month");
  assert.deepEqual([t.total, t.max], [20 * 52 + 1, 2]);
});
