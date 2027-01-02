import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { homedir, hostname } from "node:os";
import { dirname, extname, isAbsolute, join, normalize } from "node:path";
import { ORGANISER, cleanModel } from "../shared/models.ts";
import { ACTION, ADDS, SAVING, bare, blind, mcpTools } from "./actions.ts";
import { claudeApp, offerExtension, showExtension } from "./claude-app.ts";
import { type Step, arrange, toDo } from "./arrange.ts";
import { type Account, askClaude, askJson, askOllama, cancelSignIn, claudeAccount, type Door, findClaude, ollamaJson, ollamaModels, plainEnv, signIn, signingIn, stopAsking, stopTalking } from "./engines.ts";
import { type GoogleApp, askGemini, detectGoogle, findAgy, geminiAccount, geminiJson, linkGoogle } from "./gemini.ts";
import { isPack, pack, packName, unpack } from "./pack.ts";
import { windowsPointers } from "./pointers.ts";
import { type Link, waitingExports, catchUp, detect, halfImports, imports, takeSlowly } from "./importers.ts";
import { followed, lookAgain, moveFolder, places, samePath, settleGone } from "./vault.ts";
import { air, wire } from "./air.ts";
import { type Core, SHARED, core } from "./core.ts";
import { Host } from "./host.ts";
import { type Thread, hidden, shut } from "./keyed.ts";
import { openPurse } from "./keys.ts";
import { SERVICES, type Service, keyOf } from "../shared/keyed.ts";
import { join as joining } from "./join.ts";
import type { NextAt } from "../shared/types.ts";
import { type Ask, type Change, type Mind, apply, think } from "./next.ts";
import { windowText } from "./brief.ts";
import { noticed } from "./spend.ts";
import { NAME, OLD } from "./names.ts";
import { moveHome, moveNames } from "./move.ts";
import { HOME, PIPE, bridge } from "./pipe.ts";
import { untagSoon } from "./ends.ts";
import { fillSample } from "./sample.ts";
import { Copies } from "./backup.ts";
import { rescue } from "./rescue.ts";
import { Replica } from "./replica.ts";
import { Store } from "./store.ts";
import { pageWords, wordsOf } from "./wordlist.ts";
import { isLang, key, lang, speak, tr } from "../shared/lang.ts";

const flag = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const PORT = Number(flag("port") ?? 0);
const DIST = join(import.meta.dirname, "..", "web", "dist");
if (!moveHome()) { console.error("Close Brainbow first."); process.exit(1); }
mkdirSync(HOME, { recursive: true });

const KEYS = join(HOME, "phones.json"), MAIN = join(HOME, "main.json");
const copies = new Copies(HOME);
copies.adopt();
{ const file = copies.asked(); if (file) try { copies.use(file, false); } catch (e) { console.error(e); } }
await rescue(copies, PORT, () => existsSync(KEYS));
const mine = new Store(join(HOME, "record.db"));
/** The language of this computer. Another device keeps its own. */
const WORDS = join(DIST, "words");
let words: Record<string, string> = {};
const talkIn = (l: string) => { if (isLang(l)) speak(l, (words = wordsOf(WORDS, l))); };
talkIn(mine.setting("language", "en"));
mine.forgot = (ts, sums) => copies.forget(ts, sums);
moveNames(mine);
mine.mendTitles();
let sample: Store | null = null;
const sampleStore = () => {
  if (!sample) { sample = new Store(":memory:"); fillSample(sample); }
  return sample;
};
let onSample = mine.setting("sample") === "on";
const store = () => (onSample ? sampleStore() : mine);

/** Links to the parts of an export that hold chats. They are private, so they are never saved. */
let links: Link[] = [];
const partIn = (file: string) => { links = links.filter((l) => !file.startsWith(l.name.replace(/\.zip$/i, ""))); };
/** A long import takes turns with everything else, and says how far it is. */
let bringing = 0;
/** What a file brought in is told by its time, so the next one waits until this one is done. */
let ahead: Promise<unknown> = Promise.resolve();
const bring = async (name: string, from: Uint8Array | string, at: number) => {
  let since = Infinity, done = () => {};
  bringing++;
  const before = ahead;
  ahead = new Promise<void>((ok) => { done = ok; });
  try {
    await before;
    since = Date.now();
    const r = await takeSlowly(mine, name, from, at, (p) => { importing = { source: name, kept: 0, ...p }; send("importing", importing); });
    if (r.kept) copy.brought(imports(mine).slice(-1));
    return r;
  } catch (e) {
    const half = imports(mine).filter((i) => i.name === name && i.from >= since);
    if (half.length) copy.brought(half);
    throw e;
  } finally {
    bringing--; done();
    if (importing?.source === name) { importing = null; send("importing", null); }
  }
};
const usedUp = (key: string) => mine.setSetting("exports", JSON.stringify([...new Set([...JSON.parse(mine.setting("exports", "[]")), key])]));
let importing: { source: string; done: number; total: number; kept: number } | null = null;
let working: { agent: string; doing: string } | null = null;
let workingTimer: NodeJS.Timeout | undefined;
let sorting: Step & { by?: string } | null = null;
let stopSorting = false;

