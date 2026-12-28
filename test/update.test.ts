import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LIST, bring, isPlace, latest, newer, readLatest } from "../app/update.ts";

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
    const got = await bring(dir, await latest(dir), (p) => { part = p; });
    assert.equal(part, 1); assert.deepEqual(readFileSync(got), setup); rmSync(join(got, ".."), { recursive: true });
    for (const other of ["a setup fil3", "a setup file, and more", "short"]) { writeFileSync(join(dir, mine.file), other); await assert.rejects(bring(dir, mine, () => {}), /not the file it should be/); }
    assert.ok(existsSync(dir));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a web address works the same way, and never over an unsafe one", async () => {
  const real = globalThis.fetch; let to = "https://cdn.example.com/x";
  globalThis.fetch = (async (u: any) => Object.defineProperty(new Response(String(u).endsWith(LIST) ? JSON.stringify(mine) : setup), "url", { value: to })) as any;
  try {
    const l = await latest("https://example.com/new/"), got = await bring("https://example.com/new/", l, () => {});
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
