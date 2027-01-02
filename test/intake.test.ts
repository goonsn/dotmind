import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, renameSync, rmSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { alsoImports, catchUp, halfImports, imports, lastImports, takeFile, takeOut, takeSlowly, waitingExports } from "../server/importers.ts";
import { decode, front, pieces, related } from "../server/papers.ts";
import { Store } from "../server/store.ts";
import { moment } from "../server/takeout.ts";
import { lookAgain, moveFolder, places, samePath, settleGone } from "../server/vault.ts";
import { toDo } from "../server/arrange.ts";
import { ACTION } from "../server/actions.ts";

const fresh = () => new Store(":memory:");
const texts = (s: Store) => s.all("SELECT text FROM entries WHERE private = 0 ORDER BY id").map((r) => r.text as string);
const old = new Date(Date.now() - 864e5);
function vault(notes: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "intake-"));
  const put = (path: string, text: string, when = old) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); utimesSync(join(dir, path), when, when); };
  for (const [p, t] of Object.entries(notes)) put(p, t);
  const s = fresh();
  s.setSetting("follow", JSON.stringify([{ path: dir, whose: "me" }]));
  return { dir, s, put, to: (from: string, into: string) => { mkdirSync(dirname(join(dir, into)), { recursive: true }); renameSync(join(dir, from), join(dir, into)); }, end: () => rmSync(dir, { recursive: true, force: true }) };
}
const chat = (id: string, name: string, ...said: [string, string][]) => ({ uuid: id, name, chat_messages: said.map(([sender, text], i) => ({ uuid: `${id}-${i}`, sender, text: "", created_at: new Date(Date.UTC(2025, 2, 3, 10, i)).toISOString(), content: [{ type: "text", text }] })) });
const json = (x: unknown) => strToU8(JSON.stringify(x));
const zip = (files: Record<string, string>, mtime?: Date) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), mtime ? { mtime } : {});

test("a second file with the same name doesn't replace the first, and the same one changed still does", () => {
  const s = fresh(), boats = "Varnish the hull\nBuy new rope\nAsk Jonas about the mast\nPaint the oars";
  takeFile(s, "todo.md", strToU8(boats));
  assert.equal(takeFile(s, "todo.md", strToU8("Milk\nEggs\nBread\nA bag of leeks")).kept, 1);
  assert.equal(texts(s).length, 2);
  assert.deepEqual(takeFile(s, "todo.md", strToU8(`${boats}\nCall the harbour`)), { kept: 0, what: "a file", changed: 1 });
  assert.equal(takeFile(s, "todo.md", strToU8("Milk\nEggs\nBread\nA bag of leeks")).kept, 0);
  assert.equal(texts(s).length, 2);
  assert.match(texts(s)[0], /harbour/);
  // What was erased stays so.
  s.erase(2);
  assert.equal(takeFile(s, "todo.md", strToU8("Milk\nEggs\nBread\nA bag of leeks")).kept, 0);
  assert.ok(related("the ferry leaves the harbour every Friday morning", "the ferry leaves the harbour every Monday morning"));
});

test("notes that only share a template stay two notes, and a very long one that was erased stays away", () => {
  const s = fresh(), of = (who: string) => strToU8(`# Meeting\n## Attendees\n${who}\n## Agenda\nThe plan of ${who}\n## Actions\n`);
  takeFile(s, "notes.md", of("Ann"));
  assert.equal(takeFile(s, "notes.md", of("Bob")).kept, 1);
  assert.equal(texts(s).length, 2);
  const long = strToU8(Array.from({ length: 30_000 }, (_, i) => `line ${i} of it`).join("\n"));
  takeFile(s, "long.txt", long);
  for (const e of s.all("SELECT id FROM entries WHERE source_id LIKE 'long%'")) s.erase(e.id);
  assert.equal(takeFile(s, "long.txt", long).kept, 0);
});

