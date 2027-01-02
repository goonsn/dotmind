/** One small client for the four services that answer with a key. It never sees the key: whoever carries the request puts it in. */
import { ACTIONS, toolSpec } from "./actions.ts";
import { BRIEF, type Talk } from "./brief.ts";
import { type KeyStates, type Model, type Price, type Service, type Use, DOLLAR, ORDER, SERVICES, TYPICAL, cost, isService, modelLabel, most } from "../shared/keyed.ts";
import { type Ledger, type Notice, Over, amount } from "./spend.ts";
import type { Store } from "./store.ts";
import { type Lang, inLanguage, tr } from "../shared/lang.ts";

/** An answer on its way. `wait` is how many seconds the service asks for, if it does. */
export interface Reply { status: number; wait: number; text: AsyncIterable<string> }
/** Keeps the keys, and sends a request to the one address that belongs to a service. Nothing else ever holds a key. */
export interface Carrier {
  /** Which services have a key here. */
  has(): Promise<Service[]>;
  /** Says whether the key is still there after closing Mindspeck. */
  put(s: Service, key: string): Promise<boolean>;
  kept(s: Service): boolean;
  drop(s: Service): Promise<void>;
  /** With `key` a new one is tried, before it is kept. */
  send(s: Service, path: string, body: string | null, signal: AbortSignal, key?: string): Promise<Reply>;
}
/** The request never got to the service, so it can't have cost anything. */
export class Unsent extends Error {}

// ---- what goes out and comes back ----

interface Question { model: string; system: string; items: any[]; tools: { name: string; description: string; inputSchema: any }[]; schema?: object; max: number; price?: Price | null }
interface Call { id: string; name: string; /** Nothing when it can't be read. */ args: any }
interface Answer { text: string; calls: Call[]; /** What the service wants to see again the next time. */ items: any[]; use: Use | null; /** What the service itself says it cost, in dollars. */ dollars?: number; /** It was answered where everything costs a little more. */ dearer?: boolean; end: "done" | "calls" | "long" | "refused" | "unfit" | "cut"; code?: string }
interface Speech {
  user(text: string): any; said(text: string): any;
  results(list: { call: Call; text: string }[]): any[];
  body(q: Question): object;
  read(events: AsyncIterable<any>, onText: (d: string) => void): Promise<Answer>;
}

const n = (v: unknown) => (typeof v === "number" && v > 0 ? v : 0);
const args = (text: string) => { if (!text.trim()) return {}; try { const v = JSON.parse(text); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; } };
/** These services want every part of a shape named and nothing beside it, and know only the plain words for shapes. */
export function strict(s: any): any {
  if (Array.isArray(s)) return s.map(strict);
  if (!s || typeof s !== "object") return s;
  const out: any = {};
  for (const k of ["type", "description", "enum", "const"]) if (k in s) out[k] = s[k];
  if (s.items) out.items = strict(s.items);
  if (s.anyOf) out.anyOf = strict(s.anyOf);
  if (s.properties) { out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, strict(v)])); out.required = Object.keys(s.properties); out.additionalProperties = false; }
  return out;
}

