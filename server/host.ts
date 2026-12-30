/** The device with the main copy. It is off until you connect another one, and then only answers devices you have connected. */
import { createHash } from "node:crypto";
import { BLOCK, type Block, type Done, type Half, type Keys, type Op, type Rows, type Sheet, TABLES, asOf, half, hex, keysOf, lock, meet, pairUp, promise, random, unhex, unlock } from "../shared/channel.ts";
import { rename } from "../shared/ids.ts";
import { type Core, core, redo } from "./core.ts";
import type { NextJob } from "../shared/types.ts";
import type { Ask } from "./next.ts";
import type { Store } from "./store.ts";
import { type Lang, isLang, tr } from "../shared/lang.ts";

type Tell = (type: string, data: unknown) => void;
interface Device { id: string; name: string; secret: string; since: number; seen: number }
/** One connection an AI works on for another device, which asks now and then whether it is done. */
interface Job { id: number; key: string; /** How often something was heard of it, and what. */ n: number; at?: Pick<NextJob, "reads" | "steps">; over: boolean; error?: string; waiting: (() => void) | null; stop(): void }
interface Live { job?: Job; keys: Keys; seat: Core; sessions: Map<string, Set<number>>; events: { n: number; type: string; data: unknown }[]; count: number; waiting: (() => void) | null; chatting: boolean; reading: number; met: Set<string> }
interface Try { sid: string; id: string; name: string; own: Half; other: Uint8Array<ArrayBuffer>; number?: string; secret?: string; answer?: boolean }
/** One question from the network, and how to answer it. */
export interface Knock { path: string; /** It carries the mark that a web page can't send. */ known: boolean; read(max: number): Promise<Uint8Array>; gone(run: () => void): void }
export interface Answer { status: number; bytes?: Uint8Array; json?: object }
/** The part that listens on the network. A computer and a phone each have their own. */
export interface Air {
  /** Starts to listen, and gives back the port. `hear` answers a call for Mindspeck on the Wi-Fi. */
  open(knock: (k: Knock) => Promise<Answer>, hear: (text: string) => string): Promise<number>;
  close(): void;
  /** Where this device is on the home network, for typing in by hand. */
  addresses(): string[];
}
interface Options {
  mine: Store; air: Air; name: string;
  /** Where the keys are kept, which is never with the notes. */
  keys: { load(): string; save(text: string): void };
  changed(): void;
  /** Something about the devices themselves changed. */
  state(): void;
  /** Which assistants this device can lend another. */
  about(): Promise<object>;
  chat(text: string, engine: string, at: Core, tell: Tell, model?: string, lang?: Lang): Promise<void>;
  stop(): void;
  /** Lets this computer's AI work on a connection for another device. */
  think?(a: Ask, found: (key: string) => void, steps: (at: Pick<NextJob, "reads" | "steps">) => void): { done: Promise<string>; stop(): void };
  forget(at: Core): void;
}

const WAIT = 180_000;
/** Old changes can hold a lot, and only the newest are ever taken back. */
const CHANGES = 300;
const SETTINGS = ["groups", "homes", "spaces", "look", "sight", "next", "imports", "ends"];

export class Host {
  private o: Options;
  private kept = { id: "", devices: [] as Device[] };
  private live = new Map<string, Live>();
  private port = 0;
  private opening: Promise<void> | null = null;
  private open = 0;
  private closing: ReturnType<typeof setTimeout> | undefined;
  private trying: Try | null = null;
  private failed = "";
  /** The device whose chat is being answered. */
  private at: Live | null = null;
  private boot = hex(random(6));

  constructor(o: Options) {
    this.o = o;
    try { this.kept = { ...this.kept, ...JSON.parse(o.keys.load()) }; } catch { /* no device yet */ }
  }
  private save() { this.o.keys.save(JSON.stringify(this.kept)); }
  get busy() { return this.kept.devices.length > 0; }