test("a folder's old name leads to it until a new folder is made with it", () => {
  const s = fresh(), act = (name: string, a: object) => ACTION.get(name)!.run({ store: s, actor: "You" } as any, a);
  act("make_folder", { name: "Work" });
  act("rename_folder", { folder: "Work", name: "Old job" });
  assert.equal(s.live(s.makeFolder("Work")), 1);
  act("make_folder", { name: "Work" });
  assert.deepEqual(s.folders().map((f) => [f.name, f.aliases]), [["Old job", []], ["Work", []]]);
  s.undoLast();
  assert.deepEqual(s.folders().map((f) => [f.name, f.aliases]), [["Old job", ["Work"]]]);
  // One that became part of another still does lead there.
  act("make_folder", { name: "Boat" });
  act("merge_folders", { from: "Boat", into: "Old job" });
  act("make_folder", { name: "Boat" });
  assert.equal(s.folders().length, 1);
});

test("notes that are renamed or moved go on as the same entry", async () => {
  const v = vault({ "Garden/Leeks.md": "Sow them in March, and earth them up twice.", "Garden/Beans.md": "They need a frame to climb on.", "Boat/Hull.md": "Two coats of varnish.", "Boat/Secret.md": "Nobody should read this one." });
  try {
    assert.equal(await catchUp(v.s), 4);
    const id = (t: string) => v.s.get("SELECT id FROM entries WHERE text LIKE ?", `%${t}%`)!.id;
    const leeks = id("Sow them"), secret = id("Nobody should");
    v.s.setPrivate(secret, true);
    v.to("Garden/Leeks.md", "Garden/Growing leeks.md"); v.to("Boat/Secret.md", "Garden/Secret.md");
    assert.equal(await catchUp(v.s), 0);
    assert.match(v.s.entry(leeks)!.text, /^Growing leeks\n\nSow/);
    assert.equal(v.s.get("SELECT private p FROM entries WHERE id = ?", secret)!.p, 1);
    assert.equal(v.s.all("SELECT 1 FROM entries").length, 4);
    // A whole directory with a new name takes its project along.
    renameSync(join(v.dir, "Boat"), join(v.dir, "Ship"));
    assert.equal(await catchUp(v.s), 0);
    assert.deepEqual(v.s.folders().filter((f) => f.count).map((f) => f.name).sort(), ["Garden", "Ship"]);
    assert.equal(await catchUp(v.s), 0);
    // One that is gone is only told about.
    unlinkSync(join(v.dir, "Ship/Hull.md"));
    await catchUp(v.s);
    assert.equal(places(v.s)[0].missing, 1);
    assert.equal(texts(v.s).length, 3);
    settleGone(v.s, v.dir, true);
    await catchUp(v.s);
    assert.equal(places(v.s)[0].missing, undefined);
    assert.equal(texts(v.s).length, 2);
    v.s.undoLast();
    assert.equal(texts(v.s).length, 3);
  } finally { v.end(); }
});

test("a very long note that got shorter is not found by what was cut from it, until it is back", async () => {
  const long = Array.from({ length: 12_000 }, (_, i) => `Mile ${i} past the lighthouse`).join("\n\n"), v = vault({ "Log.md": long });
  const shown = () => v.s.search("lighthouse", {}, 9).length;
  try {
    await catchUp(v.s);
    assert.ok(shown() > 1);
    v.put("Log.md", "Only this is left", new Date(+old + 60_000)); await catchUp(v.s);
    assert.equal(shown(), 0);
    v.put("Log.md", `${long}\n\nHome`, new Date(+old + 120_000)); await catchUp(v.s);
    assert.ok(shown() > 1);
  } finally { v.end(); }
});

test("a correction made here survives the note's move, and an erased note doesn't come back with it", async () => {
  const v = vault({ "Hull.md": "Two coats of varnish.", "Diary.md": "Something I want gone." });
  try {
    await catchUp(v.s);
    const [hull, diary] = ["Two coats", "Something I"].map((t) => v.s.get("SELECT id FROM entries WHERE text LIKE ?", `%${t}%`)!.id as number);
    v.s.change("You", "Corrected", () => v.s.editEntry(hull, "Hull\n\nThree coats of varnish.", "You"));
    v.s.erase(diary);
    v.to("Hull.md", "Boat/The hull.md"); v.to("Diary.md", "Boat/Old diary.md");
    assert.equal(await catchUp(v.s), 0);
    assert.deepEqual(texts(v.s), ["The hull\n\nThree coats of varnish."]);
  } finally { v.end(); }
});