const anthropic: Speech = {
  user: (text) => ({ role: "user", content: [{ type: "text", text }] }),
  said: (text) => ({ role: "assistant", content: [{ type: "text", text }] }),
  // All of them belong into one message.
  results: (list) => [{ role: "user", content: list.map(({ call, text }) => ({ type: "tool_result", tool_use_id: call.id, content: text })) }],
  body: (q) => ({
    model: q.model, max_tokens: q.max, stream: true, cache_control: { type: "ephemeral" },
    system: [{ type: "text", text: q.system, cache_control: { type: "ephemeral" } }], messages: q.items,
    ...(q.tools.length && { tools: q.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema })) }),
    output_config: { effort: q.schema ? "medium" : "low", ...(q.schema && { format: { type: "json_schema", schema: strict(q.schema) } }) },
  }),
  async read(events, onText) {
    const blocks: any[] = [], raw: string[] = [], a: Answer = { text: "", calls: [], items: [], use: null, end: "cut" };
    let use: any = {}, stop = "", over = false;
    for await (const e of events) {
      if (e.type === "message_start") use = { ...e.message?.usage };
      else if (e.type === "content_block_start") { blocks[e.index] = { ...e.content_block }; raw[e.index] = ""; if (e.content_block?.type === "text" && a.text) { a.text += "\n\n"; onText("\n\n"); } }
      else if (e.type === "content_block_delta") {
        const b = blocks[e.index] ?? {}, d = e.delta ?? {};
        if (d.type === "text_delta") { b.text = (b.text ?? "") + d.text; a.text += d.text; onText(d.text); }
        else if (d.type === "input_json_delta") raw[e.index] += d.partial_json;
        else if (d.type === "thinking_delta") b.thinking = (b.thinking ?? "") + d.thinking;
        else if (d.type === "signature_delta") b.signature = (b.signature ?? "") + d.signature;
      } else if (e.type === "message_delta") { stop = e.delta?.stop_reason ?? stop; use = { ...use, ...Object.fromEntries(Object.entries(e.usage ?? {}).filter(([, v]) => v !== null)) }; }
      else if (e.type === "message_stop") over = true;
      else if (e.type === "error") a.code = String(e.error?.type ?? "error");
    }
    // What was counted on the way is only whole at the end.
    if (!over || a.code) return a;
    a.use = { input: n(use.input_tokens), cached: n(use.cache_read_input_tokens), write: n(use.cache_creation_input_tokens), output: n(use.output_tokens) };
    a.dearer = use.inference_geo === "us";
    blocks.forEach((b, i) => { if (b.type !== "tool_use") return; const input = args(raw[i]); a.calls.push({ id: b.id, name: b.name, args: input }); b.input = input ?? {}; });
    a.items = [{ role: "assistant", content: blocks.filter((b) => b && !(b.type === "text" && !b.text)) }];
    a.end = stop === "tool_use" ? "calls" : stop === "end_turn" || stop === "stop_sequence" ? "done" : stop === "refusal" ? "refused" : stop === "schema_enforcement_failed" ? "unfit" : "long";
    return a;
  },
};

/** OpenRouter would also ask someone dearer than what its list says. */
const roof = (p: Price) => { const up = (x: number) => Math.ceil(x * 1e6 - 1e-3) / 1e6; return { prompt: up(p.input), completion: up(p.output), ...(p.each && { request: up(p.each) }) }; };
const responses = (router: boolean): Speech => ({
  user: (text) => ({ type: "message", role: "user", content: [{ type: "input_text", text }] }),
  said: (text) => ({ type: "message", role: "assistant", content: [{ type: "output_text", text }] }),
  results: (list) => list.map(({ call, text }) => ({ type: "function_call_output", call_id: call.id, output: text })),
  body: (q) => ({
    model: q.model, max_output_tokens: q.max, stream: true, store: false,
    input: [{ type: "message", role: "developer", content: [{ type: "input_text", text: q.system }] }, ...q.items],
    ...(q.tools.length && { tools: q.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.inputSchema, strict: false })) }),
    ...(q.schema && { text: { format: { type: "json_schema", name: "answer", strict: true, schema: strict(q.schema) } } }),
    // Without a word on it the service takes what its own page is set to, and its fast lane costs twice as much.
    ...(!router && { service_tier: "default" }),
    ...(router && (q.schema || q.price) && { provider: { ...(q.schema && { require_parameters: true }), ...(q.price && { max_price: roof(q.price) }) } }),
  }),
  async read(events, onText) {
    const a: Answer = { text: "", calls: [], items: [], use: null, end: "cut" };
    let part = "", last: any = null, no = false;
    for await (const e of events) {
      if (e.type === "response.output_text.delta") {
        const at = `${e.output_index} ${e.content_index}`;
        if (part && part !== at) { a.text += "\n\n"; onText("\n\n"); }
        part = at; a.text += e.delta; onText(e.delta);
      } else if (e.type === "response.refusal.delta") no = true;
      else if (e.type === "response.output_item.done" && e.item) a.items[e.output_index ?? a.items.length] = e.item;
      else if (["response.completed", "response.incomplete", "response.failed"].includes(e.type)) last = e;
      else if (e.type === "error") a.code = String(e.code ?? e.error?.code ?? "error");
    }
    const r = last?.response, u = r?.usage;
    if (u) {
      const d = u.input_tokens_details ?? {}, cached = n(d.cached_tokens), write = n(d.cache_write_tokens);
      a.use = { input: Math.max(0, n(u.input_tokens) - cached - write), cached, write, output: n(u.output_tokens) };
      // With a key of one's own behind OpenRouter, the other service is paid as well.
      const more = u.is_byok ? u.cost_details?.upstream_inference_cost : 0;
      if (router && typeof u.cost === "number" && u.cost >= 0 && typeof more === "number" && more >= 0) a.dollars = u.cost + more;
    }
    if (!last) return a;
    if (last.type === "response.failed") { a.code = String(r?.error?.code ?? r?.error_type ?? "server_error"); return a; }
    a.items = (Array.isArray(r?.output) && r.output.length ? r.output : a.items).filter(Boolean);
    for (const i of a.items) if (i.type === "function_call") a.calls.push({ id: i.call_id, name: i.name, args: args(String(i.arguments ?? "")) });
    a.end = last.type === "response.incomplete" ? (r?.incomplete_details?.reason === "content_filter" ? "refused" : "long") : a.calls.length ? "calls" : no && !a.text ? "refused" : "done";
    return a;
  },
});

