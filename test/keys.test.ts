import assert from "node:assert/strict";
import { after, test } from "node:test";
import { DOLLAR, ORDER, type Service, SERVICES, amountOf, cost, most } from "../shared/keyed.ts";
import { type Ears, Purse, type Thread, eventsOf, hidden, routerPrice, strict } from "../server/keyed.ts";
import { Vault, type Seal, post } from "../server/keys.ts";
import { Ledger, type Notice, Over, doubt } from "../server/spend.ts";
import { Store } from "../server/store.ts";
import { KEY, standIn } from "./standin.ts";

const memory = (text = "") => ({ text, saves: 0, load() { return this.text; }, save(t: string) { this.text = t; this.saves++; } });
const at = (s: string) => () => new Date(s);
const cents = (n: number) => Math.round(n * DOLLAR / 100);
const book = (text = "", now = at("2027-01-02T12:00:00")) => { const disk = memory(text); return { disk, ledger: new Ledger(disk, now) }; };

// ---- the count ----

test("several requests at once can't slip past the limit together", () => {
  const { ledger } = book();
  ledger.set("claude", { month: cents(100), day: null });
  const held = [ledger.hold("claude", cents(40)), ledger.hold("claude", cents(40))];
  assert.throws(() => ledger.hold("claude", cents(40)), (e) => e instanceof Over && e.soon && e.limit === "claude");
  ledger.settle(held[0], cents(1));
  ledger.hold("claude", cents(40));
  assert.throws(() => ledger.hold("claude", cents(40)), Over);
  // Another service has a limit of its own.
  ledger.set("gemini", { month: cents(50), day: null });
  ledger.hold("gemini", cents(50));
});

test("a request waits while only others on their way are in front of it", async () => {
  const { ledger } = book();
  ledger.set("claude", { month: cents(100), day: null });
  const first = ledger.hold("claude", cents(80));
  let through = "";
  const second = ledger.room("claude", cents(80)).then((id) => (through = id));
  await new Promise((ok) => setTimeout(ok, 10));
  assert.equal(through, "");
  ledger.settle(first, cents(10));
  ledger.settle(await second, cents(30));
  await assert.rejects(ledger.room("claude", cents(80)), (e) => e instanceof Over && !e.soon);
  const off = new AbortController(), third = ledger.hold("claude", cents(50)), fourth = ledger.room("claude", cents(50), "", off.signal);
  off.abort();
  await assert.rejects(fourth, Over);
  ledger.settle(third, 0);
});

test("what was on its way when Mindspeck ended counts in full, on the day it was sent", () => {
  const { disk, ledger } = book("", at("2027-01-31T23:59:00"));
  ledger.set("claude", { month: cents(100), day: cents(50) });
  ledger.hold("claude", cents(40));
  // It is on the disk before anything is sent.
  assert.match(disk.text, /400000000/);
  const again = book(disk.text, at("2027-01-31T23:59:30")).ledger;
  assert.deepEqual(again.spent("claude"), { day: cents(40), month: cents(40), held: 0 });
  assert.throws(() => again.hold("claude", cents(20)), (e) => e instanceof Over && !e.soon);
  const later = book(disk.text, at("2027-02-01T00:01:00")).ledger;
  assert.deepEqual(later.spent("claude"), { day: 0, month: 0, held: 0 });
  later.hold("claude", cents(20));
});

test("the day and the month turn over, and a late answer belongs to the day it was asked", () => {
  let now = "2027-01-31T23:59:00";
  const ledger = new Ledger(memory(), () => new Date(now));
  ledger.set("chatgpt", { month: cents(100), day: cents(60) });
  const late = ledger.hold("chatgpt", cents(60));
  now = "2027-02-01T00:00:10";
  // It is still on its way, so it still holds its place.
  assert.throws(() => ledger.hold("chatgpt", cents(60)), (e) => e instanceof Over && e.soon);
  ledger.settle(late, cents(55));
  assert.deepEqual(ledger.spent("chatgpt"), { day: 0, month: 0, held: 0 });
  ledger.settle(ledger.hold("chatgpt", cents(60)), cents(60));
  assert.throws(() => ledger.hold("chatgpt", 1), /today/);
  now = "2027-02-02T09:00:00";
  assert.throws(() => ledger.hold("chatgpt", cents(41)), /this month/);
  ledger.hold("chatgpt", cents(40));
});

