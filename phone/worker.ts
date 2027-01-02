/** The phone's server. It runs beside the window, so nothing it does can make the picture stutter. */
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { gzipSync } from "fflate";
import { fromBase64, hex, random, toBase64 } from "../shared/channel.ts";
import type { Air, Knock } from "../server/host.ts";
import { mend } from "../server/mend.ts";
import { doubt } from "../server/spend.ts";
import { Store } from "../server/store.ts";
import { type Flow, locker } from "./keys.ts";
import { record } from "./record.ts";
import { shelf } from "./shelf.ts";
import { use } from "./shims/sqlite.ts";
import { type Lang, isLang, lang, speak, tr } from "../shared/lang.ts";

// The shared code lets other work go first with this. A browser has no such thing.
(globalThis as { setImmediate?: unknown }).setImmediate ??= (f: () => void) => setTimeout(f);
/** The record, a copy on its way in, and a damaged one that was put aside. */
const FILE = "/record.db", NEXT = "/next.db", HURT = "/damaged.db";
/** The words of a language, which came with the app. Without them it stays English. */
const words = async (l: Lang): Promise<Record<string, string>> => { if (l === "en") return {}; try { return await (await fetch(`/words/${l}.json`)).json(); } catch { return {}; } };
const post = (m: object) => (self as unknown as { postMessage(m: object): void }).postMessage(m);

// ---- asking the phone ----

let asked = 0;
const waiting = new Map<number, { ok(v: string): void; no(e: Error): void }>();
const phone = (what: string, ...args: unknown[]) => new Promise<string>((ok, no) => { waiting.set(++asked, { ok, no }); post({ native: asked, what, args }); });

const keys = locker(phone);

/** The app holds the door while Mindspeck is open on this phone, and brings every knock here. */
let knocks: ((k: Knock) => Promise<{ status: number; bytes?: Uint8Array; json?: object }>) | null = null, hears: ((text: string) => string) | null = null, places: string[] = [];
const air: Air = {
  async open(knock, hear) { knocks = knock; hears = hear; const r = JSON.parse(await phone("listen")) as { port: number; at: string[] }; places = r.at; return r.port; },
  close() { knocks = hears = null; void phone("unlisten").catch(() => {}); },
  addresses: () => places,
};
const gone = new Map<number, () => void>();
async function knocked(m: { knock: number; path: string; known: boolean }) {
  const say = (status: number, body = "") => phone("reply", m.knock, status, body).catch(() => {});
  try {
    if (!knocks) return void say(404);
    const a = await knocks({ path: m.path, known: m.known, read: async (max) => { const b = new Uint8Array(await (await fetch(`/knock/${m.knock}`)).arrayBuffer()); if (b.length > max) throw new Error("Too big."); return b; }, gone: (run) => gone.set(m.knock, run) });
    void say(a.status, a.json ? toBase64(new TextEncoder().encode(JSON.stringify(a.json))) : a.bytes ? toBase64(a.bytes) : "");
  } catch { void say(500); } finally { gone.delete(m.knock); }
}

// ---- opening the notes ----

/** Without the last two, a failed try deletes every file of the pool, and every try after it only gets the first answer again. */
const HOW = { name: "dotmind", directory: "/dotmind", initialCapacity: 8, preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true };
type Pool = Awaited<ReturnType<Awaited<ReturnType<typeof sqlite3InitModule>>["installOpfsSAHPoolVfs"]>>;
/** What went wrong in one word, so the window can say what helps. */
class Shut extends Error {
  how: "held" | "copy" | "broken" | "full" | "stale";
  constructor(how: Shut["how"], why: unknown) { super(String((why as Error)?.message ?? why)); this.how = how; }
}
const full = (e: unknown) => !!(e as { full?: boolean } | null)?.full || /SQLITE_FULL|SQLITE_IOERR|disk is full|quota|ENOSPC|No space left/i.test(String((e as Error)?.message ?? e)), hurt = (e: unknown) => /SQLITE_CORRUPT|SQLITE_NOTADB|malformed|not a database/i.test(String((e as Error)?.message ?? e));
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** What the window asked for at this start: "look" reads the record through first, "empty" begins with nothing, and with "behind" the second copy lacks something. */
const wants = new Set(self.location.search.slice(1).split("&"));
let pool: Pool, word = "", behind = wants.has("behind");

