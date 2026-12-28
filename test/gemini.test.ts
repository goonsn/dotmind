import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";

// Google's own folder is never touched here.
const home = mkdtempSync(join(tmpdir(), "dotmind-gemini-"));
process.env.GEMINI_CLI_HOME = home;
const { Store } = await import("../server/store.ts");
const { catchUp, detect, takeFile, waitingExports } = await import("../server/importers.ts");
const { LIMITS, linkGoogle, linkedTo } = await import("../server/gemini.ts");
const { ACTION } = await import("../server/actions.ts");
const { fromHtml, moment, talksOf, words } = await import("../server/takeout.ts");

const cell = (asked: string, when: string, answer: string) => `<div class="outer-cell mdl-cell mdl-cell--12-col mdl-shadow--2dp"><div class="mdl-grid"><div class="header-cell mdl-cell mdl-cell--12-col"><p class="mdl-typography--title">Gemini Apps<br></p></div><div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1">${asked}<br>${when}<br>${answer}</div><div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1 mdl-typography--text-right"></div><div class="content-cell mdl-cell mdl-cell--12-col mdl-typography--caption"><b>Products:</b><br>&emsp;Gemini Apps<br></div></div></div>`;
const page = (...cells: string[]) => `<html><head><style>.x{}</style></head><body><div class="mdl-grid">${cells.join("")}</div></body></html>`;
const three = page(
  cell("Prompted&nbsp;And in the rain?", "Nov 12, 2025, 9:36:11 PM CET", "<p>Still a <b>bowline</b>.</p>"),
  cell("Prompted&nbsp;Which knot holds a boat &amp; stays easy?", "Nov 12, 2025, 9:32:11 PM CET", "<p>A bowline.</p><ul><li>Strong</li><li>Quick</li></ul>"),
  cell("Prompted&nbsp;Plan a week in Oslo", "Nov 10, 2025, 8:00:00 AM CET", "<p>Day one.</p>"),
  cell("Gave feedback: Good response", "Nov 10, 2025, 8:01:00 AM CET", ""),
);
const zip = (files: Record<string, string>) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));

test("a Takeout page becomes chats, with questions close together kept as one", () => {
  const s = new Store(":memory:");
  const file = zip({ "Takeout/archive_browser.html": "<html></html>", "Takeout/My Activity/Gemini Apps/My Activity.html": three });
  assert.deepEqual(takeFile(s, "takeout-1.zip", file), { kept: 6, what: "Gemini chats" });
  const e = s.list({}, 99).filter((x) => x.speaker === "me").sort((a, b) => a.ts - b.ts);
  assert.deepEqual(e.map((x) => x.text), ["Plan a week in Oslo", "Which knot holds a boat & stays easy?", "And in the rain?"]);
  assert.equal(e[1].threadId, e[2].threadId);
  assert.notEqual(e[0].threadId, e[1].threadId);
  assert.equal(s.threadEntries(e[1].threadId!)[1].text, "A bowline.\n\n- Strong\n- Quick");
  assert.ok(e.every((x) => x.source === "gemini"));
  assert.equal(takeFile(s, "takeout-1.zip", file).kept, 0);
});

test("the JSON form gives the same chats, and nothing twice", () => {
  const at = fromHtml(three), json = at.map((a) => ({ header: "Gemini Apps", title: `Prompted ${a.asked}`, time: new Date(a.ts + 345).toISOString(), products: ["Gemini Apps"], safeHtmlItem: [{ html: `<p>${a.answer}</p>` }] }));
  const other = { header: "YouTube", title: "Watched a film", time: new Date().toISOString(), products: ["YouTube"] };
  const s = new Store(":memory:");
  takeFile(s, "takeout-1.zip", zip({ "Takeout/My Activity/Gemini Apps/MyActivity.html": three }));
  assert.equal(takeFile(s, "takeout-2.zip", zip({ "Takeout/My Activity/Gemini Apps/MyActivity.json": JSON.stringify([...json, other]) })).kept, 0);
  assert.equal(takeFile(new Store(":memory:"), "MyActivity.json", strToU8(JSON.stringify([...json, other]))).kept, 6);
});

test("folder names and first words in another language are fine", () => {
  const de = (n: number) => cell(`Eingegebener&nbsp;Frage ${n}`, `1${n}.11.2025, 21:32:1${n} MEZ`, `<p>Antwort ${n}</p>`);
  const s = new Store(":memory:");
  assert.equal(takeFile(s, "takeout-3.zip", zip({ "Takeout/Meine Aktivitäten/Gemini-Apps/MeineAktivitäten.html": page(de(1), de(2), de(3), de(4)) })).kept, 8);
  assert.ok(s.list({}, 20).some((e) => e.text === "Frage 2"));
});

test("a Takeout without Gemini says what to tick", () => {
  assert.throws(() => takeFile(new Store(":memory:"), "takeout-9.zip", zip({ "Takeout/Gemini/gems.html": page() })), /tick “My Activity”/);
  assert.throws(() => takeFile(new Store(":memory:"), "takeout-9.zip", zip({ "Takeout/Mail/all.mbox": "x" })), /tick “My Activity”/);
});

test("dates and small web pages are read right", () => {
  assert.equal(moment("Nov 12, 2025, 9:32:11 PM UTC"), Date.UTC(2025, 10, 12, 21, 32, 11));
  assert.equal(moment("Nov 12, 2025, 9:32:11 PM GMT+5:30"), Date.UTC(2025, 10, 12, 16, 2, 11));
  assert.equal(moment("Nov 12, 2025, 9:32:11 PM"), new Date(2025, 10, 12, 21, 32, 11).getTime());
  assert.equal(moment("12.11.2025, 21:32:11 MEZ"), new Date(2025, 10, 12, 21, 32, 11).getTime());
  assert.equal(moment("11/12/2025, 9:32:11 PM"), new Date(2025, 10, 12, 21, 32, 11).getTime());
  assert.ok(Number.isNaN(moment("Prompted something at 9:32")));
  assert.equal(words("<p>1 &lt; 2</p><script>bad()</script><pre>a\n  b</pre>"), "1 < 2\n\na\n  b");
  assert.equal(talksOf([]).length, 0);
});