const google: Speech = {
  user: (text) => ({ type: "user_input", content: [{ type: "text", text }] }),
  said: (text) => ({ type: "model_output", content: [{ type: "text", text }] }),
  results: (list) => list.map(({ call, text }) => ({ type: "function_result", name: call.name, call_id: call.id, result: [{ type: "text", text }] })),
  body: (q) => ({
    model: q.model, system_instruction: q.system, input: q.items, stream: true, store: false, generation_config: { max_output_tokens: q.max, thinking_level: q.schema ? "medium" : "low" },
    ...(q.tools.length && { tools: q.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.inputSchema })) }),
    ...(q.schema && { response_format: { type: "text", mime_type: "application/json", schema: strict(q.schema) } }),
  }),
  async read(events, onText) {
    const steps: any[] = [], raw: string[] = [], a: Answer = { text: "", calls: [], items: [], use: null, end: "cut" };
    let last: any = null;
    for await (const e of events) {
      const type = e.event_type, i = e.index ?? steps.length - 1;
      if (type === "step.start") { steps[e.index ?? steps.length] = { ...e.step }; if (e.step?.type === "model_output" && a.text) { a.text += "\n\n"; onText("\n\n"); } }
      else if (type === "step.delta") {
        const s = (steps[i] ??= { type: "model_output" }), d = e.delta ?? {};
        if (d.type === "text") { s.content ??= []; const c = s.content.at(-1); if (c?.type === "text") c.text += d.text; else s.content.push({ type: "text", text: d.text }); if (s.type === "model_output") { a.text += d.text; onText(d.text); } }
        else if (d.type === "arguments_delta") raw[i] = (raw[i] ?? "") + d.arguments;
        else if (d.type === "thought_signature") s.signature = (s.signature ?? "") + (d.signature ?? d.thought_signature ?? "");
        else if (d.type === "thought_summary") (s.summary ??= []).push(d.content ?? { type: "text", text: d.text ?? "" });
      } else if (type === "interaction.completed") last = e.interaction ?? {};
      else if (type === "error") a.code = String(e.error?.code ?? e.error?.status ?? "error");
    }
    if (!last) return a;
    const u = last.usage;
    // What it thought comes on top of what it said, at the same price. It doesn't say what it put into its cache, so everything new counts as that.
    if (u) a.use = { input: 0, cached: n(u.total_cached_tokens), write: Math.max(0, n(u.total_input_tokens) - n(u.total_cached_tokens)), output: n(u.total_output_tokens) + n(u.total_thought_tokens) };
    steps.forEach((s, i) => { if (s?.type !== "function_call") return; const input = raw[i] !== undefined ? args(raw[i]) : s.arguments ?? {}; s.arguments = input ?? {}; a.calls.push({ id: s.id, name: s.name, args: input }); });
    a.items = steps.filter(Boolean);
    a.end = a.calls.length && last.status !== "incomplete" ? "calls" : last.status === "completed" ? "done" : last.status === "failed" ? "cut" : "long";
    return a;
  },
};
const SPEECH: Record<Service, Speech> = { claude: anthropic, chatgpt: responses(false), openrouter: responses(true), gemini: google };

