import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SWAP, bundleOf, placeOf } from "../app/mac.ts";
import { readLatest } from "../shared/release.ts";

test("the app is found from a program inside it", () => {
  assert.equal(bundleOf("/Applications/Mindspeck.app/Contents/MacOS/Mindspeck"), "/Applications/Mindspeck.app"); assert.equal(bundleOf("/usr/local/bin/node"), null);
  // Said before anything is downloaded.
  for (const at of ["/private/var/AppTranslocation/x/Mindspeck.app/Contents/MacOS/Mindspeck", "/usr/local/bin/node", "/nowhere/Mindspeck.app/Contents/MacOS/Mindspeck"]) assert.throws(() => placeOf(at), /Applications folder/);
});
test("a Mac only takes a zip", () => {
  const l = { version: "1.7.2", file: "Mindspeck-mac-arm64.zip", size: 9, sha512: "a".repeat(128), news: [] };
  assert.deepEqual(readLatest(JSON.stringify(l), "zip"), l); assert.throws(() => readLatest(JSON.stringify(l))); assert.throws(() => readLatest(JSON.stringify({ ...l, file: "../x.zip" }), "zip"));
});
const sh = spawnSync("sh", ["-c", "exit 0"]).status === 0;
test("the new version takes the place of the old one, and the old one stays when that fails", { skip: !sh }, () => {
  const dir = mkdtempSync(join(tmpdir(), "dotmind-test-")), p = (n: string) => join(dir, n).replaceAll("\\", "/");
  try {
    for (const [n, t] of [["My Mindspeck.app", "old"], ["new.app", "new"]]) { mkdirSync(p(n)); writeFileSync(p(`${n}/v`), t); }
    const go = () => spawnSync("sh", ["-c", SWAP, "swap", "99999999", p("new.app"), p("My Mindspeck.app"), "true"], { timeout: 20000 });
    assert.equal(go().status, 0); assert.equal(readFileSync(p("My Mindspeck.app/v"), "utf8"), "new"); assert.ok(!existsSync(p("My Mindspeck.app.old"))); assert.ok(!existsSync(p("new.app")));
    go(); assert.equal(readFileSync(p("My Mindspeck.app/v"), "utf8"), "new"); assert.ok(!existsSync(p("My Mindspeck.app.old")));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