// ---- live events ----

const listeners = new Set<ServerResponse>();
const send = (type: string, data: unknown) => {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const l of listeners) l.write(msg);
};
const changed = () => { send("changed", {}); if (!onSample) main.soon(); };

function setWorking(agent: string, doing: string) {
  working = { agent, doing };
  send("working", working);
  clearTimeout(workingTimer);
  workingTimer = setTimeout(() => { if (!chatting) { working = null; send("working", null); } }, 6000);
}

/** This computer's part in keeping your devices alike. It does nothing until you connect one. */
const copy = new Replica(mine);
const stopped = halfImports(mine);
if (stopped.length) copy.brought(stopped);
const here = core({
  store, mine, holds: true, onActor: setWorking, think: (a, at) => thinks(a, at), send: (type, data) => (type === "changed" ? changed() : send(type, data)),
  keep: copy.keep,
});

// ---- your own keys ----

/** What the keys are and have spent lies beside the record, never in it. */
const purse = openPurse(HOME, {
  changed: () => send("changed", {}),
  notice: (n) => send("change", { by: "Mindspeck", undone: true, summary: noticed(n) }),
});
/** What is being asked with a key right now, and how to end it. */
const asking = new Map<string, AbortController>();
const until = (what: string) => { const off = new AbortController(); asking.set(what, off); return off.signal; };
const endAsking = (what: string) => { asking.get(what)?.abort(); asking.delete(what); };
const engineNow = () => mine.setting("engine", "none");

// ---- chat ----

let chatting = false;
/** Whose window the chat answers in: the one on this computer, or another device's. */
let seat: Core = here;
/** The record the chat is about. When the window turns to the other one, nothing more is done for it. */
let about: Store = mine;
/** `shut` is what was kept from the AI when it was asked last, and `read` says that words of the record may have come up. */
const talks = new Map<Core, { session: string | null; google: string | null; thread: Thread | null; history: { role: string; content: string }[]; shut?: string; read?: boolean }>();
const talkOf = (at: Core) => talks.get(at) ?? talks.set(at, { session: null, google: null, thread: null, history: [] }).get(at)!;
/** The chat so far. It is left behind when something was made private since, or when it holds words of the record and this AI may not read it. */
function talkTo(at: Core, engine: string) {
  const now = shut(at === here ? store() : mine), mute = (!!keyOf(engine) || engine === "claude" || engine === "gemini") && closed("", at), was = talkOf(at);
  if ((was.shut !== undefined && was.shut !== now) || (mute && was.read)) talks.delete(at);
  const talk = talkOf(at);
  talk.shut = now; talk.read ||= engine !== "none" && !mute;
  return talk;
}
const stopChat = () => { stopTalking(); endAsking("chat"); };
const forget = (at: Core) => { talks.delete(at); at.forget(); };
const turnTo = (sample: boolean) => {
  if (chatting && seat === here && sample !== onSample) stopChat();
  onSample = sample; here.reset(); forget(here);
};
const stillThere = () => { if (seat === here && store() !== about) throw new Error(tr("Stopped.")); };

/** The person keeps the words of their record from assistants. The invented sample is for everyone. */
const closed = (name = "", at = here, title = "") => mine.setting("reading") !== "on" && (!onSample || at !== here || (ADDS.has(name) && !(name === "write_note" && store().notes().some((n) => n.title.toLowerCase() === title.trim().toLowerCase()))));

/** What an AI is told about the window. With `mute` nothing in it comes out of the record. */
function windowNow(at: Core, mute = false): string {
  // Another device always shows the person's own record, also while this window is on the sample.
  const s = at === here ? store() : mine, { view, selected } = at;
  if (mute) return `The window shows the ${view.screen} view.${selected && s.entry(selected) ? ` Open entry: e${selected}. "This" means that entry.` : ""} Today is ${new Date().toDateString()}. "Let assistants read my record" is off, so you can't read the record and the tools don't tell what is in it. You can still show things in the window. If a question needs the person's own words, say in one sentence that they can turn it on under Connections.`;
  return windowText(s, at, onSample && at === here);
}

