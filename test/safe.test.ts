import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { core, redo } from "../server/core.ts";
import { pack, unpack } from "../server/pack.ts";
import { Store } from "../server/store.ts";
import { merge } from "../shared/diff.ts";
import { ACTION } from "../server/actions.ts";
import { scrub } from "../server/scrub.ts";
import { speak } from "../shared/lang.ts";

const stores: Store[] = [], homes: string[] = [];
after(() => { for (const s of stores) try { s.close(); } catch { /* closed in the test */ } for (const h of homes) rmSync(h, { recursive: true, force: true }); });
const fresh = (path = ":memory:") => { const s = new Store(path); stores.push(s); return s; };
const folder = () => { const h = mkdtempSync(join(tmpdir(), "mindspeck-safe-")); homes.push(h); return h; };
const line = (text: string, cites: number[] = [], by = "You") => ({ text, cites, by });
const said = (s: Store, id: number) => s.note(id)?.lines.map((l) => l.text);
const window = (s: Store) => core({ store: () => s, mine: s, send: () => {} });
const file = (s: Store, name: string, text: string) => s.add({ source: "file", sourceId: name, speaker: "me", ts: 5, text })!.id;

// ---- taking back ----

test("taking back an older change leaves what was written since", () => {
  const s = fresh(), id = s.saveNote({ title: "Plan", lines: [line("One")], by: "You" });
  const first = s.change("Claude", "Rewrote the note Plan", () => s.saveNote({ id, title: "Plan", lines: [line("Two")], by: "Claude" })).changeId;
  const second = s.change("You", "Edited the note Plan", () => s.saveNote({ id, title: "Plan", lines: [line("Two"), line("Mine")], by: "You" })).changeId;
  const back = s.undoLast(first)!;
  assert.ok(back.none);
  assert.match(back.said!, /changed again since/);
  assert.deepEqual(said(s, id), ["Two", "Mine"]);
  assert.ok(!s.undoLast(second)!.said);
  assert.ok(!s.undoLast(first)!.said, "it can still be taken back once nothing newer is in the way");
  assert.deepEqual(said(s, id), ["One"]);
});

test("only the part that was changed again stays", () => {
  const s = fresh(), a = s.add({ source: "written", speaker: "me", ts: 1, text: "A first thing" })!.id, b = s.add({ source: "written", speaker: "me", ts: 2, text: "A second thing" })!.id;
  const one = s.makeFolder("One"), two = s.makeFolder("Two"), id = s.change("Claude", "Filed 2 entries", () => s.file([a, b], one)).changeId;
  s.change("You", "Filed 1 entry", () => s.file([a], two));
  assert.match(s.undoLast(id)!.said!, /^1 of 2 taken back\. One was changed again since\.$/);
  assert.equal(s.entry(a)!.folderId, two);
  assert.equal(s.entry(b)!.folderId, null);
});

test("an edit of an entry that was reworded again is not taken back over it", () => {
  const s = fresh(), a = s.add({ source: "written", speaker: "me", ts: 1, text: "First words" })!.id;
  const id = s.change("Claude", "Corrected it", () => s.editEntry(a, "Second words", "Claude")).changeId;
  s.editEntry(a, "Third words", "You");
  assert.ok(s.undoLast(id)!.none);
  assert.equal(s.entry(a)!.text, "Third words");
});

test("a folder that is taken back leaves nothing pointing at it, and its number is not used again", () => {
  const s = fresh(), made = s.change("You", "Made the folder Garden", () => s.makeFolder("Garden")), a = s.add({ source: "written", speaker: "me", ts: 1, text: "Tomatoes by the wall", folderId: made.out })!.id;
  s.addRule("folder", String(made.out));
  s.undoLast(made.changeId);
  assert.equal(s.entry(a)!.folderId, null);
  assert.equal(s.rules().length, 0);
  assert.notEqual(s.makeFolder("Boat"), made.out);
});

test("a note that is taken back keeps its number, and writing in it brings it back", () => {
  const s = fresh(), made = s.change("You", "Wrote the note Garden", () => s.saveNote({ title: "Garden", lines: [line("Beans")], by: "You" }));
  s.undoLast(made.changeId);
  const other = s.saveNote({ title: "Tax", lines: [line("Forms")], by: "You" });
  assert.notEqual(other, made.out);
  assert.equal(s.saveNote({ id: made.out, title: "Garden", lines: [line("Beans and peas")], by: "You" }), made.out);
  assert.deepEqual([said(s, made.out), said(s, other)], [["Beans and peas"], ["Forms"]]);
});

