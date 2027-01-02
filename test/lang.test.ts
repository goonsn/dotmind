import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { inEnglish, inLanguage, isLang, lang, place, small, speak, tr } from "../shared/lang.ts";
import type { Ctx } from "../server/actions.ts";
import { COMMANDS, act, heardAs, understand } from "../server/intent.ts";
import { type Change, type Mind, apply, think } from "../server/next.ts";
import { fillSample } from "../server/sample.ts";
import { count, findPeriod } from "../server/say.ts";
import { Store } from "../server/store.ts";
import { pageWords, wordsOf } from "../server/wordlist.ts";

const ES: Record<string, string> = {
  "Show me everything about {0}": "Muéstrame todo sobre {0}", "Show me everything from {0}": "Muéstrame todo lo de {0}", "Show me {0}": "Muéstrame {0}", "Remember that": "Recuerda que",
  "When did I first mention {0}?": "¿Cuándo mencioné {0} por primera vez?", "Merge {0} into {1}": "Mete en {1} lo de {0}", "Make a table of projects by month": "Haz una tabla de proyectos por mes",
  "Yes": "Sí", "Not now": "Ahora no", "Undo": "Deshacer", "last week": "la semana pasada", "{0} note": "{0} nota", "{0} notes": "{0} notas", "There is no project called “{0}”.": "No hay ningún proyecto llamado “{0}”.",
  "There is nothing left to undo.": "No queda nada por deshacer.", "Nothing to undo": "Nada que deshacer",
};
afterEach(() => speak("en", {}));
const does = (said: string, c: Ctx) => act(understand(said, c), c, (_call, _args, run) => run());
const you = (store: Store, more: Partial<Ctx> = {}): Ctx => ({ store, actor: "You", view: { screen: "brain", filter: {} }, ...more });

test("words nobody translated stay English, and values go where the language wants them", () => {
  assert.equal(tr("Merge {0} into {1}", "A", "B"), "Merge A into B");
  assert.equal(tr("in {0}¦a month", "May"), "in May");
  speak("es", ES);
  assert.equal(tr("Merge {0} into {1}", "A", "B"), "Mete en B lo de A");
  assert.equal(tr("Merge {0} into {1}", "{1}", "$&"), "Mete en $& lo de {1}");
  assert.equal(tr("Never translated {0}", 3), "Never translated 3");
  assert.equal(place("en-GB"), "es");
  assert.equal(small("Una nota"), "una nota");
  assert.deepEqual([count(1, "{0} note", "{0} notes"), count(2, "{0} note", "{0} notes")], ["1 nota", "2 notas"]);
  assert.equal(findPeriod("last week")!.period.label, "la semana pasada");
  speak("de", {});
  assert.equal(small("Projekte"), "Projekte");
  for (const [l, ok] of [["es", true], ["xx", false], ["toString", false], [undefined, false]] as const) assert.equal(isLang(l), ok);
});

test("a command the app offered comes back in English, and nothing else does", () => {
  const said = "¿Cuándo mencioné el faro por primera vez?";
  assert.equal(inEnglish(said, COMMANDS), said, "in English nothing is turned");
  speak("es", ES);
  for (const [from, to] of [
    [said, "When did I first mention el faro?"], ["mete en Juegos lo de Ajedrez", "Merge Ajedrez into Juegos"], ["Muéstrame todo sobre el invernadero.", "Show me everything about el invernadero"], ["sí", "Yes"], ["Ahora no", "Not now"],
    ["¿Qué tiempo hace?", "¿Qué tiempo hace?"], ["Find onions", "Find onions"],
  ]) assert.equal(heardAs(from), to);
  for (const m of ["marzo de 2026", "marzo 2026"]) assert.equal(heardAs(`Muéstrame todo lo de ${m}`), "Show me everything from March 2026");
  assert.equal(heardAs("Recuerda que el barril\ntiene 200 litros"), "Remember that el barril\ntiene 200 litros");
});

test("in Turkish a command works with a small and a big i", () => {
  speak("tr", { "When did I first mention {0}?": "İlk ne zaman bahsettim: {0}?", "Yes": "Işık" });
  for (const said of ["İlk ne zaman bahsettim: cam?", "ilk ne zaman bahsettim: cam?", "İLK NE ZAMAN BAHSETTİM: cam?"]) assert.equal(heardAs(said), "When did I first mention cam?", said);
  assert.equal(heardAs("ışık"), "Yes");
});

test("without an AI, the app does what its own Spanish commands ask", () => {
  const s = new Store(":memory:"); fillSample(s);
  const english = (t: string) => understand(t, you(s)).steps.map((x) => [x.call, x.args]);
  const asked = ["Show me everything about the greenhouse", "Make a table of projects by month", "When did I first mention the ferryman?", "Remember that the barrel holds 200 litres", "Undo", "Show me everything from March 2026"].map(english);
  speak("es", ES);
  assert.deepEqual(["Muéstrame todo sobre the greenhouse", "Haz una tabla de proyectos por mes", "¿Cuándo mencioné the ferryman por primera vez?", "Recuerda que the barrel holds 200 litres", "Deshacer", "Muéstrame todo lo de marzo de 2026"].map(english).map((x) => x.map(([call]) => call)), asked.map((x) => x.map(([call]) => call)));
  assert.equal((english("Muéstrame todo sobre the greenhouse")[0][1] as any).folder, "Greenhouse");
});

