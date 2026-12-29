import assert from "node:assert/strict";
import { test } from "node:test";
import { core } from "../server/core.ts";
import { boxesIn, nthBox } from "../shared/boxes.ts";
import { looseEnds, meant, setEnd, ticked, untag } from "../server/ends.ts";
import { understand } from "../server/intent.ts";
import { Store } from "../server/store.ts";
import { guessTags } from "../server/words.ts";

const DAY = 86_400_000;
/** What somebody says, and whether they wrote it down for themselves. */
const YES: [string, 0 | 1][] = [
  ["I still need to order new tyres for the bike", 0],
  ["Remember to book the dentist before Friday", 0],
  ["Don't forget to water the tomatoes tonight", 0],
  ["I need to renew my passport this month.", 0],
  ["I have to pay the electricity bill tomorrow", 0],
  ["We still need to buy a new kiln shelf", 0],
  ["Tomorrow I need to call the plumber about the leak", 1],
  ["Remember to order shade cloth before the weekend.", 1],
  ["Todo: sand the bench top", 1],
  ["to do: ring the garage", 1],
  ["Next step: solder the filter board", 1],
  ["I need to ask Ruth about the clocks", 1],
  ["I have to finish the birthday card", 1],
  ["We still need to feed the sourdough", 1],
  ["The shelf is up, but I still need to buy longer screws.", 0],
  ["Don’t forget to post the parcel to grandma", 0],
  ["Oh, and I still have to pick up the prescription.", 0],
  ["Remember to return the library books", 0],
  ["I need to pay the rent on Monday", 0],
  ["TODO: fix the gate latch", 1],
  ["We need to repot the lemon tree", 1],
  ["I must remember to sign the school form", 0],
  ["I still need to sand the second coat of varnish.", 0],
  ["Note to self: remember to collect the dry cleaning", 0],
  ["Remember to cancel the gym membership", 0],
  ["I still have to email the landlord about the heating", 0],
  ["We have to book the train tickets before Christmas", 0],
  ["Next step: order the ferrite beads", 0],
  ["I need to replace the bathroom bulb", 1],
  ["Remember to thank Dad for the radio", 1],
];
const NO: [string, 0 | 1][] = [
  ["Do I need to order new tyres?", 0],
  ["I need to write a letter to my landlord", 0],
  ["You don't need to buy anything", 0],
  ["If I need to order more, how long does it take", 0],
  ["Remember to use British spelling", 0],
  ["I need to call the function twice", 0],
  ["We need to return the value from the handler", 0],
  ["Remember to always call close() at the end", 0],
  ["She said I need to pay the bill", 0],
  ["I need to understand how the kiln works", 0],
  ["I have to say, it looks great", 0],
  ["Don't forget to add tests", 0],
  ["I need to send a POST request to the API", 0],
  ["Do we still have to book it", 0],
  ["When I have to pay the rent I feel sick", 0],
  ["Next step: refactor the parser", 0],
  ["TODO: handle the null case in parse()", 0],
  ["I need to buy a laptop for university", 0],
  ["I don't have to order it any more", 0],
  ["Every spring I have to order seeds", 1],
  ["Remember to water the plants every day", 1],
  ["You need to renew it tomorrow", 0],
  ["I need to be honest about this", 1],
  ["We need to order them by date, newest first", 0],
  ["He told me: \"remember to feed the cat tonight\"", 0],
  ["What I need to order is wood", 0],
  ["Remember to check the format of the answer", 0],
  ["I need to replace the button on the page this week", 0],
  ["The things I have to buy today are never in stock", 0],
  ["Remember to sign out when you leave", 0],
];

let n = 0;
/** A record of one's own with a window on it. */
function book() {
  const s = new Store(":memory:"), sent: { type: string; data: any }[] = [], clay = s.makeFolder("Clay");
  const at = core({ store: () => s, mine: s, send: (type, data) => { sent.push({ type, data }); } });
  const add = (text: string, more: Record<string, any> = {}) => s.add({ source: "written", sourceId: `m${++n}`, speaker: "me", ts: Date.now() - DAY, text, ...more } as any)!.id;
  const ends = () => at.routes["GET /api/ends"]({}) as { open: any[]; total: number; found: any[] };
  const act = (id: number | string, state: string, line?: string) => at.routes["POST /api/act"]({ name: "loose_end", args: { id: typeof id === "number" ? `e${id}` : id, state, ...(line && { line }) } }) as any;
  const open = () => ends().open.map((e) => e.text), found = () => ends().found.map((e) => e.text);
  return { s, sent, clay, at, add, ends, act, open, found };
}