test("raising the limit lets the next one through, and no limit means none", () => {
  const { ledger } = book();
  ledger.set("gemini", { month: 0, day: null });
  assert.throws(() => ledger.hold("gemini", 1), Over);
  ledger.set("gemini", { month: cents(1), day: null });
  ledger.settle(ledger.hold("gemini", cents(1)), cents(1));
  assert.throws(() => ledger.hold("gemini", 1), Over);
  ledger.set("gemini", { month: "", day: null });
  ledger.hold("gemini", cents(100_000));
});

test("an unknown price can't be used with a limit in dollars", () => {
  const { ledger } = book();
  ledger.set("openrouter", { month: cents(500), day: null });
  assert.throws(() => ledger.hold("openrouter", null, "secretive"), /secretive/);
  ledger.set("openrouter", { month: null, day: null });
  assert.equal(ledger.settle(ledger.hold("openrouter", null)), null);
});

test("one notice at 80 %, and a new one only for a new limit or a new month", () => {
  let now = "2027-01-02T12:00:00";
  const disk = memory(), ledger = new Ledger(disk, () => new Date(now)), spend = (n: number) => ledger.settle(ledger.hold("claude", cents(n)), cents(n));
  ledger.set("claude", { month: cents(100), day: null });
  assert.equal(spend(79), null);
  assert.deepEqual(spend(1), { service: "claude", of: "month", spent: cents(80), limit: cents(100) });
  assert.equal(spend(5), null);
  assert.equal(new Ledger(disk, () => new Date(now)).settle("claude:x", 1), null);
  ledger.set("claude", { month: cents(200), day: null });
  assert.equal(spend(5), null);
  assert.equal(spend(80)?.spent, cents(170));
  now = "2027-02-02T12:00:00";
  assert.equal(spend(10), null);
  assert.equal(spend(150)?.of, "month");
});

test("a count that can't be read stops the key until a limit is set again", () => {
  const { ledger, disk } = book("{broken");
  for (const s of ORDER) assert.throws(() => ledger.hold(s, 1), Over);
  ledger.set("claude", { month: cents(5), day: null });
  ledger.hold("claude", 1);
  const again = book(disk.text).ledger;
  assert.throws(() => again.hold("gemini", 1), Over);
  again.hold("claude", 1);
  again.expect("gemini"); again.expect("claude");
  again.hold("claude", 1);
  const gone = book().ledger;
  gone.expect("chatgpt");
  assert.throws(() => gone.hold("chatgpt", 1), Over);
});

test("what is no amount is never taken for no limit", async () => {
  const { ledger, disk } = book();
  ledger.set("claude", { month: cents(5), day: null });
  for (const odd of [-1, NaN, Infinity, "5", undefined, {}, true]) assert.throws(() => ledger.set("claude", { month: odd, day: null }));
  assert.equal(ledger.limits("claude").month, cents(5));
  for (const [from, to] of [['"month":50000000', '"month":"x"'], ['"month":50000000,', ""], ['"days":{}', '"days":{"2027-01-02":null}'], ['"holds":{}', '"holds":{"claude:1":{"day":"2027-01-02"}}']]) {
    assert.ok(disk.text.includes(from));
    assert.throws(() => book(disk.text.replace(from, to)).ledger.hold("claude", 1), Over, to);
  }
  const { purse, seen } = await setup();
  await assert.rejects(purse.add("claude", KEY.claude, { month: -1, day: null }));
  assert.equal(seen.length, 0); assert.equal(purse.has("claude"), false);
});

test("a clock that is set back gives nothing back", () => {
  let now = "2027-02-01T12:00:00";
  const disk = memory(), ledger = new Ledger(disk, () => new Date(now));
  ledger.set("claude", { month: cents(100), day: cents(50) });
  ledger.settle(ledger.hold("claude", cents(50)), cents(50));
  for (now of ["2027-01-31T12:00:00", "1970-01-01T00:00:00"]) { assert.equal(ledger.spent("claude").month, cents(50)); assert.throws(() => ledger.hold("claude", 1), /today/); }
  ledger.set("claude", { month: null, day: null });
  for (let i = 0; i < 90; i++) { now = `1970-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}T12:00:00`; ledger.settle(ledger.hold("claude", 1), 1); }
  now = "2027-02-01T13:00:00";
  assert.equal(new Ledger(disk, () => new Date(now)).spent("claude").day, cents(50));
});