async function chat(text: string, engine: string, at = here, tell = send, using?: string, l = lang) {
  if (chatting) throw new Error(tr("Your AI is still answering. Try again in a moment."));
  const id = Date.now(), talk = talkTo(at, engine), { history } = talk, own = keyOf(engine);
  const keep = (said: string) => history.push({ role: "user", content: text }, { role: "assistant", content: said });
  const say = (said: string, yes = false) => tell("chat", { id, text: said, yes });
  const slow = engine === "none" ? undefined : setTimeout(() => tell("chat", { id, chip: tr("Still waiting for {0}", engine === "claude" ? "Claude" : engine === "gemini" ? "Gemini" : own ? SERVICES[own].name : engine.split("/").pop()!.split(":")[0]) }), 60_000);
  const heard = (d: string) => { clearTimeout(slow); tell("chat", { id, text: d }); };
  try {
    chatting = true; seat = at; about = at === here ? store() : mine; seat.begin(text);
    const reply = own || engine === "claude" || engine === "gemini" ? null : at.reads(text);
    // Clear commands need no model. Small local ones garble them, and this is instant.
    if (reply && (engine === "none" || ((reply.steps.length || reply.then) && !reply.guess))) {
      const said = at.answer(id, reply);
      say(said, !!reply.then);
      if (engine !== "none") keep(said);
    } else if (engine === "claude") {
      setWorking("Claude", tr("Thinking"));
      const r = await askClaude({ model: using ? cleanModel(using) : model(), home: HOME, prompt: text, context: windowNow(at, closed("", at)), session: talk.session, lang: l }, { onText: heard });
      talk.session = r.session;
      if (!account.in) void checkAccount();
    } else if (engine === "gemini") {
      setWorking("Gemini", tr("Thinking"));
      const r = await askGemini({ home: HOME, prompt: text, context: windowNow(at, closed("", at)), session: talk.google, lang: l }, { onText: heard });
      talk.google = r.session;
      if (!google.in) void checkGoogle();
    } else if (own) {
      const name = SERVICES[own].name;
      setWorking(name, tr("Thinking"));
      let said = "";
      talk.thread = await purse.chat(own, { prompt: text, context: windowNow(at, closed("", at)), history, thread: talk.thread, lang: l, hidden: hidden(at === here ? store() : mine) }, {
        onText: (d) => { said += d; heard(d); },
        // The same door as for every other assistant, with the same rules about what may be read.
        onTool: async (tool, args) => { try { return String(((await routes["POST /api/tool"]({ window: true, agent: name, name: tool, args }, null as never)) as { text: string }).text); } catch (e) { return `Error: ${(e as Error).message}`; } },
      }, until("chat")).catch((e) => { if (e.thread !== undefined) { talk.thread = e.thread; keep(said); } throw e; });
      keep(said);
    } else {
      setWorking(engine, tr("Thinking"));
      history.push({ role: "user", content: text });
      let said = "";
      const answered = await askOllama({ model: engine, history: history.slice(-12), context: windowNow(at), lang: l }, {
        onText: (d) => { said += d; heard(d); },
        onTool: async (name, args) => {
          try { stillThere(); const r = at.perform(name, args, engine.split(":")[0], true); tell("chat", { id, chip: r.chip }); return r.text; } catch (e) { return `Error: ${(e as Error).message}`; }
        },
      }).catch((e) => { if (said) history.push({ role: "assistant", content: said }); throw e; });
      if (!answered && reply) {
        const own = at.answer(id, reply);
        say((said ? "\n\n" : "") + own);
        said = own;
      }
      history.push({ role: "assistant", content: said });
    }
  } catch (e) {
    const out = !!(e as { signedOut?: boolean }).signedOut, { session } = e as { session?: string | null };
    if (session) talk[engine === "gemini" ? "google" : "session"] = session;
    if (out) { if (engine === "gemini") google = { in: false, plan: "" }; else account = { in: false, plan: "" }; changed(); }
    tell("chat", { id, error: (e as Error).message, signedOut: out && (engine === "gemini" ? "gemini" : "claude"), limit: (e as { limit?: Service }).limit });
  } finally {
    clearTimeout(slow);
    asking.delete("chat");
    chatting = false; seat = here;
    working = null;
    send("working", null);
    at.finish(id);
  }
}

// ---- bringing things in ----

/** Whoever sets Claude up wants their chats here. Someone who switched it off keeps it off. */
function saveByDefault() {
  if (mine.setting("live:claude-code")) return false;
  mine.setSetting("live:claude-code", "on");
  void catchUpNow();
  return true;
}

let catching = false;
async function catchUpNow() {
  if (catching || copy.merging) return;
  catching = true;
  const was = JSON.stringify(places(mine));
  try {
    const kept = await catchUp(mine, (p) => { importing = p; if (p.total > 2) send("importing", p); if (p.kept) throttledChange(); });
    if (kept || was !== JSON.stringify(places(mine))) changed();
  } catch (e) {
    console.error(e);
  } finally {
    if (importing) { importing = null; send("importing", null); }
    catching = false;
  }
}
let lastChange = 0;
const throttledChange = () => { if (Date.now() - lastChange > 1200) { lastChange = Date.now(); changed(); } };
setInterval(catchUpNow, 5000).unref();

