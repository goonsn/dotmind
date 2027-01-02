import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { diary, trace } from "../app/log.ts";
import { inside, jotPlace, knownSize, least, saveIn, textSize } from "../app/place.ts";
import { relayTo } from "../app/relay.ts";

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
const colors = () => ({ color: "#ffffff", symbols: "#000000" });
let made = 0;
const open: Server[] = [];
// One left open by a test that failed would keep all the others waiting.
after(() => { for (const s of open) { s.close(); s.closeAllConnections(); } });
const door = () => (process.platform === "win32" ? `\\\\.\\pipe\\dotmind-test-${process.pid}-${++made}` : join(tmpdir(), `dm-${process.pid}-${++made}.sock`));
const record = (pipe: string, answer = (_url: string) => "the page") => new Promise<Server>((ok) => { const s = createServer((q, r) => { q.resume(); r.writeHead(200, { "content-type": "text/html" }).end(answer(q.url!)); }); open.push(s); s.listen(pipe, () => ok(s)); });
const ask = (path: string, o: RequestInit = {}) => new Request(`dotmind://app${path}`, o);

test("a window opened before the record answers gets its page as soon as it does", async () => {
  const pipe = door(), { handle } = relayTo(pipe, colors, { again: 20, soon: 20_000 }), page = handle(ask("/")), live = handle(ask("/api/events"));
  await nap(120);
  const s = await record(pipe);
  const r = await page;
  assert.equal(r.status, 200); assert.equal(await r.text(), "the page"); assert.match(r.headers.get("content-security-policy")!, /default-src 'self'/);
  assert.equal((await live).status, 200);
  s.close();
});
test("a slow start shows a page that asks again by itself, never an error", async () => {
  const pipe = door(), { handle } = relayTo(pipe, colors, { again: 20, soon: 60, most: 20_000 });
  const r = await handle(ask("/")), text = await r.text();
  assert.equal(r.status, 200); assert.match(r.headers.get("content-type")!, /html/); assert.match(text, /http-equiv="refresh"/); assert.match(text, /Mindspeck is starting/); assert.match(text, /background:#ffffff/);
  // It fades in once. The same page after a long wait is just there, or it would blink.
  const never = relayTo(door(), colors, { again: 20, soon: 0, most: 40 }), page = async () => (await never.handle(ask("/"))).text();
  assert.match(text, /animation/); assert.match(await page(), /animation/); assert.doesNotMatch(await page(), /animation/);
  // The page it asks for next may take its time, so that this one stays in sight.
  const next = handle(ask("/")); await nap(200);
  const s = await record(pipe);
  assert.equal(await (await next).text(), "the page");
  s.close();
});
test("the live line waits as long as it takes, other questions get an answer in the end", async () => {
  const pipe = door(), { handle } = relayTo(pipe, colors, { again: 20, most: 100 }), stop = new AbortController(); let live = 0;
  void handle(ask("/api/events", { signal: stop.signal })).then((r) => { live = r.status; });
  assert.equal((await handle(ask("/api/state"))).status, 503); assert.equal(live, 0);
  // What was written can't be sent twice, so it is refused at once and the window says so.
  assert.equal((await handle(ask("/api/note", { method: "POST", body: "{}" }))).status, 503);
  stop.abort(); await nap(30); assert.equal(live, 503);
});
test("the shell knows while a file is on its way in", async () => {
  const pipe = door(), { handle, bringing } = relayTo(pipe, colors), s = await record(pipe);
  assert.equal(bringing(), false);
  const coming = handle(ask("/api/file?name=a.zip", { method: "POST", body: "x" }));
  assert.equal(bringing(), true); await coming; assert.equal(bringing(), false);
  await handle(ask("/api/state")); assert.equal(bringing(), false);
  s.close();
});

test("a window that was left on another screen comes back whole", () => {
  const a = { x: 0, y: 0, width: 1920, height: 1040 };
  assert.deepEqual(inside({ x: 400, y: 200, width: 1900, height: 1050 }, a), { x: 20, y: 0, width: 1900, height: 1050 });
  assert.deepEqual(inside({ x: -900, y: 30, width: 800, height: 600 }, a), { x: 0, y: 30, width: 800, height: 600 });
  assert.deepEqual(inside({ x: 100, y: 50, width: 800, height: 600 }, a), { x: 100, y: 50, width: 800, height: 600 });
});
test("text grows in steps, and the smallest window with it", () => {
  assert.equal(textSize(1, 1), 1.1); assert.equal(textSize(1.5, 1), 1.5); assert.equal(textSize(0.9, -1), 0.9); assert.equal(textSize(1.25, 0), 1); assert.equal(textSize(1.25, -1), 1.1);
  for (const n of [undefined, 7, "1.1", NaN]) assert.equal(knownSize(n), 1);
  const a = { x: 0, y: 0, width: 1920, height: 1040 };
  assert.ok(least(1, a).width > 760); assert.ok(least(1, a).width <= 768); assert.ok(least(1.25, a).width <= 960); assert.equal(least(1.5, { ...a, width: 1000 }).width, 1000);
});

test("the log says what happened without a word of yours, and stays small", () => {
  const dir = mkdtempSync(join(tmpdir(), "dotmind-test-")), file = join(dir, "app", "log.txt"), log = diary(file, "1.7.5");
  try {
    log(`error: ${trace(Object.assign(new Error("ENOENT: C:/Users/somebody/My secret diary.md"), { code: "ENOENT" }))}`);
    const text = readFileSync(file, "utf8");
    assert.match(text, /1\.7\.5 {2}error: Error ENOENT shell\.test\.ts:\d+/); assert.ok(!/secret|somebody/.test(text), text);
    for (let i = 0; i < 40; i++) log("x".repeat(9000));
    log("the last line");
    const end = readFileSync(file, "utf8"); assert.ok(end.length <= 210_000); assert.match(end, /the last line\n$/); assert.match(end, /^20\d\d-/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the box for a thought stands in the middle of the screen and never past its edges", () => {
  const a = { x: 1920, y: 40, width: 1600, height: 900 };
  assert.deepEqual(jotPlace(a, 1, 78), { x: 2410, y: 220, width: 620, height: 78 });
  assert.equal(jotPlace(a, 1.5, 78).width, 930);
  assert.equal(jotPlace(a, 1, 0).height, 72);
  const small = { x: 0, y: 0, width: 500, height: 300 }, b = jotPlace(small, 1.5, 400);
  assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= 500 && b.y + b.height <= 300);
});

test("a video can still be saved on a computer without a Videos folder", () => {
  const pathOf = (name: string) => { if (name === "videos") throw new Error("Failed to get 'videos' path"); return `/me/${name}`; };
  assert.equal(saveIn("videos", pathOf), "/me/home");
  assert.equal(saveIn("pictures", pathOf), "/me/pictures");
});