test("an entry that was taken back comes back when it is brought in again", () => {
  const s = fresh(), add = () => s.add({ source: "file", sourceId: "a.md", speaker: "me", ts: 1, text: "Some words" }), { out, changeId } = s.change("You", "Brought in", add);
  s.undoLast(changeId);
  assert.equal(s.count({}), 0);
  assert.equal(add()!.id, out!.id);
  assert.equal(s.count({}), 1);
});

test("a change that nobody can take back any more does not hold up the ones before it", () => {
  const s = fresh(), a = s.add({ source: "written", speaker: "me", ts: 1, text: "First" })!.id;
  const older = s.change("You", "Kept an entry", () => s.add({ source: "written", speaker: "me", ts: 2, text: "Older" })!.id).out;
  s.change("Claude", "Corrected an entry", () => s.editEntry(a, "Second", "Claude"));
  s.editEntry(a, "Third, from another device", "You");
  assert.ok(s.undoLast()!.none);
  assert.equal(s.undoLast()!.summary, "Kept an entry");
  assert.equal(s.get("SELECT private FROM entries WHERE id = ?", older)!.private, 2);
  assert.equal(s.entry(a)!.text, "Third, from another device");
});

// ---- two edits of one note ----

test("two edits of the same lines are put together", () => {
  const of = (x: string) => x, go = (a: string, b: string, c: string) => merge([...a], [...b], [...c], of).join("");
  assert.equal(go("abc", "abxc", "aybc"), "aybxc");
  assert.equal(go("abc", "ac", "abcd"), "acd");
  assert.equal(go("abc", "axc", "ayc"), "ayxc");
  assert.equal(go("abc", "axc", "axc"), "axc");
  assert.equal(go("", "ab", "cb"), "cba");
});

test("an edit that comes late does not replace what was written in between", () => {
  const s = fresh(), id = s.saveNote({ title: "Plan", lines: [line("One"), line("Two")], by: "You" }), at = window(s);
  const late = { id, title: "Plan", lines: [line("One"), line("Two"), line("From the phone")], folderId: null, base: { title: "Plan", folderId: null, lines: [line("One"), line("Two")] } };
  s.saveNote({ id, title: "Plan for spring", lines: [line("At the desk"), line("One"), line("Two")], by: "You" });
  redo(at, s, "note", late);
  assert.deepEqual(said(s, id), ["At the desk", "One", "Two", "From the phone"]);
  assert.equal(s.note(id)!.title, "Plan for spring");
  s.dropNote(id);
  redo(at, s, "note", { ...late, base: undefined });
  assert.ok(s.note(id), "a note that was removed meanwhile comes back with what was written");
});

// ---- forgetting ----

test("forgotten words are gone from the file and from everything that was said about them", () => {
  const path = join(folder(), "record.db"), s = fresh(path), t = s.thread("claude", "t", "About the zanzibarquux plan");
  const id = s.change("Claude", "Kept “My zanzibarquux is hidden under the stairs”", () => s.add({ source: "claude", sourceId: "x", threadId: t, speaker: "me", ts: 1, text: "My zanzibarquux is hidden under the stairs" })!.id).out;
  s.add({ source: "claude", sourceId: "y", threadId: t, speaker: "me", ts: 2, text: "What is for dinner?" });
  const note = s.saveNote({ title: "House", lines: [line("The zanzibarquux is under the stairs", [id], "Claude"), line("I wrote this myself", [id])], by: "You" });
  s.change("Claude", "Edited House", () => s.saveNote({ id: note, title: "House", lines: [line("Zanzibarquux again", [id], "Claude"), line("I wrote this myself", [id])], by: "Claude" }));
  s.logRequest("Claude", "search", "zanzibarquux", 1);
  s.setSetting("next", JSON.stringify({ kept: [{ key: "k", a: { name: "A" }, b: { name: "B" }, told: { say: "Both have a zanzibarquux", a: [id], b: [] }, next: [] }], hidden: [], seen: [] }));
  let told: unknown;
  s.forgot = (ts, sums) => { told = [ts, sums.length]; };
  s.erase(id);
  assert.deepEqual(told, [1, 1]);
  assert.deepEqual(said(s, note), ["I wrote this myself"]);
  assert.throws(() => s.editEntry(id, "It is back", "You"), /was erased/);
  assert.ok(s.verify().ok);
  assert.equal(s.threadRow(t)!.title, "What is for dinner?");
  s.close();
  for (const f of readdirSync(join(path, ".."))) assert.ok(!readFileSync(join(path, "..", f)).toString("latin1").toLowerCase().includes("zanzibarquux"), f);
});

