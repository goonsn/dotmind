import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LIST, Said, bring, isPlace, latest, newer, plain, readLatest, same } from "../app/update.ts";

const setup = Buffer.from("a setup file"), sha512 = createHash("sha512").update(setup).digest("hex");
const list = { version: "0.2.0", file: "Mindspeck Setup.exe", size: setup.length, sha512, news: ["One thing"] };
/** What this computer would be offered: a setup file on Windows, a zip on a Mac. */
const mine = { ...list, file: process.platform === "darwin" ? "Mindspeck-mac.zip" : list.file };

test("versions are compared as numbers", () => {
  assert.ok(newer("0.10.0", "0.9.9")); assert.ok(newer("1.0.0", "0.9.9"));
  assert.ok(!newer("0.2.0", "0.2.0")); assert.ok(!newer("0.1.9", "0.2.0"));
});

test("only a folder or a secure address can give updates", () => {
  assert.ok(isPlace("https://example.com/a")); assert.ok(isPlace(tmpdir()));
  for (const p of ["http://example.com", "file:///c:/x", "release", ""]) assert.ok(!isPlace(p), p);
});

test("a broken or sly update list is refused", () => {
  assert.deepEqual(readLatest(JSON.stringify(list)), list);
  for (const bad of [{ file: "..\\evil.exe" }, { file: "a/b.exe" }, { file: "x.bat" }, { version: "2" }, { size: -1 }, { sha512: "abc" }]) assert.throws(() => readLatest(JSON.stringify({ ...list, ...bad })), JSON.stringify(bad));
});

test("a setup file is handed on only when it is the announced one", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dotmind-test-"));
  try {
    writeFileSync(join(dir, LIST), JSON.stringify(mine)); writeFileSync(join(dir, mine.file), setup);
    let part = 0;
    const got = await bring(dir, (await latest(dir))!, (p) => { part = p; });
    assert.equal(part, 1); assert.deepEqual(readFileSync(got), setup); rmSync(join(got, ".."), { recursive: true });
    for (const other of ["a setup fil3", "a setup file, and more", "short"]) { writeFileSync(join(dir, mine.file), other); await assert.rejects(bring(dir, mine, () => {}), /not the file it should be/); }
    assert.ok(existsSync(dir));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a web address works the same way, and never over an unsafe one", async () => {
  const real = globalThis.fetch; let to = "https://cdn.example.com/x";
  globalThis.fetch = (async (u: any) => Object.defineProperty(new Response(String(u).endsWith(LIST) ? JSON.stringify(mine) : setup), "url", { value: to })) as any;
  try {
    const l = (await latest("https://example.com/new/"))!, got = await bring("https://example.com/new/", l, () => {});
    assert.deepEqual(readFileSync(got), setup); rmSync(join(got, ".."), { recursive: true });
    to = "http://example.com/x";
    await assert.rejects(latest("https://example.com/new")); await assert.rejects(bring("https://example.com/new", l, () => {}));
  } finally { globalThis.fetch = real; }
});

test("the phone only takes an app for phones, and the computer only a setup file", () => {
  const list = { version: "0.6.2", file: "Mindspeck.apk", size: 1000, sha512: "a".repeat(128), news: ["One"] };
  assert.deepEqual(readLatest(JSON.stringify(list), "apk"), list);
  assert.throws(() => readLatest(JSON.stringify(list)));
  for (const no of ["<html>", "null", "[]"]) assert.throws(() => readLatest(no, "apk"), /could not be read/);
  assert.throws(() => readLatest(JSON.stringify({ ...list, file: "Mindspeck Setup.exe" }), "apk"));
  assert.throws(() => readLatest(JSON.stringify({ ...list, file: "../Mindspeck.apk" }), "apk"));
});

/** Runs with a made-up internet. Every download gives the first letters, and then what `rest` does. */
async function online(rest: (c: ReadableStreamDefaultController, tries: number) => void, run: () => Promise<void>, status = 200) {
  const real = globalThis.fetch; let tries = 0;
  globalThis.fetch = (async (_u: any, o: any = {}) => {
    const n = ++tries, body = new ReadableStream({ start(c) { o.signal?.addEventListener("abort", () => { try { c.error(o.signal.reason); } catch { /* done already */ } }); c.enqueue(setup.subarray(0, 3)); rest(c, n); } });
    return Object.defineProperty(new Response(body, { status }), "url", { value: "https://example.com/x" });
  }) as any;
  try { await run(); return tries; } finally { globalThis.fetch = real; }
}
const whole = (c: ReadableStreamDefaultController) => { c.enqueue(setup.subarray(3)); c.close(); };

test("a download that stops moving is tried once more, and then says so in plain words", async () => {
  assert.equal(await online((c, n) => { if (n === 2) whole(c); }, async () => {
    const got = await bring("https://example.com", mine, () => {}, undefined, 1500);
    assert.deepEqual(readFileSync(got), setup); await same(got, mine);
    writeFileSync(got, "something else"); await assert.rejects(same(got, mine), /not the file it should be/);
    rmSync(join(got, ".."), { recursive: true });
  }), 2);
  assert.equal(await online(() => {}, () => assert.rejects(bring("https://example.com", mine, () => {}, undefined, 100), (e) => /^The download stopped/.test(plain(e)))), 2);
  assert.equal(await online((c) => c.error(new TypeError("terminated")), () => assert.rejects(bring("https://example.com", mine, () => {}))), 2);
});
test("a download can be stopped, and is not started again then", async () => {
  const cut = new AbortController();
  assert.equal(await online(() => { setTimeout(() => cut.abort(), 30); }, () => assert.rejects(bring("https://example.com", mine, () => {}, cut.signal))), 1);
});
test("while a new version is being put up, there is nothing new", async () => {
  await online((c) => c.close(), async () => assert.equal(await latest("https://example.com"), null), 404);
  await online((c) => c.close(), () => assert.rejects(latest("https://example.com")), 500);
});
test("nobody reads what a computer says about an error", () => {
  const of = (o: object, m = "x") => plain(Object.assign(new Error(m), o));
  assert.match(of({ code: "ENOSPC" }), /free space/); assert.match(of({ code: "EBUSY" }), /did not let the update start/);
  assert.match(of({ cause: { code: "ENOTFOUND" } }, "fetch failed"), /internet/); assert.match(of({}, "terminated"), /internet/);
  assert.equal(of({}, "C:/Users/me/x is odd"), "The update did not work. Try again later."); assert.equal(plain(new Said("In words.")), "In words.");
});
test("the news of a version fits beside its button", () => {
  // Up to 1.7.4 the card puts the button under the news, so more than this pushes it out of small windows.
  for (const [v, lines] of Object.entries(JSON.parse(readFileSync(join(import.meta.dirname, "../app/news.json"), "utf8")) as Record<string, string[]>)) if (newer(v, "1.7.4")) { assert.ok(lines.length <= 3, v); for (const l of lines) assert.ok(l.length <= 120, l); }
});