/** Tries a few times, since a copy that is there and can't be read must never be taken for none. */
async function surely<T>(run: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) try { return await run(); } catch (e) { if (i > 3) throw new Shut("copy", e); await nap(300 * (i + 1)); }
}
/** Puts the newest sound copy that the app keeps in this place. False when there never was one. */
async function bring(to: string): Promise<boolean> {
  const list = await surely(() => phone("load"));
  if (!list) return false;
  let why: unknown;
  for (const from of list[0] === "/" ? list.split(" ") : [list]) {
    // Only what was read to its end can be called damaged. One that stops halfway is read again.
    for (let i = 0; ; i++) {
      const src = (await surely(async () => { if (from[0] !== "/") return new Blob([fromBase64(from) as Uint8Array<ArrayBuffer>]).stream(); const r = await fetch(from); if (!r.ok) throw new Error(tr("The second copy could not be read.")); return r.body!; })).getReader();
      let cut: unknown = null;
      const body = new ReadableStream<Uint8Array<ArrayBuffer>>({ async pull(c) { try { const { value, done } = await src.read(); if (done) c.close(); else c.enqueue(value as Uint8Array<ArrayBuffer>); } catch (e) { cut = e ?? "cut"; throw e; } } });
      try {
        for (const more of ["-journal", "-wal"]) pool.unlink(to + more);
        const r = body.pipeThrough(new DecompressionStream("gzip")).getReader();
        await pool.importDb(to, async () => (await r.read()).value);
        if (mend(to)) return true;
      } catch (e) { if (full(e)) throw new Shut("full", e); why = e; }
      pool.unlink(to);
      if (!cut) break;
      if (i > 2) throw new Shut("copy", cut);
      await nap(500 * (i + 1));
    }
    behind = true; // the newest one is no good, so it is made again
  }
  throw new Shut("broken", why ?? tr("The second copy is damaged too."));
}
/** Keeps the damaged file, in case something in it can still be saved. Only what starts like a record is taken. */
async function aside() {
  if (!pool.getFileNames().includes(FILE)) return;
  try { const bytes = pool.exportFile(FILE); bytes.set(new TextEncoder().encode("SQLite format 3\0")); await pool.importDb(HURT, bytes); } catch { /* there is no room for it, or nothing to read */ }
  for (const end of ["", "-journal", "-wal"]) pool.unlink(FILE + end);
}

async function open() {
  const sqlite = await sqlite3InitModule();
  // A window that has just closed may still be holding the files.
  for (let i = 0; !pool; i++) {
    try { pool = await sqlite.installOpfsSAHPoolVfs(HOW); } catch (e) {
      const held = (e as Error).name === "NoModificationAllowedError" || /Access Handle/i.test((e as Error).message);
      // Once the browser has thrown its files away under a running app, only a new page gets at them again.
      if (!held && i > 4) throw full(e) ? new Shut("full", e) : (e as Error).name === "InvalidStateError" ? new Shut("stale", e) : e;
      if (i > 60) throw new Shut("held", e);
      if (i === 8) post({ slow: true });
      await nap(Math.min(1000, 150 + i * 100));
    }
  }
  await pool.reserveMinimumCapacity(HOW.initialCapacity);
  use({ sqlite, open: (path) => (path === ":memory:" ? new sqlite.oo1.DB(path) : new pool.OpfsSAHPoolDb(path)) });
  if (wants.has("empty")) { await aside(); behind = false; }
  else if (pool.getFileNames().includes(FILE)) {
    let store: Store | undefined;
    try { store = new Store(FILE); if (!wants.has("look") || store.sound()) return store; } catch (e) { if (full(e)) throw new Shut("full", e); if (!hurt(e)) throw e; }
    try { store?.close(); } catch { /* it was never open */ }
    behind = true;
    if (!mend(FILE)) {
      if (!await bring(NEXT)) throw new Shut("broken", tr("The file with your notes is damaged."));
      const bytes = pool.exportFile(NEXT);
      await aside();
      await pool.importDb(FILE, bytes);
      pool.unlink(NEXT);
      word = tr("Your notes on this phone were damaged. The second copy was opened instead.");
    }
  // The browser may throw its files away when the phone is full. The copy the app keeps is not touched by that.
  } else if (await bring(FILE)) word = tr("Your notes were opened from the second copy on this phone.");
  return new Store(FILE);
}