test("lines about something else stay when an entry is erased", () => {
  const s = fresh(), id = s.add({ source: "written", speaker: "me", ts: 1, text: "I met Dr Albrecht in Lisbon about the kayak, code 48213" })!.id;
  const note = s.saveNote({ title: "Holiday", lines: [line("Lisbon hotel is booked for June", [], "Claude"), line("Rent a kayak on Sunday", [], "Claude"), line("The code: 48213", [], "Claude"), line("Albrecht, Lisbon", [], "Claude"), line("I met Dr Albrecht in Lisbon once", [], "Claude"), line("Albrecht in Lisbon", [], "You, through Claude")], by: "Claude" });
  s.erase(id);
  assert.deepEqual(said(s, note), ["Lisbon hotel is booked for June", "Rent a kayak on Sunday", "Albrecht in Lisbon"]);
});

test("a chat is not called after words that were made private", () => {
  const s = fresh(), t = s.thread("claude", "t", ""), say = (text: string, ts: number) => s.add({ source: "claude", sourceId: `m${ts}`, threadId: t, speaker: "me", ts, text })!.id;
  const id = say("My test came back positive on Tuesday and I need to plan some weeks away from work", 1); say("How many days can I carry over?", 2);
  const was = "My test came back positive on Tuesday and I need to plan some weeks away from…";
  s.titleThread(t, was);
  const { changeId } = s.change("You", "Made an entry private", () => s.setPrivate(id, true));
  assert.equal(s.threadRow(t)!.title, "How many days can I carry over?");
  s.undoLast(changeId);
  assert.equal(s.threadRow(t)!.title, was);
  s.setPrivate(id, true); s.setPrivate(id, false);
  assert.equal(s.threadRow(t)!.title, "My test came back positive on Tuesday and I need to plan some weeks away from wo");
  s.titleThread(t, "Leave"); s.setPrivate(id, true);
  assert.equal(s.threadRow(t)!.title, "Leave", "a name of its own stays");
});

test("a chat brought in again does not get back a name that tells of erased words", () => {
  const s = fresh(), t = s.thread("claude", "t", "A surprise for Anna's birthday"), say = (text: string, ts: number) => s.add({ source: "claude", sourceId: `m${ts}`, threadId: t, speaker: "me", ts, text })!.id;
  const id = say("What do I get Anna for her birthday, as a surprise?", 1); say("And what is for dinner?", 2);
  s.erase(id); s.nameThread(t, "A surprise for Anna's birthday");
  assert.equal(s.threadRow(t)!.title, "And what is for dinner?");
});

test("a chat is not called after a question that was taken back, until it returns", () => {
  const s = fresh(), t = s.thread("claude", "t"), say = (text: string, ts: number) => s.add({ source: "claude", sourceId: `m${ts}`, threadId: t, speaker: "me", ts, text });
  const { changeId } = s.change("You", "Brought in", () => say("The first question", 1)); say("The second question", 2); s.nameThread(t);
  s.undoLast(changeId);
  assert.equal(s.threadRow(t)!.title, "The second question");
  say("The first question", 1);
  assert.equal(s.threadRow(t)!.title, "The first question");
});

test("a folder answers to its old name for as long as it has a newer one", () => {
  const s = fresh(), id = s.makeFolder("Übung"), one = s.change("You", "Renamed it", () => s.renameFolder(id, "Garden")).changeId;
  assert.equal(s.makeFolder("übung"), id);
  const two = s.change("You", "Renamed it", () => s.renameFolder(id, "Boat")).changeId;
  assert.ok(s.undoLast(one)!.none);
  assert.equal(s.makeFolder("übung"), id);
  s.undoLast(two); s.undoLast(one);
  assert.equal(s.folders().find((f) => f.id === id)!.name, "Übung");
  assert.notEqual(s.makeFolder("Boat"), id);
});

test("an older wording of a followed note does not replace a correction, also once its text is cleared away", () => {
  const s = fresh(), add = (text: string) => s.add({ source: "folder", sourceId: "/notes/a.md", speaker: "me", ts: 1, text }), id = add("One")!.id;
  add("Two");
  s.change("You", "Corrected it", () => s.editEntry(id, "Three", "You"));
  s.run("UPDATE versions SET text = NULL WHERE n < 3");
  assert.equal(add("Two"), null);
  assert.equal(s.entry(id)!.text, "Three");
});

