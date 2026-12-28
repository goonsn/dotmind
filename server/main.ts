import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { homedir, hostname } from "node:os";
import { dirname, extname, isAbsolute, join, normalize } from "node:path";
import { ORGANISER, cleanModel } from "../shared/models.ts";
import { ACTION, SAVING, describe, mcpTools } from "./actions.ts";
import { claudeApp, offerExtension, showExtension } from "./claude-app.ts";
import { type Step, arrange, toDo } from "./arrange.ts";
import { type Account, askClaude, askJson, askOllama, cancelSignIn, claudeAccount, type Door, findClaude, ollamaJson, ollamaModels, plainEnv, signIn, signingIn, stopAsking, stopTalking } from "./engines.ts";
import { type GoogleApp, askGemini, detectGoogle, findAgy, geminiAccount, geminiJson, linkGoogle } from "./gemini.ts";
import { isPack, pack, packName, unpack } from "./pack.ts";
import { windowsPointers } from "./pointers.ts";
import { type Link, waitingExports, catchUp, detect, followed, takeFile } from "./importers.ts";
import { air, wire } from "./air.ts";
import { type Core, SHARED, core } from "./core.ts";
import { Host } from "./host.ts";
import { join as joining } from "./join.ts";
import { type Ask, type Change, type Mind, apply, think } from "./next.ts";
import { NAME, OLD } from "./names.ts";
import { moveHome, moveNames } from "./move.ts";
import { HOME, PIPE, bridge } from "./pipe.ts";
import { fillSample } from "./sample.ts";
import { Replica } from "./replica.ts";
import { Store } from "./store.ts";

const flag = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const PORT = Number(flag("port") ?? 0);
const DIST = join(import.meta.dirname, "..", "web", "dist");
if (!moveHome()) { console.error("Close Brainbow first."); process.exit(1); }
mkdirSync(HOME, { recursive: true });

const mine = new Store(join(HOME, "record.db"));
moveNames(mine);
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
let importing: { source: string; done: number; total: number; kept: number } | null = null;
let working: { agent: string; doing: string } | null = null;
let workingTimer: NodeJS.Timeout | undefined;
let sorting: Step | null = null;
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
const here = core({
  store, mine, holds: true, onActor: setWorking, think: (a, at) => thinks(a, at), send: (type, data) => (type === "changed" ? changed() : send(type, data)),
  // What an assistant saves goes into the real record even while the window shows the sample.
  keep: (path, body, run) => (onSample && !["remember", SAVING].includes((body as { name?: string }).name ?? "") ? run() : copy.keep(path, body, run)),
});

// ---- chat ----

let chatting = false;
/** Whose window the chat answers in: the one on this computer, or another device's. */
let seat: Core = here;
const talks = new Map<Core, { session: string | null; google: string | null; history: { role: string; content: string }[] }>();
const talkOf = (at: Core) => talks.get(at) ?? talks.set(at, { session: null, google: null, history: [] }).get(at)!;
const forget = (at: Core) => { talks.delete(at); at.forget(); };

function windowNow(at: Core): string {
  const s = store(), { view, selected } = at;
  const e = selected ? s.entry(selected) : null;
  return [
    `${view.screen} view of ${describe(s, view.filter)}.`,
    e ? `Open entry: e${e.id}, "${e.text.slice(0, 200).replace(/\s+/g, " ")}". "This" means that entry.` : "",
    `Today is ${new Date().toDateString()}.`,
    onSample ? "The window shows the invented sample record, not the person's own." : "",
  ].filter(Boolean).join(" ");
}