test("what can't be done is said in Spanish too", () => {
  const s = new Store(":memory:");
  speak("es", ES);
  assert.equal(does("Deshacer", you(s)), "No queda nada por deshacer.");
  assert.throws(() => act({ steps: [{ call: "file_entries", args: { ids: ["e1"], folder: "Zzz" }, say: (r) => r.text }] }, you(s), (_call, _args, run) => run()), /^Error: No hay ningún proyecto llamado “Zzz”\.$/);
});

test("an AI is asked for Spanish only when Spanish is on, and its Spanish answer is kept", async () => {
  const s = new Store(":memory:"), systems: string[] = [];
  s.change("You", "x", () => {
    for (const [f, words] of [["Sailing", ["Gusts upset the rudder", "Check the forecast for gusts", "Reef the sail early"]], ["Kites", ["Gusts snapped the line", "The forecast said gusts", "Shorter lines pull harder"]]] as const) {
      const id = s.makeFolder(f, "You");
      words.forEach((text, k) => s.add({ source: "test", sourceId: `${f}${k}`, speaker: "me", ts: Date.UTC(2026, 5, k + 1), text, folderId: id } as any));
    }
  });
  const say = "Los dos siguen el viento y sus ráfagas.", mind: Mind = { name: "Claude", web: true, think: async (q) => {
    systems.push(q.system);
    if (q.prompt.includes("Name the two subjects")) return { a: { name: "Sailing", words: ["gusts"] }, b: { name: "Kites", words: ["gusts"] } };
    const [a, b] = q.prompt.split('Entries about "').slice(1).map((p) => [...p.matchAll(/^(\d+) \(/gm)].map((x) => +x[1]));
    return { say, real: true, a, b, questions: ["¿Qué viento ayuda a los dos?"] };
  } };
  const kept: Change[] = [], ask = (more = {}) => think(s, { doing: "ask", key: "", ask: "sailing and kites", ...more }, mind, (c) => { kept.push(c); apply(s, c); }, () => {});
  await ask();
  assert.ok(systems.length && systems.every((x) => !x.includes("Spanish")));
  assert.equal(inLanguage(), "");
  systems.length = 0;
  await ask({ lang: "es" });
  assert.ok(systems.length && systems.every((x) => x.endsWith(inLanguage("es"))), "a phone that reads Spanish");
  systems.length = 0;
  speak("es", ES);
  await ask();
  assert.ok(systems.length && systems.every((x) => x.endsWith(inLanguage("es"))));
  systems.length = 0;
  await ask({ lang: "en" });
  assert.ok(systems.length && systems.every((x) => !x.includes("Spanish")), "a phone that reads English");
  assert.ok(JSON.stringify(kept).includes(say));
});

test("a missing or broken list of words does no harm, and a page can't be broken by one", () => {
  const dir = mkdtempSync(join(tmpdir(), "words-"));
  try {
    writeFileSync(join(dir, "de.json"), "{ broken"); writeFileSync(join(dir, "fr.json"), "[1]"); writeFileSync(join(dir, "it.json"), '{"Yes":"Sì"}');
    assert.deepEqual([wordsOf(dir, "es"), wordsOf(dir, "de"), wordsOf(dir, "fr"), wordsOf(dir, "it"), wordsOf(dir, "en")], [{}, {}, {}, { Yes: "Sì" }, {}]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const js = pageWords("es", { "a</script>": "b\u2028<!--" }), page: { words?: unknown } = {};
  assert.doesNotMatch(js, /[<\u2028\u2029]/);
  new Function("globalThis", js)(page);
  assert.deepEqual(page.words, { lang: "es", words: { "a</script>": "b\u2028<!--" } });
});

test("the language is set on the running app, kept for the next start, and given to the page", { timeout: 60000 }, async () => {
  const home = mkdtempSync(join(tmpdir(), "lang-")), port = 25061, at = `http://127.0.0.1:${port}`;
  const start = async () => {
    const child = spawn(process.execPath, ["server/main.ts", "--home", home, "--port", String(port)], { cwd: fileURLToPath(new URL("..", import.meta.url)), stdio: "ignore", env: { SystemRoot: process.env.SystemRoot, TEMP: home, TMP: home, PATH: "", HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, DOTMIND_HOME: home, DOTMIND_DOWNLOADS: home } as any });
    for (let i = 0; ; i++) try { await fetch(`${at}/api/state`); return child; } catch (e) { if (i > 80) { child.kill(); throw e; } await new Promise((r) => setTimeout(r, 200)); }
  };
  const stop = async (c: Awaited<ReturnType<typeof start>>) => { c.kill(); await new Promise((r) => (c.exitCode === null && c.signalCode === null ? c.on("exit", r) : r(0))); };
  const set = (value: unknown) => fetch(`${at}/api/setting`, { method: "POST", headers: { "content-type": "application/json", "x-dotmind": "1" }, body: JSON.stringify({ key: "language", value }) });
  const words = async () => { const r = await fetch(`${at}/words.js`), page: { words?: any } = {}; assert.equal(r.headers.get("cache-control"), "no-store"); new Function("globalThis", await r.text())(page); return page.words; };
  const state = async () => (await (await fetch(`${at}/api/state`)).json()).lang;
  let child = await start();
  try {
    assert.equal(await state(), "en");
    assert.deepEqual(await words(), { lang: "en", words: {} });
    for (const bad of ["xx", "", "toString", 3]) assert.equal((await set(bad)).status, 400, String(bad));
    assert.equal(await state(), "en");
    assert.equal((await set("es")).status, 200);
    assert.deepEqual([await state(), (await words()).lang], ["es", "es"]);
    await stop(child); child = await start();
    assert.equal(await state(), "es");
  } finally { await stop(child); rmSync(home, { recursive: true, force: true }); }
  assert.equal(lang, "en");
});
