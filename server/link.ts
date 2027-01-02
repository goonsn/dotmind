/** The line from a device to the one with the main copy. */
import { type Keys, PORT, half, hex, keysOf, lock, meet, promise, random, unhex, unlock } from "../shared/channel.ts";
import type { Service } from "../shared/keyed.ts";
import { tr } from "../shared/lang.ts";

type Bytes = Uint8Array<ArrayBuffer>;
/** What only the device itself can do. */
export interface Wire {
  /** Sends bytes to an address on the home network. Fails when nobody is there. */
  post(url: string, bytes: Bytes, wait: number): Promise<{ status: number; bytes: Bytes }>;
  /** Calls out on the Wi-Fi and gives back who answered. */
  find(text: string): Promise<{ from: string; text: string }[]>;
}
export interface Pc { id: string; name: string; secret: string; host: string; port: number; phone: string }
export interface About { name: string; engine: string; claudeModel: string; claude: { in: boolean; plan: string; known: boolean }; found: { claude: boolean; gemini?: boolean; ollama: string[] };
  /** Services that answer there with a key. The key itself never leaves that computer. */
  keys?: { service: Service; model: string }[];
  /** Missing when the computer still runs an older version. */
  gemini?: { in: boolean } }
export interface Spot { id: string; name: string; host: string; port: number }

export class Away extends Error { constructor(name = "") { super(tr("{0} can't be reached right now.", name || tr("The other device"))); } }
export class Dropped extends Error { constructor(name = "") { super(tr("{0} no longer knows this device. Connect it again.", name || tr("The other device"))); } }

const text = new TextEncoder(), words = new TextDecoder();
const at = (host: string, port: number) => `http://${host}:${port}`;
/** Only places in the home, whatever anybody types or answers. */
export const nearby = (host: string) => /^(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3}|127\.0\.0\.1)$/.test(host) && host.split(".").every((n) => +n < 256);

/** Every device that is connecting another right now, or the one asked for. */
export async function look(wire: Wire, find?: string): Promise<Spot[]> {
  const out = new Map<string, Spot>();
  for (const a of await wire.find(JSON.stringify({ dotmind: 1, find })).catch(() => [])) {
    try {
      const j = JSON.parse(a.text);
      if (j.dotmind === 1 && /^[0-9a-f]{32}$/.test(j.id) && nearby(a.from) && Number.isInteger(j.port) && j.port > 0 && j.port < 65536) out.set(j.id, { id: j.id, name: String(j.name ?? "Mindspeck").slice(0, 40), host: a.from, port: j.port });
    } catch { /* something else on the network */ }
  }
  return [...out.values()];
}

/** Meets the other device. The number has to be the same on both screens before anything is kept. */
export async function greet(wire: Wire, host: string, port: number, phone: string, name: string) {
  if (!nearby(host)) throw new Error(tr("Type the address the other device shows, like 192.168.1.20."));
  const say = async (body: object) => {
    const r = await wire.post(`${at(host, port)}/pair`, text.encode(JSON.stringify(body)) as Bytes, 8000).catch(() => null);
    if (!r) throw new Error(tr("There is no answer. Check that both are on the same Wi-Fi."));
    if (r.status !== 200) throw new Error(tr("Press “Connect a device” in Mindspeck on the other one first."));
    const j = JSON.parse(words.decode(r.bytes));
    if (j.error) throw new Error(j.error);
    return j;
  };
  const own = await half(), one = await say({ step: 1, id: phone, name, open: hex(own.open) }), open = unhex(one.open);
  const { nonce } = await say({ step: 2, sid: one.sid, nonce: hex(own.nonce) }), its = unhex(nonce);
  if (its.length !== 16 || await promise(open, own.open, its) !== one.promise) throw new Error(tr("Something is wrong on this network. Nothing was connected."));
  const { number, secret } = await meet(own, open, { open, nonce: its }, own);
  const pc: Pc = { id: String(one.id), name: String(one.name).slice(0, 40), secret, host, port, phone };
  if (!/^[0-9a-f]{32}$/.test(pc.id)) throw new Error(tr("That is not Mindspeck."));
  return { number, pc, answer: () => say({ step: 3, sid: one.sid }).then((r) => r.answer as "wait" | "yes" | "no") };
}
export const defaultPort = PORT;

export class Link {
  pc: Pc;
  private wire: Wire;
  private name: string;
  private keys: Promise<Keys>;
  private session = "";
  private hi: Promise<void> | null = null;
  private n = 0;
  private met: (about: About, pc: Pc) => void;

  constructor(wire: Wire, pc: Pc, name: string, met: (about: About, pc: Pc) => void) {
    this.wire = wire; this.pc = pc; this.name = name; this.met = met; this.keys = keysOf(pc.secret);
  }
  private async send(path: string, body: unknown, wait: number): Promise<any> {
    const keys = await this.keys, r = hex(random(8)), { pc } = this;
    const bytes = await lock(keys.up, pc.phone, { path, body, r, s: this.session, n: ++this.n });
    const post = () => this.wire.post(`${at(this.pc.host, this.pc.port)}/box/${pc.phone}`, bytes, wait);
    let got = await post().catch(() => null);
    if (!got) {
      // It may have a new address since last time.
      const [spot] = await look(this.wire, pc.id);
      if (!spot) throw this.away();
      this.pc = { ...pc, host: spot.host, port: spot.port };
      got = await post().catch(() => { throw this.away(); });
    }
    if (got.status === 404) throw await this.gone();
    if (got.status !== 200) throw this.away();
    const a = await unlock(keys.down, pc.phone, got.bytes).catch(() => { throw this.away(); });
    if (a.r !== r) throw this.away();
    return a;
  }
  private away = () => new Away(this.pc.name);
  /** Something else may have taken the address. Only the device itself can say that it forgot this one. */
  private async gone(): Promise<Error> {
    const [spot] = await look(this.wire, this.pc.id);
    if (!spot || (spot.host === this.pc.host && spot.port === this.pc.port)) return spot ? new Dropped(this.pc.name) : this.away();
    this.pc = { ...this.pc, host: spot.host, port: spot.port };
    return this.away();
  }
  private hello() {
    return (this.hi ??= this.send("hello", { name: this.name }, 6000).then(({ data }) => { this.session = data.s; this.pc = { ...this.pc, name: data.name }; this.met(data, this.pc); }).finally(() => { this.hi = null; }));
  }
  async ask<T = any>(path: string, body: unknown = {}, wait = 30_000): Promise<T> {
    for (let i = 0; i < 3; i++) {
      if (!this.session) await this.hello();
      const s = this.session, a = await this.send(path, body, wait);
      if (a.again) { if (this.session === s) this.session = ""; continue; }
      if (a.error) throw new Error(a.error);
      return a.data;
    }
    throw this.away();
  }
  /** Says hello again before the next question, so the other tells what is new about its assistants. */
  fresh() { this.session = ""; }
}
