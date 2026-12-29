import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { START, arrange, toDo } from "../server/arrange.ts";
import { waitingExports, takeFile } from "../server/importers.ts";
import { Store } from "../server/store.ts";

const chat = (id: string, name: string, words: string[]) => ({ uuid: id, name, created_at: "2026-02-01T10:00:00Z", chat_messages: words.map((text, i) => ({ uuid: `${id}-${i}`, sender: i % 2 ? "assistant" : "human", text, created_at: `2026-02-01T10:0${i}:00Z` })) });
const filled = () => {
  const s = new Store(":memory:");
  const list = [
    ...[1, 2, 3, 4].map((n) => chat(`b${n}`, `Boat ${n}`, [`How do I seal hull ${n}?`, "With epoxy.", `Then hull ${n} is painted blue`, "Done."])),
    chat("x", "Odd one", ["zzz", "ok"]), chat("p", "Hidden", ["my private thing", "ok"]),
  ];
  takeFile(s, "e.zip", Buffer.from(zipSync({ "conversations.json": strToU8(JSON.stringify(list)) })));
  const hidden = s.list({}, 100).find((e) => e.text === "my private thing")!;
  s.setPrivate(hidden.id, true);
  return s;
};
const seen: string[] = [];
const fake = async ({ prompt }: { prompt: string }) => {
  seen.push(prompt);
  if (prompt.includes("Chats waiting:")) return { folders: ["Boats", "boats"] };
  if (prompt.includes("\nChats:\n")) return { chats: [...prompt.matchAll(/^(\d+)\. (.+?) \|/gm)].map((m) => ({ n: +m[1], folder: m[2].startsWith("Boat") ? "boats" : "Made up" })) };
  const id = +prompt.match(/^(\d+) person/m)![1];
  return { notes: [{ title: "whatever", lines: [{ text: "You are building boats. More follows.", entries: [id, 999999] }, { text: "- See [[Hull paint]] and [[Nowhere]]", entries: [id] }] }, { title: "Hull paint", lines: [{ text: "Blue. Part of [[Boats]].", entries: [id] }] }] };
};
const opts = { home: "", model: "opus", actor: "Claude", onStep: () => {}, stopped: () => false };

test("chats are sorted into folders and written up as linked notes, and both can be undone", async () => {
  const s = filled();
  assert.equal(toDo(s).chats, 5);
  const r = await arrange(s, opts, fake);
  assert.deepEqual([r.sorted, r.left, r.made, r.notes], [4, 1, ["Boats"], 2]);
  assert.ok(!seen.join("").includes("private thing") && !seen.join("").includes("Hidden"));
  assert.equal(s.findFolder("Boats")!.count, 16);
  const boats = s.note(s.findNote("Boats")!)!;
  assert.equal(boats.lines[1].text, "- See [[Hull paint]] and Nowhere");
  assert.equal(boats.lines[0].cites.length, 1);
  assert.ok(boats.backlinks.some((b) => b.title === "Hull paint") && boats.backlinks.some((b) => b.title === START));
  assert.equal(s.note(r.start!)!.lines[1].text, "- [[Boats]]: You are building boats.");
  assert.deepEqual([toDo(s).chats, toDo(s).projects], [0, 0]);
  s.undoLast(); s.undoLast();
  assert.equal(s.notes().length, 0);
  assert.equal(s.findFolder("Boats"), null);
  assert.equal(toDo(s).chats, 5);
  // Organising once more writes everything again.
  const again = await arrange(s, opts, fake);
  assert.deepEqual([again.sorted, again.notes], [4, 2]);
  assert.deepEqual(s.notes().map((n) => n.title).sort(), ["Boats", "Hull paint", START].sort());
});

test("a note you changed yourself is left alone, and so is a chat you filed", async () => {
  const s = filled(), mineToo = s.makeFolder("Boats"), entry = s.list({}, 100).find((e) => e.text.includes("hull 1"))!;
  s.fileThread(entry.threadId!, s.makeFolder("Workshop"));
  s.saveNote({ title: "Boats", folderId: mineToo, by: "You", lines: [{ text: "My own words", cites: [], by: "You" }] });
  await arrange(s, opts, fake);
  assert.equal(s.note(s.findNote("Boats")!)!.lines[0].text, "My own words");
  assert.equal(s.threadRow(entry.threadId!)!.folder_id, s.findFolder("Workshop")!.id);
});

test("stopping or a fault keeps what was finished", async () => {
  const s = filled();
  const r = await arrange(s, opts, async (o) => { if (o.prompt.startsWith("Project:")) throw new Error("limit reached"); return fake(o); });
  assert.deepEqual([r.sorted, r.notes, r.error], [4, 0, "limit reached"]);
  await assert.rejects(arrange(filled(), opts, async () => { throw new Error("no"); }), /no/);
  let stop = false;
  const q = await arrange(filled(), { ...opts, stopped: () => stop }, async () => { stop = true; throw new Error("killed"); });
  assert.deepEqual([q.stopped, q.error, q.changes], [true, "", []]);
});

test("a Claude export in Downloads is found, and nothing else is", () => {
  const s = new Store(":memory:"), dir = mkdtempSync(join(tmpdir(), "bb-")), zip = (n: string, files: string[]) => writeFileSync(join(dir, n), zipSync(Object.fromEntries(files.map((f) => [f, strToU8("[]")]))));
  zip("data-1.zip", ["users.json", "conversations.json"]); zip("gpt.zip", ["conversations.json", "chat.html"]); zip("holiday.zip", ["a.jpg"]);
  assert.deepEqual(waitingExports(s, [dir]).filter((e) => e.from === "claude").map((e) => e.name), ["data-1.zip"]);
  s.setSetting("exports", JSON.stringify(waitingExports(s, [dir]).map((e) => e.key)));
  assert.equal(waitingExports(s, [dir]).length, 0);
});

test("only what was said comes out of a Claude export, not the thinking or tool notes", () => {
  const s = new Store(":memory:"), at = "2026-02-01T10:00:00Z", say = (uuid: string, sender: string, text: string, ...content: object[]) => ({ uuid, sender, text, content, created_at: at });
  takeFile(s, "conversations.json", strToU8(JSON.stringify([{ uuid: "c", name: "C", chat_messages: [
    say("1", "human", "Hi", { type: "text", text: "Hi" }), say("2", "assistant", "Hmm\nThis block is not supported\nHello", { type: "thinking", thinking: "Hmm" }, { type: "tool_use" }, { type: "text", text: "Hello" }),
    say("3", "assistant", "Hmm", { type: "thinking", thinking: "Hmm" }), say("4", "human", "Old export"),
  ] }])));
  assert.deepEqual(s.list({}, 10).map((e) => e.text).sort(), ["Hello", "Hi", "Old export"]);
});

test("Claude's list of links gives the one with the chats, and only from claude.ai", () => {
  const s = new Store(":memory:"), part = (category: string, export_url: string) => ({ category, export_url, filename: `${category}-000.zip` });
  const take = (...data_files: object[]) => takeFile(s, "claude export.json", strToU8(JSON.stringify({ version: "1.0", data_files })));
  assert.deepEqual(take(part("projects", "https://claude.ai/export/1/download/a"), part("conversations", "https://claude.ai/export/1/download/b"), part("conversations", "https://claude.ai.evil.example/export/c")).links, [{ name: "conversations-000.zip", url: "https://claude.ai/export/1/download/b" }]);
  assert.throws(() => take(part("projects", "https://claude.ai/export/1/download/a")), /none of them holds chats/);
});
