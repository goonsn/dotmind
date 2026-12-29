import assert from "node:assert/strict";
import { test } from "node:test";
import { ACTION } from "../server/actions.ts";
import { core } from "../server/core.ts";
import { understand } from "../server/intent.ts";
import { asked, boxes, cutAt, lastReal, pickup, settles, wayBack } from "../server/pickup.ts";
import { Store } from "../server/store.ts";

const NOW = Date.UTC(2026, 5, 1, 12), DAY = 86_400_000, ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
type Line = ["me" | "ai", string, Record<string, unknown>?];
let n = 0;
function project(name = "Synth build") {
  const s = new Store(":memory:"), id = s.makeFolder(name);
  const talk = (ago: number, lines: Line[], source = "claude", sourceId = `t${++n}`) => {
    const threadId = s.thread(source, sourceId, "A talk"); s.fileThread(threadId, id);
    return { threadId, ids: lines.map(([speaker, text, more], i) => s.add({ source, sourceId: `m${++n}`, threadId, speaker, ts: NOW - ago * DAY + i * 60_000, folderId: id, text, ...more })!.id) };
  };
  const note = (ago: number, text: string, more = {}) => s.add({ source: "written", sourceId: `n${++n}`, kind: "note", speaker: "me", ts: NOW - ago * DAY, folderId: id, text, ...more })!.id;
  return { s, id, talk, note, at: () => pickup(s, { folder: id }, NOW) };
}

test("a decision counts, a doubt doesn't", () => {
  const yes = ["I decided: nine, and not one more.", "I decided to try it on the left bench first.", "So I've decided against the second barrel.", "Decided: the panel is black.", "We go with the black panel.", "I'll go with nine knobs.", "I’ll go with the wooden sides.", "I'm going with the 24 mm lens.", "Going with close third.", "I settled on oak for the sides.", "We settled on two benches.", "From now on, backups run at night.", "OK, decided: seven o'clock.", "And from now on she never explains.", "We'll go with the cheap timer.", "I was unsure, but I decided on oak.", "It was late, so I decided to leave it.", "**Decided:** nine knobs."];
  const no = ["I haven't decided.", "I haven't decided: nine or ten.", "Should I go with nine?", "If I decided that, it would be late.", "I'm not going with nine.", "What have you settled on?", "Maybe I'll go with nine.", "She decided: no more knobs.", "The dust settled on the panel.", "I decided nothing yet.", "When I decided that, it rained.", "He wrote \"I decided to stop\" and left.", "I would have settled on oak.", "I'm going with my sister on Friday.", "I thought I decided this already.", "Tell me why people are going with oak.", "Remember how I decided on oak and it failed.", "Write a scene where I decided to leave.", "Do we go with oak"];
  for (const s of yes) assert.equal(settles(s), true, s);
  for (const s of no) assert.equal(settles(s), false, s);
});

test("thanks and yes are passed over, and a short decision isn't", () => {
  const last = (...t: string[]) => lastReal(t.map((text) => ({ text })))?.text;
  assert.equal(last("Thanks!", "ok", "Great, that worked", "Nine knobs. I decided: nine, and not one more.", "Older words that are long enough."), "Nine knobs. I decided: nine, and not one more.");
  assert.equal(last("I settled on oak.", "Something else that is longer."), "I settled on oak.");
  assert.equal(last("Run the tests again please", "run the tests again, please!", "Run the tests again please.", "The drift knob needs a stop."), "The drift knob needs a stop.");
  assert.equal(last("Yes, and put the tenth knob on its own at the lower right, away from the grid"), "Yes, and put the tenth knob on its own at the lower right, away from the grid");
  assert.equal(last("Thanks!"), "Thanks!");
  assert.equal(last(), undefined);
});

test("a question that ends an entry, and boxes that are not ticked", () => {
  assert.equal(asked("The knob slips. Which glue holds on oak? Thanks!"), "Which glue holds on oak?");
  assert.equal(asked("Which glue holds? I took the white one."), null);
  assert.equal(asked("```\nis this code or what?\n```\nIt fails."), null);
  assert.deepEqual(boxes("- [ ] Order the knobs\n- [x] Cut the panel\n```\n- [ ] in code\n```\n* [ ] Oil the sides"), ["Order the knobs", "Oil the sides"]);
  const long = "One sentence here. ".repeat(40);
  assert.ok(cutAt(long, 400).length <= 400 && cutAt(long, 400).endsWith("here."));
});