test("a count from an older copy asks for the limits again, and keeps what it knows", () => {
  const { ledger, disk } = book();
  ledger.set("claude", { month: cents(100), day: null });
  ledger.settle(ledger.hold("claude", cents(30)), cents(30));
  const old = book(doubt(disk.text)).ledger;
  assert.throws(() => old.hold("claude", 1), Over);
  old.set("claude", { month: cents(40), day: null });
  assert.throws(() => old.hold("claude", cents(11)), /\$0\.10/);
  assert.throws(() => book(doubt("{broken")).ledger.hold("claude", 1), Over);
});

test("a count that can't be written stops what is next, and loses neither the answer nor those who wait", async () => {
  const { ledger, disk } = book(), was = disk.save, said = console.error;
  ledger.set("claude", { month: cents(100), day: null });
  const first = ledger.hold("claude", cents(80)), next = ledger.room("claude", cents(80));
  disk.save = () => { throw new Error("EBUSY"); }; console.error = () => {};
  try { assert.equal(ledger.settle(first, cents(1)), null); await assert.rejects(next, /EBUSY/); } finally { disk.save = was; console.error = said; }
  assert.equal(book(disk.text).ledger.spent("claude").month, cents(80), "the disk still has all of it");
});

test("prices: nothing is lost to rounding, and long requests cost what long ones cost", () => {
  const haiku = SERVICES.claude.models[0].price, use = { input: 1, cached: 0, write: 0, output: 0 };
  assert.equal(cost(haiku, use), 100);
  assert.equal(cost(haiku, { ...use, input: 0, cached: 1 }), 10);
  assert.equal(cost({ input: 0.0001, cached: 0, write: 0, output: 0 }, use), 1);
  assert.equal(cost(haiku, { input: 100_000, cached: 0, write: 0, output: 1_000_000 }), DOLLAR * 0.51);
  assert.equal(cost(haiku, { input: 50_000, cached: 50_001, write: 0, output: 0 }), 50_000 * 500 + 50_001 * 50);
  let sum = 0;
  for (let i = 0; i < 1_000_000; i++) sum += cost(haiku, use);
  assert.equal(sum, DOLLAR / 10);
  // Whatever a request turns out to be, it never costs more than what was put aside.
  for (const s of ORDER) for (const m of SERVICES[s].models) for (const bytes of [500, 98_001, 99_000, 271_000, 400_000]) for (const [input, cached, write] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0, 0.5]])
    assert.ok(cost(m.price, { input: input * bytes, cached: cached * bytes, write: write * bytes, output: 6000 }) <= most(m.price, bytes, 6000), `${m.id} ${bytes}`);
});

test("OpenRouter's prices come as dollars for one token", () => {
  assert.deepEqual(routerPrice({ prompt: "0.000002", completion: "0.00001", input_cache_read: "0.0000001" }), { input: 2, cached: 0.09999999999999999, write: 2, output: 10 });
  assert.equal(routerPrice({ prompt: "-1", completion: "-1" }), null);
  assert.equal(routerPrice(undefined), null);
  assert.equal(routerPrice({ prompt: "0", completion: "0" })!.input, 0);
  assert.equal(routerPrice({ prompt: "0.000001", completion: "0.000002", request: "0.01" })!.each, 0.01);
  assert.equal(routerPrice({ prompt: "0.000001", completion: "0.000002", overrides: [{ min_prompt_tokens: 1000, prompt: "0.000002" }] })!.over!.input, 2);
});

test("shapes are made strict, and words the services don't know are left out", () => {
  assert.deepEqual(strict({ type: "object", properties: { a: { type: "array", maxItems: 3, items: { type: "object", properties: { b: { type: "string", nullable: true } } } } } }),
    { type: "object", properties: { a: { type: "array", items: { type: "object", properties: { b: { type: "string" } }, required: ["b"], additionalProperties: false } } }, required: ["a"], additionalProperties: false });
});

