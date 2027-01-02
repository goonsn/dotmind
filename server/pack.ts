/** Your whole record as one file, to carry to another device by hand or keep somewhere safe. */
import { Gunzip, gzipSync, strFromU8, strToU8 } from "fflate";
import { random } from "../shared/channel.ts";
import { LOCAL } from "../shared/ids.ts";
import { movedEnds } from "./ends.ts";
import { movedNext } from "./next.ts";
import { type Batch, type ByHand, everything, takeRows } from "./rows.ts";
import type { Store } from "./store.ts";
import { count as many } from "./say.ts";
import { key, tr } from "../shared/lang.ts";

type Row = Record<string, any>;
type Bytes = Uint8Array<ArrayBuffer>;
export const ENDING = ".mindspeck";
/** What every such file begins with. One more byte says whether it has a password. */
const MARK = strToU8("DOTMIND\x01"), OPEN = 0, LOCKED = 1, SALT = 16, IV = 12;
/** Rows in a file are counted from here, above any number a device gives out itself. */
const FILED = LOCAL + 2 ** 29;
/** A small file can be made to unpack into more than the memory holds. No real record comes near this. */
const MOST = 400_000_000;
/** So much goes into one change, since a phone sends a change over in one piece. */
const PART = 8_000_000;

export const isPack = (b: Uint8Array) => b.length > MARK.length && MARK.every((x, i) => b[i] === x);
const twoDigits = (n: number) => String(n).padStart(2, "0");
export const packName = (at = new Date()) => `Mindspeck ${at.getFullYear()}-${twoDigits(at.getMonth() + 1)}-${twoDigits(at.getDate())}${ENDING}`;

/** Slow on purpose, so a file that got into the wrong hands can't be tried with many passwords a second. */
async function keyOf(password: string, salt: Bytes) {
  const base = await crypto.subtle.importKey("raw", strToU8(password.normalize("NFC")) as Bytes, "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const joined = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

function unzip(body: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let size = 0, over = false;
  const gz = new Gunzip((d, last) => { parts.push(d); size += d.length; over ||= last; });
  for (let at = 0; at < body.length; at += 65_536) {
    gz.push(body.subarray(at, at + 65_536), at + 65_536 >= body.length);
    if (size > MOST) throw Object.assign(new Error(tr("This file is too big to open here.")), { big: true });
  }
  if (!over) throw new Error("cut off");
  return joined(...parts);
}

export async function pack(store: Store, password = ""): Promise<Bytes> {
  const lines: Uint8Array[] = [];
  store.tx(() => { for (const b of everything(store)) lines.push(strToU8(`${JSON.stringify(b)}\n`)); });
  if (!lines.length) throw new Error(tr("There is nothing to save yet."));
  const body = gzipSync(joined(...lines), { level: 6 }) as Bytes;
  if (!password) return joined(MARK, Uint8Array.of(OPEN), body);
  const head = joined(MARK, Uint8Array.of(LOCKED)), salt = random(SALT), iv = random(IV);
  return joined(head, salt, iv, new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: head }, await keyOf(password, salt), body)));
}

async function read(bytes: Uint8Array, password: string): Promise<Batch[] | null> {
  const n = MARK.length + 1, how = bytes[MARK.length];
  let body = bytes.slice(n) as Bytes;
  if (how === LOCKED) {
    if (!password) return null;
    const salt = body.slice(0, SALT), iv = body.slice(SALT, SALT + IV), key = await keyOf(password, salt);
    try { body = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: bytes.slice(0, n) as Bytes }, key, body.slice(SALT + IV))); } catch { throw new Error(tr("That password doesn't open this file, or a part of the file is missing.")); }
  } else if (how !== OPEN) throw new Error(tr("This file was made by a newer Mindspeck. Update this one first."));
  try {
    const all = unzip(body), out: Batch[] = [];
    for (let at = 0; at < all.length;) { const end = all.indexOf(10, at), to = end < 0 ? all.length : end; if (to > at) out.push(JSON.parse(strFromU8(all.subarray(at, to)))); at = to + 1; }
    return out;
  } catch (e) { if ((e as { big?: boolean }).big) throw e; throw new Error(tr("This file is damaged. Save it again on the other device.")); }
}