/** The events of a stream, one at a time. Lines that only keep the connection open are left out. */
export async function* eventsOf(text: AsyncIterable<string>): AsyncGenerator<any> {
  let buf = "", data: string[] = [];
  const ready = () => { const d = data.join("\n"); data = []; if (!d || d === "[DONE]") return null; try { return JSON.parse(d); } catch { return null; } };
  for await (const t of text) {
    buf += t;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop()!;
    for (const l of lines) {
      if (l.startsWith("data:")) data.push(l.slice(5).trimStart());
      else if (!l) { const e = ready(); if (e) yield e; }
    }
  }
  if (buf.startsWith("data:")) data.push(buf.slice(5).trimStart());
  const e = ready();
  if (e) yield e;
}

// ---- what went wrong ----

/** What a service said no with, as plain words. What it wrote itself is never passed on, since it may quote the key. */
function trouble(s: Service, model: string, status: number, text: string, wait = 0): Error & { again?: number } {
  const { name, company } = SERVICES[s];
  let e: any = {};
  try { const j = JSON.parse(text); e = (Array.isArray(j) ? j[0] : j)?.error ?? {}; } catch { /* it isn't one of its own answers */ }
  const codes = [e.type, e.code, e.status, e.metadata?.limit_source, ...(Array.isArray(e.details) ? e.details.map((d: any) => d?.reason) : [])].filter((x) => typeof x === "string").join(" ").toLowerCase(), said = typeof e.message === "string" ? e.message : "";
  const no = (t: string, again?: number) => Object.assign(new Error(t), again !== undefined && { again });
  if (status === 401 || /api_key_invalid|invalid_api_key|authentication_error/.test(codes)) return no(tr("{0} does not accept this key. Make a new one on its page, and put it in under Connections.", company));
  if (/spend_limit_exceeded|openrouter_key_limit/.test(codes) || (s === "openrouter" && status === 403 && /limit/i.test(said))) return no(tr("The limit that {0} itself keeps for this key is used up. You can change it on {0}'s own page.", company));
  if (status === 402 || /insufficient_quota|credit_balance|payment_required|billing_error|openrouter_credits/.test(codes) || /credit balance is too low/i.test(said) || (s === "gemini" && /failed_precondition/.test(codes))) return no(tr("There is no credit left for this key at {0}. Add some on its own page, then ask once more.", company));
  if (/quota_exceeded/.test(codes)) return no(tr("This key has used what {0} allows for now. Try again later.", company));
  if (status === 429) return no(tr("{0} is getting too many requests right now. Try again in a minute.", company), wait);
  if (status === 503 || status === 529 || /overloaded/.test(codes)) return no(tr("{0} has too much to do right now. Try again in a minute.", company), wait);
  if (status >= 500) return no(tr("Something went wrong at {0}. Try again in a minute.", company));
  if (status === 404) return no(tr("{0} doesn't offer {1} with this key. Pick another model.", company, modelLabel(s, model)));
  if (status === 403) return no(tr("{0} doesn't let this key do that. Its own page says what the key may do.", company));
  if (status === 413) return no(tr("That was too much for one question. Start a new chat and ask once more."));
  return no(tr("{0} could not answer: {1}", name, String(status)));
}
const unreachable = (s: Service) => new Error(tr("{0} can't be reached. Check your internet and try again.", SERVICES[s].company));
const nap = (ms: number, stop: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(done, ms); function done() { clearTimeout(t); stop.removeEventListener("abort", done); ok(); } stop.addEventListener("abort", done); });
const all = async (text: AsyncIterable<string>, max = 4_000_000) => { let s = ""; for await (const t of text) { s += t; if (s.length > max) break; } return s; };

// ---- the keys ----