  /** What the window shows. Keys stay here. */
  state() {
    return {
      devices: this.kept.devices.map(({ id, name, since, seen }) => ({ id, name, since, seen })), open: this.pairing(), failed: this.failed,
      number: this.trying?.number && this.trying.answer === undefined ? this.trying.number : "", name: this.trying?.name ?? "", address: this.port ? this.o.air.addresses() : [], port: this.port,
    };
  }
  private pairing = () => Date.now() < this.open;
  async start() { if (this.busy) await this.listen().catch((e) => { this.failed = why(e); }); }
  async pair(on: boolean) {
    // The other device still has to hear the answer, so the window closing here doesn't cut it off.
    if (!on && this.trying?.answer !== undefined) { this.open = 0; this.o.state(); return this.state(); }
    clearTimeout(this.closing);
    this.trying = null; this.failed = "";
    this.open = on ? Date.now() + WAIT : 0;
    if (on) {
      if (!this.kept.id) { this.kept.id = hex(random(16)); this.save(); }
      try { await this.listen(); } catch (e) { this.open = 0; this.failed = why(e); }
      this.closing = setTimeout(() => void this.pair(false), WAIT + 500);
      unref(this.closing);
    } else this.rest();
    this.o.state();
    return this.state();
  }
  /** Both screens show the same number, or somebody else is on the line. */
  async match(yes: boolean) {
    const t = this.trying;
    if (!t?.secret || t.answer !== undefined) throw new Error(tr("No device is waiting."));
    t.answer = yes;
    if (yes) {
      this.live.delete(t.id);
      this.kept.devices = [...this.kept.devices.filter((p) => p.id !== t.id), { id: t.id, name: t.name, secret: t.secret, since: Date.now(), seen: 0 }];
      this.save();
      this.open = Date.now() + 20_000;
    } else { this.open = 0; this.failed = tr("The numbers were different, so nothing was connected. Try again."); }
    clearTimeout(this.closing);
    this.closing = setTimeout(() => { this.open = 0; this.trying = null; this.rest(); this.o.state(); }, 20_000);
    unref(this.closing);
    this.o.state();
    return this.state();
  }
  drop(id: string) {
    this.kept.devices = this.kept.devices.filter((p) => p.id !== id);
    this.live.delete(id);
    this.save();
    this.rest();
    this.o.state();
    return this.state();
  }
  close() { if (this.port) this.o.air.close(); this.port = 0; }
  /** With no device to answer, nothing is left listening. */
  private rest() { if (!this.kept.devices.length && !this.pairing()) this.close(); }

  private listen(): Promise<void> {
    if (this.port) return Promise.resolve();
    return (this.opening ??= this.o.air.open((k) => this.answer(k), (text) => this.hear(text)).then((port) => { this.port = port; }).finally(() => { this.opening = null; }));
  }
  /** Another device calls out on the Wi-Fi to find this one. Strangers only hear something while you are connecting one. */
  private hear(text: string): string {
    let q: any;
    try { q = JSON.parse(text.slice(0, 300)); } catch { return ""; }
    if (q?.dotmind !== 1 || !(q.find ? q.find === this.kept.id : this.pairing())) return "";
    return JSON.stringify({ dotmind: 1, id: this.kept.id, port: this.port, ...(this.pairing() && { name: this.o.name }) });
  }

  private async answer(k: Knock): Promise<Answer> {
    const id = k.known && k.path.match(/^\/box\/([0-9a-f]{32})$/)?.[1], p = id && this.kept.devices.find((d) => d.id === id);
    if (!p && !(k.known && k.path === "/pair" && (this.pairing() || this.trying))) return { status: 404 };
    // Anybody on the Wi-Fi can knock, and only the words inside tell who it is. So only a few are heard at once.
    const known = p && await this.wake(p);
    if (known && known.reading >= 4) return { status: 503 };
    if (known) known.reading++;
    let bytes: Uint8Array<ArrayBuffer>;
    try { bytes = new Uint8Array(await k.read(p ? 48_000_000 : 4_000)); } finally { if (known) known.reading--; }
    if (!p || !known) { try { return { status: 200, json: await this.greet(JSON.parse(new TextDecoder().decode(bytes))) }; } catch (e) { return { status: 200, json: { error: (e as Error).message } }; } }
    const live = known;
    let q: any;
    try { q = await unlock(live.keys.up, p.id, bytes); } catch { return { status: 403 }; }
    const reply = async (d: object): Promise<Answer> => ({ status: 200, bytes: await lock(live.keys.down, p.id, { ...d, r: q.r }) });
    if (q.path === "hello") {
      if (live.met.has(q.r)) return { status: 403 };
      live.met.add(q.r);
      if (live.met.size > 500) live.met.delete(live.met.values().next().value!);
      const s = hex(random(12));
      live.sessions.set(s, new Set());
      for (const old of live.sessions.keys()) if (live.sessions.size > 4) live.sessions.delete(old);
      if (q.body?.name) p.name = String(q.body.name).slice(0, 40);
      return reply({ data: { s, name: this.o.name, ...await this.o.about() } });
    }
    // Each message counts once. One that was recorded and sent again is turned away.
    const seen = live.sessions.get(q.s);
    if (!seen || !Number.isInteger(q.n) || seen.has(q.n)) return reply({ again: true });
    seen.add(q.n);
    try { return await reply({ data: await this.serve(p, live, q.path, q.body ?? {}, k.gone) ?? {} }); } catch (e) { return reply({ error: (e as Error).message }); }
  }

