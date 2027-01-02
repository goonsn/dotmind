/** The window's own memory, without a browser: what it asks for is answered here and what it hears is said by hand. */
import assert from "node:assert/strict";
import { after, test } from "node:test";

const g = globalThis as any, kept = new Map<string, string>(), anything = (): any => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => "" : anything()), apply: () => anything(), set: () => true });
const srv = { record: "mine", refuse: "" }, posts: string[] = [];
let line: any;
g.window = g; g.innerWidth = 1400; g.document = anything(); g.location = { hash: "", reload() {} };
g.addEventListener = () => {}; g.matchMedia = () => ({ matches: false, addEventListener() {} });
for (const s of ["localStorage", "sessionStorage"]) Object.defineProperty(g, s, { configurable: true, value: Object.create({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k), key: () => null, length: 0 }) });
g.EventSource = class { h: Record<string, ((e: { data: string }) => void)[]> = {}; constructor() { line = this; } addEventListener(t: string, f: () => void) { (this.h[t] ??= []).push(f); } close() {} };
g.fetch = async (u: string, o?: { body?: string }) => {
  const p = u.replace("/api/", ""); if (o?.body) posts.push(p);
  if (p === "chat" && srv.refuse) return Response.json({ error: srv.refuse }, { status: 400 });
  return Response.json(p === "state" ? { record: srv.record, ownCount: 1, folders: [], notes: [], changes: [], rules: [], view: { screen: "brain", filter: {} }, live: {}, look: "", sight: "", spaces: "", groups: {}, greeted: true, engine: "none" }
    : p === "brain" ? { ids: [], folder: [], ts: [], speaker: [], thread: [], source: [], tags: [], size: [] } : {});
};
const hear = (type: string, data: object) => line.h[type].forEach((f: any) => f({ data: JSON.stringify(data) })), nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
const { ask, get, start } = await import("../web/src/store.ts");
start(); await nap(100);
after(() => setTimeout(() => process.exit(), 200).unref());

test("an answer about the record that was open before never ends up in the next one", async () => {
  ask("first"); hear("chat", { id: 11, text: "about mine" });
  srv.record = "sample"; hear("changed", {}); await nap(250);
  assert.equal(get().server!.record, "sample"); assert.deepEqual(get().chat, []); assert.ok(posts.includes("chat/stop"));
  ask("second"); assert.deepEqual(get().chat, [], "it waits in the box while the old answer ends");
  for (const d of [{ text: " and more" }, { error: "Stopped." }, { done: true }]) hear("chat", { id: 11, ...d });
  assert.deepEqual(get().chat, []);
  ask("second"); hear("chat", { id: 12, text: "about the sample" }); hear("chat", { id: 12, done: true });
  assert.deepEqual(get().chat.map((m) => m.text), ["second", "about the sample"]); assert.equal(get().busy, false);
});

test("a question that is refused says why", async () => {
  srv.refuse = "Your AI is still answering. Try again in a moment.";
  ask("third"); await nap(30);
  const last = get().chat.at(-1)!; assert.equal(last.error, srv.refuse); assert.ok(last.done && !get().busy);
  srv.refuse = "";
});
