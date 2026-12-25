import { review, takeBack } from "./review.ts";
import { cleanLook, parseLook } from "../shared/look.ts";
import { cleanSight, parseSight } from "../shared/sight.ts";
import { GROUPS, type GroupMap, guessGroups } from "../shared/groups.ts";
import { execFile } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { homedir } from "node:os";
import { dirname, extname, isAbsolute, join, normalize } from "node:path";
import type { View } from "../shared/types.ts";
import { ORGANISER, cleanModel } from "../shared/models.ts";
import { ACTION, type Ctx, type Result, SAVING, describe, mcpTools } from "./actions.ts";
import { claudeApp, offerExtension, showExtension } from "./claude-app.ts";
import { type Step, arrange, toDo } from "./arrange.ts";
import { type Account, askClaude, askOllama, cancelSignIn, claudeAccount, findClaude, ollamaModels, plainEnv, signIn, signingIn, stopAsking, stopTalking } from "./engines.ts";
import { type Link, claudeExports, noteLinks, catchUp, detect, followed, takeFile } from "./importers.ts";
import { alike } from "./alike.ts";
import { act, understand } from "./intent.ts";
import { OLD, moveHome, moveNames } from "./move.ts";
import { HOME, PIPE, bridge } from "./pipe.ts";
import { fillSample } from "./sample.ts";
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

let view: View = { screen: "brain", filter: {} };
let selected: number | undefined;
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
const changed = () => send("changed", {});

function setWorking(agent: string, doing: string) {
  working = { agent, doing };
  send("working", working);
  clearTimeout(workingTimer);
  workingTimer = setTimeout(() => { if (!chatting) { working = null; send("working", null); } }, 6000);
}

/** Every action goes through here, whoever asks: a click, a typed command, or an assistant over MCP. */
function perform(name: string, args: any, actor: string, asked = false): Result {
  const action = ACTION.get(name);
  if (!action) throw new Error(`There is no tool called ${name}.`);
  for (const key of action.required ?? []) if (args?.[key] === undefined || args[key] === "") throw new Error(`${name} needs "${key}".`);
  // What an assistant saves belongs in the real record, even while the window shows the sample.
  const into = (name === "remember" || name === SAVING) && actor !== "You" ? mine : store();
  const ctx: Ctx = { store: into, actor, view, selected };
  const r = action.run(ctx, args ?? {});
  if (r.look || r.sight) {
    if (r.look) mine.setSetting("look", JSON.stringify(cleanLook(r.look, parseLook(mine.setting("look", "")))));
    if (r.sight) mine.setSetting("sight", JSON.stringify(cleanSight(r.sight, parseSight(mine.setting("sight", "")))));
    changed();
  }
  if (r.view) {
    const before = view;
    view = { ...view, ...r.view, entry: r.view.entry ?? (("entry" in r.view) ? undefined : view.entry) };
    if ("entry" in r.view) selected = r.view.entry;
    send("view", { view, before, by: actor, chip: r.chip, asked, wrote: action.kind === "write" });
  }
  if (r.read?.length) send("lit", { ids: r.read.slice(0, 400), by: actor });
  if (action.kind === "write") {
    changed();
    // What the chat changes is shown together, once it has answered.
    if (asked && chatting && r.changeId && into === store()) { turn.ids.push(r.changeId); turn.by = actor; }
    if (r.changeId || r.undone) send("change", { id: r.changeId, by: actor, asked, summary: r.changeId ? into.changes(1)[0]?.summary : r.text, undone: !!r.undone });
  }
  if (actor !== "You") setWorking(actor, r.chip);
  return r;
}

// ---- chat ----

let chatting = false;
let turn: { ids: number[]; by: string } = { ids: [], by: "" };
let claudeSession: string | null = null;
let pending: string | undefined;
const history: { role: string; content: string }[] = [];

function windowNow(): string {
  const s = store();
  const e = selected ? s.entry(selected) : null;
  return [
    `${view.screen} view of ${describe(s, view.filter)}.`,
    e ? `Open entry: e${e.id}, "${e.text.slice(0, 200).replace(/\s+/g, " ")}". "This" means that entry.` : "",
    `Today is ${new Date().toDateString()}.`,
    onSample ? "The window shows the invented sample record, not the person's own." : "",
  ].filter(Boolean).join(" ");
}