test("events are read however the stream is cut up", async () => {
  const whole = `: hello\n\nevent: x\r\ndata: {"a":1}\r\n\r\ndata: {"b":\ndata: "ä"}\n\ndata: [DONE]\n\ndata: {"c":3}`, got = async (n: number) => { const out: unknown[] = []; for await (const e of eventsOf((async function* () { for (let i = 0; i < whole.length; i += n) yield whole.slice(i, i + n); })())) out.push(e); return out; };
  for (const n of [1, 2, 7, 1000]) assert.deepEqual(await got(n), [{ a: 1 }, { b: "ä" }, { c: 3 }]);
});

// ---- the services ----

const off = new AbortController();
const open: { close(): void }[] = [];
after(() => { for (const o of open) o.close(); });
async function setup(answer?: Parameters<typeof standIn>[0], seal: Seal = async () => null) {
  const services = await standIn(answer), notices: Notice[] = [], disks = { vault: memory(), ledger: memory(), cards: memory() };
  open.push(services);
  process.env.MINDSPECK_STAND_IN = services.url;
  const ears: Ears = { changed() {}, notice: (n) => notices.push(n) };
  const again = () => new Purse({ carrier: new Vault(disks.vault, seal), ledger: new Ledger(disks.ledger), disk: disks.cards, ...ears });
  return { ...services, purse: again(), again, notices, disks };
}
const add = (p: Purse, s: Service, month: number | null = cents(500)) => p.add(s, KEY[s], { month, day: null });
const ask = async (p: Purse, s: Service, prompt: string, thread: Thread | null = null, signal: AbortSignal = off.signal, tool: (n: string, a: any) => string = () => "Done.") => {
  let said = "";
  const calls: [string, any][] = [], t = await p.chat(s, { prompt, context: "The window.", history: [], thread }, { onText: (d) => { said += d; }, onTool: async (name, a) => { calls.push([name, a]); return tool(name, a); } }, signal);
  return { said, calls, thread: t };
};

for (const s of ORDER) test(`${SERVICES[s].name}: talks, uses tools and counts what it cost`, async () => {
  const { purse, plans, asked, seen } = await setup();
  await add(purse, s);
  assert.equal(asked().length, 0, "checking a key costs nothing");
  assert.ok(seen.every((r) => r.path !== SERVICES[s].list || s === "openrouter"));
  const use = { input: 1000, cached: 2000, write: s === "gemini" ? 0 : 300, output: 40, think: 60 }, price = SERVICES[s].models[0].price;
  plans.push({ text: "Let me look.", calls: [{ name: "search", args: { text: "a" } }, { name: "timeline", args: {} }], use }, { text: "Found it.", use });
  const one = await ask(purse, s, "Where is it?");
  assert.equal(one.said, "Let me look.\n\nFound it.");
  assert.deepEqual(one.calls, [["search", { text: "a" }], ["timeline", {}]]);
  const each = Math.ceil((price.input * use.input + price.cached * use.cached + price.write * use.write + price.output * 100) * 1000 - 1e-6), once = s === "openrouter" ? Math.ceil((0.1 * 1000 + 0.01 * 2000 + 0.1 * 300 + 50) * 1000 - 1e-6) : each;
  assert.equal(purse.state()[s]!.spentMonth, once * 2);
  assert.equal(purse.state()[s]!.spentDay, once * 2);
  // The next question goes on from everything before, unchanged.
  await ask(purse, s, "And now?", one.thread);
  const [a, b, c] = asked().map((r) => r.body), list = (q: any) => q.messages ?? q.input;
  assert.deepEqual(list(b).slice(0, list(a).length), list(a));
  assert.deepEqual(list(c).slice(0, list(b).length), list(b));
  assert.match(JSON.stringify(list(c)), /Found it\./);
  assert.ok(!JSON.stringify(a.tools).includes("save_chat"));
});

test("OpenRouter's own word on the cost counts", async () => {
  const { purse, plans } = await setup();
  await add(purse, "openrouter");
  plans.push({ text: "Hi.", dollars: 0.0123 });
  await ask(purse, "openrouter", "Hi");
  assert.equal(purse.state().openrouter!.spentMonth, 12_300_000);
});