test("a folder that isn't there any more is said, and stops nothing", async () => {
  const v = vault({ "a.md": "The first note there is." }), gone = join(v.dir, "nowhere");
  try {
    v.s.setSetting("follow", JSON.stringify([{ path: gone, whose: "me" }, { path: v.dir, whose: "me" }]));
    assert.equal(await catchUp(v.s), 1);
    assert.deepEqual(places(v.s).map((p) => !!p.gone), [true, false]);
    // One that is being written waits.
    v.put("b.md", "Half a", new Date());
    assert.equal(await catchUp(v.s), 0);
    v.put("b.md", "Half a sentence is now whole.");
    lookAgain(v.s, v.dir);
    assert.equal(await catchUp(v.s), 1);
  } finally { v.end(); }
});

test("a note keeps its own date, tags and every word", async () => {
  const v = vault({ "2023-02-14.md": "Walked to the harbour.", "Trip.md": "---\ntitle: Trip to Oban\ncreated: 2021-05-04\ntags: [idea]\n---\n# Trip to Oban\n\nTake the ferry.", "Cut.md": "---\n\nFirst half\n\n---\n\nSecond half", "_.md": "A nameless one." });
  try {
    assert.equal(await catchUp(v.s), 4);
    const day = (t: string) => { const e = v.s.get("SELECT ts, tags, text FROM entries WHERE text LIKE ?", `%${t}%`)!; return [new Date(e.ts).toDateString(), e.tags, e.text]; };
    assert.equal(day("harbour")[0], "Tue Feb 14 2023");
    assert.deepEqual(day("ferry"), ["Tue May 04 2021", "idea", "Trip to Oban\n\nTake the ferry."]);
    assert.match(day("Second half")[2], /First half/);
  } finally { v.end(); }
  assert.equal(front("---\n- milk\n- eggs\n---\nrest").body, "---\n- milk\n- eggs\n---\nrest");
});

test("a zip of notes keeps dates and folders, and leaves out the bin and what tools add", () => {
  const s = fresh(), r = takeFile(s, "notes.zip", zip({ "My notes/Boat/Hull.md": "Two coats.", "My notes/Garden/Leeks.md": "Sow in March.", "__MACOSX/My notes/Boat/._Hull.md": "junk", "My notes/.trash/Old.md": "thrown away", "My notes/scan.pdf": "%PDF" }, new Date(2023, 4, 6, 12)));
  assert.equal(r.kept, 2);
  assert.deepEqual(r.skipped!.map((x) => x.name), ["scan.pdf"]);
  assert.deepEqual(s.folders().map((f) => f.name).sort(), ["Boat", "Garden"]);
  assert.equal(new Date(s.get("SELECT ts FROM entries")!.ts).getFullYear(), 2023);
  assert.throws(() => takeFile(s, "half.zip", zip({ "a.md": "x" }).slice(0, 40)), /half\.zip is broken or did not finish downloading/);
  // Notion packs a zip into a zip and puts 32 letters behind every name.
  const id = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d", inner = zipSync({ [`Plans ${id}/Meeting notes ${id}.md`]: strToU8("# Meeting notes\n\nWe meet on Friday."), [`Plans ${id}/Costs ${id}.csv`]: strToU8("What,Price\nRope,\"12,50\"\n") });
  assert.equal(takeFile(s, "Export.zip", zipSync({ "ExportBlock-Part-1.zip": inner })).kept, 2);
  assert.ok(texts(s).includes("Meeting notes\n\nWe meet on Friday."));
  assert.ok(texts(s).includes("Costs\n\nWhat | Price\nRope | 12,50"));
});

