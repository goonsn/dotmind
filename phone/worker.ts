/** The phone's server. It runs beside the window, so nothing it does can make the picture stutter. */
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { gunzipSync, gzipSync } from "fflate";
import { fromBase64, hex, random, toBase64 } from "../shared/channel.ts";
import type { Air, Knock } from "../server/host.ts";
import { Store } from "../server/store.ts";
import { record } from "./record.ts";
import { use } from "./shims/sqlite.ts";

// The shared code lets other work go first with this. A browser has no such thing.
(globalThis as { setImmediate?: unknown }).setImmediate ??= (f: () => void) => setTimeout(f);
const FILE = "/record.db";
const post = (m: object) => (self as unknown as { postMessage(m: object): void }).postMessage(m);

// ---- asking the phone ----

let asked = 0;
const waiting = new Map<number, { ok(v: string): void; no(e: Error): void }>();
const phone = (what: string, ...args: unknown[]) => new Promise<string>((ok, no) => { waiting.set(++asked, { ok, no }); post({ native: asked, what, args }); });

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

async function open() {
  const sqlite = await sqlite3InitModule();
  let pool: Awaited<ReturnType<typeof sqlite.installOpfsSAHPoolVfs>> | undefined;
  // A window that has just closed may still be holding the file.
  for (let i = 0; !pool; i++) {
    try { pool = await sqlite.installOpfsSAHPoolVfs({ name: "dotmind", directory: "/dotmind", initialCapacity: 6 }); } catch (e) {
      if (i > 12) throw e;
      await new Promise((r) => setTimeout(r, 150 + i * 100));
    }
  }
  use({ sqlite, open: (path) => (path === ":memory:" ? new sqlite.oo1.DB(path) : new pool!.OpfsSAHPoolDb(path)) });
  if (!pool.getFileNames().includes(FILE)) {
    // The browser may throw its files away when the phone is full. The copy the app keeps is not touched by that.
    const kept = await phone("load").catch(() => "");
    if (kept) await pool.importDb(FILE, gunzipSync(fromBase64(kept)));
  }
  return { pool, store: new Store(FILE) };
}

const ready = (async () => {
  const { pool, store } = await open(), info = JSON.parse(await phone("about")) as { name: string };
  const wire = {
    post: async (url: string, bytes: Uint8Array, wait: number) => { const r = await phone("post", url, toBase64(bytes), wait), cut = r.indexOf(" "); return { status: +r.slice(0, cut), bytes: fromBase64(r.slice(cut + 1)) }; },
    find: async (text: string) => JSON.parse(await phone("find", text)) as { from: string; text: string }[],
  };
  const idOf = () => { const r = store.get("SELECT value FROM phone_kv WHERE key = 'id'")?.value; if (r) return r as string; const id = hex(random(16)); store.run("INSERT INTO phone_kv(key, value) VALUES('id', ?)", id); return id; };
  store.run("CREATE TABLE IF NOT EXISTS phone_kv(key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID");
  const r = record({ store, wire, air, name: info.name, id: idOf(), send: (type, data) => post({ event: type, data }), hand: async (file, bytes) => (await phone("write", file, toBase64(bytes))) === "saved" });
  let saved = store.rev;
  return {
    ...r,
    /** Keeps a second copy with the app itself, when there is something new. */
    async save() {
      if (store.rev === saved) return;
      const rev = store.rev;
      await phone("save", toBase64(gzipSync(await pool.exportFile(FILE), { level: 4 })));
      saved = rev;
    },
  };
})();
ready.then(() => post({ ready: true }), (e) => post({ broken: String((e as Error).message ?? e) }));

self.onmessage = async ({ data: m }: MessageEvent) => {
  if (m.native) { const w = waiting.get(m.native); waiting.delete(m.native); m.error === undefined ? w?.ok(m.value) : w?.no(new Error(m.error)); return; }
  if (m.gone) return gone.get(m.gone)?.();
  if (m.heard) return void phone("say", m.heard, hears?.(m.text) ?? "").catch(() => {});
  try {
    const r = await ready;
    if (m.knock) return void knocked(m);
    if (m.tick) return r.tick();
    if (m.save) return void await r.save().catch(() => {});
    post({ id: m.id, data: (await r.call(m.path, m.body)) ?? {} });
  } catch (e) { if (m.id) post({ id: m.id, error: (e as Error).message }); }
};
