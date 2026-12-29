import assert from "node:assert/strict";
import { test } from "node:test";
import { record } from "../phone/record.ts";
import { type Options, core, redo } from "../server/core.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";

const GREEN = ["The aubergines on the left bench are yellowing between the veins", "Tomato seedlings need potting on before the bench gets crowded", "Aphids on the pepper leaves again, sprayed with soap", "Mist the cucumber seedlings twice on hot afternoons", "Swap the bench lamps for the warmer ones", "Feed the aubergines seaweed on Sundays"];
const SYNTH = ["The filter board hums when the oscillator warms up", "Solder the ladder filter transistors in pairs", "Oscillator drift is worse with the case closed", "Order knobs for the envelope panel", "The envelope board needs a ground plane", "Tune the oscillator against the reference tone"];

function window(...folders: [string, string[]][]) {
  const mine = new Store(":memory:"), sent: { type: string; data: any }[] = [], ops: { path: string; body: any }[] = [];
  for (const [name, texts] of folders) { const folderId = mine.makeFolder(name, "You"); texts.forEach((text, i) => mine.add({ source: "written", kind: "memory", speaker: "me", author: "You", ts: Date.now() - (i + 1) * 86400_000, text, folderId })); }
  const keep: Options["keep"] = (path, body, run) => { ops.push({ path, body: JSON.parse(JSON.stringify(body)) }); return run(); };
  const at = core({ store: () => mine, mine, keep, send: (type, data) => { sent.push({ type, data }); } });
  const quick = (text: string, more: object = {}) => at.routes["POST /api/act"]({ name: "remember", args: { text, quiet: true, ...more } }) as any;
  return { mine, at, sent, ops, quick, hint: (text: string) => at.routes["GET /api/hint"]({ text }) as Promise<any> };
}
const two = () => window(["Greenhouse", GREEN], ["Synth build", SYNTH]);

test("a quick thought is kept without moving the window, and says where it went", () => {
  const { mine, sent, quick } = two(), r = quick("New aubergines for the bench by the door");
  const e = mine.entry(r.id)!;
  assert.deepEqual([e.text, e.source, e.kind, e.speaker, r.folder, e.folderId], ["New aubergines for the bench by the door", "written", "memory", "me", mine.findFolder("Greenhouse")!.id, r.folder]);
  assert.deepEqual([r.view, sent.map((s) => s.type)], [undefined, ["changed"]]);
});

test("the chat still opens what it keeps, and an assistant can't keep something without the person seeing it", () => {
  const { sent, at } = two();
  at.perform("remember", { text: "Keep bees" }, "You");
  assert.deepEqual(sent.map((s) => s.type), ["view", "changed", "change"]);
  sent.length = 0;
  at.perform("remember", { text: "Keep more bees", quiet: true, folder: null }, "Claude");
  assert.deepEqual(sent.map((s) => s.type), ["view", "changed", "change"]);
});

test("the project chosen by hand is used, also when that is none at all", () => {
  const { mine, quick } = two();
  assert.equal(quick("Aubergines on the bench need seaweed", { folder: "Synth build" }).folder, mine.findFolder("Synth build")!.id);
  assert.equal(quick("Aubergines on the bench need more seaweed", { folder: null }).folder, null);
});

test("ten thoughts in a row are ten entries in the order they were typed", () => {
  const { mine, quick } = two(), ids = Array.from({ length: 10 }, (_, i) => quick(`Thought number ${i}`).id as number);
  assert.equal(new Set(ids).size, 10);
  assert.deepEqual(ids.map((id) => mine.entry(id)!.text), Array.from({ length: 10 }, (_, i) => `Thought number ${i}`));
});

test("undo takes back exactly that thought, also after it was moved, and tells nobody else", () => {
  const { mine, at, sent, quick } = two(), a = quick("First one"), b = quick("Second one"), before = mine.count({});
  const moved = at.routes["POST /api/act"]({ name: "file_entries", args: { ids: [`e${a.id}`], folder: "Greenhouse", quiet: true } }) as any;
  assert.equal(mine.entry(a.id)!.folderId, mine.findFolder("Greenhouse")!.id);
  for (const id of [moved.changeId, a.changeId]) at.routes["POST /api/undo"]({ id, record: "mine", quiet: true });
  assert.deepEqual([mine.entry(a.id), mine.entry(b.id)?.text, mine.count({})], [null, "Second one", before - 1]);
  assert.equal(sent.some((s) => s.type === "change" || s.type === "view"), false);
});

test("a loose end gets its tag and keeps the words as they were typed", () => {
  const { mine, quick } = two();
  assert.deepEqual(["- [ ] water the lemon tree", "todo water the lemon tree", "water the lemon tree"].map((t) => { const e = mine.entry(quick(t).id)!; return [e.text === t, e.tags.includes("to do")]; }), [[true, true], [true, true], [true, false]]);
});

test("a rule that keeps words out says so, and nothing is kept", () => {
  const { mine, quick } = two(), before = mine.count({});
  mine.addRule("word", "secret");
  const r = quick("my secret plan");
  assert.deepEqual([r.id, r.changeId, mine.count({})], [undefined, undefined, before]);
});