test("zips made by other tools, notes about Gemini and web pages with odd names", () => {
  const s = fresh();
  assert.equal(takeFile(s, "a.zip", zip({ "./Boat/Hull.md": "Two coats.", "./Gemini/Page.html": "<title>C:\\new &quot;plan&quot;: [x]</title><body><header>Top</header><p>One</p><svg><title>icon</title></svg></body>", "./Garden/Leeks.md": "Sow in March." })).kept, 3);
  assert.deepEqual(s.folders().map((f) => f.name).sort(), ["Boat", "Garden", "Gemini"]);
  assert.ok(texts(s).includes('C:\\new "plan": [x]\n\nTop\n\nOne'));
  // A Mac doesn't say that its names are UTF-8, and Windows writes them as DOS did.
  const mac = zip({ "xx/Gro__e.md": "One.", "yy/b.md": "Two." }), dos = mac.slice(), at = (b: Uint8Array, put: number[]) => { for (let i = 0; i < b.length - 5; i++) if (b[i] === 71 && b[i + 1] === 114 && b[i + 2] === 111 && b[i + 3] === 95) b.set(put, i + 3); };
  at(mac, [0xc3, 0x9f]); at(dos, [0x94, 0xe1]);
  const m = fresh(), d = fresh();
  takeFile(m, "m.zip", mac); takeFile(d, "d.zip", dos);
  assert.match(texts(m)[0], /^Große/); assert.match(texts(d)[0], /^Groöße/);
  assert.equal(decode(strToU8("odd \ufffd sign")), "odd \ufffd sign");
});

test("long texts come in whole and old letters are read right", () => {
  const s = fresh(), long = Array.from({ length: 9000 }, (_, i) => `Line ${i} of a very long book about the sea.`).join("\n\n");
  takeFile(s, "book.txt", strToU8(long));
  const all = texts(s).join("\n");
  assert.ok(texts(s).length > 1 && all.includes("Line 0 of") && all.includes("Line 8999 of"));
  assert.equal(takeFile(s, "book.txt", strToU8(long)).kept, 0);
  assert.equal(pieces("short").length, 1);
  assert.equal(decode(new Uint8Array([0x47, 0x72, 0xf6, 0xdf, 0x65]), "de"), "Größe");
  assert.equal(decode(new Uint8Array([0x89, 0xef, 0x8b, 0x63]), "ja"), "会議");
  assert.equal(decode(new Uint8Array([0xff, 0xfe, 0x1a, 0x4f, 0x70, 0x8b])), "会議");
});

test("dates in other languages are read, and one with slashes has its day first", () => {
  const at = new Date(2025, 10, 12, 21, 32, 11).getTime();
  for (const t of ["12 nov. 2025, 21:32:11 CET", "12 de nov. de 2025, 21:32:11", "12 lis 2025, 21:32:11 CET", "12 Kas 2025 21:32:11", "12 нояб. 2025 г., 21:32:11 MSK", "12/11/2025, 21:32:11", "11/12/2025, 9:32:11 PM", "2025/11/12 21:32:11", "12. stu 2025. 21:32:11", "12/11/2025، 9:32:11 م"]) assert.equal(moment(t), at, t);
  assert.ok(Number.isNaN(moment("Prompted something at 9:32")));
});

test("a ChatGPT message without a date goes where it was said, and a chat without any is not from 1970", () => {
  const s = fresh(), at = 1_700_000_000, say = (id: string, parent: string | null, role: string, text: string, create_time: number | null) => [id, { id, parent, message: { id, author: { role }, create_time, content: { content_type: "text", parts: [text] } } }];
  const chat = (id: string, create_time: number | null, map: unknown[][]) => ({ conversation_id: id, title: id, create_time, mapping: Object.fromEntries(map) });
  const r = takeFile(s, "conversations.json", Buffer.from(JSON.stringify([
    chat("one", at, [say("a", null, "user", "How tall is the mast?", at + 100), say("b", "a", "assistant", "Nine metres", null), say("c", "b", "user", "And the boom?", at + 200)]),
    chat("two", null, [say("d", null, "user", "Nobody knows when", null)]),
  ])));
  assert.deepEqual(s.all("SELECT text, ts FROM entries ORDER BY ts, id").map((e) => [e.text, e.ts]), [["How tall is the mast?", (at + 100) * 1000], ["Nine metres", (at + 100) * 1000], ["And the boom?", (at + 200) * 1000]]);
  assert.match(r.skipped![0].why, /1 message without a date/);
});