interface Card { last4: string; model: string; models: string[]; price?: Record<string, Price>; priced?: number }
export interface Ears { changed(): void; notice(n: Notice): void }
/** How much an answer in the chat may hold, and how much a longer piece of work. Thinking is part of it. */
const CHAT = 6000, WORK = 16_000, TURNS = 12, DAY = 86_400_000;
/** What a conversation may grow to before only its words are sent along. */
const LONG = 160_000;
export interface Thread { service: Service; model: string; /** What it was told in the beginning, and what it was allowed to see. */ under: string; items: any[] }
/** What is kept from assistants. When this changes, nothing that was read before is sent once more. */
export const hidden = (s: Store) => JSON.stringify([s.get("SELECT COUNT(*) n, SUM(id) ids FROM entries WHERE private <> 0"), s.get("SELECT COUNT(*) n, SUM(id) ids FROM threads WHERE mine = 0")]);
/** The same without what was only taken back. When this changes, a chat begins anew: an answer given before may hold the words. */
export const shut = (s: Store) => JSON.stringify([s.get("SELECT COUNT(*) n, SUM(id) ids FROM entries WHERE private = 1"), s.get("SELECT COUNT(*) n, SUM(id) ids FROM threads WHERE mine = 0")]);
/** Somebody on the way gave up waiting, and the service may have answered and charged all the same. */
const unsure = (s: Service, status: number) => status === 408 || status === 504 || (status === 502 && s !== "openrouter") || (status >= 520 && status < 529);

const perMillion = (v: unknown) => { const x = typeof v === "string" && v.trim() ? Number(v) : NaN; return Number.isFinite(x) && x >= 0 ? x * 1e6 : null; };
/** What OpenRouter writes about one of its models. Where anything that counts is missing, the price isn't known. */
export function routerPrice(p: any): Price | null {
  const one = (o: any, base?: { input: number; cached: number; write: number; output: number }) => {
    const input = perMillion(o.prompt) ?? base?.input ?? null, out = perMillion(o.completion) ?? base?.output ?? null;
    if (input === null || out === null) return null;
    return { input, cached: perMillion(o.input_cache_read) ?? base?.cached ?? input, write: perMillion(o.input_cache_write) ?? base?.write ?? input, output: Math.max(out, perMillion(o.internal_reasoning) ?? 0) };
  };
  const base = p && typeof p === "object" ? one(p) : null;
  if (!base) return null;
  const each = Number(p.request ?? 0), more = (Array.isArray(p.overrides) ? p.overrides : []).filter((o: any) => n(o?.min_prompt_tokens)).map((o: any) => ({ from: n(o.min_prompt_tokens), ...one(o, base)! }));
  // With several steps the dearest stands for all of them.
  const over = more.length ? more.reduce((a: any, b: any) => ({ from: Math.min(a.from, b.from), input: Math.max(a.input, b.input), cached: Math.max(a.cached, b.cached), write: Math.max(a.write, b.write), output: Math.max(a.output, b.output) })) : null;
  return { ...base, ...(over && { over }), ...(each > 0 && { each }) };
}

export class Purse {
  ledger: Ledger;
  private carrier: Carrier;
  private disk: { load(): string; save(text: string): void };
  private ears: Ears;
  private cards: Partial<Record<Service, Card>> = {};
  /** Keys that are here. A card without one is from before, and only its model is remembered. */
  private here = new Set<Service>();
  ready: Promise<void>;

  constructor(o: { carrier: Carrier; ledger: Ledger; disk: { load(): string; save(text: string): void } } & Ears) {
    this.carrier = o.carrier; this.ledger = o.ledger; this.disk = o.disk; this.ears = o;
    try { for (const [s, c] of Object.entries(JSON.parse(o.disk.load() || "{}"))) if (isService(s)) this.cards[s] = c as Card; } catch { /* it is made anew with the next key */ }
    this.ready = o.carrier.has().then((list) => { for (const s of list) { this.here.add(s); this.ledger.expect(s); this.cards[s] ??= { last4: "", model: SERVICES[s].models[0].id, models: [] }; } if (list.length) o.changed(); }, () => {});
  }
  private save() { this.disk.save(JSON.stringify(this.cards)); }
  private card(s: Service): Card { const c = this.cards[s]; if (!c || !this.here.has(s)) throw new Error(tr("There is no key for {0} here.", SERVICES[s].name)); return c; }
  has(s: Service) { return this.here.has(s); }
  model(s: Service) { return this.cards[s]?.model ?? SERVICES[s].models[0].id; }
  /** What another device is told: who can answer, and nothing about the key or the money. */
  lent() { return ORDER.filter((s) => this.here.has(s)).map((service) => ({ service, model: this.model(service) })); }

