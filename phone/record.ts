/** Answers the phone's window, the way the server does on a computer. */
import type { NextAt } from "../shared/types.ts";
import { toBase64 } from "../shared/channel.ts";
import { isLocal } from "../shared/ids.ts";
import { type Service, SERVICES, isService, keyOf } from "../shared/keyed.ts";
import { cleanModel } from "../shared/models.ts";
import { SHARED, core } from "../server/core.ts";
import { takeFile } from "../server/importers.ts";
import { type Ask, type Change, think as thinkOf } from "../server/next.ts";
import { windowText } from "../server/brief.ts";
import { type Carrier, Purse, type Thread, hidden, shut } from "../server/keyed.ts";
import { Ledger, noticed } from "../server/spend.ts";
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

interface Options { store: Store; wire: Wire; air: Air; name: string; id: string; send(type: string, data: unknown): void; /** Asks where a file should go and puts it there. Says no when nobody chose a place. */ hand?(name: string, bytes: Uint8Array): Promise<boolean>; shelf?: Shelf; /** The words of a language, from the app itself. */ words?(lang: Lang): Promise<Record<string, string>>; /** Where this phone keeps its own keys. */ carrier?: Carrier }
const MOST = 25_000_000, MOST_PACK = 120_000_000;

export function record({ store: mine, wire, air, name, id, send, hand, shelf, words, carrier }: Options) {
  signAnew(mine);
  mine.mendTitles();
  const copy = new Replica(mine);
  copy.shelf = shelf ?? null;
  /** The chat is over, and nothing said in it goes along any more. */
  const anew = () => { here.forget(); talk = { thread: null, history: [] }; };
  // A chat here is about the record that was shown when it began, and ends when the window turns to the other one.
  const turnTo = (to: boolean) => { if (to !== onSample) asking?.abort(); onSample = to; here.reset(); anew(); };
  const out = () => { if (onSample) { mine.setSetting("sample", "off"); turnTo(false); } };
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
  // The phone's own AI holds on to numbers while it works. A borrowed one waits for the sync itself.
  copy.held = () => !!asking || looking > 0;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // ---- keys of this phone ----

  const kept = (key: string) => ({ load: () => copy.kv(key), save: (text: string) => copy.set(key, text) });
  const purse = carrier && new Purse({
    carrier, ledger: new Ledger(kept("spent")), disk: kept("keyed"), changed: () => send("changed", {}),
    notice: (n) => send("change", { by: "Mindspeck", undone: true, summary: noticed(n) }),
  });
  /** What the computer calls its own key is a borrowed one here, and the other way round. */
  const ours = (engine: string) => engine.replace(/^key:/, "lent:"), theirs = (engine: string) => engine.replace(/^lent:/, "key:");
  const own = (engine: string): Service | null => { const s = engine.startsWith("key:") ? keyOf(engine) : null; return s && purse?.has(s) ? s : null; };
  const lent = () => (main.link && main.about?.keys?.filter((k) => isService(k?.service)).map((k) => ({ service: k.service, model: String(k.model) }))) || [];
  /** What the phone's own AI goes on from. `shut` is what was kept from it then. */
  interface Said { thread: Thread | null; history: { role: string; content: string }[]; shut?: string }
  let asking: AbortController | null = null, looking = 0, talk: Said = { thread: null, history: [] };

  // ---- chat ----

  let chatting = false, halted = false;
  const engine = () => {
    const set = copy.kv("engine"), at = main.link && main.about;
    if (own(set) || set === "none") return set;
    if (!at || (at.engine === "none" && !at.claude.in && !at.gemini?.in && !lent().length)) return "none";
    return set && !set.startsWith("key:") && (!set.startsWith("lent:") || lent().some((k) => set === `lent:${k.service}`)) ? set : ours(at.engine);
  };
  /** The phone asks the service itself, and the tools work on what is here. */
  async function answer(id: number, text: string, s: Service) {
    const now = shut(store());
    if (talk.shut !== undefined && talk.shut !== now) talk = { thread: null, history: [] };
    talk.shut = now;
    const { name } = SERVICES[s], at = talk, about = store();
    let said = "";
    const keep = (thread: Thread | null) => { at.thread = thread; at.history.push({ role: "user", content: text }, { role: "assistant", content: said }); };
    asking = new AbortController();
    try {
      keep(await purse!.chat(s, { prompt: text, context: windowText(store(), here, onSample), history: at.history, thread: at.thread, lang, hidden: `${onSample} ${hidden(about)}` }, {
        onText: (d) => { said += d; send("chat", { id, text: d }); },
        onTool: async (tool, args) => { try { if (store() !== about) throw new Error(tr("Stopped.")); const r = here.perform(tool, copy.now(args), name, true); send("chat", { id, chip: r.chip }); return r.text; } catch (e) { return `Error: ${(e as Error).message}`; } },
      }, asking.signal));
    } catch (e) {
      const { thread } = e as { thread?: Thread | null };
      if (thread !== undefined) keep(thread);
      throw e;
    } finally { asking = null; }
  }
  function plain(id: number, text: string, why = "") {
    const reply = here.reads(text);
    if (why && (!reply.steps.length || reply.guess)) { send("chat", { id, error: why }); return; }
    send("chat", { id, text: here.answer(id, reply), yes: !!reply.then });
  }
  async function chat(text: string, by: string) {
    if (chatting) throw new Error(tr("Still answering the last message."));
    chatting = true; halted = false;
    const id = Date.now(), mine = own(by);
    here.begin(mine ? text : "");
    try {
      if (mine) return await answer(id, text, mine);
      if (by.startsWith("key:")) throw new Error(tr("There is no key for {0} here.", SERVICES[keyOf(by)!]?.name ?? ""));
      if (by === "none" || onSample) return plain(id, text);
      const to = main.link!;
      let after = -1;
      try {
        await main.sync(true);
        if (!halted) ({ after } = await to.ask("chat", { text, engine: theirs(by), model: copy.kv("model") || undefined, lang, view: here.view, selected: here.selected }));
      } catch (e) {
        // Away from home the plain commands still do what they can.
        if (!halted) return plain(id, text, e instanceof Away ? tr("{0} can't be reached, and your AI answers through it. Plain commands still work, like “show me everything about” a project.", to.pc.name) : (e as Error).message);
      }
      // Stopped while it was still catching up or on its way. The computer may not have known of the question yet when it was told.
      if (halted) void to.ask("chat/stop").catch(() => {});
      if (after < 0) throw new Error(tr("Stopped."));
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
      send("chat", { id, error: (e as Error).message, limit: (e as { limit?: Service }).limit });
    } finally { chatting = false; here.finish(id); }
  }

  /** With a key of its own the phone does it here. Otherwise the AI is on the computer, and so is what it makes of a connection. Both come here with the next look at the record. */
  function think(a: Ask, at: { store: Store; change(c: Change): void; found(key: string): void; steps(at: NextAt): void }): { done: Promise<string>; stop(): void } {
    const to = main.link, by = own(engine());
    if (by) {
      const off = new AbortController();
      const ask = (q: Parameters<Purse["json"]>[1]) => { if (off.signal.aborted) throw new Error(tr("Stopped.")); return purse!.json(by, q, off.signal); };
      looking++;
      return { done: (async () => thinkOf(at.store, { ...a, lang }, { name: SERVICES[by].name, web: false, think: async (q) => ask(q) }, at.change, at.found, at.steps))().finally(() => { looking--; }), stop: () => off.abort() };
    }
    let id = 0, stopped = false;
    const work = async () => {
      if (onSample) throw new Error(tr("Go to your own record first. The sample has no AI on a phone."));
      if (!to || engine() === "none") throw new Error(tr("Put in an API key, or connect your computer and its AI answers here."));
      const away = () => new Error(tr("{0} can't be reached, and your AI answers through it.", to.pc.name));
      try {
        await main.sync(true);
        const got = await to.ask("next", { ...copy.now(a), engine: theirs(engine()), model: copy.kv("model") || undefined, lang });
        id = got.id;
        if ((a.doing === "search" && !got.steps) || (a.doing === "swings" && !got.swings)) { void to.ask("next/stop").catch(() => {}); throw new Error(tr("{0} has an older Mindspeck. Update it first.", to.pc.name)); }
      } catch (e) { throw e instanceof Away ? away() : e; }
      let key = String(copy.now(a.key) ?? "");
      if (stopped) { void to.ask("next/stop").catch(() => {}); return key; }
      for (let missed = 0, n = 0; ;) {
        let got: { over: boolean; key: string; error?: string; n?: number; at?: NextAt };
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
      engine: engine(), keys: purse?.state() ?? {}, lent: lent(), claude: { in: false, plan: "", known: true, ...main.about?.claude, signing: false }, greeted: copy.kv("greeted") === "on", spaces: onSample ? "" : mine.setting("spaces", ""), main: main.state(), answering: chatting,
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
      else if (a.key === "sample") { mine.setSetting("sample", a.value); turnTo(a.value === "on"); send("view", { view: here.view, before: here.view, by: "You", chip: "" }); }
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
    "POST /api/chat": (a) => { if (chatting) throw new Error(tr("Still answering the last message.")); void chat(String(a.text), a.engine ?? "none").catch((e) => send("chat", { id: Date.now(), error: e.message, done: true })); return {}; },
    "POST /api/chat/stop": () => { if (asking) asking.abort(); else { halted = true; void main.link?.ask("chat/stop").catch(() => {}); } return {}; },
    "POST /api/chat/new": () => { anew(); void main.link?.ask("chat/new").catch(() => {}); return {}; },
    ...(purse && {
      "POST /api/keys": async (a: any) => { await purse.add(a.service, a.key, a); copy.set("engine", `key:${a.service}`); send("changed", {}); return {}; },
      "POST /api/keys/set": async (a: any) => { await purse.set(a.service, a); return {}; },
      "POST /api/keys/drop": async (a: any) => { if (copy.kv("engine") === `key:${a.service}`) { asking?.abort(); copy.set("engine", ""); } await purse.drop(a.service); return {}; },
    }),
  };

  void host.start();
  return {
    copy, host, sync: main.sync, tick: main.tick,
    async call(path: string, a: unknown): Promise<unknown> {
      const route = routes[path];
      if (!route) throw new Error(tr("That is only on a computer."));
      // The window may still use a number that has been replaced since.
      // A key or an amount of money is none, however much it looks like one.
      return route(path === "POST /api/file" || path.startsWith("POST /api/keys") ? a : copy.now(a));
    },
  };
}