test("voice chats and pictures come in, and what ChatGPT told its tools doesn't", () => {
  const s = fresh(), at = Date.UTC(2025, 1, 2) / 1000, node = (id: string, parent: string | null, role: string, parts: unknown[], more = {}) => [id, { id, parent, message: { id, author: { role }, create_time: at + +id.slice(1), content: { content_type: "text", parts }, ...more } }];
  takeFile(s, "conversations.json", json([{ conversation_id: "c", title: "Fox", create_time: at, current_node: "n6", mapping: Object.fromEntries([
    node("n1", null, "user", [{ content_type: "audio_transcription", text: "Draw me a fox" }]), node("n2", "n1", "assistant", ['{"prompt":"fox"}'], { recipient: "dalle.text2im" }),
    node("n3", "n2", "assistant", ["Here it is\ue200cite\ue202turn0\ue201. 【重要】 Yes【4†source】"]), node("n4", "n3", "user", [{ content_type: "image_asset_pointer" }]), node("n5", "n3", "user", ["An older wording"]), node("n6", "n4", "assistant", ["A nice den."]),
  ]) }]));
  assert.deepEqual(texts(s), ["Draw me a fox", "Here it is. 【重要】 Yes", "[picture]", "A nice den."]);
});

test("what was pasted into a Claude chat stays, and a chat saved live isn't doubled by it", () => {
  const s = fresh(), at = Date.UTC(2025, 2, 3, 10), t = s.thread("claude", "live:x", "Rope");
  s.add({ source: "claude", sourceId: "live:x:1:me", threadId: t, speaker: "me", ts: at, text: "Read this list" });
  s.add({ source: "claude", sourceId: "live:x:1:ai", threadId: t, speaker: "ai", ts: at + 1, text: "Done." });
  const c = chat("c", "Rope", ["human", "Read this list"], ["assistant", "Done."]) as any;
  c.chat_messages[0].attachments = [{ file_name: "list.txt", extracted_content: "rope, tar, nails" }];
  c.chat_messages[1].content.push({ type: "tool_use", name: "artifacts", input: { title: "Plan", content: "Buy tar first." } });
  takeFile(s, "conversations.json", json([c]));
  assert.deepEqual(texts(s), ["Read this list\n\n[list.txt]\nrope, tar, nails", "Done.\n\nPlan\n\nBuy tar first."]);
});

test("a correction survives when the same export comes in again, and a new name arrives", () => {
  const s = fresh(), c = chat("c", "New chat", ["human", "The mast is six metres"], ["assistant", "Noted."]);
  takeFile(s, "conversations.json", json([c]));
  s.change("You", "Corrected", () => s.editEntry(1, "The mast is seven metres", "You"));
  takeFile(s, "conversations.json", json([{ ...c, name: "Boat knots" }]));
  assert.equal(s.entry(1)!.text, "The mast is seven metres");
  assert.equal(s.threadRow(1)!.title, "Boat knots");
});

test("hidden words leave the chat's name, and notes that quote them", () => {
  const s = fresh(), secret = "My test came back positive, what now with the clinic";
  takeFile(s, "conversations.json", json([chat("c", "", ["human", secret], ["assistant", "Take your time."], ["human", "And the ferry?"])]));
  assert.equal(s.threadRow(1)!.title, secret);
  s.saveNote({ title: "Health", lines: [{ text: `${secret}.`, cites: [1] }, { text: "The ferry leaves at nine.", cites: [3] }], by: "Claude" } as any);
  s.change("You", "Hid", () => s.setPrivate(1, true));
  assert.ok(!s.threadRow(1)!.title.includes("positive"));
  const ctx = { store: s, actor: "Claude", view: { screen: "brain", filter: {} } } as any;
  for (const [name, args] of [["search", { query: "ferry" }], ["read_note", { title: "Health" }]] as const) { const r = JSON.stringify(ACTION.get(name)!.run(ctx, args as never)); assert.ok(r.includes("ferry") && !r.includes("positive"), name); }
  // The same export doesn't bring the name back.
  takeFile(s, "conversations.json", json([chat("c", secret, ["human", secret], ["assistant", "Take your time."], ["human", "And the ferry?"])]));
  assert.ok(!s.threadRow(1)!.title.includes("positive"));
  s.undoLast();
  assert.equal(s.entry(1)!.text, secret);
});