test("of sixty sentences the thirty that say something has to be done are told from the thirty that don't", () => {
  assert.deepEqual([YES.length, NO.length], [30, 30]);
  assert.deepEqual(NO.filter(([t, wrote]) => meant(t, !!wrote) !== null), []);
  assert.deepEqual(YES.filter(([t, wrote]) => meant(t, !!wrote) === null), []);
});

test("the tag goes to what still has to be done, and not to every sentence with the same words", () => {
  for (const t of ["I need to order clay", "todo water the lemon tree", "- todo: ring the garage", "Remember to feed the cat.", "It broke. I still have to mend it."]) assert.ok(guessTags(t).includes("to do"), t);
  for (const t of ["Do I need to order clay?", "It has nothing to do with that", "You need to restart", "What is there to do in Lisbon", "Whatever we have to do?"]) assert.ok(!guessTags(t).includes("to do"), t);
});

test("squares and marked entries are open, newest first, and finishing one can be taken back", () => {
  const b = book(), list = b.add("Before the fair:\n- [ ] Glaze the bowls\n- [x] Buy wax\n- [ ] Pack the van", { ts: Date.now() - 3 * DAY, folderId: b.clay }), one = b.add("The kiln door hums");
  assert.deepEqual(b.open(), ["Glaze the bowls", "Pack the van"]);
  b.act(one, "open");
  assert.deepEqual(b.open(), ["The kiln door hums", "Glaze the bowls", "Pack the van"]);
  const r = b.act(list, "done", "Pack the van");
  assert.ok(r.changeId);
  assert.equal(b.s.entry(list)!.text, "Before the fair:\n- [ ] Glaze the bowls\n- [x] Buy wax\n- [x] Pack the van");
  assert.equal(b.s.history(list).length, 2);
  const d = b.act(one, "done");
  assert.deepEqual([b.open(), b.s.entry(one)!.tags.includes("done"), b.s.entry(one)!.tags.includes("loose end")], [["Glaze the bowls"], true, false]);
  for (const id of [d.changeId, r.changeId]) b.at.routes["POST /api/undo"]({ id, record: "mine" });
  assert.deepEqual(b.open(), ["The kiln door hums", "Glaze the bowls", "Pack the van"]);
  assert.throws(() => b.act(list, "done", "Buy wax"), /not open any more/);
});

test("a square in a note is ticked in the note, and one an assistant wrote is no loose end of yours", () => {
  const b = book(), lines = Array.from({ length: 12 }, (_, i) => ({ text: `- [ ] Step ${i + 1}`, cites: [], by: "You" }));
  const id = b.s.saveNote({ title: "Kiln", lines: [{ text: "# Plan", cites: [], by: "You" }, ...lines, { text: "- [ ] Read the manual", cites: [], by: "Claude" }], by: "You" });
  assert.equal(b.ends().total, 12);
  const r = b.act(`n${id}`, "done", "Step 5"), now = b.s.note(id)!.lines;
  assert.deepEqual([b.ends().total, now[5].text, now[4].text, now[5].by, now[13].text], [11, "- [x] Step 5", "- [ ] Step 4", "You", "- [ ] Read the manual"]);
  b.at.routes["POST /api/undo"]({ id: r.changeId, record: "mine" });
  assert.equal(b.ends().total, 12);
  b.act(`n${id}`, "done", "Step 5"); b.act(`n${id}`, "open", "Step 5");
  assert.equal(b.s.note(id)!.lines[5].text, "- [ ] Step 5");
});

test("only the square changes, whatever else is in the line", () => {
  assert.equal(ticked("  * [ ]  Ask *Ruth* [ ] or $& \r\nrest", "Ask *Ruth* [ ] or $&", true), "  * [x]  Ask *Ruth* [ ] or $& \r\nrest");
  assert.equal(ticked("1. [X] Sand", "Sand", false), "1. [ ] Sand");
  assert.equal(ticked("- [ ] Sand", "San", true), null);
});

