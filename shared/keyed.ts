/** The services that answer with a key of one's own: where they are, what they offer and what that costs. */

import { place } from "./lang.ts";

export type Service = "claude" | "chatgpt" | "gemini" | "openrouter";
/** Dollars for a million tokens. With more than `from` tokens going in, the whole request costs what `over` says. */
export interface Rate { input: number; cached: number; write: number; output: number }
export interface Price extends Rate { over?: Rate & { from: number }; /** Dollars for each request on top. */ each?: number }
export interface Model { id: string; name: string; price: Price }
export interface About { name: string; company: string; host: string; /** The page where a key is made. */ page: string; /** The page with the service's own limits. */ own: string; /** How its keys begin, where that is certain. */ begins?: string; check: string; ask: string; list?: string; /** The cheap one first, which is where everybody starts. */ models: Model[] }

const rate = (input: number, cached: number, write: number, output: number): Rate => ({ input, cached, write, output });

/** The day these prices were read on the services' own pages. OpenRouter tells its prices itself, and these are for when it can't be asked. */
export const LOOKED_UP = "2027-01-02";
export const SERVICES: Record<Service, About> = {
  claude: {
    name: "Claude", company: "Anthropic", host: "https://api.anthropic.com", page: "https://platform.claude.com/settings/keys", own: "https://platform.claude.com/settings/limits", begins: "sk-ant-", check: "/v1/models?limit=1000", ask: "/v1/messages",
    models: [
      { id: "claude-haiku-5-5", name: "Haiku 5.5", price: { ...rate(0.1, 0.01, 0.125, 0.5), over: { from: 100_000, ...rate(0.5, 0.05, 0.625, 2.5) } } },
      { id: "claude-sonnet-5-6", name: "Sonnet 5.6", price: rate(2, 0.1, 2.5, 10) },
      { id: "claude-opus-5-6", name: "Opus 5.6", price: rate(4, 0.2, 5, 20) },
    ],
  },
  chatgpt: {
    name: "ChatGPT", company: "OpenAI", host: "https://api.openai.com", page: "https://platform.openai.com/api-keys", own: "https://platform.openai.com/settings/organization/limits", check: "/v1/models", ask: "/v1/responses",
    models: [
      { id: "gpt-6-luna", name: "GPT-6 Luna", price: { ...rate(0.1, 0.01, 0.125, 0.5), over: { from: 272_000, ...rate(0.2, 0.02, 0.25, 0.75) } } },
      { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", price: { ...rate(2, 0.1, 2.5, 10), over: { from: 272_000, ...rate(4, 0.2, 5, 15) } } },
      { id: "gpt-6.3-astra", name: "GPT-6.3 Astra", price: { ...rate(8, 0.4, 10, 40), over: { from: 272_000, ...rate(16, 0.8, 20, 60) } } },
    ],
  },
  gemini: {
    name: "Gemini", company: "Google", host: "https://generativelanguage.googleapis.com", page: "https://aistudio.google.com/api-keys", own: "https://aistudio.google.com/spend", check: "/v1beta/models?pageSize=1000", ask: "/v1beta/interactions",
    models: [
      { id: "gemini-3.5-flash-lite", name: "3.5 Flash-Lite", price: rate(0.3, 0.03, 0.3, 2.5) },
      { id: "gemini-helium", name: "Helium", price: rate(1.5, 0.075, 1.875, 7.5) },
      { id: "gemini-4-carbon", name: "4 Carbon", price: rate(4, 0.2, 5, 20) },
    ],
  },
  openrouter: {
    name: "OpenRouter", company: "OpenRouter", host: "https://openrouter.ai", page: "https://openrouter.ai/settings/keys", own: "https://openrouter.ai/settings/keys", begins: "sk-or-", check: "/api/v1/key", ask: "/api/v1/responses", list: "/api/v1/models",
    models: [
      { id: "openai/gpt-6-luna", name: "GPT-6 Luna", price: { ...rate(0.1, 0.01, 0.125, 0.5), over: { from: 272_000, ...rate(0.2, 0.02, 0.25, 0.75) } } },
      { id: "anthropic/claude-sonnet-5.6", name: "Sonnet 5.6", price: rate(2, 0.1, 2.5, 10) },
      { id: "anthropic/claude-opus-5.6", name: "Opus 5.6", price: rate(4, 0.2, 5, 20) },
    ],
  },
};
export const ORDER = Object.keys(SERVICES) as Service[];
export const isService = (s: unknown): s is Service => typeof s === "string" && Object.hasOwn(SERVICES, s);

/** An engine that answers with a key: `key:` is one on this device, `lent:` one on the computer a phone is connected to. */
export const keyOf = (engine: string): Service | null => { const m = /^(?:key|lent):(\w+)$/.exec(engine); return m && isService(m[1]) ? m[1] : null; };
export const modelLabel = (s: Service, id: string) => SERVICES[s].models.find((m) => m.id === id)?.name ?? id;

// ---- money ----

/** Money is counted in whole billionths of a dollar, so nothing is lost to rounding. What is left of one counts as one. */
export const DOLLAR = 1_000_000_000;
/** What somebody typed as an amount of dollars. Nothing typed means no limit. 1,000 may be one dollar or a thousand, so it is no amount. */
export const amountOf = (t: string) => { const s = t.trim().replace(/^\$|\$$/g, "").trim(), n = s.replace(",", "."); return s === "" ? null : !/^[1-9]\d{0,2}[.,]\d{3}$/.test(s) && /^\d*\.?\d+$|^\d+\.$/.test(n) ? Math.round(Number(n) * DOLLAR) : NaN; };
/** Less than a cent is said as the one digit that counts. */
export const dollars = (n: number) => (n / DOLLAR).toLocaleString(place("en"), { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", ...(n > 0 && n < DOLLAR / 100 && { maximumSignificantDigits: 1 }) });
const up = (n: number) => Math.ceil(n - 1e-6);
/** `input` is what was neither read from the cache nor written to it. */
export interface Use { input: number; cached: number; write: number; output: number }
/** A dollar for a million tokens is a thousand billionths for one. */
const sum = (r: Rate, u: Use, each = 0) => up((r.input * u.input + r.cached * u.cached + r.write * u.write + r.output * u.output) * 1000 + each * DOLLAR);
export const cost = (p: Price, u: Use) => sum(p.over && u.input + u.cached + u.write > p.over.from ? p.over : p, u, p.each);
/** The most a request can cost. A token is never shorter than one byte, and the service adds a little of its own. */
export function most(p: Price, bytes: number, output: number) {
  const input = bytes + 2000, r = p.over && input > p.over.from ? p.over : p;
  return sum({ ...r, input: Math.max(r.input, r.write, r.cached) }, { input, cached: 0, write: 0, output }, p.each);
}

/** A question in the chat: it looks something up, reads it and answers. */
export const TYPICAL: Use = { input: 24_000, cached: 0, write: 0, output: 900 };

/** What the window is told about a key. The key itself is never part of it. Money is in billionths of a dollar. */
export interface KeyState { last4: string; model: string; models: string[]; /** About what a question in the chat costs. Nothing when nobody told the price. */ typical: number | null; month: number | null; day: number | null; spentMonth: number; spentDay: number; /** Whether it is still there after closing Mindspeck. */ kept: boolean }
export type KeyStates = Partial<Record<Service, KeyState>>;