test("a renamed project keeps what comes in later, and what was put in Unsorted stays there", async () => {
  const v = vault({ "Kite/Tail.md": "Eight times the height of the kite." });
  try {
    await catchUp(v.s);
    const f = v.s.folders()[0].id;
    v.s.renameFolder(f, "My kites");
    v.s.file([1], null);
    v.put("Kite/Line.md", "Thin line pulls less on the kite, and a tail of eight lengths holds it.");
    await catchUp(v.s);
    assert.deepEqual(v.s.folders().map((x) => [x.name, x.count]), [["My kites", 1]]);
    assert.equal(v.s.entry(1)!.folderId ?? null, null);
  } finally { v.end(); }
});

test("an import can be taken out and put back, and leaves what was there before", () => {
  const s = fresh();
  takeFile(s, "own.md", strToU8("My own note."));
  const c = json([chat("c", "Theirs", ["human", "Not my question"], ["assistant", "An answer."])]);
  takeFile(s, "conversations.json", c);
  const i = lastImports(s)[0];
  assert.deepEqual([i.name, i.n, i.out], ["conversations.json", 2, false]);
  s.run("UPDATE entries SET added = added - 5000 WHERE source = 'file'");
  takeOut(s, i);
  assert.equal(s.list({}, 10).length, 1);
  assert.equal(lastImports(s)[0].out, true);
  takeOut(s, { ...i, back: true });
  assert.equal(s.list({}, 10).length, 3);
  takeOut(s, i);
  takeFile(s, "conversations.json", c);
  assert.equal(s.list({}, 10).length, 3);
});

test("files that came in at the same moment on two devices stand in the same order on both", () => {
  const a = fresh(), b = fresh(), now = Date.now, still = now();
  Date.now = () => still;
  try { takeFile(a, "own.md", Buffer.from("Only here")); takeFile(b, "laptop.md", Buffer.from("Two coats")); } finally { Date.now = now; }
  const more = imports(a); alsoImports(a, imports(b)); alsoImports(b, more);
  assert.deepEqual(lastImports(a).map((i) => i.name), lastImports(b).map((i) => i.name));
});

test("files that come in right behind each other are taken out one by one", () => {
  const s = fresh();
  for (let k = 0; k < 8; k++) takeFile(s, `n${k}.md`, strToU8(`Note number ${k}.`));
  for (const i of lastImports(s).filter((x) => /[135]/.test(x.name))) takeOut(s, i);
  assert.deepEqual(s.list({}, 20).map((e) => e.text.match(/\d/)![0]).sort(), ["0", "2", "4", "6", "7"]);
});

test("exports in Downloads are known by their whole list, and large ones come in piece by piece", async () => {
  const dir = mkdtempSync(join(tmpdir(), "down-"));
  try {
    const chats = JSON.stringify(Array.from({ length: 120 }, (_, i) => chat(`c${i}`, `Chat ${i}`, ["human", `Question ${i}`])));
    writeFileSync(join(dir, "gpt.zip"), zip({ "conversations.json": "[]", "chat.html": "x", ...Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [`file-${i}-${"x".repeat(80)}.png`, "x"])) }));
    writeFileSync(join(dir, "other.zip"), zip({ "conversations.json": "[]", "user.json": "{}" }));
    writeFileSync(join(dir, "data.zip"), zip({ "conversations.json": chats }));
    const s = fresh();
    assert.deepEqual(waitingExports(s, [dir]).map((e) => `${e.name} ${e.from}`).sort(), ["data.zip claude", "gpt.zip chatgpt"]);
    const told: number[] = [];
    assert.equal((await takeSlowly(s, "data.zip", join(dir, "data.zip"), Date.now(), (p) => told.push(p.done))).kept, 120);
    assert.deepEqual(told, [50, 100]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a folder written with a slash at its end is the same folder", () => {
  assert.ok(samePath("C:\\Notes\\", "C:\\Notes") && samePath("/home/me/notes", "/home/me/notes/"));
  assert.ok(!samePath("C:\\Notes", "C:\\Notes 2"));
});

