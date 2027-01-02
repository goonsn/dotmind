/** Stand-ins for the four services, so no test ever needs a real key. They are strict about what the real ones turn down. */
import { createHash } from "node:crypto";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { type Service, SERVICES } from "../shared/keyed.ts";

export const KEY: Record<Service, string> = { claude: "sk-ant-stand-in-0000-1a2b", chatgpt: "sk-proj-stand-in-0000-3c4d", gemini: "AQ.stand-in-0000-5e6f", openrouter: "sk-or-v1-stand-in-0000-7g8h" };
export interface Plan {
  text?: string; calls?: { name: string; args: unknown }[]; /** What is asked for in a fixed shape. */ json?: unknown;
  use?: { input?: number; cached?: number; write?: number; output?: number; think?: number };
  status?: number; error?: unknown; wait?: number; /** Ends the connection in the middle. */ cut?: boolean; /** Waits before anything is said, in ms. */ slow?: number; /** Says half, then nothing more. */ hang?: boolean;
  stop?: string; dollars?: number; raw?: string; /** Said as it is about the use, over the rest. */ usage?: object;
}
export interface Seen { service: Service; path: string; headers: Record<string, string | string[] | undefined>; body: any }
const nap = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const USE = { input: 1000, cached: 0, write: 0, output: 100, think: 0 };

/** Shapes the services would answer 400 to. */
function badShape(s: any): string {
  if (Array.isArray(s)) return s.map(badShape).find(Boolean) ?? "";
  if (!s || typeof s !== "object") return "";
  const odd = Object.keys(s).find((k) => !["type", "description", "enum", "const", "items", "anyOf", "properties", "required", "additionalProperties"].includes(k));
  if (odd) return `unknown keyword ${odd}`;
  if (s.properties && (s.additionalProperties !== false || Object.keys(s.properties).some((k) => !s.required?.includes(k)))) return "every property must be required";
  return [s.items, ...(s.anyOf ?? []), ...Object.values(s.properties ?? {})].map(badShape).find(Boolean) ?? "";
}
/** What was thought belongs to all that stood before it, word for word. */
const signed = (b: any, before: any[]) => createHash("sha256").update(JSON.stringify([b.model, b.system, b.tools, before])).digest("hex").slice(0, 12);
function wrong(s: Service, b: any): string {
  if (!b || typeof b.model !== "string" || b.stream !== true) return "model and stream are needed";
  if ("temperature" in b || "top_p" in b) return "temperature is not supported";
  if (s === "claude") {
    if (!(b.max_tokens > 0)) return "max_tokens is needed";
    for (let i = 0; i < b.messages.length; i++) {
      const m = b.messages[i], uses = m.role === "assistant" ? m.content.filter((c: any) => c.type === "tool_use").map((c: any) => c.id) : [], next = (b.messages[i + 1]?.content ?? []).filter((c: any) => c.type === "tool_result").map((c: any) => c.tool_use_id);
      if (uses.length && JSON.stringify(uses) !== JSON.stringify(next)) return "tool_use ids were found without tool_result blocks immediately after";
      if (m.content.some((c: any) => c.type === "thinking" && c.signature !== signed(b, b.messages.slice(0, i)))) return "thinking blocks cannot be modified";
      if (m.content.some((c: any) => c.type === "text" && !c.text)) return "text content blocks must be non-empty";
    }
    return b.output_config?.format ? badShape(b.output_config.format.schema) : "";
  }
  if (b.store !== false) return "nothing may be stored";
  if (s === "chatgpt" && b.service_tier !== "default") return "the project's own setting would be used";
  if (s === "gemini") {
    const calls = b.input.filter((i: any) => i.type === "function_call").map((i: any) => i.id), results = b.input.filter((i: any) => i.type === "function_result").map((i: any) => i.call_id);
    if (JSON.stringify(calls) !== JSON.stringify(results)) return "function results don't match";
    if (b.input.some((i: any) => i.type === "thought" && i.signature !== "signed")) return "thought signature missing";
    return b.response_format ? badShape(b.response_format.schema) : "";
  }
  const calls = b.input.filter((i: any) => i.type === "function_call").map((i: any) => i.call_id), results = b.input.filter((i: any) => i.type === "function_call_output").map((i: any) => i.call_id);
  if (JSON.stringify(calls) !== JSON.stringify(results)) return "No tool output found for function call";
  if (b.input.some((i: any) => i.type === "reasoning" && i.encrypted_content !== "locked")) return "reasoning was changed";
  return b.text?.format ? badShape(b.text.format.schema) : "";
}