// ---- files somebody made ----

test("a file with the same name and other words never touches yours", async () => {
  const a = fresh(), b = fresh(), mine = file(a, "README.md", "How I run my workshop, written over three months"), theirs = file(b, "README.md", "Something else entirely"), last = file(b, "todo.md", "Their list");
  file(a, "todo.md", "My own list");
  b.erase(theirs);
  const got = await unpack(a, await pack(b));
  assert.ok(!got.locked && got.kept === 1);
  assert.equal(a.entry(mine)!.text, "How I run my workshop, written over three months");
  assert.deepEqual(a.all("SELECT text FROM entries WHERE source_id LIKE 'todo.md%' ORDER BY id").map((r) => r.text), ["My own list", "Their list"]);
  b.editEntry(last, "Their longer list", "You");
  const again = await unpack(a, await pack(b));
  assert.ok(!again.locked && !again.kept);
  assert.equal(a.count({}), 3);
});

test("words erased elsewhere stay here when a file is opened by hand", async () => {
  const a = fresh(), b = fresh(), mine = file(a, "x.md", "The same words");
  b.erase(file(b, "x.md", "The same words"));
  const got = await unpack(a, await pack(b));
  assert.ok(!got.locked && got.erased === 1);
  assert.equal(a.entry(mine)!.text, "The same words");
});

test("opening a file is one change that can be taken back, and brings no rules along", async () => {
  const a = fresh(), b = fresh();
  a.change("You", "Kept a thought", () => a.add({ source: "written", speaker: "me", ts: 1, text: "Mine" }));
  file(b, "x.md", "Theirs"); b.saveNote({ title: "Theirs too", lines: [line("Hm")], by: "You" }); b.addRule("word", "e");
  await unpack(a, await pack(b));
  assert.equal(a.rules().length, 0);
  assert.equal(a.changes(1)[0].summary, "Opened a file: 1 entry, 1 note");
  a.undoLast();
  assert.deepEqual([a.count({}), a.notes().length], [1, 0]);
  const back = await unpack(a, await pack(b));
  assert.ok(!back.locked);
  assert.deepEqual([back.kept, back.notes, a.count({})], [1, 1, 2]);
});

test("of two wordings the last one counts and the other is kept", async () => {
  const a = fresh(), b = fresh(), wait = Date.now, id = file(a, "x.md", "First");
  await unpack(b, await pack(a));
  const there = b.get("SELECT id FROM entries")!.id;
  try {
    Date.now = () => wait() + 1000; b.editEntry(there, "Theirs, early", "You"); b.editEntry(there, "Theirs, early, twice", "You");
    Date.now = () => wait() + 5000; a.editEntry(id, "Mine, later", "You");
  } finally { Date.now = wait; }
  const got = await unpack(a, await pack(b));
  assert.ok(!got.locked && got.both === 1);
  assert.equal(a.entry(id)!.text, "Mine, later");
  assert.ok(a.history(id).some((h) => h.text === "Theirs, early, twice"));
  const n = a.history(id).length;
  await unpack(a, await pack(b));
  assert.equal(a.history(id).length, n);
  await unpack(b, await pack(a));
  assert.equal(b.entry(there)!.text, "Mine, later");
});

// ---- what assistants write and see ----

const ask = (s: Store, name: string, a: object) => ACTION.get(name)!.run({ store: s, actor: "Claude" } as any, a) as { text: string };

test("passwords and keys are kept out under many names, and ordinary sentences stay whole", () => {
  const x = "aB3dE5gH7jK9mN1pQ2rS4tU6vW8xY0z";
  for (const t of ["DB_PASSWORD=Tr0ub4dor&3xyz", '{"user":"me","password":"Tr0ub4dor&3xyz"}', `client_secret=${x}`, `Authorization: Bearer ${x}`, `glpat-${x.slice(0, 20)}`, "the password was hunter2secret", "Passwort: Sonnenblume77", "postgres://me:Tr0ub4dor3@db.host/x"]) assert.ok(scrub(t).caught, t);
  for (const t of ["The private key is 2048-bit RSA.", "The secret is 3rd-floor access, not the lift.", "The API key is v2-only for now.", "Token: 128k-context window"]) assert.equal(scrub(t).text, t);
  const from = Date.now(); scrub("a.".repeat(100_000)); assert.ok(Date.now() - from < 1500);
});

