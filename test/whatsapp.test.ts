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

test("the same chat from another time zone does not come in twice", () => {
  const was = process.env.TZ, name = "WhatsApp Chat mit Ruth.txt", s = new Store(":memory:"), count = () => s.get("SELECT COUNT(*) n FROM entries")!.n;
  const one = `31.05.26, 23:30 - Ruth: ok
01.06.26, 00:30 - Ruth: ok
01.06.26, 01:30 - Ruth: ok
01.06.26, 02:30 - Ruth: Schlaf gut
01.06.26, 10:00 - Sam: Kaffee?
02.12.26, 10:00 - Ruth: Im Winter
03.12.26, 10:00 - Sam: Ja`;
  try {
    process.env.TZ = "Europe/Berlin";
    takeFile(s, name, strToU8(one));
    const before = s.all("SELECT source_id, ts, text, thread_id FROM entries ORDER BY id"), threads = s.all("SELECT source_id FROM threads").length;
    assert.equal(before.length, 7);
    // Lagos is an hour behind in summer there and has the same time in winter here.
    for (const zone of ["Africa/Lagos", "America/New_York", "Asia/Kolkata", "Pacific/Auckland", "Europe/Berlin"]) {
      process.env.TZ = zone;
      assert.deepEqual([takeFile(s, name, strToU8(one)).kept, zone], [0, zone]);
      assert.deepEqual(s.all("SELECT source_id, ts, text, thread_id FROM entries ORDER BY id"), before, zone);
    }
    // What is new stands right behind it, a longer last message is an edit, and both are known the next time.
    process.env.TZ = "America/New_York";
    const more = `${one}\n03.12.26, 10:02 - Sam: gern\n03.12.26, 11:00 - Ruth: Bis gleich`;
    const came = takeFile(s, name, strToU8(more));
    assert.deepEqual([came.kept, came.changed], [1, 1]);
    process.env.TZ = "Europe/Berlin";
    assert.equal(takeFile(s, name, strToU8(more)).kept, 0);
    assert.equal(new Date(s.get("SELECT ts FROM entries WHERE text = 'Bis gleich'")!.ts).getHours(), 11);
    assert.equal(count(), 8); assert.equal(s.all("SELECT source_id FROM threads").length, threads);
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});

test("the same word at another hour is another message, and an erased one stays erased", () => {
  const s = new Store(":memory:"), name = "WhatsApp Chat with Ruth.txt", take = (...l: string[]) => takeFile(s, name, strToU8(l.join("\n"))).kept;
  assert.equal(take("13/06/26, 10:00 - Ruth: ok", "13/06/26, 11:00 - Sam: See you", "13/06/26, 12:00 - Ruth: The code is 4711"), 3);
  s.erase(s.get("SELECT id FROM entries WHERE text LIKE '%4711'")!.id);
  // Only the newer part of the chat was exported this time.
  assert.equal(take("13/06/26, 11:00 - Sam: See you", "13/06/26, 12:00 - Ruth: The code is 4711", "13/06/26, 13:00 - Ruth: ok"), 1);
  assert.equal(take("13/06/26, 14:00 - Ruth: ok", "13/06/26, 15:00 - Sam: Leaving now"), 2);
  assert.equal(s.get("SELECT COUNT(*) n FROM entries WHERE text LIKE '%4711'")!.n, 0);
});