for (const s of ORDER) test(`${SERVICES[s].name}: says no in plain words, and never with the key in them`, async () => {
  const { purse, plans, asked } = await setup(), before = async (plan: object) => { plans.push(plan); return ask(purse, s, "Hi").then(() => "", (e) => e.message as string); };
  await assert.rejects(purse.add(s, `${KEY[s]}x`, { month: null, day: null }), /does not accept this key/);
  assert.equal(purse.has(s), false);
  await add(purse, s);
  for (const [plan, said] of [[{ status: 401 }, /does not accept/], [{ status: 500 }, /went wrong/], [{ status: 429, wait: 60 }, /too many requests/], [{ status: 404 }, /doesn't offer/], [{ status: 302 }, /could not answer/]] as const) {
    const text = await before(plan);
    assert.match(text, said);
    assert.ok(!text.includes(KEY[s]) && !text.includes("Incorrect"));
  }
  assert.equal(purse.state()[s]!.spentMonth, 0, "nothing that was turned down counts");
  // It tries again by itself when told to come back soon.
  const was = asked().length;
  plans.push({ status: 503, wait: 1 }, { text: "Here now." });
  assert.equal((await ask(purse, s, "Hi")).said, "Here now.");
  assert.equal(asked().length, was + 2);
  // A stream that breaks off counts as the most it could have cost.
  const spent = purse.state()[s]!.spentMonth;
  assert.match(await before({ text: "Half of", cut: true }), /stopped in the middle/);
  const body = new TextEncoder().encode(JSON.stringify(asked().at(-1)!.body)).length, live = s === "openrouter" ? routerPrice({ prompt: "0.0000001", completion: "0.0000005", input_cache_read: "0.00000001" })! : SERVICES[s].models[0].price;
  assert.equal(purse.state()[s]!.spentMonth - spent, Math.ceil(most(live, body, 6000) * (s === "claude" ? 1.1 : 1)));
});

test("where nobody knows what a request cost, it counts as the most", async () => {
  const { purse, plans } = await setup();
  for (const s of ORDER) {
    await add(purse, s);
    for (const plan of [{ text: "Hi.", usage: { input_tokens: 0, output_tokens: 0, total_input_tokens: 0, total_cached_tokens: 0, total_output_tokens: 0, total_thought_tokens: 0 }, use: { input: 0 } }, { status: 504 }, { status: 524 }, { text: "x", stop: "failed", usage: { total_input_tokens: 0, input_tokens: 0 }, use: { input: 0 } }]) {
      if ("stop" in plan && s === "claude") continue;
      const was = purse.state()[s]!.spentMonth;
      plans.push(plan); await ask(purse, s, "Hi").catch(() => {});
      assert.ok(purse.state()[s]!.spentMonth - was > 3_000_000, `${s} ${JSON.stringify(plan)}`);
    }
  }
});

test("what makes an answer dearer is counted or ruled out", async () => {
  const { purse, plans, asked } = await setup(), use = { input: 1000, output: 100 }, cost = async (s: Service, plan: object) => { const was = purse.state()[s]!.spentMonth; plans.push({ text: "Hi.", use, ...plan }); await ask(purse, s, "Hi"); return purse.state()[s]!.spentMonth - was; };
  for (const s of ORDER) await add(purse, s);
  assert.equal(await cost("claude", { usage: { inference_geo: "us" } }), 165_000);
  assert.equal(await cost("claude", { usage: { inference_geo: "global" } }), 150_000);
  await purse.set("gemini", { model: "gemini-helium" });
  assert.equal(await cost("gemini", {}), (1000 * 1.875 + 100 * 7.5) * 1000);
  assert.equal(await cost("openrouter", { dollars: 0.001, usage: { is_byok: true, cost_details: { upstream_inference_cost: 0.02 } } }), 21_000_000);
  assert.equal(await cost("openrouter", { dollars: 0.001, usage: { is_byok: true, cost_details: { upstream_inference_cost: null } } }), 150_000);
  assert.deepEqual(asked().at(-1)!.body.provider, { max_price: { prompt: 0.1, completion: 0.5 } });
  await cost("chatgpt", {});
  assert.equal(asked().at(-1)!.body.service_tier, "default");
});

test("when OpenRouter's price went up, nothing is sent for more, and the new one is read", async () => {
  const { purse, disks, again, asked } = await setup(undefined, async (_, t) => t);
  await add(purse, "openrouter");
  disks.cards.text = disks.cards.text.replace(/"input":0\.0?9\d+|"input":0\.1/, '"input":0.05');
  const old = again(); await old.ready;
  assert.equal((await ask(old, "openrouter", "Hi")).said, "Hello there.");
  assert.deepEqual(asked().map((r) => r.body.provider.max_price.prompt), [0.05, 0.1]);
  assert.equal(old.state().openrouter!.spentMonth, 150_000);
});

test("another language or something made private starts from the words, and what was read is not sent again", async () => {
  const { purse, plans, asked } = await setup(), store = new Store(":memory:"), id = store.add({ source: "written", speaker: "me", ts: 1000, text: "the zeppelin" })!.id;
  for (const s of ORDER) {
    await add(purse, s);
    store.setPrivate(id, false);
    const history: { role: string; content: string }[] = [], talk = (thread: Thread | null, lang: "en" | "de") => purse.chat(s, { prompt: "Hi", context: "", history, thread, lang, hidden: hidden(store) }, { onText() {}, onTool: async () => "[e1] the zeppelin" }, off.signal), sent = () => JSON.stringify(asked().at(-1)!.body);
    plans.push({ calls: [{ name: "search", args: {} }] }, { text: "Found." });
    const one = await talk(null, "en");
    history.push({ role: "user", content: "Hi" }, { role: "assistant", content: "Found." });
    const two = await talk(one, "en");
    assert.ok(sent().includes("zeppelin"));
    await talk(two, "de");
    assert.ok(!sent().includes("zeppelin") && sent().includes("Found."));
    store.setPrivate(id, true);
    await talk(two, "en");
    assert.ok(!sent().includes("zeppelin") && sent().includes("Found."));
  }
});

test("no credit and the service's own limit are told apart", async () => {
  const { purse, plans } = await setup();
  for (const s of ORDER) await add(purse, s);
  const say = async (s: Service, status: number, error: unknown) => { plans.push({ status, error }); return ask(purse, s, "Hi").then(() => "", (e) => e.message as string); };
  assert.match(await say("claude", 400, { error: { type: "invalid_request_error", message: "Your credit balance is too low" } }), /no credit left/);
  assert.match(await say("chatgpt", 429, { error: { type: "insufficient_quota", code: "credit_balance_exhausted" } }), /no credit left/);
  assert.match(await say("chatgpt", 429, { error: { code: "api_key_spend_limit_exceeded" } }), /itself keeps/);
  assert.match(await say("gemini", 402, { error: { status: "payment_required" } }), /no credit left/);
  assert.match(await say("openrouter", 402, { error: { code: 402, metadata: { limit_source: "openrouter_key_limit" } } }), /itself keeps/);
  assert.match(await say("openrouter", 402, { error: { code: 402, metadata: { limit_source: "openrouter_credits" } } }), /no credit left/);
});

test("a request over the limit is never sent, also not in the middle of an answer", async () => {
  const { purse, plans, asked, notices } = await setup();
  await add(purse, "claude", cents(1));
  plans.push({ calls: [{ name: "search", args: {} }], use: { input: 1000, output: 14_000 } });
  await assert.rejects(ask(purse, "claude", "Hi"), (e) => e instanceof Over && e.limit === "claude" && /this month/.test(e.message));
  assert.equal(asked().length, 1);
  assert.equal(notices.length, 0);
  await purse.set("claude", { month: cents(2) });
  await ask(purse, "claude", "Hi");
  assert.equal(asked().length, 2);
});

test("eight at once stay under the limit, and all of them are answered", async () => {
  const { purse, asked } = await setup(() => ({ json: { ok: true }, slow: 20, use: { input: 100, output: 10 } })), shape = { type: "object", properties: { ok: { type: "boolean" } } };
  await add(purse, "claude", cents(2));
  const got = await Promise.all(Array.from({ length: 8 }, () => purse.json("claude", { system: "s", prompt: "p", schema: shape }, off.signal)));
  assert.equal(got.length, 8); assert.equal(asked().length, 8);
  assert.equal(purse.state().claude!.spentMonth, 8 * (100 * 100 + 10 * 500));
});

test("Stop ends the request, and what it may have cost stays counted", async () => {
  const { purse, plans, again } = await setup(), stop = new AbortController();
  await add(purse, "gemini");
  plans.push({ text: "This goes on and on", hang: true });
  setTimeout(() => stop.abort(), 80);
  await assert.rejects(ask(purse, "gemini", "Hi", null, stop.signal), /Stopped/);
  assert.ok(purse.state().gemini!.spentMonth > 15_000_000);
  assert.equal(again().ledger.spent("gemini").month, purse.state().gemini!.spentMonth);
});

test("answers that are cut short, refused or unreadable say so, and tools only run with readable words", async () => {
  const { purse, plans } = await setup();
  for (const s of ORDER) await add(purse, s);
  const say = async (s: Service, plan: object) => { plans.push(plan); return ask(purse, s, "Hi").then((r) => r.said, (e) => e.message as string); };
  assert.match(await say("claude", { text: "x", stop: "max_tokens" }), /too long/);
  assert.match(await say("claude", { stop: "refusal" }), /did not want/);
  assert.match(await say("chatgpt", { text: "x", stop: "incomplete" }), /too long/);
  assert.match(await say("openrouter", { text: "x", stop: "failed" }), /in the middle/);
  assert.match(await say("gemini", { text: "x", stop: "incomplete" }), /too long/);
  plans.push({ calls: [{ name: "search", args: "{broken" }] }, { text: "Sorry." });
  const r = await ask(purse, "chatgpt", "Hi");
  assert.deepEqual(r.calls, []); assert.equal(r.said, "Sorry.");
  plans.push({ text: "no json" });
  await assert.rejects(purse.json("claude", { system: "", prompt: "p", schema: { type: "object", properties: {} } }, off.signal), /can't be read/);
});

test("a service that can't be reached costs nothing", async () => {
  const { purse, close } = await setup();
  await add(purse, "claude");
  close();
  await new Promise((ok) => setTimeout(ok, 50));
  await assert.rejects(ask(purse, "claude", "Hi"), /can't be reached/);
  assert.equal(purse.state().claude!.spentMonth, 0);
});

test("models come from the live list, and one without a price needs a key without limits", async () => {
  const { purse, asked } = await setup();
  await add(purse, "openrouter"); await add(purse, "chatgpt");
  await assert.rejects(purse.set("openrouter", { model: "nobody/nothing" }), /doesn't offer/);
  await purse.set("openrouter", { model: "maker/secretive" });
  assert.equal(purse.state().openrouter!.typical, null);
  await assert.rejects(ask(purse, "openrouter", "Hi"), /secretive/);
  await purse.set("chatgpt", { model: "brand-new" });
  await assert.rejects(ask(purse, "chatgpt", "Hi"), /brand-new/);
  assert.equal(asked().length, 0);
  await purse.set("chatgpt", { month: null });
  await ask(purse, "chatgpt", "Hi");
  await purse.set("openrouter", { model: "maker/steps" });
  await ask(purse, "openrouter", "Hi");
  assert.equal(purse.state().openrouter!.spentMonth, Math.ceil((1000 * 1 + 100 * 2) * 1000));
});

test("a key is only ever in its own locked file and in the request", async () => {
  const lock: Seal = async (what, t) => (what === "seal" ? Buffer.from(t).reverse().toString("base64") : Buffer.from(t, "base64").reverse().toString());
  const { purse, disks, again, seen } = await setup(undefined, lock);
  for (const s of ORDER) await add(purse, s);
  await ask(purse, "claude", "Hi");
  const told = JSON.stringify([purse.state(), purse.lent(), disks, seen.map((r) => r.body)]);
  for (const s of ORDER) { assert.ok(!told.includes(KEY[s])); assert.equal(purse.state()[s]!.last4, KEY[s].slice(-4)); assert.equal(purse.state()[s]!.kept, true); }
  const next = again();
  await next.ready;
  assert.deepEqual(Object.keys(next.state()), ORDER);
  await ask(next, "claude", "Hi");
  await next.drop("claude");
  assert.equal(next.has("claude"), false);
  assert.ok(!disks.vault.text.includes("claude"));
  // What it spent stays counted for the next key.
  const spent = next.ledger.spent("claude").month;
  await add(next, "claude");
  assert.equal(next.state().claude!.spentMonth, spent);
});

test("without the system's lock nothing is written down", async () => {
  const { purse, disks, again } = await setup();
  await add(purse, "claude");
  assert.equal(purse.state().claude!.kept, false);
  assert.equal(disks.vault.text, "{}");
  const next = again();
  await next.ready;
  assert.deepEqual(next.state(), {});
});

test("requests go to the addresses of the four services and nowhere else", async () => {
  await assert.rejects(post("claude", "/v1/elsewhere", "{}", off.signal, "k"), /Unknown address/);
  for (const s of ORDER) assert.match(SERVICES[s].host, /^https:\/\/(?:api\.anthropic\.com|api\.openai\.com|generativelanguage\.googleapis\.com|openrouter\.ai)$/);
  process.env.MINDSPECK_STAND_IN = "http://example.com:80";
  const was = globalThis.fetch, to: string[] = [];
  globalThis.fetch = (async (u: string, o: RequestInit) => { to.push(u); assert.equal(o.redirect, "manual"); return new Response("{}"); }) as never;
  try { await post("chatgpt", "/v1/models", null, off.signal, "k"); } finally { globalThis.fetch = was; }
  assert.deepEqual(to, ["https://api.openai.com/v1/models"]);
});

test("a key for another service is noticed before it goes anywhere", async () => {
  const { purse, seen } = await setup();
  await assert.rejects(purse.add("chatgpt", KEY.claude, { month: 1, day: null }), /key for Claude/);
  await assert.rejects(purse.add("claude", "short", { month: 1, day: null }), /look like a key/);
  await assert.rejects(purse.add("claude", "two words and more", { month: 1, day: null }), /look like a key/);
  await assert.rejects(purse.add("else", KEY.claude, { month: 1, day: null }));
  assert.equal(seen.length, 0);
});

test("a limit with a comma is cents or nothing, never a thousand read as one", () => {
  for (const [typed, is] of [["5", 5], ["$5", 5], ["2.50", 2.5], ["2,50", 2.5], ["0,125", 0.125], ["1000", 1000], [".5", 0.5], ["5.", 5]] as const) assert.equal(amountOf(typed), is * DOLLAR, typed);
  assert.equal(amountOf(" "), null);
  for (const typed of ["1,000", "1.000", "$12,500", "1,000.50", "five", "-1"]) assert.ok(Number.isNaN(amountOf(typed)), typed);
});

test("an answer that breaks off leaves what was said and done to go on from", async () => {
  const { purse, plans, asked } = await setup(), broken = (p: Promise<unknown>) => p.then(() => assert.fail("it should break off"), (e) => e), sent = () => JSON.stringify(asked().at(-1)!.body);
  for (const s of ORDER) {
    await add(purse, s);
    plans.push({ calls: [{ name: "remember", args: { text: "oak" } }] }, { text: "Half of", cut: true });
    const e = await broken(ask(purse, s, "Keep that I like oak"));
    assert.ok(e.thread, `${s}: ${e.message}`);
    plans.push({ text: "Fine." });
    assert.equal((await ask(purse, s, "go on", e.thread)).said, "Fine.");
    assert.ok(sent().includes("oak") && sent().includes("Done."), "what was done isn't done twice");
    plans.push(...Array.from({ length: 12 }, () => ({ calls: [{ name: "search", args: {} }] })));
    const long = await broken(ask(purse, s, "Plan my boat"));
    assert.match(long.message, /go on/);
    plans.push({ text: "Fine." });
    assert.equal((await ask(purse, s, "go on", long.thread)).said, "Fine.");
    assert.ok(sent().includes("Plan my boat"));
    plans.push({ status: 500, error: {} });
    assert.equal((await broken(ask(purse, s, "Hi"))).thread, undefined, "nothing was said or done");
    plans.push({ calls: [{ name: "search", args: {} }] }, { status: 413, error: {} });
    assert.equal((await broken(ask(purse, s, "Hi"))).thread, null, "too much is not sent again");
  }
});
