import assert from "node:assert/strict";
import { test } from "node:test";
import { ACTION } from "../server/actions.ts";
import { finding, mentions, piece } from "../server/finding.ts";
import { indexOf, related } from "../server/next.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";

const T = Date.UTC(2026, 2, 3, 12);
function filled(texts: string[]) { const s = new Store(":memory:"); return { s, id: texts.map((text, i) => s.add({ ts: T + i * 86_400_000, source: "written", kind: "note", speaker: "me", text })!.id) }; }
const ask = (s: Store, q: string, light = false) => finding(s, q, light, () => false);
const parts = (s: Store, q: string) => ask(s, q).entries.map((e) => e.part);
const bold = (e: { part: string; hits: [number, number][] }) => e.hits.map(([a, b]) => e.part.slice(a, b));
const sample = new Store(":memory:");
fillSample(sample);

test("a word is found as a word, and the last one may be only begun", () => {
  const { s } = filled(["My ear hurts.", "Paint the shed.", "The pain is back.", "She was painting all day.", "A year ago."]);
  assert.deepEqual(parts(s, "ear"), ["My ear hurts."]);
  assert.deepEqual(parts(s, "pain"), ["The pain is back.", "Paint the shed.", "She was painting all day."], "the word itself first");
  assert.deepEqual(s.search("pain").map((e) => e.text), ["The pain is back."], "an assistant asks for whole words");
  assert.deepEqual(parts(s, "pain back"), ["The pain is back."]);
  assert.deepEqual(bold(ask(s, "painti").entries[0]), ["painting"]);
});

test("a slip is put right and said, and never for a word the record knows", () => {
  const got = ask(sample, "nitrogn");
  assert.deepEqual([got.fixed, got.entries.length > 0, got.exact], [{ from: "nitrogn", to: "nitrogen", as: '"nitrogn"' }, true, false]);
  assert.equal(ask(sample, "greenhuose").fixed?.to, "greenhouse");
  assert.deepEqual([ask(sample, '"nitrogn"').fixed, ask(sample, '"nitrogn"').entries.length], [undefined, 0], "in quotes it is meant like that");
  for (const q of ["Ilse", "Ilsa", "nitrogen", "xyzzy"]) assert.equal(ask(sample, q).fixed, undefined, q);
  const { s } = filled(["The greenhouse needs glass.", "Greenhuose was the name on the sign."]);
  assert.equal(ask(s, "greenhuose").fixed, undefined);
});

test("only the search window puts a slip right, an assistant is told what there is", () => {
  const { s } = filled(["Marta called about the lease.", "Marta sent flowers.", "Nitrogen for the beds."]);
  const does = (name: string, args: object) => ACTION.get(name)!.run({ store: s, actor: "Claude" } as any, args) as { chip: string; text: string; view?: unknown };
  for (const [name, key] of [["first_mention", "topic"], ["search", "query"], ["show", "query"], ["table", "about"]]) {
    const other = does(name, { [key]: "Maria" }), slip = does(name, { [key]: "nitrogn" });
    assert.equal(other.view, undefined, name); assert.ok(!other.text.includes("Marta") && !/lease|raised|lit:/.test(other.text), other.text);
    assert.equal(slip.view, undefined, name); assert.match(slip.text, /The closest word in the record: "nitrogen"\.$/); assert.match(slip.chip, /nitrogn/);
  }
  assert.equal(s.search("nitrogn").length, 0);
});

test("words that are only like another one stay what they are, and the last one is left alone while it is typed", () => {
  for (const q of ["president", "barcel", "guita", "chick", "holid", "marke", "curta", "presi", "train", "traini"]) assert.equal(ask(sample, q).fixed, undefined, q);
  const { s } = filled(["Marta sent flowers.", "A barrel of water.", "Check the lease.", "The present is wrapped."]);
  for (const q of ["maria", "barcel", "chick", "president"]) assert.equal(ask(s, q).fixed, undefined, q);
  for (const [q, to] of [["matra", "marta"], ["barel", "barrel"], ["chheck", "check"], ["flowres", "flowers"]]) assert.equal(ask(s, q).fixed?.to, to, q);
  const now = finding(s, "flowres", false, () => false, false);
  assert.deepEqual([now.fixed, now.unsure, now.entries.length], [undefined, true, 0]);
  assert.equal(finding(s, "flowres sent", false, () => false, false).fixed?.to, "flowers sent", "a word that is finished needs no pause");
});