  /** Two strangers agree on a secret. The person compares the numbers on both screens. */
  private async greet(a: any): Promise<object> {
    if (a.step === 1) {
      if (this.trying?.number) throw new Error(tr("Another device is being connected."));
      if (!/^[0-9a-f]{32}$/.test(a.id)) throw new Error(tr("That is not a device."));
      const own = await half(), other = unhex(a.open);
      this.trying = { sid: hex(random(12)), id: a.id, name: String(a.name || tr("A device")).slice(0, 40), own, other };
      return { sid: this.trying.sid, id: this.kept.id, name: this.o.name, open: hex(own.open), promise: await promise(own.open, other, own.nonce) };
    }
    const t = this.trying;
    if (!t || a.sid !== t.sid) throw new Error(tr("Start again on the other device."));
    if (a.step === 2 && !t.number) {
      const nonce = unhex(a.nonce);
      if (nonce.length !== 16) throw new Error(tr("Start again on the other device."));
      const m = await meet(t.own, t.other, t.own, { open: t.other, nonce });
      if (this.trying !== t || t.number) throw new Error(tr("Start again on the other device."));
      t.number = m.number; t.secret = m.secret;
      this.o.state();
      return { nonce: hex(t.own.nonce) };
    }
    if (a.step === 3) return { answer: t.answer === undefined ? "wait" : t.answer ? "yes" : "no" };
    throw new Error(tr("Start again on the other device."));
  }

  private waking = new Map<string, Promise<Live>>();
  private async wake(p: Device): Promise<Live> {
    const now = this.live.get(p.id);
    if (now) return now;
    // Two messages at once must not make two of them.
    const making = this.waking.get(p.id) ?? (async () => {
      const live: Live = { keys: await keysOf(p.secret), sessions: new Map(), events: [], count: 0, waiting: null, chatting: false, reading: 0, met: new Set(), seat: null! };
      const { mine } = this.o;
      live.seat = core({
        store: () => mine, mine, wear: (look, sight) => this.push(live, "wear", { look, sight }),
        send: (type, data) => { if (type === "changed") this.o.changed(); if (live.chatting) this.push(live, type, data); },
      });
      this.live.set(p.id, live);
      return live;
    })().finally(() => this.waking.delete(p.id));
    this.waking.set(p.id, making);
    return making;
  }
  private push(live: Live, type: string, data: unknown) {
    if (!live.chatting) return;
    live.events.push({ n: ++live.count, type, data });
    live.waiting?.();
  }
  /** Something the assistant says in another device's chat. */
  tell: Tell = (type, data) => { if (this.at) this.push(this.at, type, data); };