const run = (cmd: string, args: string[], shell = false) => new Promise<string>((ok, no) =>
  execFile(cmd, args, { env: plainEnv(), windowsHide: true, timeout: 20000, shell }, (e, out, err) => (e ? no(new Error((err || out || e.message).trim())) : ok(out))));

process.on("exit", () => { cancelSignIn(); stopAsking(); });
let account: Account = { in: false, plan: "" }, known = false;
async function checkAccount() {
  const now = await claudeAccount();
  if (!known || now.in !== account.in || now.plan !== account.plan) { account = now; known = true; changed(); }
}

let google: Account = { in: false, plan: "" }, googleKnown = false;
async function checkGoogle() {
  const now = await geminiAccount();
  if (!googleKnown || now.in !== google.in) { google = now; googleKnown = true; changed(); }
}
/** Google's own program signs in, the way Claude's does. */
const GOOGLE: Door = { id: "gemini", title: "Sign in to Google", missing: key("Antigravity's command line isn't installed on this computer."), exe: findAgy, args: ["login"], account: geminiAccount };

const model = () => cleanModel(mine.setting("claudeModel", "haiku"));
/** Only a person in the window can start this. */
async function organise() {
  if (sorting) throw new Error(tr("Your chats are already being sorted."));
  if (onSample) throw new Error(tr("Go to your own record first."));
  if (copy.merging) throw new Error(tr("Your devices are still being joined. Try again when that is done."));
  if (copy.host) copy.collect();
  // Whoever answers in the chat with a key sorts as well. Otherwise it is Claude.
  const own = keyOf(engineNow()), by = own ? SERVICES[own].name : "Claude", using = own ? purse.model(own) : ORGANISER, stop = own && until("sorting");
  const step = (now: typeof sorting) => { sorting = now && { ...now, by }; send("sorting", sorting); };
  let limit: Service | undefined;
  stopSorting = false;
  try {
    const r = await arrange(mine, { home: HOME, model: using, actor: by, onStep: (now) => { step(now); if (now.stage === "notes" && !now.done) changed(); }, stopped: () => stopSorting }, own ? (q) => purse.json(own, q, stop as AbortSignal).catch((e) => { limit ??= (e as { limit?: Service }).limit; throw e; }) : askJson);
    if (r.changes.length) {
      mine.logRequest(by, "organise", using, r.sorted);
      send("change", { id: r.changes.at(-1), ids: r.changes, by, summary: mine.changes(1)[0]?.summary, undone: false });
    }
    if (r.error) throw Object.assign(new Error(tr("{0} stopped early. {1} What it finished is kept.", by, r.error)), { limit });
    return r;
  } catch (e) {
    if ((e as { signedOut?: boolean }).signedOut) account = { in: false, plan: "" };
    throw e;
  } finally { asking.delete("sorting"); step(null); changed(); }
}

let asks = 0;
/** Lets the person's own AI work on a connection, for this window or for a phone. It starts only from a button. */
function thinks(a: Ask, at: { store: Store; change(c: Change): void; found(key: string): void; steps(at: NextAt): void }) {
  const engine = a.engine || engineNow(), own = keyOf(engine), what = `next:${++asks}`, off = new AbortController(), base = { home: HOME, what, then: key("press the button again") };
  let end = () => {};
  const mind: Mind | null = engine === "none" ? null
    // Haiku is quick, and too quick to tell a real connection from a shared word.
    : engine === "claude" ? { name: "Claude", web: true, think: (q) => askJson({ ...base, ...q, model: cleanModel(a.model ?? model()) === "opus" ? "opus" : "sonnet" }) }
    : engine === "gemini" ? { name: "Gemini", web: true, think: (q) => geminiJson({ ...base, ...q }, (stop) => { end = stop; }) }
    : own ? { name: SERVICES[own].name, web: false, think: (q) => purse.json(own, q, off.signal) }
    : { name: engine.split(":")[0], web: false, think: (q) => ollamaJson({ ...q, model: engine }, off.signal) };
  const done = (async () => {
    if (!mind) throw new Error(tr("Connect Claude or Gemini first."));
    // Stopped between two questions, it asks nothing more.
    const asks: Mind = { ...mind, think: (q) => { if (off.signal.aborted) throw new Error(tr("Stopped.")); return mind.think(q); } };
    try { return await think(at.store, a, asks, at.change, at.found, at.steps); } catch (e) {
      if ((e as { signedOut?: boolean }).signedOut) { if (engine === "gemini") google = { in: false, plan: "" }; else account = { in: false, plan: "" }; changed(); }
      throw e;
    }
  })();
  return { done, stop: () => { stopAsking(what); end(); off.abort(); } };
}

const linkClaude = (exe: string) => run(exe, ["mcp", "add-json", "--scope", "user", NAME, JSON.stringify({ type: "stdio", ...bridge() })]);

