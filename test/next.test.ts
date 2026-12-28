import assert from "node:assert/strict";
import { test } from "node:test";
import { type Change, type Mind, apply, find, nexts, research, think } from "../server/next.ts";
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

test("subjects that share unusual words are found without any AI, and the rest is left out", async () => {
  const { s, id } = filled(), { found, asked } = await nexts(s);
  assert.equal(asked.length, 0);
  assert.equal(found.length, 1);
  const [l] = found;
  assert.deepEqual([l.a.name, l.b.name].sort(), ["AI", "Slavery"]);
  assert.ok(l.fresh && l.ties.length >= 2 && !l.told);
  assert.ok(l.words.some((w) => ["profit", "harvest", "machinery", "labour", "demand"].includes(w)));
  assert.ok(![...l.a.entries, ...l.b.entries].some((e) => e.id === id.secret));
  for (const [i, j] of l.ties) assert.ok(l.a.entries[i] && l.b.entries[j]);
  apply(s, { do: "saw", key: l.key });
  assert.equal((await nexts(s)).found[0].fresh, false);
  apply(s, { do: "hide", key: l.key });
  assert.equal((await nexts(s)).found.length, 0);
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
  const { s } = filled(), { m, asked } = mind(), [{ key }] = (await nexts(s)).found;
  await think(s, { doing: "tell", key }, m, doing(s), () => {});
  await think(s, { doing: "research", key, q: "Did machinery reduce labour?" }, m, doing(s), () => {});
  const last = asked.at(-1)!;
  assert.ok(last.web && !last.prompt.includes("enslaved") && !last.prompt.includes("cotton gin"));
  const l = (await nexts(s)).found[0], q = l.next.find((n) => n.found)!;
  assert.deepEqual(q.found!.sources, [{ title: "A page", url: "https://example.org/a" }]);
  // Explaining again keeps what was looked up.
  await think(s, { doing: "tell", key }, m, doing(s), () => {});
  assert.ok((await nexts(s)).found[0].next.some((n) => n.found));
  await assert.rejects(research(s, key, "Who shared in the profit?", { ...m, web: false }), /needs Claude or Gemini/);
});

test("the sample has connections of its own", async () => {
  const s = new Store(":memory:"); fillSample(s);
  const { found } = await nexts(s);
  assert.ok(found.length >= 2, `${found.length} found`);
});
