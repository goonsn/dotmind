import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { lastImports, takeFile, takeOut } from "../server/importers.ts";
import { Store } from "../server/store.ts";
import { readWhatsApp } from "../server/whatsapp.ts";

const at = (ts: number) => { const d = new Date(ts); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join(" "); };
const german = `28.12.25, 21:03 - Nachrichten und Anrufe sind Ende-zu-Ende-verschlüsselt. Mehr dazu.
28.12.25, 21:03 - Ruth: Kommst du morgen?
28.12.25, 21:04 - Ruth: Es gibt Suppe: Linsen
und Brot
28.12.25, 21:20 - Sam: Ja, um sechs.
28.12.25, 21:21 - Sam: <Medien ausgeschlossen>
02.01.26, 09:00 - Ruth: Frohes neues Jahr`;

test("a chat from Android: who said it, when, and what belongs together", () => {
  const c = readWhatsApp("WhatsApp Chat mit Ruth.txt", german)!;
  assert.equal(c.with, "Ruth"); assert.deepEqual(c.people, ["Ruth", "Sam"]);
  assert.deepEqual(c.said.map((s) => [s.by, at(s.ts), s.text]), [["Ruth", "2025 12 28 21 3", "Kommst du morgen?\nEs gibt Suppe: Linsen\nund Brot"], ["Sam", "2025 12 28 21 20", "Ja, um sechs."], ["Ruth", "2026 1 2 9 0", "Frohes neues Jahr"]]);
});

test("American dates, the clock with twelve hours, and the iPhone's brackets", () => {
  const us = readWhatsApp("WhatsApp Chat with Ruth.txt", "1/2/26, 12:05\u202fAM - Ruth: midnight\n1/13/26, 1:30\u202fPM - Sam: lunch")!;
  assert.deepEqual(us.said.map((s) => at(s.ts)), ["2026 1 2 0 5", "2026 1 13 13 30"]);
  const ios = readWhatsApp("WhatsApp Chat - Ruth.zip", "\u200e[03.04.26, 08:15:09] Ruth: \u200eMessages and calls are end-to-end encrypted.\n[03.04.26, 08:15:30] Ruth: hello\n\u200e[03.04.26, 08:16:00] Sam: \u200eimage omitted\n[05.04.26, 10:00:00] Sam: see you")!;
  assert.deepEqual(ios.said.map((s) => [s.by, at(s.ts), s.text]), [["Ruth", "2026 4 3 8 15", "hello"], ["Sam", "2026 4 5 10 0", "see you"]]);
  // Nothing is past the twelfth here, and only one way round goes forward.
  assert.deepEqual(readWhatsApp("WhatsApp Chat with Ruth.txt", "5/1/26, 10:00 - Ruth: one\n4/2/26, 10:00 - Sam: two\n3/3/26, 10:00 - Ruth: three")!.said.map((s) => at(s.ts).slice(0, 8).trim()), ["2026 1 5", "2026 2 4", "2026 3 3"]);
});

test("a diary with dates is not taken for a chat", () => {
  assert.equal(readWhatsApp("diary.txt", "28.12.25, 21:03 - Garden: sowed beans"), null);
  assert.equal(readWhatsApp("WhatsApp tips.txt", "How to export a chat\n28.12.25, 21:03 - Ruth: hi"), null);
});

test("the record takes it in once, knows its owner in groups too, and can take it out again", () => {
  const s = new Store(":memory:"), rows = () => s.all("SELECT speaker, author, text FROM entries WHERE private = 0 ORDER BY ts, id").map((r) => [r.speaker, r.author, r.text]);
  assert.equal(takeFile(s, "WhatsApp Chat mit Ruth.txt", strToU8(german)).kept, 3);
  assert.deepEqual(rows()[1], ["me", "You", "Ja, um sechs."]); assert.deepEqual(rows()[2], ["other", "Ruth", "Frohes neues Jahr"]);
  assert.deepEqual(s.all("SELECT title FROM threads ORDER BY id").map((r) => r.title), ["Ruth, December 2025", "Ruth, January 2026"]);
  assert.equal(takeFile(s, "WhatsApp Chat mit Ruth.txt", strToU8(`${german}\n03.01.26, 10:00 - Sam: Danke dir auch`)).kept, 1);
  // The chat is a project of its own, and a new month goes where the person has moved the others.
  const where = () => s.all("SELECT f.name FROM threads t LEFT JOIN folders f ON f.id = t.folder_id WHERE t.source = 'whatsapp' ORDER BY t.id").map((r) => r.name), family = s.makeFolder("Family", "You");
  assert.deepEqual(where(), ["Ruth", "Ruth"]);
  for (const t of s.all("SELECT id FROM threads")) s.fileThread(t.id, family);
  assert.equal(takeFile(s, "WhatsApp Chat mit Ruth (1).txt", strToU8(`${german}\n03.01.26, 10:00 - Sam: Danke dir auch\n04.02.26, 10:00 - Ruth: Bald ist Frühling`)).kept, 1);
  assert.deepEqual(where(), ["Family", "Family", "Family"]);
  const group = zipSync({ "_chat.txt": strToU8("[04.01.26, 10:00:00] Choir: \u200eMessages and calls are end-to-end encrypted.\n[04.01.26, 10:00:00] Sam: Who brings the music?\n[14.01.26, 11:00:00] Ilse: I do\n[14.01.26, 12:00:00] Ruth: Me too"), "photo.jpg": new Uint8Array(4) });
  assert.equal(takeFile(s, "WhatsApp Chat - Choir.zip", group).kept, 3);
  assert.deepEqual(rows().filter((r) => /music|I do|Me too/.test(r[2])), [["me", "You", "Who brings the music?"], ["other", "Ilse", "I do"], ["other", "Ruth", "Me too"]]);
  assert.equal(s.get("SELECT title FROM threads ORDER BY id DESC LIMIT 1")!.title, "Choir, January 2026");
  takeOut(s, lastImports(s)[0]);
  assert.equal(s.get("SELECT COUNT(*) n FROM entries e JOIN threads t ON t.id = e.thread_id WHERE e.private = 0 AND t.mine = 1")!.n, 5);
});