test("a vault that lies somewhere else now goes on there", async () => {
  const v = vault({ "Boat/Hull.md": "Two coats of varnish.", "Leeks.md": "Sow them in March." }), there = `${v.dir}-moved`;
  try {
    assert.equal(await catchUp(v.s), 2);
    renameSync(v.dir, there);
    // Another folder altogether takes nothing over.
    moveFolder(v.s, v.dir, tmpdir());
    assert.equal(v.s.all("SELECT 1 FROM cursors WHERE path LIKE ?", `${v.dir}%`).length, 2);
    moveFolder(v.s, v.dir, there);
    v.s.setSetting("follow", JSON.stringify([{ path: there, whose: "me" }]));
    assert.equal(await catchUp(v.s), 0);
    assert.equal(texts(v.s).length, 2);
    assert.equal(places(v.s)[0].missing, undefined);
  } finally { rmSync(there, { recursive: true, force: true }); v.end(); }
});

test("chats from every assistant wait to be put in order", () => {
  const s = fresh(), at = Date.UTC(2025, 1, 2) / 1000;
  takeFile(s, "conversations.json", json([{ conversation_id: "c", title: "Kite", create_time: at, mapping: { a: { id: "a", message: { author: { role: "user" }, create_time: at, content: { content_type: "text", parts: ["How long is the tail?"] } } } } }]));
  assert.equal(toDo(s).chats, 1);
});

test("a place that can't be opened is named, and the other folders still come in", async () => {
  const v = vault({ "a.md": "The first note there is." }), shut = join(v.dir, "a.md");
  try {
    v.s.setSetting("follow", JSON.stringify([{ path: shut, whose: "me" }, { path: v.dir, whose: "me" }]));
    assert.equal(await catchUp(v.s), 1);
    assert.deepEqual(places(v.s).map((p) => p.blind?.length ?? 0), [1, 0]);
  } finally { v.end(); }
});

test("a text of many pieces loses no word, and no piece is too long", () => {
  const words = Array.from({ length: 150_000 }, (_, i) => `w${i}${i % 40 ? " " : "\n\n"}`).join("");
  for (const title of ["", "Garden"]) {
    const all = pieces(words, title);
    assert.ok(all.length > 4 && all.every((p) => p.length <= 200_000));
    const back = all.map((p, i) => title && i ? p.slice(`${title}, part ${i + 1}\n\n`.length) : p).join(" ");
    assert.deepEqual(back.split(/\s+/), words.trim().split(/\s+/));
  }
});

test("an import that was stopped halfway is on the list, and all of it can be taken out", async () => {
  const s = fresh(), many = (n: number) => strToU8(JSON.stringify(Array.from({ length: n }, (_, i) => ({ uuid: `c${i}`, name: `Chat ${i}`, created_at: "2026-02-01T10:00:00Z", chat_messages: [{ uuid: `m${i}`, sender: "human", created_at: "2026-02-01T10:00:00Z", text: `Question ${i}` }] })))), file = many(120);
  const shown = () => s.get("SELECT COUNT(*) n FROM entries e LEFT JOIN threads t ON t.id = e.thread_id WHERE e.private = 0 AND t.mine = 1")!.n;
  // The program is closed in the middle: nothing of this import ever runs again.
  await new Promise<void>((stopped) => { void takeSlowly(s, "conversations.json", file, 1, (p) => { if (p.done === 100) { stopped(); throw new Error("closed"); } }).catch(() => {}); });
  assert.equal(shown(), 100);
  assert.deepEqual(lastImports(s), [], "while it may still be going on it can't be taken out");
  assert.deepEqual(halfImports(s).map((i) => i.n), [100]);
  assert.deepEqual(halfImports(s), []);
  assert.equal((await takeSlowly(s, "conversations.json", file, 1)).kept, 20);
  assert.deepEqual(lastImports(s).map((i) => i.n), [20, 100]);
  for (const i of lastImports(s)) takeOut(s, i);
  assert.equal(shown(), 0);
  assert.equal((await takeSlowly(s, "conversations.json", file, 1)).back, 120);
  assert.equal(shown(), 120);
  // One that ran through is there once.
  const whole = fresh();
  await takeSlowly(whole, "conversations.json", file, 1);
  assert.deepEqual(lastImports(whole).map((i) => i.n), [120]);
  assert.equal("half" in imports(whole)[0], false);
});
