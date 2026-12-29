/** How two devices talk over the home Wi-Fi. Each message is locked with a key that only those two have. */
import { gunzipSync, gzipSync, strFromU8, strToU8 } from "fflate";
import { isLocal } from "./ids.ts";

export const PORT = 47475;

type Bytes = Uint8Array<ArrayBuffer>;
export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export const unhex = (s: string): Bytes => {
  if (typeof s !== "string" || s.length % 2 || !/^[0-9a-f]*$/.test(s)) throw new Error("That is not a key.");
  return Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
};
export const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
const digest = async (...parts: Uint8Array[]): Promise<Bytes> => {
  // The length goes in front of each part, so two different splits can never look the same.
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length + 4, 0));
  let at = 0;
  for (const p of parts) { new DataView(all.buffer).setUint32(at, p.length); all.set(p, at + 4); at += p.length + 4; }
  return new Uint8Array(await crypto.subtle.digest("SHA-256", all));
};

// ---- meeting for the first time ----

const CURVE = { name: "ECDH", namedCurve: "P-256" };
export interface Half { pair: CryptoKeyPair; open: Bytes; nonce: Bytes }
export async function half(): Promise<Half> {
  const pair = await crypto.subtle.generateKey(CURVE, false, ["deriveBits"]) as CryptoKeyPair;
  return { pair, open: new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)), nonce: random(16) };
}
/** The PC promises its number before it sees the phone's, so nobody in between can try until the two agree. */
export const promise = (pc: Uint8Array, phone: Uint8Array, nonce: Uint8Array) => digest(strToU8("dotmind promise"), pc, phone, nonce).then(hex);
/** The six figures both screens show, and the secret behind them. */
export async function meet(own: Half, other: Bytes, pc: { open: Bytes; nonce: Bytes }, phone: { open: Bytes; nonce: Bytes }): Promise<{ number: string; secret: string }> {
  const all = await digest(strToU8("dotmind meet"), pc.open, phone.open, pc.nonce, phone.nonce);
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", other, CURVE, false, []) }, own.pair.privateKey, 256);
  const base = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveBits"]);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: all, info: strToU8("dotmind secret") }, base, 256));
  return { number: String(new DataView(all.buffer).getUint32(0) % 1_000_000).padStart(6, "0"), secret: hex(secret) };
}

// ---- every message after that ----

export interface Keys { up: CryptoKey; down: CryptoKey }
/** One key for each direction, so an answer can never be passed off as a question. */
export async function keysOf(secret: string): Promise<Keys> {
  const base = await crypto.subtle.importKey("raw", unhex(secret), "HKDF", false, ["deriveKey"]);
  const key = (way: string) => crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: strToU8(`dotmind ${way}`) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { up: await key("to the pc"), down: await key("to the phone") };
}
export async function lock(key: CryptoKey, who: string, data: unknown): Promise<Bytes> {
  const iv = random(12), text = gzipSync(strToU8(JSON.stringify(data)), { level: 5 });
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: strToU8(who) }, key, text));
  const out = new Uint8Array(12 + body.length);
  out.set(iv); out.set(body, 12);
  return out;
}
export async function unlock(key: CryptoKey, who: string, bytes: Bytes): Promise<any> {
  if (bytes.length < 29) throw new Error("That message is too short.");
  const text = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12), additionalData: strToU8(who) }, key, bytes.subarray(12));
  return JSON.parse(strFromU8(gunzipSync(new Uint8Array(text))));
}

// ---- what is copied ----

/** Rows travel in blocks of this many, and only the blocks that differ. */
export const BLOCK = 128;
/** The columns of each table that a phone keeps. The first one numbers the rows. */
export const TABLES: Record<string, string[]> = {
  folders: ["id", "name", "color", "merged_into", "by", "created"],
  threads: ["id", "source", "source_id", "title", "folder_id", "auto", "mine"],
  entries: ["id", "source", "source_id", "thread_id", "kind", "speaker", "author", "ts", "added", "folder_id", "text", "version", "private", "tags"],
  versions: ["seq", "entry_id", "n", "text", "editor", "at", "body_hash", "hash"],
  notes: ["id", "title", "folder_id", "lines", "by", "created", "updated", "reviewed", "gone"],
  note_versions: ["id", "note_id", "title", "lines", "by", "at"],
  changes: ["id", "at", "actor", "summary", "undo", "undone"],
  rules: ["id", "kind", "value"],
};
export type Rows = (string | number | null)[][];
export interface Block { table: string; at: number; hash: string; rows: Rows }
export interface Sheet { rev: string; same?: boolean; blocks: Record<string, [number, string][]>; settings: Record<string, string>; /** Which record this is. A new one after an older copy was put back. */ record?: string }
/** One change made on a device, waiting for the main copy. */
export interface Op { seq: number; path: string; body: any; at: number; made: Made }
export type Made = [table: string, id: number][];
export interface Done { seq: number; made: Made; error?: string; pairs?: [number, number][]; /** It was not taken, and can be tried again. */ stop?: boolean }

/** Which of the PC's rows each of the phone's own became. */
export function pairUp(phone: Made, pc: Made): [number, number][] {
  const by = (m: Made, t: string) => m.filter((x) => x[0] === t).map((x) => x[1]), out: [number, number][] = [];
  for (const t of new Set(phone.map((x) => x[0]))) {
    const a = by(phone, t), b = by(pc, t);
    // Only a clear match counts. A wrong one would change a stranger's row.
    if (a.length === b.length) a.forEach((id, i) => { if (isLocal(id)) out.push([id, b[i]]); });
  }
  return out;
}
/** Runs something as if it were that moment, so what was written on the train is not dated to when you got home. */
export function asOf<T>(at: number, run: () => T): T {
  const now = Date.now;
  Date.now = () => at;
  try { return run(); } finally { Date.now = now; }
}
export const toBase64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
export const fromBase64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