test("downloads are told apart by who they came from", () => {
  const dir = mkdtempSync(join(tmpdir(), "dotmind-dl-"));
  writeFileSync(join(dir, "takeout-20251112T1-001.zip"), zip({ "Takeout/My Activity/Gemini Apps/MyActivity.html": three }));
  writeFileSync(join(dir, "takeout-mail.zip"), zip({ "Takeout/Mail/all.mbox": "x" }));
  writeFileSync(join(dir, "claude.zip"), zip({ "conversations.json": "[]" }));
  writeFileSync(join(dir, "gpt.zip"), zip({ "conversations.json": "[]", "chat.html": "" }));
  const got = Object.fromEntries(waitingExports(new Store(":memory:"), [dir]).map((e) => [e.name, e.from]));
  assert.deepEqual(got, { "takeout-20251112T1-001.zip": "gemini", "claude.zip": "claude", "gpt.zip": "chatgpt" });
});

test("Gemini CLI chats are followed as they grow", async () => {
  const dir = join(home, ".gemini", "tmp", "boats", "chats"), file = join(dir, "session-2025-11-12T09-00-abc.jsonl");
  mkdirSync(join(dir, "s1"), { recursive: true });
  writeFileSync(join(dir, "..", ".project_root"), "C:\\work\\boats");
  const old = () => utimesSync(file, new Date(Date.now() - 600_000), new Date(Date.now() - 600_000));
  const line = (o: object) => `${JSON.stringify(o)}\n`, t = (n: number) => new Date(Date.UTC(2025, 10, 12, 9, n)).toISOString();
  writeFileSync(file, line({ sessionId: "s1", projectHash: "x", startTime: t(0), kind: "main" }) + line({ id: "a", timestamp: t(1), type: "user", content: [{ text: "Tie the boat" }] })
    + line({ id: "i", timestamp: t(1), type: "info", content: "Loading" }) + line({ id: "b", timestamp: t(2), type: "gemini", content: "Looking.", toolCalls: [] }) + line({ id: "c", timestamp: t(3), type: "gemini", content: "Tied with a bowline." }));
  writeFileSync(join(dir, "s1", "helper.jsonl"), line({ id: "z", timestamp: t(1), type: "user", content: "Helper's own words" }));
  old();
  const s = new Store(":memory:");
  assert.equal(detect().gemini, 1);
  await catchUp(s, () => {});
  assert.equal(s.count({}), 0, "nothing comes in before it is switched on");
  s.setSetting("live:gemini-cli", "on");
  await catchUp(s, () => {});
  const all = () => s.list({}, 20).sort((a, b) => a.ts - b.ts);
  assert.deepEqual(all().map((e) => [e.speaker, e.text, e.source]), [["me", "Tie the boat", "gemini-cli"], ["ai", "Tied with a bowline.", "gemini-cli"]]);
  assert.equal(s.folders().length, 1);
  writeFileSync(file, line({ id: "d", timestamp: t(9), type: "user", content: "Now the sail" }) + line({ id: "e", timestamp: t(10), type: "gemini", content: "Up it goes." }), { flag: "a" });
  utimesSync(file, new Date(Date.now() - 300_000), new Date(Date.now() - 300_000));
  await catchUp(s, () => {});
  assert.deepEqual(all().map((e) => e.text), ["Tie the boat", "Tied with a bowline.", "Now the sail", "Up it goes."]);
});

test("connecting adds one line to Google's settings and leaves the rest", () => {
  const file = join(home, ".gemini", "config", "mcp_config.json");
  linkGoogle("antigravity", true);
  assert.ok(linkedTo("antigravity"));
  assert.equal(JSON.parse(readFileSync(file, "utf8")).mcpServers.mindspeck.env.DOTMIND_KEEP, "1");
  const mine = { theme: "dark", mcpServers: { other: { command: "x", args: ["1"] } } };
  writeFileSync(file, JSON.stringify(mine));
  linkGoogle("antigravity", true);
  linkGoogle("antigravity", false);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), mine);
  writeFileSync(file, "{ // a note\n}");
  assert.throws(() => linkGoogle("antigravity", true), /left it alone/);
  assert.equal(readFileSync(file, "utf8"), "{ // a note\n}");
});

test("in the window Gemini may use this app's tools and nothing else", () => {
  const l = LIMITS("C:/x");
  assert.deepEqual(l.permissions.allow, ["mcp(dotmind-window/*)"]);
  for (const t of ["command(*)", "read_file(*)", "write_file(*)", "read_url(*)", "execute_url(*)"]) assert.ok(l.permissions.deny.includes(t));
});

test("Antigravity saves its chats under its own name and switch", async () => {
  const s = new Store(":memory:"), save = () => ACTION.get("save_chat")!.run({ store: s, actor: "Antigravity" } as never, { asked: "Which knot?", answer: "A bowline." });
  s.setSetting("live:claude-app", "off");
  await save();
  assert.deepEqual([...new Set(s.list({}, 9).map((e) => e.source))], ["antigravity"]);
  assert.ok(+s.setting("saved:antigravity", "0") > 0);
  s.setSetting("live:antigravity", "off");
  await save();
  assert.equal(s.count({}), 2);
});
