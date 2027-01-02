import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseLook } from "../shared/look.ts";
import { findPeriod } from "../shared/period.ts";
import { ACTION, ADDS, type Ctx, mcpTools } from "../server/actions.ts";
import { core } from "../server/core.ts";
import { askOllama, fault } from "../server/engines.ts";
import { act, understand } from "../server/intent.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";

const sample = new Store(":memory:");
fillSample(sample);
const you = (store: Store, more: Partial<Ctx> = {}): Ctx => ({ store, actor: "You", view: { screen: "brain", filter: {} }, ...more });

test("natural requests do what they say, without an AI", () => {
  const c = you(sample);
  // What is asked, what is done, and with what. "ask" answers in words and does nothing.
  const cases: [string, string, Record<string, unknown> | RegExp][] = [
    ["show me everything about the greenhouse", "show", { folder: "Greenhouse", query: undefined }],
    ["what did I say about vents in the greenhouse?", "show", { folder: "Greenhouse", query: "vents" }],
    ["show me vents in the greenhouse last month", "show", { folder: "Greenhouse", query: "vents", period: "last month" }],
    ["what did I decide about the filter in the synth build?", "show", { folder: "Synth build", query: "filter" }],
    ["Spanish food", "show", { folder: undefined, query: "Spanish food" }],
    ["show me insects", "show", { query: "insects" }],
    ["find onions", "show", { query: "onions" }],
    ["show me invoices", "show", { query: "invoices" }],
    ["show me allergies", "show", { query: "allergies" }],
    ["show me information about seeds", "show", { query: "seeds" }],
    ["show me forest runs", "show", { query: "forest runs" }],
    ["find the entry where the filter squeals", "show", { query: "filter squeals" }],
    ["where did I write about the ferryman?", "show", { query: "ferryman" }],
    ["who is Marta?", "show", { query: "Marta" }],
    ["Can you show me the greenhouse, please?", "show", { folder: "Greenhouse" }],
    ["undocumented features in the synth", "show", { query: "undocumented features in the synth" }],
    ["show me everything from ChatGPT", "show", { source: "ChatGPT", query: undefined }],
    ["show me my claude chats from last month", "show", { source: "Claude", period: "from last month" }],
    ["show me my decisions", "show", { tag: "decision", query: undefined }],
    ["show me my ideas about the synth", "show", { tag: "idea", folder: "Synth build" }],
    ["show me things tagged important", "show", { tag: "important" }],
    ["show only my words", "show", { speaker: "me", query: undefined }],
    ["what did the AI say about the filter?", "show", { speaker: "ai", query: "filter" }],
    ["show unsorted entries", "show", { folder: "Unsorted" }],
    ["show me everything since 3 May", "show", { period: "since 3 may", query: undefined }],
    ["what did I write on Monday?", "show", { period: "on monday", query: undefined }],
    ["how many entries about vents?", "show", { query: "vents" }],
    ["make a table of insects", "table", { about: "insects" }],
    ["make a table of runs by month", "table", { about: "runs", cols: "month" }],
    ["make a table of sources by month for the greenhouse", "table", { rows: "source", cols: "month", folder: "Greenhouse" }],
    ["when did I last mention tomatoes?", "first_mention", { topic: "tomatoes", last: true }],
    ["when did I first mention the ferryman?", "first_mention", { topic: "ferryman", last: undefined }],
    ["when was the last time I talked about vents?", "first_mention", { topic: "vents", last: true }],
    ["how do I import chatgpt", "open_view", { view: "bring-in" }], ["how can I add my Claude chats?", "open_view", { view: "bring-in" }],
    ["how do I use this on my phone", "open_view", { view: "connections" }], ["where are my backups?", "open_view", { view: "connections" }], ["make a copy of my record", "open_view", { view: "connections" }],
    ["is my data safe?", "ask", /never uploaded/], ["zoom in", "ask", /Scroll/], ["explode the body", "ask", /press E/], ["how do I turn on dark mode", "ask", /dark mode/],
    ["show me the biggest project", "show", { folder: "Synth build" }], ["bigger dots", "change_look", { dot_size: "larger" }], ["make the dots a bit smaller", "change_look", { dot_size: "smaller" }],
    ["make everything blue", "change_look", { one_colour: "blue" }],
    ["change the background to dark blue", "change_look", { background: "dark blue" }],
    ["change the shape to heart", "change_look", { shape: "heart" }],
    ["change the theme to Midnight", "change_look", { theme: "Midnight" }],
    ["use a white background", "change_look", { background: "white" }],
    ["dark mode", "change_look", { theme: "Black" }], ["white theme", "change_look", { theme: "White" }], ["make it the whole body", "change_look", { shape: "grown", whole_body: "on" }], ["whole body", "change_look", { shape: "grown", whole_body: "on" }], ["the skeleton", "change_look", { shape: "skeleton" }], ["wheel", "show", { query: "wheel" }],
    ["stop turning", "change_look", { turning: "off" }],
    ["mute", "change_look", { sounds: "off" }],
    ["everything", "open_view", { view: "brain" }], ["back to the brain", "open_view", { view: "brain" }],
    ["show me what's next", "open_view", { view: "next" }],
    ["show me the timeline of the greenhouse last month", "open_view", { view: "timeline", folder: "Greenhouse", period: "last month" }],
    ["show me the note Watering plan", "read_note", { title: "Watering plan" }],
    ["rename the note Watering plan to Water", "edit_note", { title: "Watering plan", rename: "Water" }],
    ["rename greenhouse to Garden", "rename_folder", { folder: "Greenhouse", name: "Garden" }],
    ["merge Synth build into Modular rack", "merge_folders", { from: "Synth build", into: "Modular rack" }],
    ["merge Modular rack and Synth build", "merge_folders", { from: "Modular rack", into: "Synth build" }],
    ["new folder Taxes", "make_folder", { name: "Taxes" }],
    ["create a folder for my tax papers and put the tax chats in it", "make_folder", { name: "Tax papers" }],
    ["organise my record", "tidy_folders", {}],
    ["please remember that I like tea", "remember", { text: "I like tea" }],
    ["can you remember that the key is under the pot?", "remember", { text: "the key is under the pot" }],
    ["note to self: oil the hinge", "remember", { text: "oil the hinge" }],
    ["don't forget that the ferry leaves at nine", "remember", { text: "the ferry leaves at nine" }],
    ["remember to buy milk", "remember", { text: "Remember to buy milk" }],
    ["keep claude code out", "keep_out", { kind: "source", value: "Claude Code" }],
    ["keep out anything about my doctor", "keep_out", { kind: "word", value: "doctor" }],
    ["keep everything with the word “garden” out of my record", "keep_out", { kind: "word", value: "garden" }],
    ["undo", "undo", {}],
    ["the synth", "show", { folder: "Synth build" }], ["find the synth", "show", { query: "synth" }],
    ["show me the greenhouse and the synth", "show", { folder: "Greenhouse and Synth build" }],
    ["look up vents", "show", { query: "vents" }], ["what happened on 3 May?", "show", { period: "on 3 may", query: undefined }],
    ["how often do I mention sleep?", "show", { query: "sleep" }], ["show me the weekend trip", "show", { query: "weekend trip", period: undefined }],
    ["what's new", "show", { label: "Newest 20" }], ["show me my oldest entry", "show", { label: "Oldest entry" }],
    ["open the greenhouse notes", "open_view", { view: "notes", folder: "Greenhouse" }], ["what next?", "open_view", { view: "next" }], ["what should I do today?", "open_view", { view: "next" }], ["what should I do next?", "open_view", { view: "next" }],
    ["make a timeline of the greenhouse", "open_view", { view: "timeline", folder: "Greenhouse" }],
    ["make a chart of sources", "table", { rows: "source" }], ["make them blue", "change_look", { one_colour: "blue" }],
    // Nothing here may change anything.
    ["undocumented", "show", { query: "undocumented" }],
    ["remember when I went to Rome?", "show", {}],
    ["remember what I said about the filter", "show", { query: "filter" }],
    ["keep going", "ask", /Nothing is running/],
    ["save as video", "ask", /can't make a copy/],
    ["is the greenhouse mine or not mine?", "ask", /needs an AI/],
    ["make a folder", "ask", /What should it be called/],
    ["organise my week", "ask", /without an AI/],
    ["summarise my week", "ask", /needs an AI/],
    ["why did the vents stick?", "ask", /needs an AI/],
    ["make this private", "ask", /Make private/],
    ["delete everything", "ask", /don't erase/],
    ["redo", "ask", /no redo/],
    ["open add", "open_view", { view: "bring-in" }], ["open devices", "open_view", { view: "connections" }], ["open what's next", "open_view", { view: "next" }],
    ["merge greenhose and abc", "ask", /no project called “greenhose”\. Did you mean Greenhouse\?/],
    ["show me everything except the greenhouse", "ask", /can't leave something out/],
    ["make the greenhouse green", "ask", /three sliders/],
    ["change the text to elephant", "ask", /don't know the colour/],
    ["rename synth to Rack", "ask", /rename Synth build to Rack\. Shall I/],
    ["merge synth and novel", "ask", /Shall I/],
    ["keep the cat out", "ask", /Shall I/], ["keep the cat out of the kitchen", "ask", /Shall I/], ["never save on cheap shoes", "ask", /Shall I/], ["leave work out of it", "ask", /Shall I/],
    ["make the borders thicker", "ask", /three sliders/], ["rename greenhouse", "ask", /What should it be called/], ["who are you?", "ask", /without an AI/], ["hide the greenhouse", "ask", /can't leave/],
    ["Call the dentist tomorrow", "ask", /Shall I keep it/],
    ["The brown hen and the white hen are the same", "ask", /Shall I keep it/],
    ["The pump is loud again today", "ask", /Shall I keep it/],
    ["help", "ask", /Try/], ["what can you do?", "ask", /Try/], ["thanks", "ask", /welcome/], ["hello", "ask", /Hello/],
    ["how many entries do I have?", "ask", /1,870 entries/],
    ["how many notes do I have?", "ask", /8 notes/],
  ];
  assert.ok(cases.length >= 60);
  for (const [text, call, args] of cases) {
    const reply = understand(text, c), step = reply.steps[0];
    if (call === "ask") { assert.equal(step, undefined, text); assert.match(reply.ask!, args as RegExp, text); continue; }
    assert.equal(step?.call, call, `${text} → ${step?.call ?? reply.ask}`);
    for (const [k, v] of Object.entries(args)) assert.equal(step.args[k], v, `${text}: ${k}`);
  }
});

test("a long pasted text is no command, and holds nothing up", () => {
  const c = you(sample), long = "how should a table by month work, change it to blue and keep it out. ".repeat(3000), began = Date.now();
  for (const text of [long, "a ".repeat(60000), `${" ".repeat(90000)}x`, `the ${" ".repeat(90000)}x`]) assert.equal(understand(text, c).steps.length, 0);
  assert.equal(understand(long, c).then!.args.text, long.trim());
  assert.equal(understand(`Remember that ${long}`, c).steps[0].args.text, long.trim());
  assert.equal(understand(`add a note Paste:\nfirst\n${long}\nlast`, c).steps[0].args.lines.map((l: any) => l.text).join("|") === `first|${long.trim()}|last`, true);
  assert.ok(Date.now() - began < 3000);
});

test("a question first, then yes or no", () => {
  const s = new Store(":memory:");
  s.add({ source: "written", speaker: "me", ts: 1, text: "The barrel holds 4,000 litres." });
  const at = core({ store: () => s, mine: s, send: () => {} }), say = (t: string) => at.answer(1, at.reads(t)), text = () => s.entry(1)!.text;
  assert.match(say("change 4,000 to 400"), /in this one: “The barrel holds 4,000 litres\.” Shall I\?/);
  assert.match(text(), /4,000/, "nothing changes before the yes");
  say("Not now");
  say("Yes");
  assert.match(text(), /4,000/, "a yes to nothing does nothing");
  say("change 4,000 to 400");
  say("please show me the barrel");
  say("yes");
  assert.match(text(), /4,000/, "another request is not a yes");
  say("change 4,000 to 400");
  assert.match(say("Yes"), /Corrected/);
  assert.match(text(), /holds 400 litres/);
  say("make everything 400 blue"); say("change the colour of it");
  assert.match(text(), /holds 400 litres/);
});

test("undo puts the look back first, then the last change", () => {
  const s = new Store(":memory:"), at = core({ store: () => s, mine: s, send: () => {} }), say = (t: string) => at.answer(1, at.reads(t));
  const look = () => JSON.stringify(parseLook(s.setting("look", "")));
  say("remember that the barrel leaks");
  say("change the background to white");
  const white = look();
  assert.match(say("undo"), /looks the way it did/);
  assert.notEqual(look(), white);
  assert.equal(s.count({}), 1, "the memory is still there");
  say("undo");
  assert.equal(s.count({}), 0);
  // Every change of the look goes back on its own, in the order it was made.
  const first = look();
  say("remember that the barrel is green"); say("change the background to white"); say("make everything blue"); say("undo");
  assert.equal(look(), white);
  say("undo");
  assert.equal(look(), first);
  assert.equal(s.count({}), 1);
  const plain = new Store(":memory:"), fresh = core({ store: () => plain, mine: plain, send: () => {} });
  for (const t of ["make everything blue", "change the background to dark green", "undo", "undo"]) fresh.answer(1, fresh.reads(t));
  assert.equal(parseLook(plain.setting("look", "")).one, "");
  // What was done in the window since then goes first.
  say("change the background to white"); s.change("You", "Made a folder", () => s.makeFolder("Barrels"));
  say("undo");
  assert.equal(s.folders().length, 0); assert.equal(look(), white);
  say("undo");
  assert.equal(look(), first);
});

test("a note whose making was taken back is hidden, and its words stay in the record", () => {
  const s = new Store(":memory:"), run = (name: string, args: any = {}) => ACTION.get(name)!.run(you(s, { actor: "Claude" }), args);
  run("write_note", { title: "Barrel", lines: [{ text: "It holds 400 litres" }] });
  run("undo");
  assert.equal(s.notes().length, 0);
  assert.match(s.get("SELECT lines FROM notes WHERE gone = 1")!.lines, /400 litres/);
  run("write_note", { title: "Barrel", lines: [{ text: "It holds 200 litres" }] });
  assert.deepEqual(s.notes().map((n) => n.title), ["Barrel"]);
  run("undo");
  assert.equal(s.notes().length, 0);
});

test("a table for one year holds that year, and what it can't be for is said", () => {
  const s = new Store(":memory:"); fillSample(s);
  const c = you(s), args = (t: string) => understand(t, c).steps.map((x) => [x.args.folder, x.args.about, x.args.period])[0];
  assert.deepEqual(args("make a table of projects by month for 2026"), [undefined, undefined, "for 2026"]);
  assert.deepEqual(args("make a table of sources by month for 2026 for the greenhouse"), ["Greenhouse", undefined, "for 2026"]);
  assert.deepEqual(args("show me the greenhouse for 2026"), ["Greenhouse", undefined, "for 2026"]);
  assert.match(understand("make a table of projects by month for the zeppelin", c).ask!, /no project called “zeppelin”/);
  assert.equal(understand("make a table of projects by month for me", c).steps.length, 1);
  assert.equal(findPeriod("what I bought for 2000 euros"), null);
});

test("a question waits only for the very next thing that is said", () => {
  const s = new Store(":memory:"), at = core({ store: () => s, mine: s, send: () => {} });
  at.answer(1, at.reads("keep the cat out"));
  // A model answered this one, so nothing here did.
  at.reads("why did the vents stick?");
  at.answer(2, at.reads("yes"));
  assert.equal(s.rules().length, 0);
});

test("a program outside takes back only what it did itself, and private entries stay out of its reach", () => {
  const s = new Store(":memory:"), run = (actor: string, name: string, args: any = {}) => ACTION.get(name)!.run(you(s, { actor }), args);
  run("You", "remember", { text: "Something of my own" });
  assert.match(run("Codex", "undo").text, /Nothing was taken back/);
  assert.equal(s.count({}), 1);
  run("Codex", "remember", { text: "Something of a program" });
  assert.doesNotMatch(run("Codex", "undo").text, /own/);
  assert.deepEqual(s.list({}, 9).map((e) => e.text), ["Something of my own"]);
  const e = s.add({ source: "written", speaker: "me", ts: 2, text: "A hidden thing" })!;
  s.setPrivate(e.id, true); s.makeFolder("Health");
  for (const [name, args] of [["tag_entries", { ids: [`e${e.id}`], tag: "idea" }], ["file_entries", { ids: [`e${e.id}`], folder: "Health" }], ["make_folder", { name: "New", ids: [`e${e.id}`] }]] as const) assert.throws(() => run("Codex", name, args), /There is no entry/, name);
  assert.equal(s.entry(e.id, true)!.folderId, null);
});

test("everything with a word is lit and counted, also when it is in thousands of entries", () => {
  const s = new Store(":memory:");
  s.tx(() => { for (let i = 0; i < 2100; i++) s.add({ source: "written", speaker: "me", ts: i, text: `Tomato ${i}` }); });
  assert.match(ACTION.get("show")!.run(you(s), { query: "tomato" }).text, /^2,100 entries lit/);
  s.close();
});

test("what an AI hands over in another kind is taken for what it means", () => {
  const s = new Store(":memory:"), window = core({ store: () => s, mine: s, send: () => {} }), run = (name: string, args: any) => window.perform(name, args, "Codex").text;
  const a = s.add({ source: "written", speaker: "me", ts: Date.UTC(2025, 5, 5), text: "Order 2025 is for the garden" })!.id, hidden = s.add({ source: "written", speaker: "me", ts: 2, text: "A hidden thing" })!.id;
  s.setPrivate(hidden, true);
  assert.match(run("timeline", { period: 2025, limit: "5", folder: null }), /garden/);
  assert.match(run("search", { query: 2025 }), /garden/);
  assert.match(run("search", { query: ["garden"] }), /garden/);
  assert.throws(() => run("make_folder", { name: null }), /make_folder needs "name"/);
  assert.throws(() => run("remember", { text: { a: 1 } }), /remember takes "text" as plain text/);
  assert.throws(() => run("search", { query: "garden", limit: "many" }), /as a number/);
  assert.match(run("show", { ids: [`e${a}`, `e${hidden}`, "e999"] }), /^1 entry lit/);
  assert.doesNotMatch(run("show", { ids: [`e${hidden}`] }), /lit/, "one that is private can't be lit for an assistant");
  s.close();
});

test("with reading off no tool tells an outside program anything of the record", async () => {
  const home = mkdtempSync(join(tmpdir(), "closed-")), port = 25049, SECRET = /zeppelin|hangar|Flugplatz|Blimpsheet|e1\b|e2\b/i;
  const s = new Store(join(home, "record.db"));
  s.setSetting("greeted", "on");
  const folder = s.makeFolder("Flugplatz");
  s.add({ source: "written", speaker: "me", ts: Date.now() - 9e5, text: "The zeppelin sleeps in the hangar.", folderId: folder });
  s.add({ source: "written", speaker: "me", ts: Date.now(), text: "A second zeppelin came.", folderId: folder });
  s.saveNote({ title: "Blimpsheet", lines: [{ text: "Fill the hangar", cites: [1], by: "You" }], by: "You" } as any);
  const before = s.changes(50).length;
  s.close();
  const child = spawn(process.execPath, ["server/main.ts", "--home", home, "--port", String(port)], { cwd: fileURLToPath(new URL("..", import.meta.url)), stdio: "ignore", env: { SystemRoot: process.env.SystemRoot, TEMP: home, TMP: home, PATH: "", HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, DOTMIND_HOME: home, DOTMIND_DOWNLOADS: home } as any });
  const call = async (name: string, args: any, more = {}) => fetch(`http://127.0.0.1:${port}/api/tool`, { method: "POST", headers: { "content-type": "application/json", "x-dotmind": "1" }, body: JSON.stringify({ agent: "Codex", name, args, ...more }) }).then((r) => r.text());
  try {
    for (let i = 0; ; i++) try { await fetch(`http://127.0.0.1:${port}/api/state`); break; } catch (e) { if (i > 80) throw e; await new Promise((r) => setTimeout(r, 200)); }
    const any: Record<string, unknown> = { id: "e1", ids: ["e1", "e2"], topic: "zeppelin", query: "zeppelin", text: "zeppelin", title: "Blimpsheet", folder: "Flugplatz", from: "Flugplatz", into: "Flugplatz", name: "Flugplatz", tag: "idea", kind: "word", value: "xyz", view: "notes", find: "zeppelin", replace: "x", about: "zeppelin", shape: "heart", lines: [{ text: "x" }], messages: [{ who: "person", text: "hello there" }], change: [{ line: "Fill the hangar", text: "x" }] };
    const names = mcpTools(true).map((t) => t.name);
    assert.ok(names.length > 15);
    for (const window of [false, true]) for (const name of names) {
      const { inputSchema } = mcpTools(true).find((t) => t.name === name)!, full = Object.fromEntries(Object.keys(inputSchema.properties).filter((k) => k in any && !(name === "graph" && k === "kind")).map((k) => [k, any[k]]));
      for (const args of [full, {}, { ...full, folder: "Flug", title: "Blimp", query: "zep", topic: "zep" }]) {
        const said = await call(name, args, window ? { window: true } : {});
        assert.doesNotMatch(said, SECRET, `${name} ${JSON.stringify(args)}`);
        if (!ADDS.has(name)) assert.match(said, /has not let assistants read|needs \\"/, name);
      }
    }
    assert.match(await call("remember", { text: "Kept anyway" }), /Kept/);
  } finally {
    child.kill();
    await new Promise((r) => (child.exitCode === null && child.signalCode === null ? child.on("exit", r) : r(0)));
  }
  const after = new Store(join(home, "record.db"));
  assert.ok(after.changes(50).length > before, "what it added is there");
  assert.equal(after.entry(1)!.text, "The zeppelin sleeps in the hangar.");
  assert.deepEqual(after.folders().map((f) => f.name), ["Flugplatz", "Flug"], "a name that only begins the same is another project");
  assert.equal(after.note(after.findNote("Blimpsheet")!)!.lines[0].text, "Fill the hangar", "a note with the same name is not written over");
  after.close();
  rmSync(home, { recursive: true, force: true });
});

test("times in plain words", () => {
  const now = new Date(2026, 6, 15, 14, 30).getTime(), day = (t: number) => new Date(t).toLocaleDateString("sv-SE");
  const cases: [string, string, string][] = [
    ["since 3 May", "2026-05-03", "2026-07-15"], ["after June 2026", "2026-07-01", "2026-07-15"], ["until 3 May", "1970-01-01", "2026-05-03"], ["before June", "1970-01-01", "2026-05-31"],
    ["between 3 and 9 May", "2026-05-03", "2026-05-09"], ["from May 3 to May 9", "2026-05-03", "2026-05-09"], ["from 28 December to 4 January", "2025-12-28", "2026-01-04"],
    ["on Monday", "2026-07-13", "2026-07-13"], ["since Monday", "2026-07-13", "2026-07-15"], ["last weekend", "2026-07-11", "2026-07-12"], ["this morning", "2026-07-15", "2026-07-15"],
    ["the past week", "2026-07-09", "2026-07-15"], ["2 weeks ago", "2026-06-29", "2026-07-05"], ["a year ago today", "2025-07-15", "2025-07-15"], ["show me 2024", "2024-01-01", "2024-12-31"],
    ["before 2026", "1970-01-01", "2025-12-31"], ["April last year", "2025-04-01", "2025-04-30"], ["early May", "2026-05-01", "2026-05-10"], ["the first half of May", "2026-05-01", "2026-05-15"],
    ["from March until May", "2026-03-01", "2026-05-31"], ["last spring", "2026-03-01", "2026-05-31"], ["since May", "2026-05-01", "2026-07-15"], ["yesterday", "2026-07-14", "2026-07-14"],
    ["from 2023 to 2025", "2023-01-01", "2025-12-31"], ["2024 to 2025", "2024-01-01", "2025-12-31"], ["last quarter", "2026-04-01", "2026-06-30"], ["q4", "2025-10-01", "2025-12-31"], ["the first half of 2025", "2025-01-01", "2025-06-30"],
    ["last year in May", "2025-05-01", "2025-05-31"], ["this time last year", "2025-07-01", "2025-07-31"], ["2026-04-01 to 2026-04-15", "2026-04-01", "2026-04-15"],
  ];
  for (const [text, from, to] of cases) {
    const p = findPeriod(text, now)?.period;
    assert.deepEqual(p && [day(p.from), day(p.to)], [from, to], text);
  }
  for (const text of ["the filter squeals", "I may march on", "before I forget", "after lunch", "it may be useful", "31 February", "my notes from the 2024-25 season"]) assert.equal(findPeriod(text, now)?.period.label, undefined, text);
});

test("only Claude's own words about signing in mean signed out", () => {
  for (const s of ["Not logged in · Please run /login", "API Error: 401 authentication_error"]) assert.equal((fault(s) as any).signedOut, true, s);
  for (const s of ["The request to blog in Seville took 4401 ms", "Error: could not log into the printer"]) assert.ok(!(fault(s) as any).signedOut, s);
  assert.equal(fault("").message, "Claude stopped before it finished. Ask me once more.");
  assert.match(fault("Reached maximum number of turns (24)").message, /Ask it to go on/);
});

test("a local model's answer comes through whole, and its thinking and calls don't", async () => {
  let turn: any[] = [];
  const web = createServer((q, r) => { q.resume(); r.end(turn.map((x) => `${JSON.stringify(typeof x === "string" ? { message: { content: x } } : x)}\n`).join("")); });
  const works = await new Promise<boolean>((ok) => web.once("error", () => ok(false)).listen(11434, "127.0.0.1", () => ok(true)));
  // Where a real Ollama runs there is nothing to stand in for.
  if (!works) return;
  try {
    const ask = async (parts: any[]) => { turn = parts; let said = ""; await askOllama({ model: "stand-in:1b", history: [{ role: "user", content: "vents?" }], context: "" } as any, { onText: (t: string) => { said += t; }, onTool: async () => "" } as any); return said; };
    assert.equal(await ask(["[e1", "2] says", " 25 degrees."]), "[e12] says 25 degrees.");
    assert.equal(await ask(["<think>hm, ", "vents</think>", "They open at 25."]), "They open at 25.");
    await assert.rejects(ask(["The vent ", { error: "out of memory" }]), /stopped: out of memory/);
  } finally { web.close(); web.closeAllConnections(); }
});

test("words of the record and names of projects come before the look and the pages", () => {
  const s = new Store(":memory:"), id = (text: string, ts: number) => s.add({ source: "written", speaker: "me", ts, text })!.id;
  const at = core({ store: () => s, mine: s, send: () => {} }), say = (t: string) => at.answer(1, at.reads(t));
  for (const name of ["Heart", "Chess", "Garden"]) say(`new folder ${name}`);
  const logo = id("I decided the shape of the logo is round", 1); id("The light above the sink is broken, and it is dark in the corner", 2); id("The copy on the landing page and the backup of the zoom call", 3); id("We drank a dry red wine", 4); id("The back of the chair hurts", 5);
  const c = you(s, { selected: logo }), first = (t: string) => understand(t, c).steps[0]?.call;
  assert.equal(first("change the shape to heart"), "change_look");
  for (const t of ["light", "dark", "copy", "backup", "zoom", "show me wine", "the back"]) assert.equal(first(t), "show", t);
  for (const t of ["dark mode", "switch to light mode", "bigger dots"]) assert.equal(first(t), "change_look", t);
  assert.equal(first("where are my backups?"), "open_view");
  for (const t of ["make it 250000", "text 555123"]) assert.notEqual(first(t), "change_look", t);
  assert.equal(first("make it #250000"), "change_look");
  for (const t of ["Chess and Garden are the same", "tidy up", "New folder names are confusing"]) { const r = understand(t, c); assert.equal(r.steps.length, 0, t); assert.match(r.ask!, /Shall I/, t); }
  assert.match(understand("make it private", c).ask!, /Make private/);
  assert.equal(first("show me entries without a project"), "show");
  for (const t of ["show all without any folder", "without a project"]) assert.equal(understand(t, c).steps[0]?.args.folder, "Unsorted", t);
  assert.equal(first("show chess without a project"), undefined);
  assert.equal(first("darker"), "change_look");
});

test("after undo, \"this\" is not the entry that was taken back", () => {
  const s = new Store(":memory:"), at = core({ store: () => s, mine: s, send: () => {} }), say = (t: string) => at.answer(1, at.reads(t));
  say("remember that the pump leaks"); say("undo");
  const n = s.changes(50).length;
  say("tag this as important");
  assert.equal(s.changes(50).length, n);
});
