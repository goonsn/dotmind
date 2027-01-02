/** Keys in the whole app: on a phone by itself, on a phone with a computer, and on a computer. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { strToU8, zipSync } from "fflate";
import { type Flow, locker } from "../phone/keys.ts";
import { record } from "../phone/record.ts";
import { Unsent } from "../server/keyed.ts";
import { post } from "../server/keys.ts";
import { pack } from "../server/pack.ts";
import { takeFile } from "../server/importers.ts";
import { Replica } from "../server/replica.ts";
import { Store } from "../server/store.ts";
import { swings } from "../server/swings.ts";
import { LOCAL, isLocal } from "../shared/ids.ts";
import { DOLLAR, ORDER, SERVICES, type Service } from "../shared/keyed.ts";
import { KEY, type Plan, type Seen, standIn } from "./standin.ts";

const ends: (() => unknown)[] = [];
after(async () => { for (const e of ends) await e(); });
const until = async (ok: () => unknown, what: string) => { for (let i = 0; !(await ok()); i++) { if (i > 400) throw new Error(`Still waiting: ${what}`); await new Promise((r) => setTimeout(r, 25)); } };
const prompt = (s: Seen) => JSON.stringify(s.body.messages ?? s.body.input);

/** What Android does with keys, in a few lines. */
function android() {
  const kept: Partial<Record<Service, string>> = {}, stops = new Map<number, AbortController>(), asked: unknown[][] = [];
  let hear: (id: number, m: Flow) => void = () => {};
  const phone = async (what: string, ...a: any[]): Promise<string> => {
    asked.push([what, ...a]);
    if (what === "keys") return Object.keys(kept).join(" ");
    if (what === "keep") { kept[a[0] as Service] = a[1]; return "kept"; }
    if (what === "drop") { delete kept[a[0] as Service]; return ""; }
    if (what === "halt") { stops.get(a[0])?.abort(); return ""; }
    const [flow, s, path, body, key] = a as [number, Service, string, string, string], off = new AbortController();
    stops.set(flow, off);
    let r;
    try { r = await post(s, path, body || null, off.signal, key || kept[s]!); } catch (e) { throw new Error(e instanceof Unsent ? "unsent" : "broken"); }
    hear(flow, { status: r.status, wait: r.wait });
    try { for await (const text of r.text) hear(flow, { text }); } catch { throw new Error("broken"); }
    return "";
  };
  return { phone, kept, asked, hears: (f: typeof hear) => { hear = f; } };
}
async function phone(answer: (s: Seen) => Plan, more: { store?: Store; droid?: ReturnType<typeof android>; wire?: any } = {}) {
  const services = await standIn(answer), droid = more.droid ?? android(), { carrier, flows } = locker(droid.phone), store = more.store ?? new Store(":memory:"), events: { type: string; data: any }[] = [];
  ends.push(() => services.close());
  process.env.MINDSPECK_STAND_IN = services.url;
  droid.hears(flows);
  const r = record({ store, carrier, wire: more.wire ?? { post: async () => { throw new Error("off"); }, find: async () => [] }, air: { open: async () => 1, close() {}, addresses: () => [] }, name: "Test phone", id: "cd".repeat(16), send: (type, data) => { events.push({ type, data }); } });
  const call = (path: string, a: unknown = {}) => r.call(path, a) as Promise<any>;
  const ask = async (text: string, engine = "") => {
    const from = events.length;
    await call("POST /api/chat", { text, engine: engine || (await call("GET /api/state")).engine });
    await until(() => events.slice(from).some((e) => e.type === "chat" && e.data.done), text);
    return events.slice(from).filter((e) => e.type === "chat").map((e) => e.data);
  };
  return { services, droid, store, events, call, ask };
}
const words = (said: any[]) => said.map((d) => d.text ?? "").join("");

