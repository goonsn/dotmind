/** Answers the phone's window, the way the server does on a computer. */
import type { NextJob } from "../shared/types.ts";
import { toBase64 } from "../shared/channel.ts";
import { isLocal } from "../shared/ids.ts";
import { cleanModel } from "../shared/models.ts";
import { SHARED, core } from "../server/core.ts";
import { takeFile } from "../server/importers.ts";
import type { Ask } from "../server/next.ts";
import { untagSoon } from "../server/ends.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";
import { type Air, Host } from "../server/host.ts";
import { join } from "../server/join.ts";
import { Away, type Wire } from "../server/link.ts";
import { isPack, pack, packName, unpack } from "../server/pack.ts";
import { signAnew } from "../server/names.ts";
import { Replica, type Shelf } from "../server/replica.ts";
import { type Lang, isLang, lang, speak, tr } from "../shared/lang.ts";

interface Options { store: Store; wire: Wire; air: Air; name: string; id: string; send(type: string, data: unknown): void; /** Asks where a file should go and puts it there. Says no when nobody chose a place. */ hand?(name: string, bytes: Uint8Array): Promise<boolean>; shelf?: Shelf; /** The words of a language, from the app itself. */ words?(lang: Lang): Promise<Record<string, string>> }
const MOST = 25_000_000, MOST_PACK = 120_000_000;