async function chat(text: string, engine: string, at = here, tell = send, using?: string) {
  if (chatting) throw new Error("Still answering the last message.");
  chatting = true; seat = at; seat.begin(text);
  const id = Date.now(), talk = talkOf(at), { history } = talk;
  const say = (said: string, yes = false) => tell("chat", { id, text: said, yes });
  try {
    const reply = engine === "claude" || engine === "gemini" ? null : at.reads(text);
    // Clear commands need no model. Small local ones garble them, and this is instant.
    if (reply && (engine === "none" || (reply.steps.length && !reply.guess))) {
      const said = at.answer(id, reply);
      say(said, !!reply.then);
      if (engine !== "none") history.push({ role: "user", content: text }, { role: "assistant", content: said });
    } else if (engine === "claude") {
      setWorking("Claude", "Thinking");
      const r = await askClaude({ model: using ? cleanModel(using) : model(), home: HOME, prompt: text, context: windowNow(at), session: talk.session }, { onText: (d) => tell("chat", { id, text: d }) });
      talk.session = r.session;
      if (!account.in) void checkAccount();
    } else if (engine === "gemini") {
      setWorking("Gemini", "Thinking");
      const r = await askGemini({ home: HOME, prompt: text, context: windowNow(at), session: talk.google }, { onText: (d) => tell("chat", { id, text: d }) });
      talk.google = r.session;
      if (!google.in) void checkGoogle();
    } else {
      setWorking(engine, "Thinking");
      history.push({ role: "user", content: text });
      let said = "";
      const answered = await askOllama({ model: engine, history: history.slice(-12), context: windowNow(at) }, {
        onText: (d) => { said += d; tell("chat", { id, text: d }); },
        onTool: async (name, args) => {
          try { const r = at.perform(name, args, engine.split(":")[0], true); tell("chat", { id, chip: r.chip }); return r.text; } catch (e) { return `Error: ${(e as Error).message}`; }
        },
      });
      if (!answered && reply) {
        const own = at.answer(id, reply);
        say((said ? "\n\n" : "") + own);
        said = own;
      }
      history.push({ role: "assistant", content: said });
    }
  } catch (e) {
    const out = !!(e as { signedOut?: boolean }).signedOut;
    if (out) { if (engine === "gemini") google = { in: false, plan: "" }; else account = { in: false, plan: "" }; changed(); }
    tell("chat", { id, error: (e as Error).message, signedOut: out && (engine === "gemini" ? "gemini" : "claude") });
  } finally {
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
  try {
    const kept = await catchUp(mine, (p) => { importing = p; if (p.total > 2) send("importing", p); if (p.kept) throttledChange(); });
    if (kept) changed();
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
const GOOGLE: Door = { id: "gemini", title: "Sign in to Google", missing: "Antigravity's command line isn't installed on this computer.", exe: findAgy, args: ["login"], account: geminiAccount };

const model = () => cleanModel(mine.setting("claudeModel", "haiku"));
/** Only a person in the window can start this. */
async function organise() {
  if (sorting) throw new Error("Claude is already organising your chats.");
  if (onSample) throw new Error("Go to your own record first.");
  if (copy.merging) throw new Error("Your devices are still being joined. Try again when that is done.");
  if (copy.host) copy.collect();
  const step = (now: typeof sorting) => { sorting = now; send("sorting", now); };
  stopSorting = false;
  try {
    const r = await arrange(mine, { home: HOME, model: ORGANISER, actor: "Claude", onStep: (now) => { step(now); if (now.stage === "notes" && !now.done) changed(); }, stopped: () => stopSorting });
    if (r.changes.length) {
      mine.logRequest("Claude", "organise", ORGANISER, r.sorted);
      send("change", { id: r.changes.at(-1), by: "Claude", summary: mine.changes(1)[0]?.summary, undone: false });
    }
    if (r.error) throw new Error(`Claude stopped early. ${r.error} What it finished is kept.`);
    return r;
  } catch (e) {
    if ((e as { signedOut?: boolean }).signedOut) account = { in: false, plan: "" };
    throw e;
  } finally { step(null); changed(); }
}

let asks = 0;
/** Lets the person's own AI work on a connection, for this window or for a phone. It starts only from a button. */
function thinks(a: Ask, at: { store: Store; change(c: Change): void; found(key: string): void }) {
  const engine = a.engine || mine.setting("engine", "none"), what = `next:${++asks}`, off = new AbortController(), base = { home: HOME, what, then: "press the button again" };
  let end = () => {};
  const mind: Mind | null = engine === "none" ? null
    // Haiku is quick, and too quick to tell a real connection from a shared word.
    : engine === "claude" ? { name: "Claude", web: true, think: (q) => askJson({ ...base, ...q, model: cleanModel(a.model ?? model()) === "opus" ? "opus" : "sonnet" }) }
    : engine === "gemini" ? { name: "Gemini", web: true, think: (q) => geminiJson({ ...base, ...q }, (stop) => { end = stop; }) }
    : { name: engine.split(":")[0], web: false, think: (q) => ollamaJson({ ...q, model: engine }, off.signal) };
  const done = (async () => {
    if (!mind) throw new Error("Connect Claude or Gemini first.");
    try { return await think(at.store, a, mind, at.change, at.found); } catch (e) {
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
    follow: followed(mine), reading: mine.setting("reading") === "on", engine: mine.setting("engine", "none"), claude: { ...account, known, signing: signingIn() },
    greeted: mine.setting("greeted") === "on", spaces: onSample ? "" : mine.setting("spaces", ""), main: main.state(),
  };
}

// ---- your other devices ----

const KEYS = join(HOME, "phones.json");
/** Devices on the same Wi-Fi. Nothing listens until you connect one. */
const host: Host = new Host({
  mine, air: air(), name: hostname(), changed, state: () => send("devices", host.state()),
  // Beside the record and not in it, so a copy of the record never holds the keys.
  keys: { load: () => (existsSync(KEYS) ? readFileSync(KEYS, "utf8") : ""), save: (text) => { writeFileSync(`${KEYS}.new`, text, { mode: 0o600 }); renameSync(`${KEYS}.new`, KEYS); } },
  about: async () => ({ engine: mine.setting("engine", "none"), claudeModel: model(), claude: { ...account, known }, found: { claude: !!findClaude(), gemini: !!findAgy(), ollama: await ollamaModels() }, gemini: { in: google.in } }),
  chat, stop: stopTalking, forget,
  think: (a, found) => thinks(a, { store: mine, found, change: (c) => { apply(mine, c); changed(); } }),
});
if (!copy.kv("id")) copy.set("id", randomBytes(16).toString("hex"));
const main = joining({
  copy, wire: wire(), name: hostname(), id: copy.kv("id"), host, send,
  busy: () => here.view.screen === "write",
  before: () => {
    if (onSample) { mine.setSetting("sample", "off"); onSample = false; here.reset(); }
    // Whatever happens, there is a copy of this computer's notes from before the two were joined.
    const at = join(HOME, "record-before-joining.db");
    rmSync(at, { force: true });
    mine.copyTo(at);
  },
  moved: () => here.look(copy.now(here.view), copy.now(here.selected)),
});
// Bringing chats in, sorting them and answering all hold on to numbers for a while.
copy.held = () => catching || !!sorting || chatting || here.thinking;
setInterval(() => main.tick(), 60_000).unref();

// ---- http ----

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".png": "image/png", ".ogg": "audio/ogg" };

function body(req: IncomingMessage, max = 1_200_000_000): Promise<Buffer> {
  return new Promise((ok, no) => {
    const parts: Buffer[] = [];
    let n = 0;
    req.on("data", (d) => { n += d.length; if (n > max) { no(new Error("That file is too big.")); req.destroy(); } else parts.push(d); });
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
    const actor = String(a.agent || "An assistant").slice(0, 40);
    const action = ACTION.get(a.name);
    if (action?.kind === "read" && mine.setting("reading") !== "on" && !onSample) {
      mine.logRequest(actor, a.name, "refused, reading is off", 0);
      send("asked", { by: actor });
      return { text: "The person has not let assistants read their record yet. Ask them to open Mindspeck, go to Connections and turn on “Let assistants read my record”. Saving with remember still works." };
    }
    // The chat that is running may belong to another device. Its window moves then, not this one.
    const r = (a.window ? seat : here).perform(a.name, a.args, actor, !!a.window);
    mine.logRequest(actor, a.name, JSON.stringify(a.name === SAVING ? { title: a.args?.title } : a.args ?? {}), r.read?.length ?? 0);
    if (a.window) (seat === here ? send : host.tell)("chat", { id: 0, chip: r.chip });
    return { text: r.text };
  },
  "POST /api/chat": (a) => { void chat(String(a.text), a.engine ?? "none"); return {}; },
  "POST /api/chat/stop": () => { stopTalking(); return {}; },
  "POST /api/chat/new": () => { forget(here); return {}; },
  "POST /api/setting": (a) => {
    const allowed = ["live:claude-code", "live:codex", "live:claude-app", "live:gemini-cli", "live:antigravity", "reading", "engine", "greeted", "sample", "look", "sight", "spaces", "claudeModel"];
    if (!allowed.includes(a.key)) throw new Error("Unknown setting.");
    // Spaces name the folders of your own record, which the sample does not have.
    if (a.key === "spaces" && onSample) return {};
    if (SHARED.has(a.key)) copy.keep("setting", { key: a.key, value: a.value }, () => mine.setSetting(a.key, a.value));
    else mine.setSetting(a.key, a.value);
    if (a.key === "sample") { onSample = a.value === "on"; here.reset(); forget(here); send("view", { view: here.view, before: here.view, by: "You", chip: "" }); }
    // The window already shows these.
    if (SHARED.has(a.key)) { main.soon(); return {}; }
    if (["look", "sight"].includes(a.key)) return {};
    changed();
    if (a.key.startsWith("live:")) void catchUpNow();
    return {};
  },
  "POST /api/follow": (a) => {
    const path = normalize(String(a.path).trim().replace(/^"|"$/g, ""));
    const all = followed(mine);
    const list = all.filter((f) => f.path !== path);
    if (!a.drop) {
      if (!existsSync(path) || !statSync(path).isDirectory()) throw new Error(`There is no folder at ${path}.`);
      const whose = a.whose ?? "me";
      if (all.some((f) => f.path === path && f.whose !== whose)) mine.creditFolder(path, whose);
      list.push({ path, whose });
    }
    mine.setSetting("follow", JSON.stringify(list));
    changed();
    void catchUpNow();
    return {};
  },
  "GET /api/waiting": () => ({ exports: waitingExports(mine), links, claude: mine.hasFrom("claude"), chatgpt: mine.hasFrom("chatgpt"), gemini: mine.hasFrom("gemini"), ...toDo(mine) }),
  "POST /api/export": (a) => {
    // Only a file from that list can be opened this way.
    const f = waitingExports(mine).find((x) => x.path === a.path);
    if (!f) throw new Error("That export is no longer in Downloads.");
    const r = takeFile(mine, f.name, readFileSync(f.path), f.at);
    if (f.from === "claude") partIn(f.name);
    mine.setSetting("exports", JSON.stringify([...JSON.parse(mine.setting("exports", "[]")), f.key]));
    changed();
    return r;
  },
  "POST /api/arrange": () => organise(),
  "POST /api/arrange/stop": () => { stopSorting = true; stopAsking(); return {}; },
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
    if (!exe) throw new Error("Claude Code isn't installed on this computer.");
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
        const name = decodeURIComponent(url.searchParams.get("name") ?? "file"), from = decodeURIComponent(String(req.headers["x-from"] ?? ""));
        const bytes = await body(req);
        if (isPack(bytes)) {
          const got = await unpack(mine, bytes, decodeURIComponent(String(req.headers["x-pass"] ?? "")));
          if (!got.locked) { if (onSample) await routes["POST /api/setting"]({ key: "sample", value: "off" }, req); changed(); }
          return void json(200, got);
        }
        const r = takeFile(mine, name, bytes, Number(url.searchParams.get("ts")) || Date.now());
        if (r.links) links = r.links;
        else if (r.what === "Claude chats") partIn(name);
        // The rest of the export will be saved next to this file.
        if ((r.links || r.what === "Claude chats") && isAbsolute(from) && existsSync(from)) mine.setSetting("exportDir", dirname(from));
        changed();
        return void json(200, r);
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
      json(400, { error: (e as Error).message });
    }
    return;
  }
  const file = normalize(join(DIST, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname)));
  const found = file.startsWith(DIST) && existsSync(file) && extname(file);
  if (!found) { res.writeHead(404).end(existsSync(DIST) ? "Not found" : "Run npm run build first."); return; }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": file.includes("assets") ? "max-age=31536000, immutable" : "no-cache" });
  createReadStream(file).pipe(res);
};
const server = createServer(answer);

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
if (PORT) createServer(answer).listen(PORT, "127.0.0.1", () => console.log(`Also at http://localhost:${PORT}`));