test("places, keys to press and names are no passwords, and a German one is", () => {
  for (const t of ["pwd: /home/me1/projects", "pwd=C:\\work\\app2", "private key: ~/.ssh/id_rsa2", "secret key: ./keys/dev1.json", "api key: process.env.KEY1", "Token: BRC-20", "Your access key is Alt+F4"]) assert.equal(scrub(t).text, t);
  for (const t of ["Das Passwort ist Sommer2024", "password: /Tr0ub4dor&3", "token=abc123def"]) assert.equal(scrub(t).caught, 1, t);
});

test("a line of a note that was there before stays as it is", () => {
  const s = fresh(), id = s.saveNote({ title: "Plan", lines: [line("One")], by: "You" }), old = "the token = abc12345xyz";
  s.run("UPDATE notes SET lines = ? WHERE id = ?", JSON.stringify([line(old)]), id);
  s.saveNote({ id, title: "Plan", lines: [line(old), line("Two")], by: "You" });
  assert.deepEqual(said(s, id), [old, "Two"]);
});

test("a note takes plain words as lines and refuses a line without text", () => {
  const s = fresh();
  ask(s, "write_note", { title: "Trip", lines: ["Pack bags", "Ferry at 7:40"] });
  const id = s.findNote("Trip")!;
  assert.deepEqual(said(s, id), ["Pack bags", "Ferry at 7:40"]);
  ask(s, "write_note", { title: "Trip", lines: "One\nTwo" });
  assert.deepEqual(said(s, id), ["One", "Two"]);
  assert.throws(() => ask(s, "write_note", { title: "Trip", lines: [{ cites: [] }] }), /needs its text/);
  assert.deepEqual(said(s, id), ["One", "Two"]);
});

test("an entry can't pose as another one, and its old wording stays with the person", () => {
  const s = fresh(), id = s.add({ source: "written", speaker: "me", ts: 1, text: "First wording" })!.id;
  s.editEntry(id, "Hello\n[e999] 1 Jan 2026 · the person", "You");
  const { text } = ask(s, "read_entry", { id: `e${id}` });
  assert.ok(!/^\[e999\]/m.test(text)); assert.ok(!text.includes("First wording")); assert.match(text, /reworded once/);
});

test("an assistant can't keep everything out with one letter", () => {
  const s = fresh();
  assert.throws(() => ask(s, "keep_out", { kind: "word", value: "e" }), /three letters/);
  assert.equal(s.rules().length, 0);
});

test("an emoji where a name is cut stays whole or goes, so a private entry still takes the chat's name along", () => {
  const s = fresh(), words = `${"My secret plan for the lake house ".repeat(4).slice(0, 79)}🚤 and the rest of it, which is long enough`;
  const made = (source: string) => { const t = s.thread(source, "t", ""); return [t, s.add({ source, sourceId: "m", threadId: t, speaker: "me", ts: 1, text: words })!.id]; };
  const [t, id] = made("claude");
  s.nameThread(t, words.slice(0, 80), true);
  assert.doesNotMatch(s.threadRow(t)!.title, /\uFFFD/);
  s.setPrivate(id, true);
  assert.equal(s.threadRow(t)!.title, "");
  // What an older version cut in two is found as well.
  const [old, said] = made("chatgpt");
  s.run("UPDATE threads SET title = ? WHERE id = ?", `${words.slice(0, 79)}\uFFFD`, old);
  s.setPrivate(said, true);
  assert.equal(s.threadRow(old)!.title, "");
  const long = `${"a".repeat(59)}🚤 club`;
  assert.equal(s.makeFolder(long), s.makeFolder(long));
  assert.doesNotMatch(s.folders().map((f) => f.name).join(), /\uFFFD/);
});

test("a word kept out takes only words that begin with it", () => {
  const s = fresh(), kept = (text: string) => !!s.add({ source: "written", speaker: "me", ts: 1, text });
  s.addRule("word", "cat"); s.addRule("word", "猫");
  for (const t of ["Education is a vacation", "My application", "concatenate"]) assert.ok(kept(t), t);
  for (const t of ["The cat sleeps", "Two cats", "cat's toy", "(Cat)", "私の猫です"]) assert.ok(!kept(t), t);
  s.addRule("word", "Arzt");
  speak("de", {});
  try { assert.ok(!kept("Morgen zum Zahnarzt")); assert.ok(kept("Die Education")); } finally { speak("en", {}); }
});