test("of two lines that say the same the one that was pressed is ticked, and none in code", () => {
  const t = "- [ ] Call\n```\n- [ ] Call\n```\n- [ ] Call\n• [ ] Sweep";
  assert.equal(ticked(t, "Call", true, 1), "- [ ] Call\n```\n- [ ] Call\n```\n- [x] Call\n• [ ] Sweep");
  assert.equal(ticked(t, "Call", true), "- [x] Call\n```\n- [ ] Call\n```\n- [ ] Call\n• [ ] Sweep");
  assert.equal(ticked("- [x] Call\n- [ ] Call", "Call", false, 0), "- [ ] Call\n- [ ] Call");
  assert.deepEqual([ticked(t, "Call", true, 2), ticked(t, "Call", false, 0), ticked(t, "Sweep", true)?.endsWith("• [x] Sweep")], [null, null, true]);
  assert.deepEqual(boxesIn(t).map((b) => [b.at, nthBox(boxesIn(t), b.at)]), [[0, 0], [4, 1], [5, 0]]);
  const b = book(), id = b.s.saveNote({ title: "Rounds", lines: ["- [ ] Water", "Then", "- [ ] Water"].map((text) => ({ text, cites: [], by: "You" })), by: "You" });
  setEnd(b.s, "You", { note: id, line: "Water", nth: 1 }, "done");
  assert.deepEqual(b.s.note(id)!.lines.map((l) => l.text), ["- [ ] Water", "Then", "- [x] Water"]);
  assert.throws(() => setEnd(b.s, "You", { note: id, line: "Water", nth: 2 }, "done"), /not open any more/);
});

test("ticking a square is not reading the note through", () => {
  const b = book(), id = b.s.saveNote({ title: "Shed", lines: [{ text: "- [ ] Oil the hinge", cites: [], by: "You" }], by: "You", at: 1000 });
  b.act(`n${id}`, "done", "Oil the hinge");
  assert.equal(b.s.note(id)!.reviewed, 1000);
  assert.ok(b.s.note(id)!.updated > 1000);
});

test("what was put off or refused keeps no words, and goes when the entry is erased", () => {
  const b = book(), a = b.add("- [ ] Ring the zanzibar clinic\n- [ ] Pay it"), other = b.add("- [ ] Mend the net");
  b.act(a, "later", "Ring the zanzibar clinic"); b.act(a, "no", "Pay it"); b.act(other, "later", "Mend the net");
  assert.ok(!/zanzibar|Pay|Mend/.test(b.s.setting("ends")!));
  assert.deepEqual(b.open(), []);
  b.s.erase(a);
  const left = JSON.parse(b.s.setting("ends")!);
  assert.deepEqual([Object.keys(left.later).length, left.no], [1, []]);
  assert.ok(Object.keys(left.later)[0].startsWith(`e${other}|`));
});

test("nothing private is in it, for the window or for an assistant", () => {
  const b = book(), a = b.add("- [ ] Call the lawyer"), c = b.add("Remember to pay the clinic before Friday"), talk = b.s.thread("claude", "t1", "Theirs"), d = b.add("I still need to order a crib", { source: "claude", threadId: talk });
  const note = b.s.saveNote({ title: "Mixed", lines: [{ text: "- [ ] Bring the papers", cites: [a], by: "You" }, { text: "- [ ] Oil the wheel", cites: [], by: "You" }], by: "You" });
  b.act(c, "open");
  assert.equal(b.ends().total, 4);
  b.s.setPrivate(a, true); b.s.setPrivate(c, true); b.s.setMine(talk, false);
  assert.deepEqual([b.open(), b.found()], [["Oil the wheel"], []]);
  const said = b.at.perform("loose_ends", {}, "Claude");
  assert.ok(!/lawyer|clinic|crib|papers/i.test(said.text) && /Oil the wheel/.test(said.text), said.text);
  for (const id of [a, c, d]) for (const state of ["done", "open", "later", "no"]) assert.throws(() => b.at.perform("loose_end", { id: `e${id}`, state }, "Claude"));
  assert.throws(() => b.at.perform("loose_end", { id: `n${note}`, state: "done", line: "Bring the papers" }, "Claude"));
  assert.equal(b.s.note(note)!.lines[0].text, "- [ ] Bring the papers");
});

test("later comes back after a week, no never does, and both can be taken back", () => {
  const b = book(), a = b.add("- [ ] Glaze the bowls"), c = b.add("Remember to order wax before the fair");
  assert.deepEqual([b.open(), b.found()], [["Glaze the bowls"], ["Remember to order wax before the fair"]]);
  assert.equal(b.act(a, "later", "Glaze the bowls").changeId, undefined);
  assert.deepEqual([b.open(), looseEnds(b.s, Date.now() + 6 * DAY).open.length, looseEnds(b.s, Date.now() + 8 * DAY).open.length], [[], 0, 1]);
  b.act(a, "again", "Glaze the bowls"); b.act(c, "no");
  assert.deepEqual([b.open(), b.found()], [["Glaze the bowls"], []]);
  b.act(c, "again");
  assert.equal(b.found().length, 1);
  b.act(c, "open");
  assert.deepEqual([b.open(), b.found()], [["Glaze the bowls", "Remember to order wax before the fair"].sort((x, y) => b.open().indexOf(x) - b.open().indexOf(y)), []]);
  b.act(c, "done");
  assert.deepEqual([b.open(), b.found()], [["Glaze the bowls"], []]);
  assert.throws(() => b.act(a, "maybe"), /State is one of/);
});

