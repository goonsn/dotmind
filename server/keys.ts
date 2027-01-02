/** Where the keys are on a computer, and the only place that puts one into a request. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type Service, SERVICES, isService } from "../shared/keyed.ts";
import { type Carrier, Purse, type Reply, Unsent } from "./keyed.ts";
import { Ledger, type Notice } from "./spend.ts";

/** Asks the system to lock a text away, or to open it again. Gives nothing where the system can't. */
export type Seal = (what: "seal" | "open", text: string) => Promise<string | null>;

const file = (path: string) => ({
  load: () => (existsSync(path) ? readFileSync(path, "utf8") : ""),
  save: (text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(`${path}.new`, text, { mode: 0o600 }); renameSync(`${path}.new`, path); },
});

/** In the app the window's own process can reach the system's lock. Started from the source there is none, and keys stay in memory. */
export function systemSeal(): Seal {
  const port = (process as any).parentPort as { on(e: "message", f: (m: { data: any }) => void): void; postMessage(m: unknown): void } | undefined;
  if (!port) return async () => null;
  const waiting = new Map<number, (text: string | null) => void>();
  let n = 0;
  port.on("message", ({ data }) => { if (data?.sealed === undefined) return; waiting.get(data.id)?.(typeof data.sealed === "string" ? data.sealed : null); waiting.delete(data.id); });
  return (what, text) => new Promise((ok) => { const id = ++n; waiting.set(id, ok); setTimeout(() => { if (waiting.delete(id)) ok(null); }, 10_000).unref(); port.postMessage({ seal: what, id, text }); });
}

/** The tests put their own stand-ins in the place of the services. The installed app can't be told to, and it is never another computer. */
function hostOf(s: Service): string {
  const to = process.env.MINDSPECK_STAND_IN ?? "";
  return import.meta.url.endsWith(".ts") && !(process as any).parentPort && /^http:\/\/127\.0\.0\.1:\d+$/.test(to) ? `${to}/${s}` : SERVICES[s].host;
}
const SIGN: Record<Service, (key: string) => Record<string, string>> = {
  claude: (k) => ({ "x-api-key": k, "anthropic-version": "2026-10-21" }),
  chatgpt: (k) => ({ authorization: `Bearer ${k}` }),
  gemini: (k) => ({ "x-goog-api-key": k }),
  openrouter: (k) => ({ authorization: `Bearer ${k}` }),
};
/** Failures from before anything was sent. */
const BEFORE = /^(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ENETDOWN|UND_ERR_CONNECT_TIMEOUT|CERT_\w+|ERR_TLS_\w+|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_\w+)$/;
const never = (e: any): boolean => !!e && (BEFORE.test(String(e.code ?? "")) || never(e.cause) || (Array.isArray(e.errors) && e.errors.length > 0 && e.errors.every(never)));

/** Sends one request to the address that belongs to the service, and follows nobody elsewhere. */
export async function post(s: Service, path: string, body: string | null, signal: AbortSignal, key: string): Promise<Reply> {
  if (path !== SERVICES[s].check && path !== SERVICES[s].ask && path !== SERVICES[s].list) throw new Unsent("Unknown address.");
  let r: Response;
  try {
    r = await fetch(hostOf(s) + path, { method: body === null ? "GET" : "POST", headers: { ...SIGN[s](key), ...(body !== null && { "content-type": "application/json" }) }, body: body ?? undefined, redirect: "manual", signal });
  } catch (e) { throw never(e) ? new Unsent("The service can't be reached.") : new Error("The connection broke."); }
  const wait = Number(r.headers.get("retry-after")), stream = r.body;
  return { status: r.status, wait: Number.isFinite(wait) && wait > 0 ? wait : 0, text: (async function* () { if (!stream) return; const d = new TextDecoder(); for await (const c of stream) yield d.decode(c as Uint8Array, { stream: true }); yield d.decode(); })() };
}

/** Keys locked by the system lie in a file of their own beside the record, so no copy of the record ever holds one. */
export class Vault implements Carrier {
  private disk: { load(): string; save(text: string): void };
  private seal: Seal;
  private locked: Partial<Record<Service, string>> = {};
  private open: Partial<Record<Service, string>> = {};
  constructor(disk: { load(): string; save(text: string): void }, seal: Seal) {
    this.disk = disk; this.seal = seal;
    try { for (const [s, t] of Object.entries(JSON.parse(disk.load() || "{}"))) if (isService(s) && typeof t === "string") this.locked[s] = t; } catch { /* then they have to be put in again */ }
  }
  private save() { this.disk.save(JSON.stringify(this.locked)); }
  async has() {
    // One that this computer can't open any more, such as after a move to another, is no use.
    for (const s of Object.keys(this.locked) as Service[]) { const k = await this.seal("open", this.locked[s]!); if (k) this.open[s] = k; }
    return Object.keys(this.open) as Service[];
  }
  async put(s: Service, key: string) {
    const locked = await this.seal("seal", key);
    if (locked) this.locked[s] = locked; else delete this.locked[s];
    this.save();
    this.open[s] = key;
    return !!locked;
  }
  kept(s: Service) { return !!this.locked[s]; }
  async drop(s: Service) { delete this.open[s]; delete this.locked[s]; this.save(); }
  async send(s: Service, path: string, body: string | null, signal: AbortSignal, key = this.open[s]) {
    if (!key) throw new Unsent("There is no key.");
    return post(s, path, body, signal, key);
  }
}

export function openPurse(home: string, ears: { changed(): void; notice(n: Notice): void }, seal = systemSeal()): Purse {
  const at = (name: string) => file(join(home, "keys", name));
  return new Purse({ carrier: new Vault(at("keys.json"), seal), ledger: new Ledger(at("spent.json")), disk: at("models.json"), ...ears });
}