let claudeLinked: boolean | null = null;
async function checkClaude() {
  const exe = findClaude();
  if (!exe) return (claudeLinked = false);
  const has = (name: string) => run(exe, ["mcp", "get", name]).then(() => true, () => false);
  claudeLinked = await has(NAME);
  // A link made under an older name is made again under this one.
  if (HOME === join(homedir(), ".dotmind") && mine.setting("relinked") !== NAME) {
    try {
      for (const old of OLD) if (await has(old)) {
        if (!claudeLinked) await linkClaude(exe);
        claudeLinked = true;
        await run(exe, ["mcp", "remove", "--scope", "user", old]);
      }
      mine.setSetting("relinked", NAME);
    } catch (e) { console.error(e); }
  }
  send("changed", {});
}

async function state() {
  return {
    ...here.state(), record: onSample ? "sample" : "mine", working, importing, sorting, claudeModel: model(),
    live: { "claude-code": mine.setting("live:claude-code") === "on", codex: mine.setting("live:codex") === "on", "claude-app": mine.setting("live:claude-app") === "on", "gemini-cli": mine.setting("live:gemini-cli") === "on", antigravity: mine.setting("live:antigravity") === "on" },
    claudeApp: { met: +mine.setting("met:claude-app", "0"), saved: +mine.setting("saved:claude-app", "0") },
    antigravity: { met: +mine.setting("met:antigravity", "0"), saved: +mine.setting("saved:antigravity", "0") },
    gemini: { in: google.in, known: googleKnown, signing: signingIn("gemini") },
    follow: places(mine), reading: mine.setting("reading") === "on", lang, engine: engineNow(), keys: purse.state(), claude: { ...account, known, signing: signingIn() },
    greeted: mine.setting("greeted") === "on", spaces: onSample ? "" : mine.setting("spaces", ""), main: main.state(), answering: chatting,
  };
}

// ---- your other devices ----

const kept = (path: string) => ({ load: () => (existsSync(path) ? readFileSync(path, "utf8") : ""), save: (text: string) => { writeFileSync(`${path}.new`, text, { mode: 0o600 }); renameSync(`${path}.new`, path); } });
/** Devices on the same Wi-Fi. Nothing listens until you connect one. */
const host: Host = new Host({
  mine, air: air(), name: hostname(), changed, state: () => send("devices", host.state()),
  // Beside the record and not in it, so a copy of the record never holds the keys.
  keys: kept(KEYS),
  about: async () => ({ engine: engineNow(), keys: purse.lent(), claudeModel: model(), claude: { ...account, known }, found: { claude: !!findClaude(), gemini: !!findAgy(), ollama: await ollamaModels() }, gemini: { in: google.in } }),
  chat, stop: stopChat, forget,
  think: (a, found, steps) => thinks(a, { store: mine, found, steps, change: (c) => { apply(mine, c); changed(); } }),
});
if (!copy.kv("id")) copy.set("id", randomBytes(16).toString("hex"));
const main = joining({
  copy, wire: wire(), name: hostname(), id: copy.kv("id"), host, send,
  busy: () => here.view.screen === "write",
  before: () => {
    if (onSample) { mine.setSetting("sample", "off"); turnTo(false); }
    // Whatever happens, there is a copy of this computer's notes from before the two were joined.
    copies.make(mine);
  },
  key: {
    ...kept(MAIN),
    load: () => {
      // It lay between the notes once, and so in every copy of them.
      const old = copy.kv("pc");
      if (old) { if (!existsSync(MAIN)) kept(MAIN).save(old); copy.set("pc", ""); mine.scour(); }
      return kept(MAIN).load();
    },
  },
  moved: () => here.look(copy.now(here.view), copy.now(here.selected)),
});
// Bringing chats in, sorting them and answering all hold on to numbers for a while.
copy.held = () => catching || bringing > 0 || !!sorting || chatting || here.thinking;
setInterval(() => main.tick(), 60_000).unref();
// A device that follows another gets this from there.
untagSoon(mine, () => !main.link);
setInterval(() => {
  if (copies.tick(mine, copy.held() || copy.merging || !!importing) === "damaged") send("change", { by: "Mindspeck", undone: true, summary: tr("Part of the file with your notes is damaged. Close Mindspeck and open it again, and it offers you a copy.") });
}, 60_000).unref();

// ---- http ----

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".png": "image/png", ".ogg": "audio/ogg" };

function body(req: IncomingMessage, max = 1_200_000_000): Promise<Buffer> {
  return new Promise((ok, no) => {
    const parts: Buffer[] = [];
    let n = 0;
    req.on("data", (d) => { n += d.length; if (n > max) { no(new Error(tr("That file is too big."))); req.destroy(); } else parts.push(d); });
    req.on("end", () => ok(Buffer.concat(parts)));
    req.on("error", no);
  });
}