async function chat(text: string, engine: string) {
  if (chatting) throw new Error("Still answering the last message.");
  chatting = true;
  turn = { ids: [], by: "" };
  const id = Date.now();
  const tool = (chip: string) => send("chat", { id, chip });
  try {
    const ctx = () => ({ store: store(), actor: "You", view, selected });
    const reply = engine === "claude" ? null : understand(text, ctx(), pending);
    // Clear commands need no model. Small local ones garble them, and this is instant.
    if (reply && (engine === "none" || (reply.steps.length && !reply.guess))) {
      pending = reply.then;
      const said = act(reply, ctx(), (call, args) => { const r = perform(call, args, "You", true); tool(r.chip); return r; });
      send("chat", { id, text: said, yes: !!reply.then });
      if (engine !== "none") history.push({ role: "user", content: text }, { role: "assistant", content: said });
    } else if (engine === "claude") {
      setWorking("Claude", "Thinking");
      const r = await askClaude({ model: model(), home: HOME, prompt: text, context: windowNow(), session: claudeSession }, { onText: (d) => send("chat", { id, text: d }) });
      claudeSession = r.session;
      if (!account.in) void checkAccount();
    } else {
      setWorking(engine, "Thinking");
      history.push({ role: "user", content: text });
      let said = "";
      const answered = await askOllama({ model: engine, history: history.slice(-12), context: windowNow() }, {
        onText: (d) => { said += d; send("chat", { id, text: d }); },
        onTool: async (name, args) => {
          try { const r = perform(name, args, engine.split(":")[0], true); tool(r.chip); return r.text; } catch (e) { return `Error: ${(e as Error).message}`; }
        },
      });
      if (!answered && reply) {
        const own = act(reply, ctx(), (call, args) => { const r = perform(call, args, "You", true); tool(r.chip); return r; });
        send("chat", { id, text: (said ? "\n\n" : "") + own });
        said = own;
      }
      history.push({ role: "assistant", content: said });
    }
  } catch (e) {
    if ((e as { signedOut?: boolean }).signedOut) { account = { in: false, plan: "" }; changed(); }
    send("chat", { id, error: (e as Error).message, signedOut: !!(e as { signedOut?: boolean }).signedOut });
  } finally {
    chatting = false;
    working = null;
    send("working", null);
    const n = turn.ids.length ? review(store(), turn.ids).length : 0;
    if (n) send("review", { id, ids: turn.ids, by: turn.by, n });
    send("chat", { id, done: true });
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
  if (catching) return;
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

const model = () => cleanModel(mine.setting("claudeModel", "haiku"));
/** Only a person in the window can start this. */
async function organise() {
  if (sorting) throw new Error("Claude is already organising your chats.");
  if (onSample) throw new Error("Go to your own record first.");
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

const linkClaude = (exe: string) => run(exe, ["mcp", "add-json", "--scope", "user", "dotmind", JSON.stringify({ type: "stdio", ...bridge() })]);

let claudeLinked: boolean | null = null;
async function checkClaude() {
  const exe = findClaude();
  if (!exe) return (claudeLinked = false);
  const has = (name: string) => run(exe, ["mcp", "get", name]).then(() => true, () => false);
  claudeLinked = await has("dotmind");
  // A link made under the old name starts a program that is gone, so it is made again under the new one.
  if (HOME === join(homedir(), ".dotmind") && mine.setting("relinked") !== "on") {
    try {
      if (await has(OLD)) {
        if (!claudeLinked) await linkClaude(exe);
        await run(exe, ["mcp", "remove", "--scope", "user", OLD]);
        claudeLinked = true;
      }
      mine.setSetting("relinked", "on");
    } catch (e) { console.error(e); }
  }
  send("changed", {});
}

/** Which big group each project is in: what you chose, and a guess from the names and words of the rest. */
let guessed: { of: unknown; key: string; map: GroupMap } | null = null;
function groups(): GroupMap {
  const s = store(), folders = s.folders(), key = folders.map((f) => `${f.id}:${f.name}:${f.count}`).join();
  if (guessed?.of !== s || guessed.key !== key) guessed = { of: s, key, map: guessGroups(folders, new Map(GROUPS.filter((g) => g.words).map((g) => [g.name, s.wordsBy(g.words.split(" "))]))) };
  let own: GroupMap = {};
  try { own = JSON.parse(s.setting("groups", "{}")); } catch { /* a guess will do */ }
  return { ...guessed.map, ...own };
}
async function state() {
  const s = store();
  return {
    record: onSample ? "sample" : "mine", ownCount: mine.count({}), folders: s.folders(), notes: s.notes(), changes: s.changes(30), rules: s.rules(),
    view, working, importing, sorting, claudeModel: model(),
    live: { "claude-code": mine.setting("live:claude-code") === "on", codex: mine.setting("live:codex") === "on", "claude-app": mine.setting("live:claude-app") === "on" },
    claudeApp: { met: +mine.setting("met:claude-app", "0"), saved: +mine.setting("saved:claude-app", "0") },
    follow: followed(mine), reading: mine.setting("reading") === "on", engine: mine.setting("engine", "none"), claude: { ...account, known, signing: signingIn() },
    greeted: mine.setting("greeted") === "on",
    groups: groups(),
    look: mine.setting("look", ""), sight: mine.setting("sight", ""), spaces: onSample ? "" : mine.setting("spaces", ""),
  };
}

// ---- http ----

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".png": "image/png" };

function body(req: IncomingMessage, max = 1_200_000_000): Promise<Buffer> {
  return new Promise((ok, no) => {
    const parts: Buffer[] = [];
    let n = 0;
    req.on("data", (d) => { n += d.length; if (n > max) { no(new Error("That file is too big.")); req.destroy(); } else parts.push(d); });
    req.on("end", () => ok(Buffer.concat(parts)));
    req.on("error", no);
  });
}

const idList = (v: unknown) => (Array.isArray(v) ? v : String(v ?? "").split(",")).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);

const routes: Record<string, (a: any, req: IncomingMessage) => unknown> = {
  "GET /api/state": () => state(),
  "GET /api/brain": () => store().brain(),
  "GET /api/detect": async () => { void checkAccount(); return { ...detect(), claude: !!findClaude(), claudeLinked, claudeApp: !!claudeApp(), ollama: await ollamaModels(), home: HOME, mcp: bridge() }; },
  "GET /api/entry": (a) => {
    const e = store().entry(Number(a.id), true);
    if (!e) throw new Error("That entry is gone.");
    const thread = e.threadId ? store().threadEntries(e.threadId) : [];
    const at = thread.findIndex((t) => t.id === e.id);
    return { entry: e, history: store().history(e.id), thread: thread.slice(Math.max(0, at - 6), at + 8), threadSize: thread.length, near: near(e.id) };
  },
  "GET /api/kin": (a) => kin(Number(a.id)),
  "GET /api/ties": () => allTies(),
  "GET /api/peek": (a) => { const e = store().entry(Number(a.id)); return e ? { ...e, text: e.text.slice(0, 260) } : null; },
  "GET /api/list": (a) => list(JSON.parse(a.filter ?? "{}"), +a.offset || 0),
  "GET /api/find": (a) => ({ entries: store().search(a.q ?? "", {}, 12).map(short), notes: store().notes().filter((n) => n.title.toLowerCase().includes((a.q ?? "").toLowerCase())).slice(0, 4) }),
  "GET /api/note": (a) => { const n = store().note(Number(a.id)); if (!n) throw new Error("That note is gone."); return { ...n, cited: store().entries([...new Set(n.lines.flatMap((l) => l.cites))]).map(short) }; },
  "GET /api/review": (a) => review(store(), idList(a.ids)),
  "GET /api/verify": () => store().verify(),
  "GET /api/requests": () => mine.requests(),

  "POST /api/act": (a) => perform(a.name, a.args, "You"),
  "POST /api/tool": (a) => {
    const actor = String(a.agent || "An assistant").slice(0, 40);
    const action = ACTION.get(a.name);
    if (action?.kind === "read" && mine.setting("reading") !== "on" && !onSample) {
      mine.logRequest(actor, a.name, "refused, reading is off", 0);
      send("asked", { by: actor });
      return { text: "The person has not let assistants read their record yet. Ask them to open Dotmind, go to Connections and turn on “Let assistants read my record”. Saving with remember still works." };
    }
    const r = perform(a.name, a.args, actor, !!a.window);
    mine.logRequest(actor, a.name, JSON.stringify(a.name === SAVING ? { title: a.args?.title } : a.args ?? {}), r.read?.length ?? 0);
    if (a.window) send("chat", { id: 0, chip: r.chip });
    return { text: r.text };
  },
  "POST /api/chat": (a) => { void chat(String(a.text), a.engine ?? "none"); return {}; },
  "POST /api/chat/stop": () => { stopTalking(); return {}; },
  "POST /api/chat/new": () => { claudeSession = null; history.length = 0; pending = undefined; return {}; },
  "POST /api/view": (a) => { view = a.view; selected = a.view.entry; return {}; },
  "POST /api/review": (a) => {
    const back = takeBack(store(), idList(a.ids), (a.undo ?? []).map(String));
    changed();
    return { undone: back.length };
  },
  "POST /api/undo": (a) => { const u = store().undoLast(a.id); changed(); if (u) send("change", { by: "You", summary: `Taken back: ${u.summary}.`, undone: true }); return u ?? {}; },
  "POST /api/entry": (a) => {
    const s = store();
    if (a.do === "private") s.change("You", a.on ? "Made an entry private" : "Made an entry readable again", () => s.setPrivate(a.id, a.on));
    if (a.do === "erase") s.erase(a.id);
    if (a.do === "untag") s.change("You", `Removed the tag ${a.tag}`, () => s.tag([a.id], a.tag, false));
    const edit = a.do === "edit" ? s.change("You", "Reworded an entry", () => s.editEntry(a.id, a.text, "You")).changeId : undefined;
    changed();
    return { changeId: edit };
  },
  "POST /api/note": (a) => {
    const s = store();
    const { out, changeId } = s.change("You", a.drop ? `Removed the note ${a.title}` : a.id ? `Edited the note ${a.title}` : `Wrote the note ${a.title}`,
      () => (a.drop ? s.dropNote(a.id) : s.saveNote({ id: a.id, title: a.title, lines: a.lines, folderId: a.folderId, by: "You" })));
    changed();
    return { id: out, changeId };
  },
  "POST /api/folder": (a) => { const s = store(); s.change("You", "Changed a folder's colour", () => s.recolorFolder(a.id, a.color)); changed(); return {}; },
  "POST /api/group": (a) => {
    const s = store(), name = String(a.name ?? "").trim().slice(0, 40);
    const from = String(a.from ?? "").slice(0, 60);
    if (!name || !(from || s.folders().some((f) => f.id === a.id))) throw new Error("Give the big folder a name.");
    let own: GroupMap = {};
    try { own = JSON.parse(s.setting("groups", "{}")); } catch { /* start afresh */ }
    s.setSetting("groups", JSON.stringify({ ...own, [from ? `as:${from}` : a.id]: name }));
    changed();
    return {};
  },
  "POST /api/list": (a) => list(a.filter ?? {}, +a.offset || 0),
  "POST /api/setting": (a) => {
    const allowed = ["live:claude-code", "live:codex", "live:claude-app", "reading", "engine", "greeted", "sample", "look", "sight", "spaces", "claudeModel"];
    if (!allowed.includes(a.key)) throw new Error("Unknown setting.");
    // Spaces name the folders of your own record, which the sample does not have.
    if (a.key === "spaces" && onSample) return {};
    mine.setSetting(a.key, a.value);
    if (a.key === "sample") { onSample = a.value === "on"; view = { screen: "brain", filter: {} }; selected = undefined; claudeSession = null; send("view", { view, before: view, by: "You", chip: "" }); }
    // The window already shows these.
    if (["look", "sight", "spaces"].includes(a.key)) return {};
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
  "GET /api/waiting": () => ({ exports: claudeExports(mine), links, claude: mine.hasFrom("claude"), ...toDo(mine) }),
  "POST /api/export": (a) => {
    // Only a file from that list can be opened this way.
    const f = claudeExports(mine).find((x) => x.path === a.path);
    if (!f) throw new Error("That export is no longer in Downloads.");
    const r = takeFile(mine, f.name, readFileSync(f.path), f.at);
    partIn(f.name);
    mine.setSetting("exports", JSON.stringify([...JSON.parse(mine.setting("exports", "[]")), f.key]));
    changed();
    return r;
  },
  "POST /api/arrange": () => organise(),
  "POST /api/arrange/stop": () => { stopSorting = true; stopAsking(); return {}; },
  "POST /api/rule/drop": (a) => { store().dropRule(a.id); changed(); return {}; },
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
  "POST /api/unlink": async () => { await run(findClaude()!, ["mcp", "remove", "--scope", "user", "dotmind"]); claudeLinked = false; changed(); return {}; },
  "GET /api/tools": (a) => mcpTools(a.keep === "1"),
  // Only a person in the window can start this, and Claude asks them again before it installs anything.
  "POST /api/claude-app": async () => {
    const opened = await offerExtension();
    mine.setSetting("live:claude-app", "on");
    changed();
    return { opened };
  },
  "POST /api/claude-app/show": async () => { await showExtension(); return {}; },
  "POST /api/hello": () => { mine.setSetting("met:claude-app", String(Date.now())); changed(); return {}; },
};

/** One page of the entries a filter leaves in. */
function list(f: any, from: number) {
  if (f.ids) { const all = store().entries(f.ids.slice(0, 20000)).sort((x, y) => y.ts - x.ts); return { total: all.length, entries: all.slice(from, from + 60).map(short) }; }
  return { total: store().count(f), entries: store().list(f, 60, from).map(short) };
}
const short = (e: any) => ({ ...e, text: e.text.length > 600 ? `${e.text.slice(0, 600)}…` : e.text });
let linked: { of: unknown; map: Map<number, number[]> } | null = null;
/** What an entry is connected to: notes it links to or is linked from, its place in the conversation, and the closest matches elsewhere. */
function kin(id: number): number[] {
  const e = store().entry(id), now = store().brain();
  if (!e) return [];
  if (linked?.of !== now) linked = { of: now, map: noteLinks(store().files()) };
  const links = linked.map.get(id) ?? [], thread = e.threadId ? store().threadEntries(e.threadId).map((t) => t.id) : [], at = thread.indexOf(id);
  // A note's own links say it best. Only a note without any falls back on likeness.
  return [...new Set([...links, ...thread.slice(Math.max(0, at - 6), at + 8), ...(links.length ? [] : near(id).map((x) => x.id))])].filter((x) => x !== id).slice(0, 80);
}
let tied: { of: unknown; pairs: Promise<number[]> } | null = null;
/** Every connection outside the conversations themselves: links between notes, and entries about the same thing. One flat list of pairs. */
function allTies(): Promise<number[]> {
  const of = store(), now = of.brain();
  if (tied?.of !== now) {
    const seen = new Set(now.ids), notes = [...noteLinks(of.files())].flatMap(([a, to]) => to.filter((b) => a < b && seen.has(a) && seen.has(b)).map((b) => [a, b]));
    tied = { of: now, pairs: alike(of).then((more) => [...notes, ...more].flat()) };
  }
  return tied.pairs;
}
function near(id: number) {
  const e = store().entry(id);
  if (!e) return [];
  return store().search(e.text.slice(0, 400), {}, 24).filter((x) => x.id !== id && (!e.threadId || x.threadId !== e.threadId)).slice(0, 6).map(short);
}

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
        const r = takeFile(mine, name, await body(req), Number(url.searchParams.get("ts")) || Date.now());
        if (r.links) links = r.links;
        else if (r.what === "Claude chats") partIn(name);
        // The rest of the export will be saved next to this file.
        if ((r.links || r.what === "Claude chats") && isAbsolute(from) && existsSync(from)) mine.setSetting("exportDir", dirname(from));
        changed();
        return void json(200, r);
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
  console.error("Dotmind is already running.");
  process.exit(1);
});
if (process.platform !== "win32") rmSync(PIPE, { force: true });
server.listen(PIPE, () => {
  console.log(`Your record is in ${HOME}`);
  void catchUpNow();
  void checkClaude();
  void checkAccount();
});
// Only while working on the page: a plain web address for Vite and the browser.
if (PORT) createServer(answer).listen(PORT, "127.0.0.1", () => console.log(`Also at http://localhost:${PORT}`));