const ready = (async () => {
  // The window says its language, so what can go wrong before the notes are open is said in it too.
  const said = [...wants].find((w) => w.startsWith("lang="))?.slice(5);
  if (isLang(said) && said !== "en") speak(said, await words(said));
  const store = await open(), info = JSON.parse(await phone("about")) as { name: string; parts?: boolean };
  const wire = {
    post: async (url: string, bytes: Uint8Array, wait: number) => { const r = await phone("post", url, toBase64(bytes), wait), cut = r.indexOf(" "); return { status: +r.slice(0, cut), bytes: fromBase64(r.slice(cut + 1)) }; },
    find: async (text: string) => JSON.parse(await phone("find", text)) as { from: string; text: string }[],
  };
  store.run("CREATE TABLE IF NOT EXISTS phone_kv(key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID");
  const kv = (key: string) => store.get("SELECT value FROM phone_kv WHERE key = ?", key)?.value as string | undefined, put = (key: string, value: string) => store.run("INSERT OR REPLACE INTO phone_kv(key, value) VALUES(?,?)", key, value);
  if (!kv("id")) put("id", hex(random(16)));
  if (word && kv("spent")) put("spent", doubt(kv("spent")!));
  const mine = kv("language");
  if (isLang(mine) && mine !== lang) speak(mine, await words(mine));
  const r = record({ store, wire, air, words, carrier: keys.carrier, name: info.name, id: kv("id")!, shelf: shelf("/coming.db"), send: (type, data) => post({ event: type, data }), hand: async (file, bytes) => (await phone("write", file, toBase64(bytes))) === "saved" });
  // What was not in the second copy when the app ended goes there next time, also when nothing else changes.
  let saved = behind || kv("wiped") === "1" ? -1 : store.rev, soon = 0, told = false;
  const tell = () => { if (!told && store.rev !== saved) { told = true; post({ behind: true }); } };
  /** Keeps a second copy with the app itself, when there is something new. A damaged record never gets there. */
  async function save() {
    if (store.rev === saved) return;
    if (!store.sound()) { post({ hurt: true, quiet: true }); throw new Error(tr("Part of the file with your notes is damaged.")); }
    const rev = store.rev, wiped = kv("wiped") === "1", bytes = pool.exportFile(FILE);
    if (!info.parts) await phone("save", toBase64(gzipSync(bytes, { level: 4 })));
    else {
      // In pieces, so nobody has to hold it whole. The last one makes it count.
      const from = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream("gzip")).getReader();
      let first = true, piece = new Uint8Array(600_000), n = 0;
      const give = async (last: boolean) => { await phone("part", toBase64(piece.subarray(0, n)), first, last, wiped); first = false; n = 0; };
      for (;;) {
        const { value, done } = await from.read();
        if (done) break;
        for (let at = 0; at < value.length;) { const some = value.subarray(at, at + piece.length - n); piece.set(some, n); n += some.length; at += some.length; if (n === piece.length) await give(false); }
      }
      await give(true);
    }
    saved = rev;
    if (wiped && store.rev === rev) { store.run("DELETE FROM phone_kv WHERE key = 'wiped'"); saved = store.rev; }
  }
  let last = Promise.resolve();
  /** One copy after another. Whoever asked hears how it went. */
  const copy = () => (last = last.then(save).then(() => { told = store.rev !== saved; post({ kept: true, behind: told }); }, (e) => post({ kept: false, why: plain(e) })));
  // Words that were erased go from the copies as well, also from the one of an earlier day.
  store.forgot = () => { put("wiped", "1"); pool.unlink(HURT); clearTimeout(soon); soon = setTimeout(copy, 1500) as unknown as number; };
  return { ...r, save: copy, tell };
})();
/** What went wrong, in words for whoever holds the phone. */
const plain = (e: unknown) => (full(e) ? tr("This phone is full. Make some room, then try again.") : hurt(e) ? tr("Part of the file with your notes is damaged.") : (e as Error).message ?? String(e));
ready.then(() => post({ ready: true }), (e) => post({ broken: String((e as Error).message ?? e), how: (e as Shut).how ?? "" }));

self.onmessage = async ({ data: m }: MessageEvent) => {
  if (m.native) { const w = waiting.get(m.native); waiting.delete(m.native); m.error === undefined ? w?.ok(m.value) : w?.no(new Error(m.error)); return; }
  if (m.gone) return gone.get(m.gone)?.();
  if (m.flow) return keys.flows(m.flow, m as Flow);
  if (m.heard) return void phone("say", m.heard, hears?.(m.text) ?? "").catch(() => {});
  if (m.hand) return void Promise.resolve().then(() => phone("write", tr("Mindspeck damaged notes.db"), toBase64(pool.exportFile(pool.getFileNames().includes(FILE) ? FILE : HURT)))).then((v) => post({ handed: v }), (e) => post({ handed: "", why: plain(e) }));
  try {
    const r = await ready;
    if (m.knock) return void knocked(m);
    if (m.tick) { r.tick(); return r.tell(); }
    if (m.save) return void r.save();
    post({ id: m.id, data: (await r.call(m.path, m.body)) ?? {} });
    r.tell();
    if (word && m.path === "GET /api/state") { const summary = word; word = ""; setTimeout(() => post({ event: "change", data: { by: "You", undone: true, summary } }), 1500); }
  } catch (e) { if (hurt(e)) post({ hurt: true }); if (m.id) post({ id: m.id, error: plain(e) }); }
};