export function record({ store: mine, wire, air, name, id, send, hand, shelf, words }: Options) {
  signAnew(mine);
  mine.mendTitles();
  const copy = new Replica(mine);
  copy.shelf = shelf ?? null;
  const out = () => { if (onSample) { mine.setSetting("sample", "off"); onSample = false; here.reset(); } };
  let sample: Store | null = null, onSample = mine.setting("sample") === "on";
  const store = () => (onSample ? (sample ??= (() => { const s = new Store(":memory:"); fillSample(s); return s; })()) : mine);
  const here = core({ store, mine, holds: true, send: tell, think, keep: copy.keep });
  function tell(type: string, data: unknown) {
    send(type, data);
    if (type === "changed" && !onSample) main.soon();
  }

  // ---- your other devices ----

  /** That a device called again is no reason to write the whole record down once more. */
  const seen = (text: string) => text.replace(/"seen":\d+/g, "");
  const host: Host = new Host({
    mine, air, name, keys: { load: () => copy.kv("devices"), save: (text) => (seen(text) === seen(copy.kv("devices")) ? copy.jot : copy.set).call(copy, "devices", text) },
    changed: () => send("changed", {}), state: () => send("devices", host.state()),
    // A phone has no assistant of its own to lend.
    about: async () => ({ engine: "none", claudeModel: "haiku", claude: { in: false, plan: "", known: true }, found: { claude: false, ollama: [] } }),
    chat: async () => { throw new Error(tr("A phone has no AI to lend. Plain commands work.")); }, stop: () => {}, forget: () => {},
  });
  const main = join({
    copy, wire, name, id, host, send, before: out,
    // While something is being written its number must not change under it.
    busy: () => here.view.screen === "write" || isLocal(here.view.entry) || isLocal(here.view.note),
    moved: () => here.look(copy.now(here.view), copy.now(here.selected)),
  });
  untagSoon(mine, () => !main.link);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // ---- chat ----

  let chatting = false;
  const engine = () => (main.link && main.about && (main.about.engine !== "none" || main.about.claude.in || main.about.gemini?.in) ? copy.kv("engine", main.about.engine) : "none");
  function plain(id: number, text: string, why = "") {
    const reply = here.reads(text);
    if (why && (!reply.steps.length || reply.guess)) { send("chat", { id, error: why }); return; }
    send("chat", { id, text: here.answer(id, reply), yes: !!reply.then });
  }
  async function chat(text: string, by: string) {
    if (chatting) throw new Error(tr("Still answering the last message."));
    chatting = true;
    const id = Date.now();
    here.begin();
    try {
      if (by === "none" || onSample) return plain(id, text);
      const to = main.link!;
      let after = 0;
      try {
        await main.sync(true);
        ({ after } = await to.ask("chat", { text, engine: by, model: copy.kv("model") || undefined, lang, view: here.view, selected: here.selected }));
      } catch (e) {
        // Away from home the plain commands still do what they can.
        return plain(id, text, e instanceof Away ? tr("{0} can't be reached, and your AI answers through it. Plain commands still work, like “show me everything about” a project.", to.pc.name) : (e as Error).message);
      }
      for (let missed = 0, on = true; on;) {
        let got: { events: { n: number; type: string; data: any }[]; busy: boolean };
        try { got = await to.ask("events", { after }, 30_000); missed = 0; } catch (e) {
          if (++missed > 4 || !(e instanceof Away)) throw e;
          await wait(800 * missed);
          continue;
        }
        for (const { n, type, data } of got.events) {
          after = n;
          // What the answer changed has to be here before the window shows it.
          if (type === "change" || type === "review" || type === "checks" || (type === "view" && data.wrote) || data.done) await main.sync(true).catch(() => {});
          if (type === "wear") { here.wear(data.look, data.sight); continue; }
          if (type === "checks") here.held(data.items);
          if (type === "view") here.look(data.view, data.view.entry);
          if (type === "chat" && data.done) { on = false; continue; }
          if (type !== "working") send(type, data);
        }
        if (!got.busy && !got.events.length) on = false;
      }
    } catch (e) {
      send("chat", { id, error: (e as Error).message });
    } finally { chatting = false; here.finish(id); }
  }

  /** The AI is on the computer, and so is what it makes of a connection. Both come here with the next look at the record. */
  function think(a: Ask, at: { found(key: string): void; steps(at: Pick<NextJob, "reads" | "steps">): void }): { done: Promise<string>; stop(): void } {
    const to = main.link;
    let id = 0, stopped = false;
    const work = async () => {
      if (onSample) throw new Error(tr("Go to your own record first. The sample has no AI on a phone."));
      if (!to || engine() === "none") throw new Error(tr("Connect your computer first. Your AI answers through it."));
      const away = () => new Error(tr("{0} can't be reached, and your AI answers through it.", to.pc.name));
      try {
        await main.sync(true);
        const got = await to.ask("next", { ...copy.now(a), engine: engine(), model: copy.kv("model") || undefined, lang });
        id = got.id;
        if (a.doing === "search" && !got.steps) { void to.ask("next/stop").catch(() => {}); throw new Error(tr("{0} has an older Mindspeck. Update it first.", to.pc.name)); }
      } catch (e) { throw e instanceof Away ? away() : e; }
      let key = String(copy.now(a.key) ?? "");
      if (stopped) { void to.ask("next/stop").catch(() => {}); return key; }
      for (let missed = 0, n = 0; ;) {
        let got: { over: boolean; key: string; error?: string; n?: number; at?: Pick<NextJob, "reads" | "steps"> };
        try { got = await to.ask("next/poll", { id, key, n }, 30_000); missed = 0; } catch (e) {
          if (stopped) return key;
          if (!(e instanceof Away)) throw e;
          if (++missed > 6) throw away();
          await wait(800 * missed);
          continue;
        }
        // What was found so far is already in the record there.
        if (got.over || (got.key && got.key !== key) || (got.at?.steps?.at(-1)?.real)) await main.sync(true).catch(() => {});
        if (got.n !== undefined && got.n !== n) { n = got.n; if (got.at) at.steps(got.at); }
        if (got.key && got.key !== key) { key = got.key; at.found(key); }
        if (got.over && got.error) throw new Error(got.error);
        if (got.over) return key;
      }
    };
    return { done: work(), stop: () => { stopped = true; if (id) void to?.ask("next/stop").catch(() => {}); } };
  }

  const routes: Record<string, (a: any) => unknown> = {
    ...here.routes, ...main.routes,
    "GET /api/state": () => ({
      ...here.state(), record: onSample ? "sample" : "mine", working: null, importing: null, sorting: null, claudeModel: cleanModel(copy.kv("model") || main.about?.claudeModel || "haiku"),
      live: { "claude-code": false, codex: false, "claude-app": false }, claudeApp: { met: 0, saved: 0 }, antigravity: { met: 0, saved: 0 }, gemini: { in: !!main.about?.gemini?.in, known: true, signing: false }, follow: [], reading: false, lang,
      engine: engine(), claude: { in: false, plan: "", known: true, ...main.about?.claude, signing: false }, greeted: copy.kv("greeted") === "on", spaces: onSample ? "" : mine.setting("spaces", ""), main: main.state(), answering: chatting,
    }),
    "GET /api/detect": () => ({ claudeCode: 0, codex: 0, gemini: 0, google: { agy: !!main.about?.found.gemini, antigravity: false, antigravityLinked: false, geminiCli: false, geminiCliLinked: false }, vaults: [], claude: !!main.about?.found.claude, claudeLinked: false, claudeApp: false, ollama: main.about?.found.ollama ?? [], home: "", mcp: { command: "", args: [] } }),
    "GET /api/requests": () => [],
    "POST /api/view": (a) => { const r = here.routes["POST /api/view"](a); main.free(); return r; },
    "POST /api/setting": async (a) => {
      if (a.key === "language") {
        if (!isLang(a.value)) throw new Error(tr("Unknown language."));
        const list = (await words?.(a.value)) ?? {};
        copy.set("language", a.value); speak(a.value, list);
        send("changed", {});
        return {};
      }
      if (a.key === "greeted") copy.set("greeted", String(a.value));
      else if (a.key === "engine") copy.set("engine", String(a.value));
      else if (a.key === "claudeModel") copy.set("model", cleanModel(a.value));
      else if (a.key === "look" || a.key === "sight") { mine.setSetting(a.key, a.value); return {}; }
      else if (a.key === "sample") { mine.setSetting("sample", a.value); onSample = a.value === "on"; here.reset(); send("view", { view: here.view, before: here.view, by: "You", chip: "" }); }
      else if (SHARED.has(a.key) && !onSample) copy.keep("setting", { key: a.key, value: a.value, was: mine.setting(a.key, "") }, () => mine.setSetting(a.key, a.value));
      else return {};
      send("changed", {});
      return {};
    },
    "POST /api/pack": async (a) => {
      if (!hand) throw new Error(tr("This phone can't save files."));
      return { saved: await hand(packName(), await pack(mine, String(a.password ?? ""))) };
    },
    "POST /api/picture": async (a: { name: string; bytes: Uint8Array }) => {
      if (!hand) throw new Error(tr("This phone can't save files."));
      return { saved: await hand(a.name, a.bytes) };
    },
    "POST /api/file": async (a: { name: string; ts: number; bytes: Uint8Array; pass?: string }) => {
      if (isPack(a.bytes)) {
        if (a.bytes.length > MOST_PACK) throw new Error(tr("That file is too big for the phone."));
        const got = await unpack(mine, a.bytes, a.pass);
        if (!got.locked) { if (onSample) { out(); send("view", { view: here.view, before: here.view, by: "You", chip: "" }); } tell("changed", {}); }
        return got;
      }
      if (a.bytes.length > MOST) throw new Error(tr("{0} is too big for the phone. Bring it in on your computer, and it comes here once the two are connected.", a.name));
      const kept = () => takeFile(mine, a.name, a.bytes, a.ts), r = copy.keep("file", { name: a.name, ts: a.ts, bytes: copy.host ? toBase64(a.bytes) : "" }, kept);
      if (r.links) throw new Error(tr("{0} is Claude's list of links. Bring your Claude chats in on your computer, and they come here once the two are connected.", a.name));
      const own = onSample && r.kept > 0;
      if (own) { out(); send("view", { view: here.view, before: here.view, by: "You", chip: "" }); }
      tell("changed", {});
      return { ...r, ...(own && { own }) };
    },
    "POST /api/chat": (a) => { void chat(String(a.text), a.engine ?? "none").catch((e) => send("chat", { id: Date.now(), error: e.message, done: true })); return {}; },
    "POST /api/chat/stop": () => { void main.link?.ask("chat/stop").catch(() => {}); return {}; },
    "POST /api/chat/new": () => { here.forget(); void main.link?.ask("chat/new").catch(() => {}); return {}; },
  };

  void host.start();
  return {
    copy, host, sync: main.sync, tick: main.tick,
    async call(path: string, a: unknown): Promise<unknown> {
      const route = routes[path];
      if (!route) throw new Error(tr("That is only on a computer."));
      // The window may still use a number that has been replaced since.
      return route(path === "POST /api/file" ? a : copy.now(a));
    },
  };
}