const FAULT: Record<Service, (status: number) => unknown> = {
  claude: (n) => ({ type: "error", error: { type: n === 401 ? "authentication_error" : n === 429 ? "rate_limit_error" : n === 529 ? "overloaded_error" : n === 400 ? "invalid_request_error" : "api_error", message: "invalid x-api-key" } }),
  chatgpt: (n) => ({ error: { message: `Incorrect API key provided: ${KEY.chatgpt}`, type: n === 401 ? "invalid_request_error" : "server_error", code: n === 401 ? "invalid_api_key" : n === 429 ? "rate_limit_exceeded" : null } }),
  gemini: (n) => (n === 401 ? [{ error: { code: 400, message: "API key not valid.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } }] : { error: { code: n, message: "no", status: n === 429 ? "rate_limit_exceeded" : "INTERNAL" } }),
  openrouter: (n) => ({ error: { code: n, message: "No auth credentials found" } }),
};

function stream(s: Service, p: Plan, asked: any, n: number): [string, unknown][] {
  const u = { ...USE, ...p.use }, text = p.json !== undefined ? JSON.stringify(p.json) : p.text ?? "", half = Math.ceil(text.length / 2), parts = text ? [text.slice(0, half), text.slice(half)].filter(Boolean) : [], calls = (p.calls ?? []).map((c, i) => ({ ...c, id: `call_${n}_${i}`, raw: typeof c.args === "string" ? c.args : JSON.stringify(c.args) }));
  if (s === "claude") {
    const use = { input_tokens: u.input, cache_read_input_tokens: u.cached, cache_creation_input_tokens: u.write }, out: [string, unknown][] = [["message_start", { type: "message_start", message: { id: "m", role: "assistant", content: [], usage: { ...use, output_tokens: 1 } } }], ["ping", { type: "ping" }]];
    let i = 0;
    const block = (b: object, deltas: object[]) => { out.push(["content_block_start", { type: "content_block_start", index: i, content_block: b }], ...deltas.map((d): [string, unknown] => ["content_block_delta", { type: "content_block_delta", index: i, delta: d }]), ["content_block_stop", { type: "content_block_stop", index: i }]); i++; };
    block({ type: "thinking", thinking: "", signature: "" }, [{ type: "signature_delta", signature: signed(asked, asked.messages) }]);
    if (parts.length) block({ type: "text", text: "" }, parts.map((t) => ({ type: "text_delta", text: t })));
    for (const c of calls) block({ type: "tool_use", id: c.id, name: c.name, input: {} }, [{ type: "input_json_delta", partial_json: c.raw.slice(0, 3) }, { type: "input_json_delta", partial_json: c.raw.slice(3) }]);
    out.push(["message_delta", { type: "message_delta", delta: { stop_reason: p.stop ?? (calls.length ? "tool_use" : "end_turn") }, usage: { output_tokens: u.output + u.think, ...p.usage } }], ["message_stop", { type: "message_stop" }]);
    return out;
  }
  if (s === "gemini") {
    const out: [string, unknown][] = [["interaction.created", { event_type: "interaction.created", interaction: { status: "in_progress" } }]];
    let i = 0;
    const step = (b: object, deltas: object[]) => { out.push(["step.start", { event_type: "step.start", index: i, step: b }], ...deltas.map((d): [string, unknown] => ["step.delta", { event_type: "step.delta", index: i, delta: d }]), ["step.stop", { event_type: "step.stop", index: i }]); i++; };
    step({ type: "thought" }, [{ type: "thought_signature", signature: "signed" }]);
    for (const c of calls) step({ type: "function_call", id: c.id, name: c.name, arguments: {} }, [{ type: "arguments_delta", arguments: c.raw.slice(0, 4) }, { type: "arguments_delta", arguments: c.raw.slice(4) }]);
    if (parts.length) step({ type: "model_output" }, parts.map((t) => ({ type: "text", text: t })));
    out.push(["interaction.completed", { event_type: "interaction.completed", interaction: { status: p.stop ?? (calls.length ? "requires_action" : "completed"), usage: { total_input_tokens: u.input + u.cached, total_cached_tokens: u.cached, total_output_tokens: u.output, total_thought_tokens: u.think, ...p.usage } } }]);
    return out;
  }
  const items: any[] = [{ type: "reasoning", id: `rs_${n}`, summary: [], encrypted_content: "locked" }], out: [string, unknown][] = [["response.created", { type: "response.created", response: { status: "in_progress" } }]];
  out.push(["response.output_item.done", { type: "response.output_item.done", output_index: 0, item: items[0] }]);
  if (parts.length) {
    const item = { type: "message", id: `msg_${n}`, role: "assistant", content: [{ type: "output_text", text }] };
    out.push(...parts.map((d): [string, unknown] => ["response.output_text.delta", { type: "response.output_text.delta", output_index: 1, content_index: 0, delta: d }]), ["response.output_item.done", { type: "response.output_item.done", output_index: 1, item }]);
    items.push(item);
  }
  for (const c of calls) {
    const item = { type: "function_call", id: `fc_${c.id}`, call_id: c.id, name: c.name, arguments: c.raw };
    out.push(["response.output_item.added", { type: "response.output_item.added", output_index: items.length, item: { ...item, arguments: "" } }], ["response.function_call_arguments.delta", { type: "response.function_call_arguments.delta", output_index: items.length, delta: c.raw }], ["response.output_item.done", { type: "response.output_item.done", output_index: items.length, item }]);
    items.push(item);
  }
  const usage = { input_tokens: u.input + u.cached + u.write, input_tokens_details: { cached_tokens: u.cached, cache_write_tokens: u.write }, output_tokens: u.output + u.think, output_tokens_details: { reasoning_tokens: u.think }, ...(s === "openrouter" && p.dollars !== undefined && { cost: p.dollars }), ...p.usage };
  const end = p.stop === "incomplete" ? "response.incomplete" : p.stop === "failed" ? "response.failed" : "response.completed";
  out.push([end, { type: end, response: { model: asked.model, output: items, usage, ...(p.stop === "incomplete" && { incomplete_details: { reason: "max_output_tokens" } }), ...(p.stop === "failed" && { error: { code: "server_error" } }) } }]);
  return out;
}

const LIVE = [{ id: "openai/gpt-6-luna", pricing: { prompt: "0.0000001", completion: "0.0000005", input_cache_read: "0.00000001" } }, { id: "anthropic/claude-sonnet-5.6", pricing: { prompt: "0.000002", completion: "0.00001", input_cache_read: "0.0000001", input_cache_write: "0.0000025" } }, { id: "anthropic/claude-opus-5.6", pricing: { prompt: "0.000004", completion: "0.00002" } }, { id: "maker/free", pricing: { prompt: "0", completion: "0" } }, { id: "maker/steps", pricing: { prompt: "0.000001", completion: "0.000002", overrides: [{ min_prompt_tokens: 1000, prompt: "0.000002", completion: "0.000004" }] } }, { id: "maker/secretive" }];

export async function standIn(answer: (s: Seen) => Plan = () => ({ text: "Hello there." }), port = 0) {
  const seen: Seen[] = [], plans: Plan[] = [];
  let n = 0;
  const server = createServer(async (req, res) => {
    const [, service, rest] = /^\/(\w+)(\/.*)$/.exec(req.url!)! as unknown as [string, Service, string];
    let text = "";
    for await (const c of req) text += c;
    const headers = req.headers, body = text ? JSON.parse(text) : null, one: Seen = { service, path: rest, headers, body };
    seen.push(one);
    const json = (r: ServerResponse, code: number, data: unknown, more = {}) => r.writeHead(code, { "content-type": "application/json", ...more }).end(JSON.stringify(data));
    const key = service === "claude" ? headers["x-api-key"] : service === "gemini" ? headers["x-goog-api-key"] : String(headers.authorization ?? "").replace(/^Bearer /, "");
    if (rest === SERVICES[service].list) return void json(res, 200, { data: LIVE });
    if (key !== KEY[service] || (service === "claude" && headers["anthropic-version"] !== "2026-10-21")) return void json(res, service === "gemini" ? 400 : 401, FAULT[service](401));
    if (rest === SERVICES[service].check) return void json(res, 200, service === "openrouter" ? { data: { label: "x", usage: 0 } } : service === "gemini" ? { models: SERVICES.gemini.models.map((m) => ({ name: `models/${m.id}` })) } : { data: [...SERVICES[service].models.map((m) => ({ id: m.id })), { id: "brand-new" }] });
    if (rest !== SERVICES[service].ask) return void json(res, 404, {});
    const bad = wrong(service, body);
    if (bad) { console.error(`stand-in ${service}: ${bad}`); return void json(res, 400, { error: { message: bad } }); }
    const roof = body.provider?.max_price, list = LIVE.find((m) => m.id === body.model)?.pricing;
    if (roof && list && (roof.prompt < +list.prompt * 1e6 - 1e-9 || roof.completion < +list.completion * 1e6 - 1e-9)) return void json(res, 404, { error: { code: 404, message: "No endpoints found" } });
    const p = plans.shift() ?? answer(one);
    if (p.slow) await nap(p.slow);
    if (p.status) return void json(res, p.status, p.error ?? FAULT[service](p.status), p.wait ? { "retry-after": String(p.wait) } : {});
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (p.raw !== undefined) return void res.end(p.raw);
    if (service === "openrouter") res.write(": OPENROUTER PROCESSING\n\n");
    const events = stream(service, p, body, ++n), most = p.cut || p.hang ? Math.ceil(events.length / 2) : events.length;
    for (const [event, data] of events.slice(0, most)) { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); await nap(1); }
    if (p.hang) return;
    if (p.cut) return void res.destroy();
    res.end(service === "claude" ? "" : "data: [DONE]\n\n");
  });
  await new Promise<void>((ok) => server.listen(port, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, plans, asked: () => seen.filter((s) => s.path === SERVICES[s.service].ask), close: () => { server.closeAllConnections(); server.close(); } };
}