test("what only sounds like one is your own, recent, not about programs, and not done since", () => {
  const b = book(), talk = (title: string) => b.s.thread("claude", `t${++n}`, title), chat = (text: string, threadId = talk("x"), more = {}) => b.add(text, { source: "claude", threadId, ...more });
  chat("I still need to order tiles for the porch", undefined, { ts: Date.now() - 70 * DAY });
  chat("You still need to order tiles for the porch", undefined, { speaker: "ai" });
  b.add("I still need to order tiles for the porch", { source: "claude-code", threadId: talk("y") });
  b.add("I still need to order tiles for the porch", { source: "assistant", author: "You, through Claude" });
  chat("Can you check this? I still need to order tiles for the porch?");
  assert.deepEqual(b.found(), []);
  const t = talk("Porch");
  chat("I still need to order tiles for the porch. How many boxes is that for 12 square metres?", t);
  assert.deepEqual(b.found(), ["I still need to order tiles for the porch."]);
  chat("I still need to order tiles for the porch", talk("again"));
  assert.equal(b.found().length, 1);
  chat("Done, they come on Monday", t, { ts: Date.now() - 1000 });
  b.add("Ordered the tiles for the porch this morning", { ts: Date.now() - 500 });
  assert.deepEqual(b.found(), []);
});

test("there are never more than a few questions, and thousands of entries take a moment at most", () => {
  const b = book();
  b.s.tx(() => { for (let i = 0; i < 20_000; i++) b.add(i % 40 ? `Line ${i} about the wheel and the clay, and how it dried in the sun` : `- [ ] Fire shelf number ${i}`, { ts: Date.now() - i * 60_000, folderId: b.clay }); });
  const t = performance.now(), e = b.ends(), took = performance.now() - t;
  assert.equal(e.total, 300);
  assert.ok(took < 6000, `${took} ms`);
  const again = performance.now(); b.ends();
  assert.ok(performance.now() - again < 200);
});

test("words that only sound like an errand are left out", () => {
  for (const [t, wrote] of [["I need to order my thoughts before the meeting", 0], ["We need to water down the claim before the review", 0], ["We still have to call the callback", 0], ["Remember to return an array", 0], ["I need to clean the dataset today", 0], ["In the story, I still need to feed the dragon", 0], ["I have to order events in time", 0], ["I need to fix my sleep", 1], ["I need to call it a day", 1], ["I have to finish what I started", 1]] as [string, number][]) assert.equal(meant(t, !!wrote), null, t);
});

test("a plain question lists them, and an assistant can finish one", () => {
  const b = book(), a = b.add("- [ ] Glaze the bowls", { folderId: b.clay });
  b.add("- [ ] Oil the bike");
  const c = { store: b.s, actor: "You", view: { screen: "brain", filter: {} } } as any;
  for (const q of ["what's still open", "What is open?", "my loose ends", "show me my loose ends", "what do I still have to do?"]) assert.deepEqual(understand(q, c).steps.map((x) => x.call), ["loose_ends"], q);
  assert.deepEqual(understand("what's still open in clay", c).steps.map((x) => x.args), [{ folder: "Clay" }]);
  assert.match(b.at.perform("loose_ends", { folder: "Clay" }, "Claude").text, /^1 loose end in Clay, newest first:\n- Glaze the bowls \(.+, Clay\) \[e\d+\]$/);
  b.at.perform("loose_end", { id: `[e${a}]`, state: "done", line: "Glaze the bowls" }, "Claude");
  assert.deepEqual([b.open(), b.s.lastChange()!.actor], [["Oil the bike"], "Claude"]);
});

test("old tags that were only guessed go, and the ones somebody set stay", () => {
  const b = book(), ids = ["It has nothing to do with me", "I have to order wax", "You need to restart it", "We never need to know"].map((t) => b.add(t));
  for (const id of ids) b.s.run("UPDATE entries SET tags = 'idea,to do' WHERE id = ?", id);
  b.s.tag([ids[3]], "to do", false);
  b.s.change("You", "Tagged", () => b.s.tag([ids[3]], "to do"));
  for (const _ of untag(b.s)) { /* a little at a time */ }
  assert.deepEqual(ids.map((id) => b.s.entry(id)!.tags.includes("to do")), [false, true, false, true]);
  assert.deepEqual([b.s.entry(ids[0])!.tags, b.s.setting("retagged")], [["idea"], "1"]);
});