test("what is private or erased never shows, and nothing takes its place as the answer", () => {
  const { s, talk, at } = project();
  const { ids: [, , third, fourth] } = talk(2, [["me", "The filter whistles above two kilohertz."], ["ai", "Lower the resonance."], ["me", "The buyer is called Quillfeather and pays in cash."], ["ai", "Then write Quillfeather a receipt."]]);
  assert.match(at().last!.text, /Quillfeather/);
  s.setPrivate(third, true);
  assert.deepEqual([at().last!.text, at().answer!.text], ["The filter whistles above two kilohertz.", "Lower the resonance."]);
  s.setPrivate(fourth, true);
  assert.doesNotMatch(JSON.stringify(at()), /Quillfeather/);

  const b = project(), { ids } = b.talk(1, [["me", "Which paint goes on oak in the cold?"], ["ai", "Something secret about Quillfeather."], ["me", "My password is with Quillfeather."], ["ai", "Quillfeather it is."]]);
  b.s.erase(ids[1]); b.s.setPrivate(ids[2], true);
  const p = b.at();
  assert.deepEqual([p.last!.id, p.answer, p.open], [ids[0], null, []], "an answer to hidden words is not the answer to these");
});

test("only your own words count as said by you", () => {
  const { s, talk, note, at } = project();
  const mine = note(20, "The drift knob is the best thing on it.");
  note(10, "I decided: it gets a wooden case.", { author: "You, through Claude" });
  talk(9, [["me", "Look at this list for me."], ["ai", "I decided: twelve knobs. - [ ] Order twelve"]]);
  const changed = note(1, "The panel is finished and looks fine.");
  s.editEntry(changed, "I decided: the panel is thrown away.", "Claude");
  const p = at();
  assert.deepEqual([p.settled, p.open], [[], []]);
  assert.equal(p.last!.text, "Look at this list for me.");
  s.editEntry(changed, "The panel is finished, and I like it.", "You");
  assert.equal(at().last!.id, changed);
  assert.ok(mine);
});

test("settled and open are your newest, whole, and once for each conversation", () => {
  const { s, id, talk, note, at } = project();
  talk(200, [["me", "I decided: the old case stays for good."]]);
  const a = talk(30, [["me", "I decided: nine knobs."], ["ai", "Good."], ["me", "Now it hums. I decided: ten knobs, because of the drift."]]);
  talk(20, [["me", "Which glue holds on oak in the cold?"], ["ai", "Epoxy."]]);
  const q = talk(15, [["me", "And how do I get the hum out of the output?"]]);
  const box = note(12, "For the case:\n- [ ] Order the oak\n- [x] Draw it");
  note(1, "The hum is gone since the ground wire is thicker.");
  s.saveNote({ title: "Panel", folderId: id, lines: [{ text: "- [ ] Oil the sides", cites: [], by: "You" }, { text: "- [ ] Buy a robot", cites: [], by: "Claude" }], by: "You" });
  const p = at();
  assert.deepEqual(p.settled.map((l) => [l.id, l.text]), [[a.ids[2], "I decided: ten knobs, because of the drift."]]);
  assert.deepEqual(p.open.map((l) => l.text).sort(), ["And how do I get the hum out of the output?", "Oil the sides", "Order the oak"]);
  assert.equal(p.open.find((l) => l.id === box)?.text, "Order the oak");
  assert.ok(p.open.some((l) => l.id === q.ids[0]) && p.open.some((l) => l.note === p.notes[0].id));
  const t = pickup(s, { thread: a.threadId }, NOW);
  assert.deepEqual([t.name, t.last!.id, t.notes], ["A talk", a.ids[2], []]);
});

test("the same decision is not said twice", () => {
  const { talk, at } = project();
  talk(9, [["me", "I decided: nine knobs."]]); talk(8, [["me", "I decided: nine knobs."]]); talk(7, [["me", "We go with oak for the sides."]]); talk(6, [["me", "We go with oak for the sides."]]);
  assert.deepEqual([at().last!.text, at().settled.map((l) => l.text)], ["We go with oak for the sides.", ["I decided: nine knobs."]]);
});

test("the words for a new chat hold no key, nothing private and at most 4,000 letters", () => {
  const { s, id, talk, at } = project(), key = `sk-ant-${"a1B2c3D4".repeat(5)}`;
  const { ids: [me] } = talk(1, [["me", `${"The words go on and on here. ".repeat(65)}x`], ["ai", "It is short. ".repeat(400)]]);
  // An old record may still hold what is caught today.
  s.run("UPDATE entries SET text = ? WHERE id = ?", `${"The words go on and on here. ".repeat(64)} ${key} and more`, me);
  s.saveNote({ title: "Panel", folderId: id, lines: Array.from({ length: 30 }, (_, i) => ({ text: `Line ${i} ${"word ".repeat(60)}`, cites: [], by: "You" })), by: "You" });
  const { text } = at();
  assert.ok(text.length <= 4000 && text.startsWith("Here is where I was with Synth build."), String(text.length));
  assert.doesNotMatch(text, /sk-ant|a1B2c3/);
  assert.match(text, /The answer, on 31 May 2026:/);
});

