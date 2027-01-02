import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { LANGS } from "../shared/lang.ts";

const ROOT = join(import.meta.dirname, ".."), WORDS = join(ROOT, "web", "public", "words");
const files = (dir: string): string[] => readdirSync(join(ROOT, dir)).flatMap((n) => {
  const p = `${dir}/${n}`;
  return n === "node_modules" || n === "www" || n === "dist" ? [] : statSync(join(ROOT, p)).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
});
/** Every text the app can say, and the file it is said in. */
const said = new Map<string, string>();
for (const f of ["web/src", "shared", "server", "app", "phone"].flatMap(files)) {
  if (f === "shared/lang.ts" || f.endsWith("/rich.tsx")) continue;
  for (const m of readFileSync(join(ROOT, f), "utf8").matchAll(/(?<![\w.$])(?:tr|key|mark|rich)\(\s*("(?:[^"\\\n]|\\.)*")/g)) said.set(JSON.parse(m[1]), f);
}
const marks = (s: string) => (s.split("¦")[0].match(/\{\d\}|<\/?\d\/?>/g) ?? []).sort().join(" ");

for (const l of Object.keys(LANGS).filter((l) => l !== "en")) test(`${LANGS[l as keyof typeof LANGS]} has words for everything the app says`, () => {
  const file = join(WORDS, `${l}.json`);
  assert.ok(existsSync(file), `${file} is missing`);
  const words = JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
  const missing = [...said].filter(([k]) => /\p{L}/u.test(k) && !words[k]?.trim()).map(([k, f]) => `${f}: ${k}`);
  assert.deepEqual(missing, []);
  assert.deepEqual(Object.keys(words).filter((k) => !said.has(k)), [], "nobody says these any more");
  assert.deepEqual(Object.entries(words).filter(([k, t]) => marks(k) !== marks(t) || t.includes("¦")).map(([k, t]) => `${k} => ${t}`), [], "a place for a value is lost");
});

test("no sentence in the window is left without tr", () => {
  const bare = files("web/src").filter((f) => f.endsWith(".tsx")).flatMap((f) => readFileSync(join(ROOT, f), "utf8").split("\n").flatMap((line, i) => [
    ...line.matchAll(/(?:title|aria-label|placeholder)="([A-Z][a-z]+[^"]*)"/g), ...line.matchAll(/<(?:p|b|h1|h2|h3|span|button|li|label)(?: [^<>]*[^=<>])?>([A-Z][a-z']+(?: [\w',]+)*[.?]?)<\//g),
  ].map((m) => `${f}:${i + 1} ${m[1]}`))).filter((s) => !/ (?:Mindspeck|Claude|Codex|Gemini|Antigravity|Ollama|ChatGPT|Obsidian)(?: Code| CLI)?$/.test(s) && !s.startsWith("web/src/rich.tsx") && !/rich\("/.test(s));
  assert.deepEqual(bare, []);
});

test("nothing is said about none of something, and the record only hears its own word for Unsorted", () => {
  for (const f of files("web/src")) {
    const s = readFileSync(join(ROOT, f), "utf8");
    // `n && n === 1 ? one : many` says many when there are none: the choice needs its own brackets.
    assert.ok(!/([\w.]+) && \1 === 1 \?/.test(s), f);
    assert.ok(!/(?:\bfile\(|folder: )[^;\n]{0,80}\?\? tr\("Unsorted"\)/.test(s), f);
  }
});