const routes: Record<string, (a: any, req: IncomingMessage) => unknown> = {
  ...here.routes, ...main.routes,
  "GET /api/state": () => state(),
  "GET /api/detect": async () => { void checkAccount(); void checkGoogle(); return { ...detect(), google: detectGoogle(), claude: !!findClaude(), claudeLinked, claudeApp: !!claudeApp(), ollama: await ollamaModels(), home: HOME, mcp: bridge() }; },
  "GET /api/requests": () => mine.requests(),
  "GET /api/pointers": () => windowsPointers(),

  "POST /api/tool": (a) => {
    if (a.window && chatting) stillThere();
    const inWindow = !!a.window && chatting, shut = closed(a.name, inWindow ? seat : here, String(a.args?.title ?? "")), action = ACTION.get(a.name);
    // The name comes from the program that asks. It can't be the person or the app itself.
    const called = String(a.agent ?? "").trim().slice(0, 40), actor = !called || (!inWindow && /^(?:you|me|mindspeck|dotmind|brainbow|undo)$/i.test(called)) || called === "An assistant" ? tr("An assistant") : called;
    // The AI in the window may still move it and do what it is told. Other programs can only add.
    if (shut && action && (action.kind === "read" || (!inWindow && !ADDS.has(a.name)))) {
      mine.logRequest(actor, a.name, "refused, reading is off", 0);
      send("asked", { by: actor });
      return { text: "The person has not let assistants read their record yet. Ask them to open Mindspeck, go to Connections and turn on “Let assistants read my record”. Saving with remember still works." };
    }
    // The chat that is running may belong to another device. Its window moves then, not this one.
    const go = (args: any) => (inWindow ? seat : here).perform(a.name, args, actor, inWindow);
    let r: ReturnType<typeof go>;
    try { r = go(shut ? blind(mine, a.name, a.args) : a.args); } catch (e) {
      if (!shut || / (?:needs|takes) "/.test((e as Error).message)) throw e;
      mine.logRequest(actor, a.name, "failed", 0);
      return { text: bare(a.name, null) };
    }
    mine.logRequest(actor, a.name, JSON.stringify(a.name === SAVING || action?.kind === "write" ? { did: String(r.chip).slice(0, 160), title: a.args?.title, id: a.args?.id, folder: a.args?.folder } : Object.assign({ did: "" }, a.args, { did: String(r.chip).slice(0, 160) })), r.read?.length ?? 0);
    if (inWindow) (seat === here ? send : host.tell)("chat", { id: 0, chip: r.chip });
    return { text: shut ? bare(a.name, r) : r.text };
  },
  "POST /api/chat": (a) => { if (chatting) throw new Error(tr("Your AI is still answering. Try again in a moment.")); void chat(String(a.text), a.engine ?? "none").catch((e) => send("chat", { id: Date.now(), error: e.message, done: true })); return {}; },
  "POST /api/chat/stop": () => { stopChat(); return {}; },
  "POST /api/chat/new": () => { forget(here); return {}; },
  "POST /api/view": (a) => { const r = here.routes["POST /api/view"](a); main.free(); return r; },
  "GET /api/copies": () => ({ copies: copies.list().map(({ file, at, entries, notes }) => ({ file, at, entries, notes })), follows: main.link?.pc.name ?? "", devices: host.state().devices.length }),
  /** Goes back to an earlier day. The record can only change place while nothing has it open, so this process ends and the app starts it again. */
  "POST /api/copies/use": (a) => {
    if (main.link) throw new Error(tr("This computer follows {0}. Go back on {0} instead.", main.link.pc.name));
    if (copy.held() || importing) throw new Error(tr("Something is still being brought in or answered. Try again in a moment."));
    copies.make(mine, String(a.file));
    copies.ask(String(a.file));
    setTimeout(() => { mine.close(); process.exit(0); }, 300);
    return {};
  },
  "POST /api/setting": (a) => {
    const allowed = ["live:claude-code", "live:codex", "live:claude-app", "live:gemini-cli", "live:antigravity", "reading", "engine", "greeted", "sample", "look", "sight", "spaces", "claudeModel", "language"];
    if (!allowed.includes(a.key)) throw new Error(tr("Unknown setting."));
    if (a.key === "language" && !isLang(a.value)) throw new Error(tr("Unknown language."));
    // Spaces name the folders of your own record, which the sample does not have.
    if (a.key === "spaces" && onSample) return {};
    if (SHARED.has(a.key)) copy.keep("setting", { key: a.key, value: a.value, was: mine.setting(a.key, "") }, () => mine.setSetting(a.key, a.value));
    else mine.setSetting(a.key, a.value);
    if (a.key === "language") talkIn(a.value);
    if (a.key === "sample") { turnTo(a.value === "on"); send("view", { view: here.view, before: here.view, by: "You", chip: "" }); }
    // The window already shows these.
    if (SHARED.has(a.key)) { main.soon(); return {}; }
    if (["look", "sight"].includes(a.key)) return {};
    changed();
    if (a.key.startsWith("live:")) void catchUpNow();
    return {};
  },
  "POST /api/follow": (a) => {
    const said = normalize(String(a.path).trim().replace(/^"|"$/g, "")), all = followed(mine), path = all.find((f) => samePath(f.path, said))?.path ?? said, was = all.find((f) => a.was && samePath(f.path, String(a.was)) && f.path !== path);
    if (a.missing) { settleGone(mine, path, a.missing === "hide"); changed(); return {}; }
    const list = all.filter((f) => f.path !== path && f !== was);
    lookAgain(mine, path);
    if (!a.drop) {
      if (!existsSync(path) || !statSync(path).isDirectory()) throw new Error(tr("There is no folder at {0}.", path));
      const whose = a.whose ?? was?.whose ?? "me";
      if (was) moveFolder(mine, was.path, path);
      if (all.some((f) => f.path === path && f.whose !== whose)) mine.creditFolder(path, whose);
      list.push({ path, whose });
    }
    mine.setSetting("follow", JSON.stringify(list));
    changed();
    void catchUpNow();
    return {};
  },
  "GET /api/waiting": () => ({ exports: waitingExports(mine), links, claude: mine.hasFrom("claude"), chatgpt: mine.hasFrom("chatgpt"), gemini: mine.hasFrom("gemini"), ...toDo(mine) }),
  "POST /api/export": async (a) => {
    // Only a file from that list can be opened this way.
    const f = waitingExports(mine).find((x) => x.path === a.path);
    if (!f) throw new Error(tr("That export is no longer in Downloads."));
    const r = await bring(f.name, f.path, f.at);
    if (f.from === "claude") partIn(f.name);
    usedUp(f.key);
    changed();
    return r;
  },
  "POST /api/arrange": () => organise(),
  "POST /api/arrange/stop": () => { stopSorting = true; stopAsking(); endAsking("sorting"); return {}; },
  // Only a person in the window can start these. The key goes in and never comes out again.
  "POST /api/keys": async (a) => {
    await purse.add(a.service, a.key, a);
    mine.setSetting("engine", `key:${a.service}`);
    changed();
    return {};
  },
  "POST /api/keys/set": async (a) => { await purse.set(a.service, a); return {}; },
  "POST /api/keys/drop": async (a) => {
    if (keyOf(engineNow()) === a.service) { endAsking("chat"); endAsking("sorting"); mine.setSetting("engine", "none"); }
    await purse.drop(a.service);
    return {};
  },
  // Only a person in the window can start this. The answer comes back when the browser is done.
  "POST /api/claude/signin": async (a) => {
    const done = signIn(!!a.window);
    changed();
    const end = await done;
    if (end === "in") { account = await claudeAccount(); mine.setSetting("engine", "claude"); }
    const saving = end === "in" && saveByDefault();
    changed();
    return { end, saving };
  },
  "POST /api/gemini/signin": async (a) => {
    const done = signIn(!!a.window, GOOGLE);
    changed();
    const end = await done;
    if (end === "in") { google = await geminiAccount(); mine.setSetting("engine", "gemini"); }
    changed();
    return { end };
  },
  "POST /api/google/link": (a) => {
    const app: GoogleApp = a.app === "gemini-cli" ? "gemini-cli" : "antigravity";
    linkGoogle(app, a.on !== false);
    if (a.on !== false && !mine.setting(`live:${app}`)) { mine.setSetting(`live:${app}`, "on"); void catchUpNow(); }
    changed();
    return {};
  },
  "POST /api/claude/cancel": () => { cancelSignIn(); changed(); return {}; },
  "POST /api/link": async () => {
    const exe = findClaude();
    if (!exe) throw new Error(tr("Claude Code isn't installed on this computer."));
    await linkClaude(exe).catch((e) => { if (!/already exists/i.test(e.message)) throw e; });
    claudeLinked = true;
    saveByDefault();
    changed();
    return {};
  },
  "POST /api/unlink": async () => { await run(findClaude()!, ["mcp", "remove", "--scope", "user", NAME]); claudeLinked = false; changed(); return {}; },
  "GET /api/tools": (a) => mcpTools(a.keep === "1"),
  // Only a person in the window can start this, and Claude asks them again before it installs anything.
  "POST /api/claude-app": async () => {
    const opened = await offerExtension();
    mine.setSetting("live:claude-app", "on");
    changed();
    return { opened };
  },
  "POST /api/claude-app/show": async () => { await showExtension(); return {}; },
  "POST /api/hello": (a) => {
    const from = a.agent === "Antigravity" ? "antigravity" : /claude/i.test(String(a.agent ?? "claude")) ? "claude-app" : "";
    if (from) { mine.setSetting(`met:${from}`, String(Date.now())); changed(); }
    return {};
  },
};

const answer = async (req: IncomingMessage, res: ServerResponse) => {
  // Only pages served from here may talk to the record: this stops other sites and rebinding tricks.
  const host = req.headers.host ?? "";
  const origin = req.headers.origin;
  const ours = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
  if (!ours.test(host) || (origin && !ours.test(origin.replace(/^https?:\/\//, "")))) { res.writeHead(403).end(); return; }
  const url = new URL(req.url!, `http://${host}`);
  const json = (code: number, data: unknown) => res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(data));

  if (url.pathname === "/api/events") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
    res.write(": hello\n\n");
    listeners.add(res);
    req.on("close", () => listeners.delete(res));
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    try {
      // A plain cross-site form can't send this header, so a stray page can't post here either.
      if (req.method === "POST" && !req.headers["x-dotmind"]) return void json(403, { error: "Missing header." });
      if (req.method === "POST" && url.pathname === "/api/file") {
        const name = url.searchParams.get("name") ?? "file", from = decodeURIComponent(String(req.headers["x-from"] ?? ""));
        // The window sends no bytes of a very large file. It says where it lies.
        const large = !!req.headers["x-large"] && isAbsolute(from) && existsSync(from) && statSync(from).isFile(), bytes = await body(req);
        if (!large && isPack(bytes)) {
          try { copies.make(mine); } catch (e) { console.error(e); }
          const got = await unpack(mine, bytes, decodeURIComponent(String(req.headers["x-pass"] ?? "")));
          if (!got.locked) { if (onSample) await routes["POST /api/setting"]({ key: "sample", value: "off" }, req); changed(); }
          return void json(200, got);
        }
        const r = await bring(name, large ? from : bytes, Number(url.searchParams.get("ts")) || Date.now());
        if (r.links) links = r.links;
        else if (r.what === "Claude chats") partIn(name);
        if (/ chats$/.test(r.what) && /\.zip$/i.test(name)) usedUp(`${name}:${large ? statSync(from).size : bytes.length}`);
        const own = onSample && r.kept > 0;
        if (own) await routes["POST /api/setting"]({ key: "sample", value: "off" }, req);
        // The rest of the export will be saved next to this file.
        if ((r.links || r.what === "Claude chats") && isAbsolute(from) && existsSync(from)) mine.setSetting("exportDir", dirname(from));
        changed();
        return void json(200, { ...r, ...(own && { own }) });
      }
      if (req.method === "POST" && url.pathname === "/api/pack") {
        const { password } = JSON.parse((await body(req, 10_000)).toString() || "{}"), file = await pack(mine, String(password ?? ""));
        return void res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store", "x-name": encodeURIComponent(packName()) }).end(file);
      }
      const route = routes[`${req.method} ${url.pathname}`];
      if (!route) return void json(404, { error: "Not found." });
      const args = req.method === "POST" ? JSON.parse((await body(req, 5_000_000)).toString() || "{}") : Object.fromEntries(url.searchParams);
      json(200, await route(args, req));
    } catch (e) {
      const m = (e as Error).message;
      json(400, { error: /malformed|not a database/i.test(m) ? tr("The file with your notes is damaged. Close Mindspeck and open it again, and it offers you a copy.") : m, limit: (e as { limit?: Service }).limit });
    }
    return;
  }
  // The app itself reads the language from the header.
  if (url.pathname === "/words.js") return void res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store", "x-lang": lang }).end(pageWords(lang, words));
  const file = normalize(join(DIST, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname)));
  const found = file.startsWith(DIST) && existsSync(file) && extname(file);
  if (!found) { res.writeHead(404).end(existsSync(DIST) ? "Not found" : "Run npm run build first."); return; }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": file.includes("assets") ? "max-age=31536000, immutable" : "no-cache" });
  createReadStream(file).on("error", () => res.destroy()).pipe(res);
};
/** One bad address or one page that hung up must not end the record for everybody. */
const safely = (req: IncomingMessage, res: ServerResponse) => { answer(req, res).catch(() => { if (!res.headersSent) res.writeHead(400); res.end(); }); };
const server = createServer(safely);

server.on("error", (e: NodeJS.ErrnoException) => {
  if (e.code !== "EADDRINUSE") throw e;
  console.error("Mindspeck is already running.");
  process.exit(1);
});
if (process.platform !== "win32") rmSync(PIPE, { force: true });
server.listen(PIPE, () => {
  console.log(`Your record is in ${HOME}`);
  void host.start();
  main.tick();
  void catchUpNow();
  void checkClaude();
  void checkAccount();
});
// Only while working on the page: a plain web address for Vite and the browser.
if (PORT) createServer(safely).listen(PORT, "127.0.0.1", () => console.log(`Also at http://localhost:${PORT}`));