test("one entry, only files, nothing, and a project that is gone", () => {
  const one = project(); one.note(3, "I decided: nine, and not one more.");
  assert.deepEqual([one.at().last!.text, one.at().answer, one.at().settled, one.at().open, one.at().notes, one.at().back], ["I decided: nine, and not one more.", null, [], [], [], null]);
  const files = project(); files.note(3, "Manual\n\nI decided: read this.", { source: "file", kind: "file" }); files.note(2, "Parts list\n\nTen of each.", { source: "file", kind: "file" });
  assert.deepEqual([files.at().last, files.at().settled, files.at().file!.title], [null, [], "Parts list"]);
  const none = project();
  assert.deepEqual([none.at().last, none.at().file, none.at().text], [null, null, "Here is where I was with Synth build."]);
  assert.throws(() => pickup(none.s, { folder: 999 }), /gone/);
  assert.throws(() => pickup(none.s, { thread: 999 }), /gone/);
  const not = project(), { threadId } = not.talk(1, [["me", "Somebody else's words in a shared account."]]); not.s.setMine(threadId, false);
  assert.equal(not.at().last, null);
  assert.throws(() => pickup(not.s, { thread: threadId }), /gone/);
});

test("the way back leads only where there is one", () => {
  assert.deepEqual(wayBack("claude", ID), { in: "Claude", url: `https://claude.ai/chat/${ID}` });
  assert.deepEqual(wayBack("chatgpt", ID), { in: "ChatGPT", url: `https://chatgpt.com/c/${ID}` });
  assert.deepEqual(wayBack("claude-code", ID), { run: `claude --resume ${ID}` });
  for (const [source, id] of [["claude", `live:${ID}`], ["claude", "My talk"], ["claude-code", `${ID}; rm x`], ["claude-code", `agent-${ID}`], ["written", ID], ["gemini", ID], ["chatgpt", null]] as const) assert.equal(wayBack(source, id), null, `${source} ${id}`);
  const p = project(); p.talk(4, [["me", "The older one went to Claude itself."]], "claude", ID); p.talk(2, [["me", "This one was saved while it ran."]], "claude", `live:${ID}`);
  assert.equal(p.at().back, null);
});

test("only the last 400 of your own are read, also in a big project", () => {
  const { s, id, at } = project();
  s.tx(() => { for (let i = 0; i < 5000; i++) s.add({ source: "written", sourceId: `b${i}`, kind: "note", speaker: "me", ts: NOW - i * 60_000, folderId: id, text: i === 4000 ? "I decided: far too long ago." : `Entry number ${i} about the filter.` }); });
  const t = performance.now(), p = at();
  assert.ok(performance.now() - t < 500);
  assert.deepEqual([p.last!.text, p.settled], ["Entry number 0 about the filter.", []]);
});

test("long pasted logs do not hold it up", () => {
  const { note, at } = project();
  for (const [i, run] of [".", "\n", " ", "!? ", "```\n", "> \n", "\n\n["].entries()) note(i + 1, `The log says this, and nothing else.\n${run.repeat(60_000)}x`);
  const t = performance.now(); at();
  assert.ok(performance.now() - t < 1500);
});

test("asking for it opens the panel", () => {
  const { s, id, note } = project(); note(1, "The drift knob is the best thing on it.");
  const c = { store: s, actor: "You", view: { screen: "brain", filter: {} } } as any;
  for (const q of ["where was I with the synth", "Where was I with Synth build?", "where did I leave off with the synth"]) assert.deepEqual(understand(q, c).steps.map((x) => [x.call, x.args]), [["where_was_i", { folder: "Synth build" }]], q);
  assert.deepEqual(understand("where was I?", c).steps.map((x) => [x.call, x.args]), [["where_was_i", {}]]);
  assert.match(understand("where was I with the zeppelin", c).ask!, /no project/);
  s.makeFolder("Winter march");
  assert.notEqual(understand("where was I in March", c).steps[0]?.call, "where_was_i");
  const r = ACTION.get("where_was_i")!.run(c, {});
  assert.deepEqual(r.view, { screen: "brain", filter: { folders: [id] }, entry: undefined, pickup: { folder: id } });
  assert.match(r.text, /^Here is where I was with Synth build\.[\s\S]*The drift knob/);
});

test("a panel an assistant opened goes away with the page it was on", () => {
  const { s, id, note } = project(), e = note(1, "The drift knob is the best thing on it."), other = s.makeFolder("Chess");
  const at = core({ store: () => s, mine: s, send: () => {} });
  at.perform("where_was_i", { folder: "synth" }, "Claude");
  assert.deepEqual(at.view.pickup, { folder: id });
  at.perform("open_view", { view: "notes" }, "Claude");
  assert.equal(at.view.pickup, undefined);
  assert.ok(e && other);
});
