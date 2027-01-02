import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Copies } from "../server/backup.ts";
import { Store } from "../server/store.ts";

const homes: string[] = [], started: ChildProcess[] = [], nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
after(async () => { for (const p of started) p.kill(); await nap(300); for (const h of homes) try { rmSync(h, { recursive: true, force: true }); } catch { /* Windows holds it a little longer */ } });
const home = () => { const h = mkdtempSync(join(tmpdir(), "mindspeck-copies-")); homes.push(h); return h; };
const say = (s: Store, text: string, ts = 1) => s.add({ source: "written", speaker: "me", ts, text })!.id;
const inside = (path: string, word: string) => readFileSync(path).includes(word);
const wreck = (path: string) => { for (const e of ["-wal", "-shm"]) rmSync(path + e, { force: true }); const b = readFileSync(path); b.fill(7, 0, 9000); writeFileSync(path, b); };

test("a copy is made once a day, only when something changed, and says what is in it", () => {
  const h = home(), c = new Copies(h), s = new Store(join(h, "record.db"));
  assert.equal(c.tick(s, false), "", "an empty record needs no copy");
  say(s, "The first words"); s.saveNote({ title: "Plan", lines: [{ text: "One", cites: [], by: "You" }], by: "You" });
  const one = new Copies(h);
  assert.equal(one.tick(s, true), "", "not while something is being brought in");
  assert.equal(one.tick(s, false), "made");
  assert.equal(one.tick(s, false), "");
  assert.deepEqual(one.list().map((x) => [x.entries, x.notes]), [[1, 1]]);
  assert.equal(one.make(s)!.file, one.list()[0].file, "nothing changed, so there is no second one");
  say(s, "More words", 2); one.make(s);
  assert.deepEqual(one.list().map((x) => x.entries), [2, 1]);
  s.close();
});

test("only a few copies stay, from the last days and weeks", () => {
  const h = home(), c = new Copies(h), s = new Store(join(h, "record.db"));
  say(s, "Words"); const made = c.make(s)!;
  const two = (n: number) => String(n).padStart(2, "0");
  for (let i = 1; i < 60; i++) { const d = new Date(Date.now() - i * 86_400_000); writeFileSync(join(c.dir, `record ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} 10.00.00 ${i} 0.db`), "x"); }
  say(s, "More", 2); c.make(s);
  const all = c.list();
  assert.ok(all.length >= 8 && all.length <= 9, String(all.length));
  assert.ok(all.some((x) => x.file === made.file), "the one before the newest stays");
  assert.ok(Date.now() - all.at(-1)!.at > 9 * 86_400_000, "one is from an earlier week");
  s.close();
});

test("erased words go from the copies too", () => {
  const h = home(), c = new Copies(h), s = new Store(join(h, "record.db"));
  s.forgot = (ts, sums) => c.forget(ts, sums);
  const id = say(s, "The word is xylophone", 5); say(s, "This stays", 6);
  const copy = join(c.dir, c.make(s)!.file);
  assert.ok(inside(copy, "xylophone"));
  s.erase(id); new Copies(h).clean();
  assert.ok(!inside(copy, "xylophone") && inside(copy, "This stays"));
  assert.ok(!existsSync(join(c.dir, "forget.json")));
  s.close();
});

test("going back keeps what was private and erased, and puts the newer record aside", () => {
  const h = home(), c = new Copies(h), path = join(h, "record.db"), s = new Store(path);
  const a = say(s, "Open for now", 5), b = say(s, "Gone soon", 6), n = s.saveNote({ title: "Plan", lines: [{ text: "Then", cites: [], by: "You" }], by: "You" });
  s.setSetting("reading", "on");
  const then = c.make(s)!.file;
  s.setPrivate(a, true); s.erase(b); s.setSetting("reading", "off");
  s.saveNote({ id: n, title: "Plan", lines: [{ text: "Now", cites: [], by: "You" }], by: "You" });
  s.close();
  c.ask(then);
  const next = new Copies(h);
  assert.equal(next.asked(), then); assert.equal(next.asked(), "", "asked for once");
  next.use(then);
  const t = new Store(path);
  assert.equal(t.note(n)!.lines[0].text, "Then");
  assert.equal(t.get("SELECT private FROM entries WHERE id = ?", a)!.private, 1);
  assert.equal(t.get("SELECT text FROM entries WHERE id = ?", b)!.text, "");
  assert.equal(t.setting("reading"), "off");
  t.close();
  assert.ok(readdirSync(h).some((f) => f.startsWith("record-aside-")));
});

test("going back remembers what was erased, also when the copy never had it", () => {
  const h = home(), c = new Copies(h), path = join(h, "record.db"), s = new Store(path);
  say(s, "Then", 5); const then = c.make(s)!.file;
  const later = s.add({ source: "file", sourceId: "a.md", speaker: "me", ts: 6, text: "Never again" })!.id; s.erase(later); s.close();
  c.use(then);
  const t = new Store(path);
  assert.equal(t.count({}), 1); assert.ok(t.verify().ok);
  assert.equal(t.add({ source: "file", sourceId: "a.md", speaker: "me", ts: 6, text: "Never again" }), null);
  t.close();
  c.use(c.list()[0].file); c.use(c.list()[0].file);
  const u = new Store(path); assert.equal(u.get("SELECT COUNT(*) n FROM entries")!.n, 2, "remembered once"); u.close();
});

test("a damaged, empty or missing record is noticed", () => {
  const h = home(), c = new Copies(h), path = join(h, "record.db");
  assert.equal(c.check(), "", "the first start");
  const s = new Store(path); say(s, "Words"); c.make(s); s.close();
  assert.equal(c.check(), "");
  renameSync(path, `${path}.away`); assert.equal(c.check(), "gone");
  new Store(path).close(); assert.equal(c.check(), "gone");
  rmSync(path); renameSync(`${path}.away`, path); wreck(path); assert.equal(c.check(), "damaged");
});