  private async serve(p: Device, live: Live, path: string, a: any, gone: Knock["gone"]): Promise<any> {
    if (path === "ops") return this.take(p, live, a);
    if (path === "sheet") {
      const s = this.sheet();
      if (Date.now() - p.seen > 60_000 || !p.seen) { p.seen = Date.now(); this.save(); this.o.state(); }
      return a.rev === s.rev ? { rev: s.rev, same: true } : s;
    }
    if (path === "blocks") {
      const out: Block[] = [];
      let size = 0;
      for (const [table, at] of a.want as [string, number][]) {
        if (!TABLES[table] || !Number.isInteger(at) || at < 0) continue;
        const rows = this.rows(table, at), text = JSON.stringify(rows);
        out.push({ table, at, hash: sum(text), rows });
        // Some now, the rest when asked again.
        if ((size += text.length) > 1_500_000) break;
      }
      return { blocks: out };
    }
    if (path === "chat") {
      if (this.at) throw new Error(tr("Still answering the last message."));
      live.chatting = true; this.at = live; live.events = [];
      live.seat.look(a.view, a.selected);
      const after = live.count, end = () => { live.chatting = false; this.at = null; };
      this.o.chat(String(a.text), String(a.engine ?? "none"), live.seat, (t, d) => this.push(live, t, d), a.model, isLang(a.lang) ? a.lang : undefined)
        .catch((e) => { this.push(live, "chat", { id: 0, error: e.message }); this.push(live, "chat", { id: 0, done: true }); }).finally(end);
      return { after };
    }
    if (path === "events") {
      live.events = live.events.filter((e) => e.n > a.after);
      if (!live.events.length && live.chatting) await new Promise<void>((ok) => {
        const late = setTimeout(ok, 15_000);
        live.waiting = () => { clearTimeout(late); ok(); };
        gone(live.waiting);
      });
      live.waiting = null;
      return { events: live.events.filter((e) => e.n > a.after), busy: live.chatting };
    }
    if (path === "chat/stop") { if (this.at === live) this.o.stop(); return {}; }
    if (path === "chat/new") { this.o.forget(live.seat); return {}; }
    if (path === "next") {
      if (!this.o.think) throw new Error(tr("A phone has no AI to lend."));
      live.job?.stop();
      const job: Job = { id: ++live.count, key: "", n: 0, over: false, waiting: null, stop: () => {} }, tell = () => job.waiting?.();
      live.job = job;
      const run = this.o.think(a, (key) => { job.key = key; job.n++; tell(); }, (at) => { job.at = at; job.n++; tell(); });
      job.stop = run.stop;
      run.done.then((key) => { job.key = key; }, (e) => { job.error = (e as Error).message; }).finally(() => { job.over = true; tell(); });
      return { id: job.id, steps: true };
    }
    if (path === "next/poll") {
      const { job } = live;
      if (!job || job.id !== a.id) return { over: true, key: "", error: tr("That was stopped.") };
      if (!job.over && job.key === a.key && (a.n === undefined || a.n === job.n)) await new Promise<void>((ok) => { const late = setTimeout(ok, 15_000); job.waiting = () => { clearTimeout(late); ok(); }; gone(job.waiting); });
      return { over: job.over, key: job.key, error: job.error, n: job.n, at: job.at };
    }
    if (path === "next/stop") { live.job?.stop(); return {}; }
    // It may have joined again by then. Only the pairing that said goodbye ends.
    if (path === "bye") { setTimeout(() => { if (this.kept.devices.includes(p)) this.drop(p.id); }, 300); return {}; }
    throw new Error(`${this.o.name} has an older Mindspeck. Update it first.`);
  }

  // ---- the record ----

  private rows(table: string, at: number): Rows {
    const cols = TABLES[table];
    return this.o.mine.all(`SELECT ${cols.map((c) => `"${c}"`).join(", ")} FROM ${table} WHERE ${cols[0]} BETWEEN ? AND ? ORDER BY ${cols[0]}`, at * BLOCK, at * BLOCK + BLOCK - 1).map((r) => cols.map((c) => r[c]));
  }
  /** Which record this is. Another device that knew an older or a different one sends over what it has before it takes anything away. */
  private record(): string {
    const { mine } = this.o;
    if (!mine.setting("record")) mine.setSetting("record", hex(random(12)));
    return mine.setting("record");
  }
  private last: { rev: number; sheet: Sheet } | null = null;
  /** A short sum of every block, so another device can tell which ones it is missing. */
  private sheet(): Sheet {
    const { mine } = this.o, record = this.record();
    if (this.last?.rev === mine.rev) return this.last.sheet;
    const blocks: Sheet["blocks"] = {}, rev = mine.rev;
    for (const [table, [key]] of Object.entries(TABLES)) {
      const from = table === "changes" ? Math.floor(Math.max(0, (mine.get("SELECT MAX(id) n FROM changes")?.n ?? 0) - CHANGES) / BLOCK) : 0;
      blocks[table] = mine.all(`SELECT DISTINCT ${key} / ${BLOCK} b FROM ${table} WHERE ${key} >= ? ORDER BY b`, from * BLOCK).map(({ b }) => [b, sum(JSON.stringify(this.rows(table, b)))]);
    }
    const sheet = { rev: `${this.boot}.${rev}`, record, blocks, settings: Object.fromEntries(SETTINGS.map((k) => [k, mine.setting(k, "")])) };
    this.last = { rev, sheet };
    return sheet;
  }

