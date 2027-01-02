import assert from "node:assert/strict";
import { test } from "node:test";
import { type Change, type Mind, apply, find, nexts, research, think } from "../server/next.ts";
import { core } from "../server/core.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";

const DAY = 86_400_000, T = Date.UTC(2026, 10, 1);
/** Two subjects that share harvest, plantation and machinery, a third that shares nothing, and a secret. */
function filled() {
  const s = new Store(":memory:"), id: Record<string, number> = {};
  const add = (folder: string | null, name: string, text: string, day: number) => {
    id[name] = s.change("You", "x", () => s.add({ ts: T + day * DAY, source: "written", kind: "note", speaker: "me", text, folderId: folder ? s.findFolder(folder)?.id ?? s.makeFolder(folder, "You") : null } as any))!.out!.id;
  };
  add("Slavery", "s1", "Plantation owners said the cotton gin machinery would mean less forced labour. Demand for enslaved workers grew instead.", 0);
  add("Slavery", "s2", "Who kept the profit from the harvest on a plantation?", 1);
  add("Slavery", "s3", "Abolition took decades of petitions.", 2);
  add("AI", "a1", "Does new machinery like this really mean less labour, or does demand for workers grow?", 5);
  add("AI", "a2", "Who will keep the profit when a model does the harvest of data?", 6);
  add("AI", "a3", "Transformers need graphics cards.", 7);
  add("Cooking", "c1", "Salt the aubergine first.", 3); add("Cooking", "c2", "Rest the dough overnight.", 4); add("Cooking", "c3", "Toast the cumin seeds.", 5);
  add("AI", "secret", "Plantation profit harvest machinery, a private thought.", 8);
  s.setPrivate(id.secret, true);
  return { s, id };
}
/** A stand-in that answers from the numbers it was sent. */
const mind = (more: Partial<Mind> = {}) => {
  const asked: { prompt: string; web?: boolean; system: string }[] = [];
  const m: Mind = { name: "Claude", web: true, think: async (q) => {
    asked.push(q);
    if (q.web) return { answer: "Yes, often.", sources: [{ title: "A page", url: "https://example.org/a" }, { title: "Bad", url: "javascript:alert(1)" }] };
    if (q.prompt.includes("Name the two subjects")) return { a: { name: "Slavery", words: ["plantation"] }, b: { name: "AI", words: [] } };
    const [a, b] = q.prompt.split('Entries about "').slice(1).map((p) => [...p.matchAll(/^(\d+) \(/gm)].map((x) => +x[1]));
    return { say: "Both ask who keeps the profit.", real: true, a: [a[0], b[0], 999999], b: [b[0]], questions: ["Did machinery reduce labour?", "Who shared in the profit?"] };
  }, ...more };
  return { m, asked };
};
const doing = (s: Store) => (c: Change) => apply(s, c);

test("nothing is listed that nobody asked for, however many words two subjects share", async () => {
  const { s } = filled();
  assert.deepEqual(await nexts(s), { asked: [], found: [] });
  const old = new Store(":memory:"); fillSample(old);
  assert.deepEqual(await nexts(old), { asked: [], found: [] });
});

test("an AI looks for connections by itself, and keeps only what the entries on both sides show", async () => {
  const { s, id } = filled(), prompts: string[] = [], steps: any[] = [];
  const m: Mind = { name: "Claude", web: true, think: async (q) => {
    prompts.push(q.prompt);
    if (q.prompt.includes('"pairs"')) return { pairs: [
      { a: "cooking", b: "AI", idea: "Both need patience.", look_a: ["dough"], look_b: ["transformers"] }, { a: "Slavery", b: "Nothing", idea: "x", look_a: [], look_b: [] },
      { a: "Slavery", b: "AI", idea: "Who keeps the profit.", look_a: ["profit"], look_b: ["profit"] }, { a: "AI", b: "Slavery", idea: "again", look_a: [], look_b: [] }] };
    const of = (name: string) => [...q.prompt.split(`Entries about "${name}"`)[1].split("Entries about")[0].matchAll(/^(\d+) \(/gm)].map((x) => +x[1]);
    if (q.prompt.includes('"Cooking"')) return { say: "They share nothing.", real: false, a: [], b: [], questions: [] };
    return { say: "Both ask who keeps the profit.", real: true, a: [of("Slavery")[0]], b: [of("AI")[0]], questions: ["Who shared in the profit?"] };
  } };
  const at = (o: any) => steps.push(o), key = await think(s, { doing: "search", key: "" }, m, doing(s), () => assert.fail("it opens nothing"), at);
  assert.equal(prompts.length, 3);
  assert.ok(prompts.every((p) => !p.includes("private thought")));
  assert.ok(prompts[2].includes("Who keeps the profit."));
  const { asked, found } = await nexts(s);
  assert.equal(asked.length, 0);
  assert.deepEqual(found.map((l) => l.key), [key]);
  assert.equal(found[0].told!.say, "Both ask who keeps the profit.");
  assert.ok(found[0].fresh && found[0].ties.length === 1 && found[0].a.entries.length === 1);
  assert.deepEqual(steps.at(-1).steps.map((t: any) => [t.a.name, t.b.name, t.real]), [["Cooking", "AI", false], ["Slavery", "AI", true]]);
  assert.ok(steps[0].reads === 3 && steps[0].steps.length === 0);
  // The next search passes over all of it, and says so when that leaves nothing.
  assert.equal(await think(s, { doing: "search", key: "" }, m, doing(s), () => {}, at), "");
  assert.equal(prompts.length, 4);
  assert.match(prompts[3], /Leave out these.*(Slavery and AI|AI and Slavery)/);
  apply(s, { do: "saw", key }); assert.equal((await nexts(s)).found[0].fresh, false);
  s.setPrivate(id.s2, true); s.setPrivate(id.s1, true);
  assert.equal((await nexts(s)).found.length, 0);
});

test("an idea without an entry on both sides is not kept, and one subject is not enough", async () => {
  const { s } = filled(), m = mind({ think: async (q) => (q.prompt.includes('"pairs"') ? { pairs: [{ a: "Slavery", b: "AI", idea: "x", look_a: [], look_b: [] }] } : { say: "Surely.", real: true, a: [], b: [999], questions: [] }) }).m;
  assert.equal(await think(s, { doing: "search", key: "" }, m, doing(s), () => {}), "");
  assert.equal((await nexts(s)).found.length, 0);
  await assert.rejects(think(new Store(":memory:"), { doing: "search", key: "" }, m, () => {}, () => {}), /not enough notes/);
});

test("two subjects can be asked for by name, also when one is no project", async () => {
  const { s } = filled();
  const k = await find(s, { a: "Slavery", b: "dough" });
  apply(s, { do: "put", link: k });
  const { asked } = await nexts(s);
  assert.equal(asked[0].b.name, "dough");
  assert.equal(asked[0].b.entries.length, 1);
  await assert.rejects(find(s, { a: "AI", b: "ai" }), /two different/);
  await assert.rejects(find(s, { a: "AI", b: "zeppelin" }), /Nothing in your record is about zeppelin/);
  const both = await find(s, { ask: "Is there a link between slavery and AI?" });
  assert.deepEqual([both.a.name, both.b.name], ["Slavery", "AI"]);
});

test("a short name doesn't match the start of other words", async () => {
  const s = new Store(":memory:"), add = (text: string) => s.add({ ts: T, source: "written", kind: "note", speaker: "me", text } as any);
  s.change("You", "x", () => { add("The airport was full of airplanes"); add("AI writes my emails"); add("Slavery and who profits"); });
  apply(s, { do: "put", link: await find(s, { a: "AI", b: "slavery" }) });
  const { asked: [l] } = await nexts(s);
  assert.deepEqual(l.a.entries.map((e) => e.text), ["AI writes my emails"]);
});

test("an AI explains it from the entries, never sees a private one, and can't cite what it wasn't given", async () => {
  const { s, id } = filled(), { m, asked } = mind(), heard: string[] = [];
  const key = await think(s, { doing: "ask", key: "", ask: "What do slavery and AI have in common?" }, m, doing(s), (k) => heard.push(k));
  assert.deepEqual(heard, [key]);
  assert.ok(asked.every((q) => !q.web && !q.prompt.includes("private thought")));
  const { asked: [l] } = await nexts(s);
  assert.equal(l.told?.say, "Both ask who keeps the profit.");
  assert.equal(l.next.length, 2);
  assert.ok(![...l.a.entries, ...l.b.entries].some((e) => e.id === 999999));
  const cited = l.a.entries[0].id;
  // What it said about an entry goes when that entry goes private.
  s.setPrivate(cited, true);
  assert.equal((await nexts(s)).asked[0]?.told, undefined);
  assert.ok(id.s1);
});

test("looking something up sends the question and no entries, and keeps only real addresses", async () => {
  const { s } = filled(), { m, asked } = mind(), { key } = await find(s, { a: "Slavery", b: "AI" });
  apply(s, { do: "put", link: await find(s, { a: "Slavery", b: "AI" }) });
  await think(s, { doing: "tell", key }, m, doing(s), () => {});
  await think(s, { doing: "research", key, q: "Did machinery reduce labour?" }, m, doing(s), () => {});
  const last = asked.at(-1)!;
  assert.ok(last.web && !last.prompt.includes("enslaved") && !last.prompt.includes("cotton gin"));
  const l = (await nexts(s)).asked[0], q = l.next.find((n) => n.found)!;
  assert.deepEqual(q.found!.sources, [{ title: "A page", url: "https://example.org/a" }]);
  // Explaining again keeps what was looked up.
  await think(s, { doing: "tell", key }, m, doing(s), () => {});
  assert.ok((await nexts(s)).asked[0].next.some((n) => n.found));
  await assert.rejects(research(s, key, "Who shared in the profit?", { ...m, web: false }), /needs Claude or Gemini/);
});

test("what an AI finds while the window shows the sample is kept in the record it looked through", async () => {
  const { s } = filled(), sample = new Store(":memory:"), sent: any[] = [], handed: string[] = [];
  let shown = s, tell!: (c: Change) => void, done!: (key: string) => void;
  const at = core({ store: () => shown, mine: s, send: (type, data) => sent.push([type, data]), keep: (path, _body, run) => { handed.push(path); return run(); }, think: (_a, o) => { tell = o.change; return { done: new Promise((ok) => { done = ok; }), stop: () => {} }; } });
  await at.routes["POST /api/next/think"]({ doing: "search" });
  shown = sample; sent.length = 0;
  const link = await find(s, { a: { name: "Slavery", words: [] }, b: { name: "AI", words: [] } });
  tell({ do: "put", link }); done(link.key); await new Promise((r) => setTimeout(r));
  assert.deepEqual([(await nexts(s)).found.length + (await nexts(s)).asked.length, (await nexts(sample)).found.length, handed], [1, 0, ["next"]]);
  // The window hears that it is over, and nothing of what was found in the other record.
  assert.deepEqual(sent, [["next", { job: null }]]);
});