test("damage found while a copy is made is remembered for the next start", () => {
  const h = home(), c = new Copies(h), path = join(h, "record.db"), s = new Store(path);
  s.tx(() => { for (let i = 0; i < 400; i++) say(s, `Words ${i} ${"about sails ".repeat(20)}`, i); }); c.make(s); say(s, "One more", 999); s.close();
  const good = readFileSync(path), bad = Buffer.from(good); bad.fill(7, 4096 * 12, 4096 * 14); writeFileSync(path, bad);
  const t = new Store(path); assert.throws(() => c.make(t)); try { t.close(); } catch { /* it is damaged */ }
  assert.ok(existsSync(join(c.dir, "damaged")));
  assert.equal(new Copies(h).check(), "damaged");
  c.use(c.list()[0].file);
  assert.equal(new Copies(h).check(), ""); assert.ok(!existsSync(join(c.dir, "damaged")));
});

test("a damaged record is offered a copy, and Mindspeck goes on with it", { timeout: 60_000 }, async () => {
  const h = home(), c = new Copies(h), path = join(h, "record.db"), port = 25009;
  const s = new Store(path); say(s, "Still here"); c.make(s); s.close(); wreck(path);
  started.push(spawn(process.execPath, ["server/main.ts", "--home", h, "--port", String(port)], { cwd: join(import.meta.dirname, ".."), env: { ...process.env, DOTMIND_HOME: h, USERPROFILE: h, HOME: h, APPDATA: h, LOCALAPPDATA: h, CLAUDE_CONFIG_DIR: join(h, "nc"), GEMINI_CLI_HOME: join(h, "ng") }, stdio: "ignore" }));
  const get = (p: string, more?: RequestInit) => fetch(`http://localhost:${port}${p}`, more), up = async (p: string) => { for (let i = 0; i < 100; i++) { try { const r = await get(p); if (r.ok) return r.json(); } catch { /* not yet */ } await nap(150); } throw new Error("It did not start"); };
  const offer = await up("/api/rescue");
  assert.match(offer.title, /could not be opened/); assert.equal(offer.copies[0].entries, 1);
  const use = (headers: Record<string, string>) => get("/api/rescue", { method: "POST", headers, body: JSON.stringify({ file: offer.copies[0].file }) });
  assert.equal((await use({})).status, 403, "no other page can press the button");
  assert.equal((await get("/api/search?q=x")).status, 503);
  assert.equal((await use({ "x-dotmind": "1" })).status, 200);
  let state: any; for (let i = 0; i < 60 && state?.rescue !== undefined || !state; i++) { await nap(200); state = await up("/api/state"); }
  assert.ok(!state.rescue, "the whole app is there again");
  assert.equal((await get("/%E0%A4%A")).status, 400, "a broken address ends nothing");
  assert.ok((await get("/api/state")).ok);
  assert.ok(readdirSync(h).some((f) => f.startsWith("record-aside-")), "the damaged file is kept");
});

async function opened(h: string, port: number) {
  started.push(spawn(process.execPath, ["server/main.ts", "--home", h, "--port", String(port)], { cwd: join(import.meta.dirname, ".."), env: { ...process.env, DOTMIND_HOME: h, USERPROFILE: h, HOME: h, APPDATA: h, LOCALAPPDATA: h, CLAUDE_CONFIG_DIR: join(h, "nc"), GEMINI_CLI_HOME: join(h, "ng") }, stdio: "ignore" }));
  let state: any; for (let i = 0; i < 60 && !state; i++) { await nap(200); state = await fetch(`http://localhost:${port}/api/state`).then((r) => r.json()).catch(() => null); }
  return state;
}

test("two exports of the same kind that come in at once are taken out one by one", { timeout: 30_000 }, async () => {
  const h = home(), port = 25008; await opened(h, port);
  const api = (path: string, body?: string) => fetch(`http://localhost:${port}/api/${path}`, body === undefined ? {} : { method: "POST", headers: { "x-dotmind": "1" }, body }).then((r) => r.json() as any);
  const chats = (by: string) => JSON.stringify(Array.from({ length: 120 }, (_, i) => ({ conversation_id: `${by}${i}`, title: "", create_time: 1_700_000_000 + i, mapping: { a: { message: { id: `${by}${i}-a`, author: { role: "user" }, create_time: 1_700_000_000 + i, content: { content_type: "text", parts: [`${by} asks ${i}`] } } } } })));
  await Promise.all(["Anna", "Bert"].map((by) => api(`file?name=${by}.json`, chats(by))));
  const first = (await api("imports")).find((i: any) => i.name === "Anna.json");
  await api("import/out", JSON.stringify(first));
  assert.equal((await api("state")).ownCount, 120);
});

test("Mindspeck opens when the file about the main copy was only half written", { timeout: 30_000 }, async () => {
  const h = home(), port = 25007, s = new Store(join(h, "record.db")); say(s, "Still here"); s.close();
  writeFileSync(join(h, "main.json"), "\0".repeat(300));
  assert.equal((await opened(h, port))?.ownCount, 1);
});

test("the copy that is about to be used stays, whatever else has to go", async () => {
  const h = home(), c = new Copies(h), s = new Store(join(h, "record.db"));
  say(s, "Morning words"); const first = c.make(s)!.file;
  await nap(1100); say(s, "Later", 2); c.make(s);
  await nap(1100); say(s, "Later still", 3); c.make(s, first);
  c.ask(first);
  assert.equal(c.asked(), first);
  s.close();
});