  /** Does here what was done on the other device, once and in the same order. */
  private take(p: Device, live: Live, a: { ops: Op[]; acked: number; now?: number; record?: string }): { done: Done[]; other?: boolean } {
    if (a.record && a.record !== this.record()) return { done: [], other: true };
    const { mine } = this.o, key = `phone:${p.id}`;
    let was: { seq: number; done: Done[]; acked?: number } = { seq: 0, done: [] };
    try { was = { ...was, ...JSON.parse(mine.setting(key, "") || "{}") }; } catch { /* a new device */ }
    // An older Mindspeck counts from one again after it joined anew. Newer ones count with the clock and never go back.
    if (a.acked < 1e12 && a.acked < (was.acked ?? (was.done.length ? was.done[0].seq - 1 : was.seq))) was = { seq: 0, done: [] };
    was.acked = a.acked;
    was.done = was.done.filter((d) => d.seq > a.acked);
    // A clock that is off would put everything on the wrong day.
    const late = a.now && Math.abs(Date.now() - a.now) > 120_000 ? Date.now() - a.now : 0;
    const rev = mine.rev;
    const map = new Map<number, number>(), out: Done[] = [];
    const note = (op: Op, d: Done) => { out.push(d); for (const [from, to] of d.pairs ?? pairUp(op.made, d.made)) map.set(from, to); };
    for (const op of a.ops) {
      const old = op.seq <= was.seq && was.done.find((d) => d.seq === op.seq);
      if (op.seq <= was.seq) { note(op, old || { seq: op.seq, made: [] }); continue; }
      const made: Done["made"] = [], keep = (d: Done) => { const next = { ...was, seq: op.seq, done: [...was.done, d] }; mine.setSetting(key, JSON.stringify(next)); return () => { was = next; note(op, d); }; };
      try {
        const b = rename(op.body, (id) => map.get(id), op.path === "rows");
        // A disk can still turn out to be full at the very end. Only what is really written counts as done.
        const written = mine.tx(() => {
          mine.made = (t, id) => { made.push([t, id]); };
          const pairs = asOf(Math.min(op.at + late, Date.now()), () => redo(live.seat, mine, op.path, b, p.name));
          mine.made = () => {};
          return keep(pairs ? { seq: op.seq, made: [], pairs } : { seq: op.seq, made });
        });
        written();
      } catch (e) {
        mine.made = () => {};
        const error = (e as Error).message;
        // Whole rows are never given up on. They wait on the other device until they fit.
        // Neither is any change while the trouble is this computer's disk and not the change. A message can hold a note's title, so only its start tells.
        if (op.path === "rows" || (e as { full?: boolean }).full || /^(?:your disk is full|database or disk is full|database is (?:locked|busy)|disk I\/O|attempt to write a readonly database)/i.test(error)) { out.push({ seq: op.seq, made: [], error, stop: true }); break; }
        keep({ seq: op.seq, made: [], error })();
      }
    }
    if (mine.rev !== rev) this.o.changed();
    return { done: out };
  }
}

const sum = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);
const why = (e: unknown) => tr("This device could not listen on the network. {0}", (e as Error).message);
/** A waiting timer doesn't keep the program open. */
const unref = (t: unknown) => (t as { unref?(): void }).unref?.();