  state(): KeyStates {
    return Object.fromEntries(ORDER.filter((s) => this.here.has(s)).map((s) => {
      const c = this.cards[s]!, spent = this.ledger.spent(s);
      return [s, { last4: c.last4, model: c.model, models: [...new Set([...this.offered(s, c), c.model])], typical: this.typical(s, c.model), ...this.ledger.limits(s), spentMonth: spent.month, spentDay: spent.day, kept: this.carrier.kept(s) }];
    }));
  }
  private typical(s: Service, model: string) { const p = this.price(s, model); return p && cost(p, TYPICAL); }
  /** Of the few that Mindspeck suggests, those this key can use. */
  private offered(s: Service, c: Card) { const ids = SERVICES[s].models.map((m) => m.id), some = ids.filter((id) => c.models.includes(id)); return some.length ? some : ids; }
  private price(s: Service, model: string): Price | null { return this.cards[s]?.price?.[model] ?? SERVICES[s].models.find((m: Model) => m.id === model)?.price ?? null; }

  private async list(s: Service, path: string, signal: AbortSignal, key?: string): Promise<any> {
    const r = await this.carrier.send(s, path, null, signal, key).catch(() => null);
    if (!r) throw unreachable(s);
    const text = await all(r.text, 20_000_000);
    if (r.status !== 200) throw trouble(s, "", r.status, text);
    try { return JSON.parse(text); } catch { throw new Error(tr("{0} gave an answer that can't be read. Try again.", SERVICES[s].company)); }
  }
  /** What can be picked with this key. It costs nothing to ask. */
  private async offers(s: Service, signal: AbortSignal, key?: string): Promise<{ ids: string[]; price: Record<string, Price> }> {
    const a = SERVICES[s], first = await this.list(s, a.check, signal, key), j = a.list ? await this.list(s, a.list, signal, key) : first;
    const rows: any[] = j.data ?? j.models ?? [], price: Record<string, Price> = {};
    if (a.list) for (const r of rows) { const p = routerPrice(r?.pricing); if (p) price[r.id] = p; }
    return { ids: rows.map((r) => String(r?.id ?? r?.name ?? "").replace(/^models\//, "")).filter(Boolean), price };
  }
  /** Prices of the models that are in use, and nothing of the hundreds of others. */
  private some(s: Service, model: string, price: Record<string, Price>) { return Object.fromEntries([...SERVICES[s].models.map((m) => m.id), model].filter((id) => price[id]).map((id) => [id, price[id]])); }

  /** Tries a new key and keeps it when the service knows it. */
  async add(s: unknown, given: unknown, limits: { month: unknown; day: unknown }): Promise<void> {
    if (!isService(s)) throw new Error(tr("Unknown setting."));
    const key = String(given ?? "").trim(), a = SERVICES[s];
    if (!/^[\x21-\x7e]{12,500}$/.test(key)) throw new Error(tr("That doesn't look like a key. Copy it once more from {0}'s page.", a.company));
    const other = ORDER.find((o) => o !== s && SERVICES[o].begins && key.startsWith(SERVICES[o].begins!));
    if (other) throw new Error(tr("That is a key for {0}. Put it in there.", SERVICES[other].name));
    amount(limits.month); amount(limits.day);
    const { ids, price } = await this.offers(s, AbortSignal.timeout(30_000), key), was = this.cards[s];
    const suggested = a.models.find((m) => ids.includes(m.id))?.id ?? a.models[0].id, model = was && ids.includes(was.model) ? was.model : suggested;
    await this.carrier.put(s, key);
    this.here.add(s);
    this.cards[s] = { last4: key.slice(-4), model, models: ids.slice(0, 2000), ...(a.list && { price: this.some(s, model, price), priced: Date.now() }) };
    this.save();
    this.ledger.set(s, limits);
    this.ears.changed();
  }
  /** What was spent stays counted, so a new key doesn't start from nothing. */
  async drop(s: unknown): Promise<void> {
    if (!isService(s)) throw new Error(tr("Unknown setting."));
    await this.carrier.drop(s);
    this.here.delete(s);
    this.ears.changed();
  }
  async set(s: unknown, to: { model?: string; month?: unknown; day?: unknown }): Promise<void> {
    if (!isService(s)) throw new Error(tr("Unknown setting."));
    const c = this.card(s);
    if (to.model !== undefined) {
      const model = String(to.model).trim();
      if (!SERVICES[s].models.some((m) => m.id === model) || SERVICES[s].list) {
        const { ids, price } = await this.offers(s, AbortSignal.timeout(30_000));
        if (!ids.includes(model)) throw new Error(tr("{0} doesn't offer {1} with this key. Pick another model.", SERVICES[s].company, modelLabel(s, model)));
        c.models = ids.slice(0, 2000);
        if (SERVICES[s].list) { c.price = this.some(s, model, price); c.priced = Date.now(); }
      }
      c.model = model;
      this.save();
    }
    if (to.month !== undefined || to.day !== undefined) { const now = this.ledger.limits(s); this.ledger.set(s, { month: to.month === undefined ? now.month : to.month, day: to.day === undefined ? now.day : to.day }); }
    this.ears.changed();
  }
  /** OpenRouter changes its prices at any time, so they are read again once a day. */
  private async fresh(s: Service, signal: AbortSignal) {
    const c = this.card(s);
    if (!SERVICES[s].list || Date.now() - (c.priced ?? 0) < DAY) return;
    try { const { ids, price } = await this.offers(s, signal); c.models = ids.slice(0, 2000); c.price = this.some(s, c.model, price); c.priced = Date.now(); this.save(); } catch { /* the ones from before hold until it can be asked */ }
  }

  /** One request: what it could cost is put aside first, and what it did cost is counted after. */
  private async once(s: Service, q: Question, signal: AbortSignal, onText: (d: string) => void): Promise<Answer> {
    const speech = SPEECH[s], price = this.price(s, q.model), body = JSON.stringify(speech.body({ ...q, price })), more = (x: number, is: unknown) => (is ? Math.ceil(x * 1.1) : x);
    for (let tried = 0; ; tried++) {
      this.card(s);
      const held = await this.ledger.room(s, price && more(most(price, new TextEncoder().encode(body).length, q.max), s === "claude"), modelLabel(s, q.model), signal);
      let cents: number | null | undefined, left: Error & { again?: number } | null = null, dearer = false;
      try {
        if (signal.aborted) { cents = 0; throw new Error(tr("Stopped.")); }
        let r: Reply;
        try { r = await this.carrier.send(s, SERVICES[s].ask, body, signal); } catch (e) { if (e instanceof Unsent) cents = 0; throw signal.aborted ? new Error(tr("Stopped.")) : e instanceof Unsent ? unreachable(s) : this.cut(s); }
        if (r.status !== 200) {
          // A request that was turned down costs nothing.
          if (!unsure(s, r.status)) cents = 0;
          dearer = r.status === 404 && !!price && !!SERVICES[s].list;
          left = Object.assign(trouble(s, q.model, r.status, await all(r.text).catch(() => ""), r.wait), (r.status === 400 || r.status === 413) && { unfit: true });
        } else {
          let a: Answer;
          try { a = await speech.read(eventsOf(r.text), onText); } catch { throw signal.aborted ? new Error(tr("Stopped.")) : this.cut(s); }
          if (a.dollars !== undefined) cents = Math.ceil(a.dollars * DOLLAR - 1e-6); else if (a.use && price && a.use.input + a.use.cached + a.use.write) cents = more(cost(price, a.use), a.dearer); else if (!price) cents = 0;
          if (signal.aborted) throw new Error(tr("Stopped."));
          if (a.end === "cut") throw /overloaded/.test(a.code ?? "") ? trouble(s, q.model, 529, "") : this.cut(s);
          if (a.end === "refused") throw Object.assign(new Error(tr("{0} did not want to answer that.", SERVICES[s].name)), { declined: true });
          if (a.end === "unfit") throw new Error(tr("{0} gave an answer that can't be read. Try again.", SERVICES[s].name));
          if (a.end === "long") throw new Error(tr("The answer got too long and was cut off. Ask for less at a time."));
          return a;
        }
      } finally {
        const told = this.ledger.settle(held, cents);
        if (told) this.ears.notice(told);
        this.ears.changed();
      }
      // Perhaps nobody offers it at that price any more. The new one has to fit under the limit like every other.
      if (dearer) { this.card(s).priced = 0; await this.fresh(s, signal); if (JSON.stringify(this.price(s, q.model)) !== JSON.stringify(price)) return this.once(s, q, signal, onText); }
      if (left.again === undefined || tried >= 2 || left.again > 20) throw left;
      await nap(Math.max(left.again, 1 + tried * 2) * 1000, signal);
    }
  }
  private cut(s: Service) { return new Error(tr("{0} stopped in the middle. Ask me once more.", SERVICES[s].name)); }

  /** One question whose answer has a fixed shape. */
  async json(s: Service, o: { system: string; prompt: string; schema: object }, signal: AbortSignal): Promise<any> {
    await this.ready; await this.fresh(s, signal);
    const a = await this.once(s, { model: this.card(s).model, system: o.system, items: [SPEECH[s].user(o.prompt)], tools: [], schema: o.schema, max: WORK }, signal, () => {});
    try { return JSON.parse(a.text.slice(a.text.indexOf("{"), a.text.lastIndexOf("}") + 1)); } catch { throw new Error(tr("{0} gave an answer that can't be read. Try again.", SERVICES[s].name)); }
  }

  /** Answers in the chat, with the same tools as every other assistant. Gives back what the next question goes on from. An answer that breaks off has that on its error. */
  async chat(s: Service, o: { prompt: string; context: string; history: { role: string; content: string }[]; thread: Thread | null; lang?: Lang; /** What is kept from assistants right now. */ hidden?: string }, talk: Talk, signal: AbortSignal): Promise<Thread> {
    await this.ready; await this.fresh(s, signal);
    const speech = SPEECH[s], { model } = this.card(s), old = o.thread, system = BRIEF + inLanguage(o.lang), under = system + (o.hidden ?? "");
    // Nothing that was sent before is ever changed: the services tie what they thought to the words before it.
    const on = old && old.service === s && old.model === model && old.under === under && JSON.stringify(old.items).length < LONG ? old.items : o.history.slice(-12).map((h) => (h.role === "user" ? speech.user(h.content) : speech.said(h.content || "-")));
    const items = [...on, speech.user(`${o.prompt}\n\n<window>${o.context}</window>`)], tools = ACTIONS.filter((a) => a.name !== "save_chat").map((a) => toolSpec(a) as any);
    let said = false, part = "";
    try {
      for (let turn = 0; turn < TURNS; turn++) {
        const a = await this.once(s, { model, system, items, tools, max: CHAT }, signal, (d) => { if (!part && said) talk.onText("\n\n"); said = true; part += d; talk.onText(d); });
        if (!a.calls.length) {
          if (!said) throw this.cut(s);
          return { service: s, model, under, items: [...items, ...a.items] };
        }
        const results: { call: Call; text: string }[] = [];
        for (const call of a.calls) results.push({ call, text: call.args === null ? "Error: the arguments could not be read as JSON. Call the tool again." : (await talk.onTool(call.name, call.args)).slice(0, 30_000) });
        items.push(...a.items, ...speech.results(results));
        part = "";
        if (signal.aborted) throw new Error(tr("Stopped."));
      }
      throw new Error(tr("{0} stopped before it was done. Ask it to go on.", SERVICES[s].name));
    } catch (e) {
      // What was said and done until then is there to go on from, and isn't done twice. A request that was too much is not sent again.
      const { unfit, declined } = e as { unfit?: boolean; declined?: boolean };
      if (!declined && (part || items.length > on.length + 1 || signal.aborted)) Object.assign(e as Error, { thread: unfit ? null : { service: s, model, under, items: [...items, speech.said(part.trim() || "-")] } });
      throw e;
    }
  }
}
export { Over };