/** Adds what is in the file to this record. What is here already stays, and of a note that is on both the newer one wins. */
export async function unpack(store: Store, bytes: Uint8Array, password = ""): Promise<{ locked: true } | { locked: false; kept: number; notes: number; updated: number; /** Forgotten in the file, and still here. */ erased: number; /** Worded differently on both sides. */ both: number }> {
  const batches = await read(bytes, password);
  if (!batches) return { locked: true };
  const count = () => ({ entries: store.get("SELECT COUNT(*) n FROM entries WHERE private <> 2")!.n as number, notes: store.get("SELECT COUNT(*) n FROM notes WHERE gone = 0")!.n as number, seals: store.get("SELECT COUNT(*) n FROM versions")!.n as number, drafts: store.get("SELECT COUNT(*) n FROM note_versions")!.n as number });
  const last = (t: string) => store.get(`SELECT MAX(id) n FROM ${t}`)!.n as number ?? 0, had = { entries: last("entries"), notes: last("notes") };
  const before = count(), empty = !before.entries && !before.notes, real = new Map<number, number>(), given = new Map<string, number>();
  let next = FILED;
  const to = (table: string, id: unknown) => { if (id == null) return null; const k = `${table}:${Number(id)}`; return given.get(k) ?? (given.set(k, next++), next - 1); };
  const lines = (text: string) => JSON.stringify((JSON.parse(text) as Row[]).map((l) => ({ ...l, text: String(l.text), cites: (l.cites ?? []).map((c: number) => to("entries", c)) })));
  // Every number in the file gets one that nothing here uses.
  const own = (b: Batch): Batch => ({
    folders: b.folders?.map((r) => ({ ...r, id: to("folders", r.id), merged_into: to("folders", r.merged_into) })),
    threads: b.threads?.map((r) => ({ ...r, id: to("threads", r.id), folder_id: to("folders", r.folder_id) })),
    entries: b.entries?.map((r) => ({ ...r, id: to("entries", r.id), thread_id: to("threads", r.thread_id), folder_id: to("folders", r.folder_id), speaker: ["me", "ai"].includes(r.speaker) ? r.speaker : "other" })),
    notes: b.notes?.map((r) => ({ ...r, id: to("notes", r.id), folder_id: to("folders", r.folder_id), lines: lines(r.lines), past: r.past?.map((p: Row) => ({ ...p, lines: lines(p.lines) })) })),
    // What somebody keeps out of their record is not for a file to decide here. On an empty record it is your own coming back.
    rules: empty ? b.rules?.map((r) => (r.kind === "folder" ? { ...r, value: String(to("folders", r.value)) } : r)) : undefined,
    swings: Array.isArray(b.swings) ? b.swings.filter((s) => s?.a && s.b).map((s) => ({ ...s, a: { ...s.a, id: to("entries", s.a.id)! }, b: { ...s.b, id: to("entries", s.b.id)! } })) : undefined,
    // Only for what the file itself brought, since this would hide something that was here.
    ends: b.ends && movedEnds(b.ends, (t, id) => { const now = to(t, id)!; return (real.get(now) ?? 0) > had[t] ? now : null; }),
    next: b.next && movedNext({ ...b.next, ...(!empty && { hidden: [], seen: [], no: [] }) }, to),
    spaces: b.spaces && Object.fromEntries(Object.entries(b.spaces).map(([k, l]) => [k, l.map((id) => to("folders", id)!)])),
    groups: b.groups && Object.fromEntries(Object.entries(b.groups).map(([k, v]) => [/^\d+$/.test(k) ? String(to("folders", k)) : k, v])),
  });
  const parts: Batch[][] = [[]], hand: ByHand = { erased: 0, both: 0 };
  let size = 0;
  for (const b of batches) { const n = JSON.stringify(b).length; if (size && size + n > PART) { parts.push([]); size = 0; } parts.at(-1)!.push(b); size += n; }
  store.tx(() => {
    for (const p of parts) {
      const was = count();
      store.change("You", () => {
        const now = count(), n = now.entries - was.entries, m = now.notes - was.notes;
        const what = [n && many(n, key("{0} entry"), key("{0} entries"), String(n)), m && many(m, key("{0} note"), key("{0} notes"), String(m))].filter(Boolean).join(", ");
        return what ? tr("Opened a file: {0}", what) : tr("Opened a file");
      }, () => { for (const b of p) takeRows(store, own(b), "from the file", real, hand); }, true);
    }
  });
  const after = count(), kept = after.entries - before.entries, notes = after.notes - before.notes;
  return { locked: false, kept, notes, updated: kept || notes ? 0 : after.seals - before.seals + after.drafts - before.drafts, ...hand };
}