test("a phone by itself answers with its own key, and the tools work on its own notes", async () => {
  const p = await phone((s) => (/"Hi\\n/.test(prompt(s)) ? { text: "Hello." } : prompt(s).includes("remember") && !prompt(s).includes("tool_result") ? { calls: [{ name: "remember", args: { text: "The lemon tree needs water on Fridays" } }] } : { text: "Kept it." }));
  const secret = p.store.add({ source: "written", speaker: "me", ts: 1000, text: "zeppelin under the bed" })!.id;
  p.store.setPrivate(secret, true);
  assert.equal((await p.call("GET /api/state")).engine, "none");
  await p.call("POST /api/keys", { service: "claude", key: KEY.claude, month: 5 * DOLLAR, day: null });
  const s = await p.call("GET /api/state");
  assert.equal(s.engine, "key:claude");
  assert.equal(s.keys.claude.last4, KEY.claude.slice(-4)); assert.equal(s.keys.claude.kept, true); assert.deepEqual(s.lent, []);
  await p.call("POST /api/view", { screen: "brain", entry: secret }).catch(() => {});
  assert.equal(words(await p.ask("Please remember that the lemon tree needs water on Fridays")), "Kept it.");
  assert.ok(p.store.search("lemon", {} as any, 5), "it is in the phone's own notes");
  assert.equal(words(await p.ask("Hi")), "Hello.");
  assert.ok(p.services.seen.every((x) => !JSON.stringify(x.body ?? "").includes("zeppelin")), "nothing private is sent");
  assert.ok(prompt(p.services.seen.at(-1)!).includes("Kept it."), "it remembers what was said");
  // The key is with Android and in the request, and nowhere else.
  const everywhere = JSON.stringify([await p.call("GET /api/state"), p.events, p.store.all("SELECT * FROM phone_kv"), p.store.all("SELECT * FROM settings")]) + Buffer.from(await pack(p.store)).toString("latin1");
  assert.ok(!everywhere.includes(KEY.claude));
  // Closed and opened again, the key and the count are still there.
  const spent = (await p.call("GET /api/state")).keys.claude.spentMonth, again = await phone(() => ({ text: "Hello." }), { store: p.store, droid: p.droid });
  assert.ok(spent > 0);
  await until(async () => (await again.call("GET /api/state")).keys.claude, "the key is found again");
  assert.equal((await again.call("GET /api/state")).keys.claude.spentMonth, spent); assert.equal((await again.call("GET /api/state")).engine, "key:claude");
  await again.call("POST /api/keys/drop", { service: "claude" });
  assert.deepEqual(p.droid.kept, {});
  assert.equal((await again.call("GET /api/state")).engine, "none");
});

test("once an entry is private, no answer that was given before goes to any AI, and taking something back changes nothing", async () => {
  const p = await phone((s) => (prompt(s).includes("Where") ? { text: "Under the blue flowerpot." } : { text: "Hello." })), id = p.store.add({ source: "written", speaker: "me", ts: 1000, text: "The spare key is under the blue flowerpot." })!.id;
  for (const s of ["claude", "chatgpt"] as const) await p.call("POST /api/keys", { service: s, key: KEY[s], month: 5 * DOLLAR, day: null });
  const sent = () => prompt(p.services.asked().at(-1)!);
  await p.ask("Where is my spare key?", "key:claude");
  await p.call("POST /api/act", { name: "remember", args: { text: "The lemon tree needs water on Fridays" } });
  await p.call("POST /api/undo", { record: "mine" });
  assert.equal(p.store.all("SELECT 1 FROM entries WHERE private = 2").length, 1);
  await p.ask("Hello", "key:chatgpt");
  assert.match(sent(), /flowerpot/, "another AI goes on from what was said");
  await p.call("POST /api/entry", { id, do: "private", on: true });
  p.services.plans.push({ status: 401 });
  await p.ask("Hi", "key:claude");
  for (const s of ["chatgpt", "claude"]) { await p.ask("Good morning", `key:${s}`); assert.doesNotMatch(sent(), /flowerpot|spare key/); }
});

test("on a phone the sample and the own record know nothing of each other's chat", async () => {
  const p = await phone((s) => (prompt(s).includes("Where") ? { text: "Under the blue flowerpot." } : { text: "The sample says hello." })), sent = () => prompt(p.services.asked().at(-1)!);
  await p.call("POST /api/keys", { service: "claude", key: KEY.claude, month: 5 * DOLLAR, day: null });
  await p.ask("Where is my spare key?");
  await p.call("POST /api/setting", { key: "sample", value: "on" });
  await p.ask("Hello there");
  assert.doesNotMatch(sent(), /flowerpot|spare key/);
  // A file of your own leads back to your own record.
  await p.call("POST /api/file", { name: "a.txt", ts: 1000, bytes: strToU8("Lemon tea with honey helps.") });
  assert.equal((await p.call("GET /api/state")).record, "mine");
  await p.ask("Good morning");
  assert.doesNotMatch(sent(), /The sample says hello|Hello there/);
});

test("on a phone too, nothing goes over the limit, and it says so where the limit can be raised", async () => {
  const p = await phone(() => ({ text: "Hello." }));
  await p.call("POST /api/keys", { service: "chatgpt", key: KEY.chatgpt, month: 1000, day: null });
  const [no] = await p.ask("Hi");
  assert.match(no.error, /^This was not sent\./); assert.equal(no.limit, "chatgpt");
  assert.equal(p.services.asked().length, 0);
  await p.call("POST /api/keys/set", { service: "chatgpt", month: 5 * DOLLAR });
  assert.equal(words(await p.ask("Hi")), "Hello.");
  // An amount can look like one of the phone's own numbers.
  p.store.run("UPDATE phone_kv SET value = ? WHERE key = 'map'", JSON.stringify([[LOCAL + 5, 12]]));
  const q = await phone(() => ({ text: "Hello." }), { store: p.store, droid: p.droid });
  await until(async () => (await q.call("GET /api/state")).keys.chatgpt, "the key is found again");
  await q.call("POST /api/keys/set", { service: "chatgpt", month: LOCAL + 5 });
  assert.equal((await q.call("GET /api/state")).keys.chatgpt.month, LOCAL + 5);
});

test("Stop on a phone ends the request with Android, and a cut answer says so", async () => {
  const p = await phone((s) => (prompt(s).includes("cut") ? { text: "half", cut: true } : prompt(s).includes("go on") ? { text: "Five." } : { text: "one two three four", hang: true }));
  await p.call("POST /api/keys", { service: "gemini", key: KEY.gemini, month: 5 * DOLLAR, day: null });
  const long = p.ask("long");
  await until(() => p.services.asked().length, "the request");
  await p.call("POST /api/chat/stop");
  assert.match((await long).find((d) => d.error).error, /Stopped/);
  assert.ok(p.droid.asked.some(([w]) => w === "halt"));
  await p.ask("go on");
  assert.match(prompt(p.services.asked().at(-1)!), /long/, "it knows what the stopped question was");
  assert.match((await p.ask("cut")).find((d) => d.error).error, /Google|Gemini/);
});

test("an answer about the sample changes nothing in the person's own record", async () => {
  const store = new Store(":memory:");
  for (const n of [1, 2, 3, 4, 5]) store.add({ source: "written", speaker: "me", ts: Date.now(), text: `My own thought ${n}.` });
  store.setSetting("sample", "on");
  let asked = 0;
  const p = await phone(() => (asked++ ? { text: "Done." } : { calls: [{ name: "correct_entry", args: { id: "e5", text: "Written over" } }], slow: 300 }), { store });
  await p.call("POST /api/keys", { service: "claude", key: KEY.claude, month: 5 * DOLLAR, day: null });
  const answer = p.ask("Reword that one", "key:claude");
  await until(() => asked, "the request");
  await p.call("POST /api/setting", { key: "sample", value: "off" });
  assert.ok((await answer).some((d) => d.error));
  assert.equal(store.entry(5)!.text, "My own thought 5.");
});

test("a second question while the first is being answered is refused to the one who asks it", async () => {
  const p = await phone(() => ({ text: "Done.", slow: 300 }));
  await p.call("POST /api/keys", { service: "claude", key: KEY.claude, month: 5 * DOLLAR, day: null });
  const first = p.ask("How are you?"), from = p.events.length; await new Promise((r) => setTimeout(r, 100));
  await assert.rejects(p.call("POST /api/chat", { text: "And now?", engine: "key:claude" }), /Still answering/);
  await first; assert.equal(p.events.slice(from).filter((e) => e.type === "chat" && e.data.done).length, 1, "the window hears of one end only");
});

test("a phone by itself finds connections with its key", async () => {
  const p = await phone((s) => {
    const t = prompt(s);
    if (t.includes("Name the two subjects")) return { json: { a: { name: "Slavery", words: ["plantation"] }, b: { name: "AI", words: [] } } };
    const [a, b] = t.split('Entries about \\"').slice(1).map((x) => [...x.matchAll(/(?:^|\\n)(\d+) \(/g)].map((m) => +m[1]));
    return { json: { say: "Both ask who keeps the profit.", real: true, a: [a[0]], b: [b[0]], questions: ["Who shared in the profit?"] } };
  });
  const add = (folder: string, text: string) => p.store.change("You", "x", () => p.store.add({ ts: Date.now(), source: "written", kind: "note", speaker: "me", text, folderId: p.store.findFolder(folder)?.id ?? p.store.makeFolder(folder, "You") } as any));
  add("Slavery", "Who kept the profit from the harvest on a plantation?"); add("Slavery", "Plantation owners said machinery would mean less labour."); add("Slavery", "Abolition took decades of petitions.");
  add("AI", "Who will keep the profit when a model does the harvest of data?"); add("AI", "Does new machinery mean less labour?"); add("AI", "Transformers need graphics cards.");
  await p.call("POST /api/keys", { service: "openrouter", key: KEY.openrouter, month: 5 * DOLLAR, day: null });
  await p.call("POST /api/next/think", { doing: "ask", key: "", ask: "What do slavery and AI have in common?" });
  await until(() => p.events.some((e) => e.type === "next" && e.data.job === null), "the connection");
  assert.equal(p.events.find((e) => e.type === "next" && e.data.error)?.data.error, undefined);
  const { asked } = await p.call("GET /api/next");
  assert.equal(asked[0].told.say, "Both ask who keeps the profit."); assert.equal(asked[0].told.by, "OpenRouter");
});

test("numbers wait to change until the phone's own AI is done looking", async () => {
  const store = new Store(":memory:"), day = 86_400_000;
  new Replica(store).follow("a computer");
  let left: Promise<unknown> | undefined;
  const p = await phone((s) => {
    if (prompt(s).includes("Check each one")) return { json: { pairs: [{ number: 1, kind: "changed", first: "I want to move to the countryside next year", later: "I no longer want to move to the countryside", about: "moving", change: "You stay in town now." }] } };
    left ??= p.call("POST /api/main/leave");
    return { json: { pairs: [{ first: 1, later: 2, about: "moving" }] }, slow: 300 };
  }, { store });
  const ids = [["I want to move to the countryside next year.", 40], ["I no longer want to move to the countryside.", 1]].map(([text, ago]) => store.add({ source: "written", speaker: "me", ts: Date.now() - +ago * day, text: String(text) })!.id);
  assert.ok(ids.every(isLocal));
  await p.call("POST /api/keys", { service: "claude", key: KEY.claude, month: 5 * DOLLAR, day: null });
  await p.call("POST /api/next/think", { doing: "swings", key: "" });
  await until(() => p.events.some((e) => e.type === "next" && e.data.job === null), "the end");
  await left;
  const found = swings(store);
  assert.equal(found.length, 1);
  assert.ok(!isLocal(found[0].then.id) && !isLocal(found[0].now.id));
});

test("Android's list of addresses is the same as everybody's", () => {
  const java = readFileSync(new URL("../phone/android/src/app/dotmind/Ask.java", import.meta.url), "utf8");
  for (const s of ORDER) {
    const line = java.split("\n").find((l) => l.includes(`"${s}", new String[]`))!, a = SERVICES[s];
    assert.deepEqual([...line.matchAll(/"([^"]+)"/g)].slice(1).map((m) => m[1]).sort(), [a.host, a.check, a.ask, ...(a.list ? [a.list] : [])].sort(), s);
  }
  assert.ok(java.includes("setInstanceFollowRedirects(false)"));
});

test("the whole program on a computer: a key goes in, answers, holds its limit, and turns up nowhere", async () => {
  const sorts = (s: Seen): Plan => {
    const t = (JSON.stringify(s.body.messages) ?? "").replaceAll("\\n", "\n");
    if (t.includes("Chats waiting:")) return { json: { folders: ["Boats"] } };
    if (t.includes("\nChats:\n")) return { json: { chats: [...t.matchAll(/^(\d+)\. /gm)].map((m) => ({ n: +m[1], folder: "Boats" })) } };
    if (s.body.output_config?.format) return { json: { notes: [{ title: "Boats", lines: [{ text: "You are building boats.", entries: [+t.match(/^(\d+) person/m)![1]] }] }] } };
    return { text: "Two notes are about it." };
  };
  const services = await standIn(sorts), home = mkdtempSync(join(tmpdir(), "dotmind-keys-")), port = 30000 + Math.floor(Math.random() * 16000);
  const seed = new Store(join(home, "record.db"));
  seed.setSetting("greeted", "on"); seed.add({ source: "written", speaker: "me", ts: Date.now(), text: "The garden gate squeaks." });
  const chat = (n: number) => ({ uuid: `b${n}`, name: `Boat ${n}`, created_at: "2026-02-01T10:00:00Z", chat_messages: ["How do I seal the hull?", "With epoxy."].map((text, i) => ({ uuid: `b${n}-${i}`, sender: i ? "assistant" : "human", text: `${text} ${n}`, created_at: `2026-02-01T10:0${i}:00Z` })) });
  takeFile(seed, "e.zip", Buffer.from(zipSync({ "conversations.json": strToU8(JSON.stringify([1, 2, 3].map(chat))) })));
  seed.close();
  const env = { SystemRoot: process.env.SystemRoot, TEMP: home, TMP: home, PATH: "", HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, MINDSPECK_STAND_IN: services.url } as any;
  let child = spawn(process.execPath, ["server/main.ts", "--home", home, "--port", String(port)], { cwd: fileURLToPath(new URL("..", import.meta.url)), stdio: ["ignore", "pipe", "pipe"], env }), out = "";
  for (const s of [child.stdout, child.stderr]) s!.on("data", (d) => { out += d; });
  const off = new AbortController();
  const call = async (path: string, body?: object) => { const r = await fetch(`http://127.0.0.1:${port}/api/${path}`, body && { method: "POST", headers: { "content-type": "application/json", "x-dotmind": "1" }, body: JSON.stringify(body) }); return (await r.json()) as any; };
  try {
    await until(() => call("state").then(() => true, () => false), "the server");
    let heard = "";
    void fetch(`http://127.0.0.1:${port}/api/events`, { signal: off.signal }).then(async (r) => { for await (const c of r.body!) heard += Buffer.from(c).toString(); }).catch(() => {});
    assert.match((await call("keys", { service: "claude", key: "sk-ant-not-a-real-one", month: 5 * DOLLAR, day: null })).error, /Anthropic/);
    assert.deepEqual(await call("keys", { service: "claude", key: KEY.claude, month: 5 * DOLLAR, day: null }), {});
    let s = await call("state");
    assert.equal(s.engine, "key:claude"); assert.equal(s.keys.claude.last4, KEY.claude.slice(-4)); assert.equal(s.keys.claude.kept, false, "nothing locks keys away here, so it is not written down");
    // A model on this computer may read, and what it was told stays there while reading is off.
    await call("chat", { text: "find squeaks", engine: "some:latest" });
    await until(() => heard.includes('"done":true'), "the plain command");
    heard = "";
    await call("chat", { text: "What about the garden?", engine: s.engine });
    await until(() => heard.includes('"done":true'), "the answer");
    assert.doesNotMatch(prompt(services.asked()[0]), /squeaks/);
    assert.equal([...heard.matchAll(/"text":"([^"]*)"/g)].map((m) => m[1]).join(""), "Two notes are about it.");
    s = await call("state");
    assert.ok(s.keys.claude.spentMonth > 0 && s.keys.claude.spentDay === s.keys.claude.spentMonth);
    await call("entry", { id: 1, do: "private", on: true });
    heard = "";
    await call("chat", { text: "Good morning", engine: s.engine });
    await until(() => heard.includes('"done":true'), "the next answer");
    assert.doesNotMatch(prompt(services.asked().at(-1)!), /Two notes are about it|the garden/, "an answer about what is private now is not sent again");
    await call("keys/set", { service: "claude", month: 10 });
    const sent = services.asked().length;
    heard = "";
    await call("chat", { text: "And the gate?", engine: s.engine });
    await until(() => heard.includes('"done":true'), "the refusal");
    assert.match(heard, /This was not sent/); assert.match(heard, /"limit":"claude"/);
    const early = await call("arrange", {});
    assert.match(early.error, /This was not sent\./); assert.equal(early.limit, "claude");
    assert.equal(services.asked().length, sent);
    await call("keys/set", { service: "claude", month: 5 * DOLLAR });
    const sorted = await call("arrange", {});
    assert.equal(sorted.sorted, 3); assert.deepEqual(sorted.made, ["Boats"]);
    const mcp = JSON.stringify(await call("tool", { agent: "Codex", name: "look_around", args: {} }));
    for (const t of [heard, mcp, out, JSON.stringify(await call("state"))]) assert.ok(!t.includes(KEY.claude) && !t.includes("not-a-real-one"));
  } finally {
    off.abort(); child.kill();
    await new Promise((r) => (child.exitCode === null && child.signalCode === null ? child.on("exit", r) : r(0)));
    await services.close();
  }
  const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : statSync(join(dir, n)).isFile() ? [join(dir, n)] : []));
  for (const f of files(home)) assert.ok(!readFileSync(f).includes(KEY.claude), f);
  rmSync(home, { recursive: true, force: true });
});