test("a slip in the name of a project or a note leads to it", () => {
  const { s } = filled(["Tripod is in the hall."]);
  s.makeFolder("Night photography"); s.saveNote({ title: "Aubergine diary", lines: [], by: "you" });
  assert.equal(ask(s, "phtography").fixed?.to, "photography");
  assert.deepEqual([ask(s, "aubergien").fixed?.to, ask(s, "aubergien").notes.length], ["aubergine", 1]);
});

test("an apostrophe in quotes is found, straight or curly", () => {
  const { s } = filled(["Anna's garden wall needs repair.", "It’s raining again.", "Anna has a garden."]);
  s.saveNote({ title: "Anna's garden", lines: [], by: "you" });
  for (const q of [`"Anna's garden"`, "“Anna’s garden”"]) assert.deepEqual([parts(s, q), ask(s, q).notes.length], [["Anna's garden wall needs repair."], 1], q);
  for (const q of [`"it's raining"`, "“it’s raining”", `"It's rai`]) assert.deepEqual(parts(s, q), ["It’s raining again."], q);
  assert.equal(ask(s, "Anna's garden").count, 2);
});

test("signs in a question break nothing", () => {
  const { s } = filled(["Use the left bench, not the right one.", "C++ is hard (or is it?)."]);
  for (const q of ['"', '""', '"left bench', "left* -right", "(bench", "NEAR(left bench)", "left AND", "OR", "NOT bench", "^left", "text:left", "{a}", "'", "left\0bench", "***", "—", "🙂", "\x02left\x03", "[[bench]]"]) assert.doesNotThrow(() => ask(s, q, true), q);
  assert.deepEqual(parts(s, '"left bench"'), ["Use the left bench, not the right one."]);
  assert.deepEqual(parts(s, '"bench left"'), []);
  assert.deepEqual(parts(s, "left* -bench"), ["Use the left bench, not the right one."]);
  assert.equal(ask(new Store(":memory:"), "anything", true).entries.length, 0);
});

test("a private entry is not shown, counted, lit, or used to put a slip right", async () => {
  const { s, id } = filled([...Array.from({ length: 6 }, (_, i) => `Nitrogen for bed ${i}.`), "Nitrogen, and the password is walnutshell.", "Bed seven gets compost."]);
  assert.equal(ask(s, "nitrogen").count, 7);
  s.setPrivate(id[6], true); s.setPrivate(id[0], true);
  const got = ask(s, "nitrogen", true);
  assert.deepEqual([got.count, got.first, got.ids!.length, got.entries.some((e) => e.id === id[6])], [5, T + 86_400_000, 5, false]);
  for (const q of ["walnutshell", "walnutshel", "walnu"]) { const r = ask(s, q, true); assert.deepEqual([r.entries.length, r.fixed, r.ids!.length], [0, undefined, 0], q); }
  assert.ok(!(await related(s, s.entry(id[1])!, 6, 9000))!.some((e) => e.id === id[6] || e.id === id[0]));
});

test("hits of one conversation are one row with their number, and each row has its own words", () => {
  const s = new Store(":memory:"), th = s.thread("x", "1", "Beds");
  for (let i = 0; i < 4; i++) s.add({ ts: T + i, source: "x", sourceId: `a${i}`, kind: "message", speaker: i % 2 ? "ai" : "me", threadId: th, text: `Nitrogen message ${i}.` });
  s.add({ ts: T + 9, source: "written", kind: "note", speaker: "me", text: "One more on nitrogen, from a note." });
  const got = ask(s, "nitrogen", true);
  assert.deepEqual([got.entries.map((e) => e.inThread).sort(), got.count, got.ids!.length], [[1, 4], 5, 5]);
  for (const e of ask(sample, "nitrogen").entries) assert.ok(e.text.includes(e.part.replace(/^…|…$/g, "")), e.part);
  assert.equal(ask(s, "beds").entries[0].threadTitle, "Beds", "by its title, though no message says it");
});

test("the piece of text starts at a word, is short, and shows what was found", () => {
  const long = `${"Some words that are only here to fill the space. ".repeat(20)}Then \x02nitrogen\x03 and \x02lime\x03 came up. ${"And it went on. ".repeat(20)}`, p = piece(long);
  assert.ok(p.part.length <= 130 && /^…\p{L}/u.test(p.part) && p.part.endsWith("…"), p.part);
  assert.deepEqual(bold(p), ["nitrogen", "lime"]);
  assert.deepEqual(piece("Short\n\n\x02one\x03."), { part: "Short one.", hits: [[6, 9]] });
});

