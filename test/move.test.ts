import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Store } from "../server/store.ts";

const run = (home: string, code: string) => execFileSync(process.execPath, ["--input-type=module", "-e", code], {
  cwd: join(import.meta.dirname, ".."), encoding: "utf8", env: { ...process.env, USERPROFILE: home, HOME: home, DOTMIND_HOME: "" },
}).trim().split("\n").pop();
const MOVE = `import { moveHome, moveNames } from "./server/move.ts"; import { Store } from "./server/store.ts"; import { HOME } from "./server/pipe.ts";
const ok = moveHome(); const s = new Store(HOME + "/record.db"); moveNames(s);
console.log(JSON.stringify({ ok, names: s.folders().map((f) => f.name), by: s.folders().map((f) => s.get("SELECT by FROM folders WHERE id = ?", f.id).by), look: s.setting("look"), seals: s.verify() }));`;

test("a record from when the app was called Brainbow comes along once", () => {
  const home = mkdtempSync(join(tmpdir(), "dotmind-move-"));
  try {
    mkdirSync(join(home, ".brainbow", "brainbow-agent"), { recursive: true });
    const s = new Store(join(home, ".brainbow", "record.db"));
    s.makeFolder("Brainbow", "Brainbow");
    s.setSetting("look", '{"palette":"brainbow","vivid":0.5}');
    s.close();
    const first = JSON.parse(run(home, MOVE)!);
    assert.deepEqual(first.names, ["Brainbow"]); assert.deepEqual(first.by, ["Mindspeck"]);
    assert.match(first.look, /"palette":"dotmind","vivid":0.5/);
    assert.equal(first.seals.ok, true);
    assert.ok(!existsSync(join(home, ".brainbow")) && existsSync(join(home, ".dotmind", "dotmind-agent")));

    // An old folder that turns up later never replaces the record in use.
    mkdirSync(join(home, ".brainbow"));
    writeFileSync(join(home, ".brainbow", "record.db"), "not this one");
    assert.deepEqual(JSON.parse(run(home, MOVE)!).names, ["Brainbow"]);
    assert.ok(existsSync(join(home, ".brainbow", "record.db")));
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("the record stays where it is while the old app has it open", { skip: process.platform !== "win32" }, () => {
  const home = mkdtempSync(join(tmpdir(), "dotmind-open-"));
  mkdirSync(join(home, ".brainbow"));
  const db = new DatabaseSync(join(home, ".brainbow", "record.db"));
  try {
    db.exec("CREATE TABLE t(a)");
    assert.equal(run(home, `import { moveHome } from "./server/move.ts"; console.log(moveHome());`), "false");
    assert.ok(existsSync(join(home, ".brainbow", "record.db")));
  } finally { db.close(); rmSync(home, { recursive: true, force: true }); }
});