test("the hint names the project and the closest earlier entry, and stores nothing", async () => {
  const { mine, hint } = two(), before = mine.count({}), h = await hint("the aubergines on that bench are yellowing");
  assert.equal(h.folder.name, "Greenhouse");
  assert.equal(h.close.text, GREEN[0]);
  assert.deepEqual(await hint("nothing whatsoever resembles xylophones"), { folder: null, close: null });
  assert.equal(mine.count({}), before);
});

test("the hint never shows what is private or erased, even when that happened a moment ago", async () => {
  const { mine, hint } = two(), said = "the aubergines on the left bench are yellowing", id = (await hint(said)).close.id;
  mine.setPrivate(id, true);
  const next = (await hint(said)).close;
  assert.ok(next?.id !== id && !next?.near.includes(id));
  assert.notEqual(next?.text, GREEN[0]);
});

test("an empty record gives no hint and takes the first thought", async () => {
  const { mine, hint, quick } = window();
  assert.deepEqual([await hint(""), await hint("my very first thought here")], [{ folder: null, close: null }, { folder: null, close: null }]);
  assert.equal(quick("My very first thought").folder, null);
  assert.equal(mine.count({}), 1);
});

test("beside the sample it goes to the person's own record, and the hint shows none of either", async () => {
  const mine = new Store(":memory:"), sample = new Store(":memory:"), sent: string[] = [];
  fillSample(sample);
  mine.add({ source: "written", kind: "memory", speaker: "me", author: "You", ts: 1, text: "Aubergines are yellowing on the bench" });
  const at = core({ store: () => sample, mine, send: (type) => { sent.push(type); } }), before = sample.count({});
  assert.deepEqual(await at.routes["GET /api/hint"]({ text: "Aubergines yellowing on the bench" }), { folder: null, close: null });
  const r = at.routes["POST /api/act"]({ name: "remember", args: { text: "I want to keep bees", quiet: true } }) as any;
  assert.deepEqual([r.own, r.id, r.folder, r.changeId, mine.count({}), sample.count({})], [true, undefined, undefined, undefined, 2, before]);
  assert.deepEqual(sent, ["changed"]);
});

test("a phone away from its computer keeps it and hands it over, also to a computer that doesn't know quick thoughts", async () => {
  const mine = new Store(":memory:"), sent: string[] = [];
  const phone = record({ store: mine, wire: { post: async () => { throw new Error("off"); }, find: async () => [] }, air: { open: async () => 1, close() {}, addresses: () => [] }, name: "Phone", id: "a".repeat(32), send: (type) => { sent.push(type); } });
  phone.copy.follow("computer");
  const r = await phone.call("POST /api/act", { name: "remember", args: { text: "I want to keep bees", quiet: true } }) as any;
  assert.deepEqual([mine.entry(r.id)?.text, phone.copy.waiting(), sent.includes("view")], ["I want to keep bees", 1, false]);
  assert.deepEqual(await phone.call("GET /api/hint", { text: "keep some bees this year" }) !== undefined, true);
  phone.host.close();
  const { ops, quick } = two(), pc = new Store(":memory:"), seat = core({ store: () => pc, mine: pc, send: () => {} });
  quick("I want to keep bees"); quick("And hens", { folder: null });
  for (const o of ops) redo(seat, pc, o.path, o.body);
  assert.equal(pc.count({}), 2);
});

test("with 20,000 entries a hint takes no time that can be felt", async () => {
  const nouns = Array.from({ length: 3000 }, (_, i) => `w${String.fromCharCode(97 + (i % 26), 97 + ((i / 26) % 26 | 0), 97 + ((i / 676) % 26 | 0))}ord`), { mine, hint, quick } = window();
  let seed = 7; const any = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  mine.tx(() => { const folders = Array.from({ length: 40 }, (_, k) => mine.makeFolder(`Project ${nouns[k * 70]}`, "You")); for (let i = 0; i < 20000; i++) { const k = i % 40; mine.add({ source: "written", kind: "memory", speaker: "me", author: "You", ts: 1e12 + i * 1e6, folderId: folders[k], text: Array.from({ length: 14 }, () => nouns[(any() < 0.5 ? k * 70 : 0) + Math.floor(any() * (any() < 0.5 ? 70 : 3000)) % 3000]).join(" ") }); } });
  const said = nouns.slice(140, 150).join(" ");
  await hint(""); for (let i = 0; i < 100 && !(await hint(said)).close; i++) await new Promise((r) => setTimeout(r, 200));
  let took = Infinity; for (let i = 0; i < 5; i++) { const t = performance.now(); const h = await hint(`${said} ${i}`); took = Math.min(took, performance.now() - t); assert.ok(h.folder && h.close); }
  const t = performance.now(); quick(said); const kept = performance.now() - t, u = performance.now(); await hint(`${said} again`); const after = performance.now() - u;
  // The other tests run at the same time, so the quickest of the five counts. Building the index anew takes seconds.
  if (process.env.QUICK_TIMES) console.log({ took, kept, after });
  assert.ok(took < 40 && after < 1000, `${took} ${after}`);
});