test("a note is found by its third line, and one that says a title without a link is named", () => {
  const { s } = filled(["Bought glass for the Winter garden today.", "See [[Winter garden]]."]);
  const line = (text: string) => ({ text, cites: [], by: "you" }), plan = s.saveNote({ title: "Winter garden", lines: [line("# Plan"), line("- Glass first."), line("- Then the **paraffin** heater.")], by: "you" });
  const other = s.saveNote({ title: "Costs", lines: [line("The winter garden is 400.")], by: "you" });
  s.saveNote({ title: "Linked", lines: [line("Part of [[Winter garden]].")], by: "you" });
  const got = ask(s, "paraffin").notes;
  assert.deepEqual([got[0].id, got[0].title, got[0].line], [plan, "Winter garden", "Then the paraffin heater."]);
  assert.deepEqual([ask(s, "winter").notes[0].title, ask(s, "winter").notes[0].line], ["Winter garden", ""], "by its title it needs no line");
  const m = mentions(s, s.note(plan)!);
  assert.deepEqual([m.notes.map((n) => n.id), m.entries.map((e) => e.text)], [[other], ["Bought glass for the Winter garden today."]]);
  assert.deepEqual(mentions(s, { ...s.note(plan)!, title: "Today" }), { notes: [], entries: [] }, "an everyday word is no title to look for");
});

test("Enter opens what fits exactly, and an order stays an order", () => {
  assert.equal(ask(sample, "nitrogen").exact, true);
  for (const q of ["nitrog", "nitrogn", "what is nitrogen like", "xyzzy"]) assert.equal(ask(sample, q).exact, false, q);
  assert.equal(finding(sample, "nitrogen", false, () => true).exact, false);
});

test("almost every entry has something related, never from its own conversation", async () => {
  await indexOf(sample);
  const all = sample.list({}, 5000, 0, false).filter((_, i) => i % 6 === 0);
  let empty = 0;
  for (const e of all) {
    const near = (await related(sample, e, 6, 9000))!;
    if (!near.length) empty++;
    assert.ok(near.length <= 6 && near.every((x) => x.id !== e.id && (!e.threadId || x.threadId !== e.threadId)));
  }
  assert.equal(all.length, 312);
  assert.ok(empty < 5, `${empty} have nothing`);
});

test("very long entries are found as fast, and show the right place", () => {
  const s = new Store(":memory:"), some = sample.list({}, 5000, 0, false);
  for (let i = 0; i < 30; i++) { let text = ""; for (let k = i * 7; text.length < 80_000; k++) text += `${some[k % some.length].text} `; s.add({ ts: T + i, source: "written", kind: "note", speaker: "me", text: `${text}The quarterly café report ${i}. ${text.slice(0, 900)}` }); }
  ask(s, "warm");
  for (const q of ["quarterly", "quarterly report", "nitrogen", "nitrogn", "cafe", '"quarterly café"']) {
    const took = Array.from({ length: 5 }, () => { const t = performance.now(); ask(s, q, true); return performance.now() - t; }).sort((a, b) => a - b)[2];
    assert.ok(took < (process.env.CI ? 500 : 100), `${q} took ${took.toFixed(0)} ms`);
  }
  const got = ask(s, "quarterly report");
  assert.equal(got.entries.length, 12);
  for (const e of got.entries) { assert.deepEqual(bold(e), ["quarterly", "report"]); assert.match(e.part, /^….*…$/); }
});

test("20,000 entries are searched while you type", () => {
  const s = new Store(":memory:"), some = sample.list({}, 5000, 0, false);
  s.tx(() => { for (let i = 0; i < 20_000; i++) s.add({ ts: T + i * 1000, source: "x", sourceId: String(i), kind: "message", speaker: "me", threadId: s.thread("x", String(i >> 3), `Talk ${i >> 3}`), text: `${some[i % some.length].text}${i % 5 < 3 ? " everywhere" : ""} ${i}` }); });
  ask(s, "warm");
  for (const q of ["everywhere", "nitrogen", "nitrogn", "ev", "left bench"]) {
    const took = Array.from({ length: 5 }, () => { const t = performance.now(); ask(s, q, true); return performance.now() - t; }).sort((a, b) => a - b)[2];
    // 30 ms on a quiet computer. All tests run at once, so there is room.
    assert.ok(took < 120, `${q} took ${took.toFixed(0)} ms`);
  }
  const got = ask(s, "everywhere");
  assert.deepEqual([got.count, got.entries.length], [12_000, 12]);
});
