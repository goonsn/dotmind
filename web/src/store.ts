import type { UpdateState } from "../../shared/release.ts";
import { useMemo, useSyncExternalStore } from "react";
import { passes } from "../../shared/table.ts";
import { findPeriod } from "../../shared/period.ts";
import { type Look, PLAIN, cleanLook, parseLook } from "../../shared/look.ts";
import { type Sight, SIGHT, cleanSight, parseSight, sifting } from "../../shared/sight.ts";
import { type GroupMap, type Gathered, gather, homeOf, groupNames } from "../../shared/groups.ts";
import { SPACES, type SpaceMap, guessSpaces } from "../../shared/spaces.ts";
import { applyLook } from "./theme.ts";
import { havePointers } from "./pointer.ts";
import { PHONE } from "./device.ts";
import { rename } from "../../shared/ids.ts";
import type { BrainData, Check, Checks, Entry, Filter, Folder, NextJob, Nexts, NoteMeta, View } from "../../shared/types.ts";

export interface Msg { id: number; who: "me" | "ai"; text: string; chips: string[]; done: boolean; error?: string; signedOut?: boolean | "claude" | "gemini"; yes?: boolean; review?: { ids: number[]; by: string; n: number } }
export interface Toast { text: string; undo?: () => void; key: number }
export interface Change { id: number; at: number; actor: string; summary: string; undone: boolean }
export interface Server {
  checks?: Check[]; record: "mine" | "sample"; ownCount: number; folders: Folder[]; notes: NoteMeta[]; changes: Change[];
  rules: { id: number; kind: string; value: string }[]; view: View; working: { agent: string; doing: string } | null;
  importing: { source: string; done: number; total: number; kept: number } | null; sorting: { stage: "folders" | "chats" | "notes"; done: number; total: number } | null; claudeModel: string;
  live: Record<string, boolean>; claudeApp: { met: number; saved: number }; antigravity: { met: number; saved: number }; gemini: { in: boolean; known: boolean; signing: boolean }; follow: { path: string; whose: string }[]; reading: boolean; engine: string; greeted: boolean; claude: { in: boolean; plan: string; known: boolean; signing: boolean };
  look: string; sight: string; spaces: string; groups: GroupMap;
  /** The device this one follows, if it does. */
  main?: MainState;
}
export interface MainState { id: string; name: string; now: "none" | "syncing" | "ok" | "away" | "dropped"; at: number; waiting: number; part: number | null; why: string }
export interface HostState { devices: { id: string; name: string; since: number; seen: number }[]; open: boolean; failed: string; number: string; name: string; address: string[]; port: number }
export interface Found {
  claudeCode: number; codex: number; gemini: number; google: { agy: boolean; antigravity: boolean; antigravityLinked: boolean; geminiCli: boolean; geminiCliLinked: boolean }; vaults: { path: string; notes: number }[]; claude: boolean; claudeLinked: boolean | null; claudeApp: boolean;
  ollama: string[]; home: string; mcp: { command: string; args: string[]; env?: Record<string, string> };
}
declare global { interface Window { desktop?: { pathOf(file: File): string; pickFolder(): Promise<string | null>; tint(color: string, symbols: string): void; keepDrawing?(on: boolean): void; updates?(hear: (u: UpdateState) => void): void; checkUpdate?(): void; installUpdate?(): void } } }
interface App {
  server: Server | null; brain: BrainData | null; view: View; chat: Msg[]; busy: boolean; toast: Toast | null;
  found: Found | null; palette: boolean; chatOpen: boolean;
  /** Everything on record. `brain` is the part of it the window shows right now. */
  whole: BrainData | null; look: Look; sight: Sight; space: string; spaces: SpaceMap; viewMenu: boolean; /** Goes up when a shape is picked, so it turns to its best side. */ picked: number; shut: boolean; tour: number; offline: boolean; asked: string;
  /** The moment the time machine stands at, while it is open. */
  past: Past | null; flying: boolean;
  /** What your AI just changed, while its window is open. */
  review: { ids: number[]; by: string } | null;
  /** Notes that were checked and wait for a yes. */
  checks: (Checks & { open: boolean }) | null;
  devices: { name: string; host: HostState } | null; pairing: "" | "host" | "join"; more: boolean;
  /** The first-start questions are open. */
  intro: boolean;
  /** What “What's next” shows, which connection is open there, and what an AI is busy with for it. */
  nexts: Nexts | null; nextOpen: string; nextJob: NextJob | null; nextError: { text: string; signedOut?: string } | null;
}
export interface Past { t: number; playing: boolean; secs: number; film: { done: number; of: number } | null }

let app: App = {
  server: null, brain: null, view: { screen: "brain", filter: {} }, chat: [], busy: false, toast: null, found: null,
  palette: false, chatOpen: innerWidth > 1080 && !PHONE,
  whole: null, look: parseLook(localStorage.look ?? ""), sight: parseSight(localStorage.sight ?? ""), space: localStorage.space ?? "all", spaces: {}, viewMenu: false, picked: 0, shut: false, tour: 0, offline: false, asked: "", past: null, flying: false, review: null, checks: null, devices: null, pairing: "", more: false, nexts: null, nextOpen: "", nextJob: null, nextError: null, intro: false,
};
applyLook(app.look);
// A phone has no mouse.
if (!PHONE) void api("pointers").then((p) => { havePointers(p); applyLook(app.look); }, () => {});
const subs = new Set<() => void>();
export const set = (patch: Partial<App>) => { app = { ...app, ...patch }; subs.forEach((f) => f()); };
export const get = () => app;
export const useApp = <T,>(pick: (a: App) => T): T => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => pick(app));

export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/${path}`, body === undefined ? undefined : {
    method: "POST", headers: { "content-type": "application/json", "x-dotmind": "1" }, body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? "Something went wrong.");
  return j;
}

let toastTimer = 0;
export function toast(text: string, undo?: () => void) {
  clearTimeout(toastTimer);
  set({ toast: { text, undo, key: Date.now() } });
  toastTimer = window.setTimeout(() => set({ toast: null }), undo ? 7000 : 4200);
}
export const fail = (e: unknown) => toast((e as Error).message);
/** Runs an action by its tool name, as if you had asked for it. */
export const run = (name: string, args: unknown = {}) => api("act", { name, args }).catch((e) => { fail(e); });

export function go(patch: Partial<View>) {
  const view = { ...app.view, ...patch };
  if (patch.screen && patch.screen !== app.view.screen && !("entry" in patch)) view.entry = undefined;
  moved = true;
  set({ view });
  // One at a time and only the newest, so a slow answer can never put an old page back.
  next = view;
  if (!sending) void send();
}
/** Closing the table takes its tab away too. */
export const closeTable = () => go(app.view.screen === "table" ? { screen: "brain", table: undefined } : { table: undefined });
let moved = false, sending = false, next: View | null = null;
async function send() {
  sending = true;
  while (next) { const view = next; next = null; await api("view", { view }).catch(() => {}); }
  sending = false;
}

// ---- how it looks and what it shows ----

const NOTES = new Set(["written", "folder", "file"]);
/** The part of the record this space and the Show switches leave in. */
function narrow(d: BrainData, folders: Folder[], s: Sight, space: string, spaces: SpaceMap): BrainData {
  const own = SPACES.find((x) => x.id === space)?.hint ? new Set(spaces[space] ?? []) : null;
  const year = space === "year" ? new Date(new Date().getFullYear(), 0, 1).getTime() : 0;
  const known = new Set(folders.map((f) => f.id));
  const who = s.only ? ["me", "ai", "other"].indexOf(s.only) : -1;
  const sift = sifting(s);
  if (!own && !year && who < 0 && s.notes && s.record && (s.unsorted || !sift)) return d;
  const keep = d.ids.map((_, i) => (!own || own.has(d.folder[i])) && d.ts[i] >= year && (who < 0 || !sift || d.speaker[i] === who)
    && (NOTES.has(d.sources[d.source[i]]) ? s.notes : s.record) && (!sift || s.unsorted || known.has(d.folder[i])));
  const cut = (a: number[]) => a.filter((_, i) => keep[i]);
  return { ...d, ids: cut(d.ids), folder: cut(d.folder), ts: cut(d.ts), speaker: cut(d.speaker), thread: cut(d.thread), source: cut(d.source), tags: cut(d.tags), size: cut(d.size) };
}
const showing = (a: App) => (a.whole && a.server ? narrow(a.whole, a.server.folders, a.sight, a.space, a.spaces) : a.brain);

const due: Record<string, number> = {}, sent: Record<string, string> = {};
function save(key: "look" | "sight" | "spaces", value: unknown) {
  const text = JSON.stringify(value);
  if (key !== "spaces") localStorage[key] = text;
  sent[key] = text;
  clearTimeout(due[key]);
  due[key] = window.setTimeout(() => { due[key] = 0; void api("setting", { key, value: text }).catch(fail); }, 250);
}
export function setLook(patch: Partial<Look>) {
  const look = cleanLook(patch, app.look);
  if (patch.own) look.own = patch.own;
  applyLook(look);
  set({ look });
  save("look", look);
}
export function setSight(patch: Partial<Sight>) {
  const sight = cleanSight(patch, app.sight);
  const cut = sifting(sight) !== sifting(app.sight) || (["notes", "record", "only", "unsorted"] as const).some((k) => sight[k] !== app.sight[k]);
  set({ sight, ...(cut && { brain: showing({ ...app, sight }) }) });
  save("sight", sight);
}
export function setSpace(space: string) {
  localStorage.space = space;
  set({ space, brain: showing({ ...app, space }) });
  if (isFiltered(app.view.filter) || app.view.entry) go({ filter: {}, entry: undefined });
}
export function setSpaces(spaces: SpaceMap) { set({ spaces, brain: showing({ ...app, spaces }) }); save("spaces", spaces); }
/** Puts a project in a big group. */
export function setGroup(id: number, name: string) {
  if (app.server) set({ server: { ...app.server, groups: { ...app.server.groups, [id]: name } } });
  void api("group", { id, name }).catch(fail);
}
let gathered: { by: unknown[]; is: Gathered } | null = null;
/** Big folders, or every project on its own. A project picked in one means nothing in the other, so the pick goes. */
export function setBig(on: boolean) {
  if (on === (app.sight.mode === "groups")) return;
  setSight({ mode: on ? "groups" : "table", merge: [] });
  const f = app.view.filter;
  if (f.folders) filterBy({ ...f, folders: undefined, label: undefined });
}
/** Gives a big folder another name. Its projects and its colour stay. */
export function nameGroup(from: string, name: string) {
  if (app.server) set({ server: { ...app.server, groups: { ...app.server.groups, [`as:${from}`]: name } } });
  void api("group", { from, name }).catch(fail);
}
/** The colour a project's dots have right now: its own, or that of its big folder. */
export const tintOf = (id: number | null | undefined) => (id && app.sight.mode === "groups" && app.server ? groupNames(app.server.groups).indexOf(homeOf(app.server.groups, id)) : folderOf(id)?.color);
/** The record, its projects and what is being looked at, gathered into big folders while those are on. */
export function useShown() {
  const brain = useApp((a) => a.brain)!, folders = useApp((a) => a.server!.folders), filter = useApp((a) => a.view.filter), big = useGroups();
  const only = useMemo(() => { const m = big && filter.folders ? matcher(brain, filter) : null; return m ? { ...filter, folders: undefined, ids: brain.ids.filter((_, i) => m(i)) } : filter; }, [big, brain, filter]);
  return { brain: big?.brain ?? brain, folders: big?.folders ?? folders, only, inside: (id: number) => big?.of.get(id) ?? [id] };
}
/** The big folders, while they are switched on. */
export function useGroups(): Gathered | null {
  return useApp((a) => {
    if (a.sight.mode !== "groups" || !a.brain || !a.server) return null;
    const by = [a.brain, a.server.folders, JSON.stringify(a.server.groups)];
    if (!gathered || gathered.by.some((x, i) => x !== by[i])) gathered = { by, is: gather(a.brain, a.server.folders, a.server.groups) };
    return gathered.is;
  });
}
export function resetView() { setLook({ ...PLAIN }); setSight({ ...SIGHT }); }
/** Takes over settings an assistant changed, unless you are changing them yourself right now. */
function take(server: Server) {
  const patch: Partial<App> = {};
  if (app.server && app.server.record !== server.record && app.sight.merge.length) setTimeout(() => setSight({ merge: [] }));
  if (!due.look && (server.look || "") !== (sent.look ?? "")) { patch.look = parseLook(server.look); applyLook(patch.look); localStorage.look = sent.look = server.look; }
  if (!due.sight && (server.sight || "") !== (sent.sight ?? "")) { patch.sight = parseSight(server.sight); localStorage.sight = sent.sight = server.sight; }
  if (!due.spaces) { try { patch.spaces = JSON.parse(server.spaces); } catch { patch.spaces = guessSpaces(server.folders); } }
  return patch;
}
export const open = (entry: number | undefined) => go({ entry });
export const filterBy = (filter: Filter) => go({ filter });

let held = false;
for (const [n, v] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false], ["blur", false]] as const) globalThis.addEventListener?.(n, () => { held = v; }, true);
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export async function refresh() {
  const [server, got] = await Promise.all([api<Server>("state"), api<BrainData>("brain")]);
  // New entries wait until the brain is let go, so nothing changes under your hand.
  for (let i = 0; held && i < 150; i++) await new Promise((r) => setTimeout(r, 100));
  const whole = same(got, app.whole) ? app.whole : got;
  const next = { ...app, server, whole, offline: false, ...take(server) };
  // Only for someone who is new. Chats that come in meanwhile don't close it.
  if (!app.server && !server.greeted && !server.ownCount && server.record === "mine") next.intro = true;
  // The same entries stay the same picture. Drawing them again would only blink.
  const still = app.brain && whole === app.whole && next.sight === app.sight && next.space === app.space && same(next.spaces, app.spaces) && same(server.folders, app.server?.folders);
  set({ ...next, view: app.view, brain: still ? app.brain : showing(next) });
}
const vaultName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
/** Brings a folder of notes in and keeps following it. */
export function importVault(path: string, whose?: string) {
  const ai = /\b(?:claude|chatgpt|gpt|codex|gemini|ai)\b/i.test(vaultName(path));
  return api("follow", { path, whose: whose ?? (ai ? "ai" : "me") }).then(() => { if (!whose) toast(`Importing ${vaultName(path)}`); }).catch(fail);
}
export async function signIn(inWindow = false, who: "claude" | "gemini" = "claude") {
  const name = who === "gemini" ? "Google" : "Claude";
  const { end, saving } = await api<{ end: string; saving?: boolean }>(`${who}/signin`, { window: inWindow }).catch((e) => { fail(e); return { end: "stopped", saving: false }; });
  if (end === "in") toast(saving ? "Signed in. Your Claude Code chats are saved here from now on." : `Signed in to ${name}`); else if (end === "failed") toast("The sign-in wasn't finished. Nothing has changed.");
}
export const detect = () => api<Found>("detect").then((found) => set({ found })).catch(() => {});

/** Looks for connections again. Two looks at once would only do the same work twice. */
let looking: Promise<void> | null = null, stale = false;
export function loadNexts(): Promise<void> {
  if (looking) { stale = true; return looking; }
  return (looking = (async () => {
    do { stale = false; const { job, ...nexts } = await api<Nexts & { job: NextJob | null }>("next"); set({ nexts, nextJob: job }); } while (stale);
  })().catch(fail).finally(() => { looking = null; }));
}

const listeners = new Set<(ids: number[]) => void>();
export const onLit = (f: (ids: number[]) => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

function patchMsg(id: number, change: (m: Msg) => Msg) {
  const chat = [...app.chat];
  let i = chat.findLastIndex((m) => m.who === "ai" && (m.id === id || !m.done));
  if (i < 0) { chat.push({ id, who: "ai", text: "", chips: [], done: false }); i = chat.length - 1; }
  chat[i] = change({ ...chat[i], id: chat[i].id || id });
  set({ chat });
}

/** Keeps the button under the answer in step with what is left to review. */
export function reviewed(ids: number[], n: number) {
  const at = app.chat.findIndex((m) => m.review?.ids[0] === ids[0]), m = app.chat[at];
  if (m && (m.review!.n !== n || m.review!.ids.length !== ids.length)) set({ chat: app.chat.with(at, { ...m, review: { ...m.review!, ids, n } }) });
}

export function ask(text: string) {
  const words = text.trim();
  if (!words) return;
  if (app.busy) { set({ palette: false, chatOpen: true }); toast("Your AI is still answering. Wait for it, or press Stop."); return; }
  const id = Date.now();
  set({
    busy: true, chatOpen: true, palette: false,
    chat: [...app.chat, { id, who: "me", text: words, chips: [], done: true }, { id: id + 1, who: "ai", text: "", chips: [], done: false }],
  });
  api("chat", { text: words, engine: app.server?.engine ?? "none" }).catch((e) => { patchMsg(id + 1, (m) => ({ ...m, error: (e as Error).message, done: true })); set({ busy: false }); });
}

/** Things that remember entries by their number. */
export const renumbered = new Set<() => void>();

export function start() {
  refresh().then(() => { const held = app.server!.checks; set({ ...(!moved && { view: app.server!.view }), ...(held?.length && !app.checks && { checks: { items: held, total: held.length, working: false, open: true } }) }); }).catch(() => set({ offline: true }));
  void detect();
  const ev = new EventSource("/api/events");
  // A page that was left must hang up: the browser allows only six open lines, and the next page would wait for one.
  addEventListener("pagehide", () => ev.close());
  addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
  const on = (type: string, f: (d: any) => void) => ev.addEventListener(type, (e) => f(JSON.parse((e as MessageEvent).data)));
  let timer = 0;
  on("changed", () => { clearTimeout(timer); timer = window.setTimeout(() => { refresh().catch(() => {}); if (app.view.screen === "next") void loadNexts(); else if (app.nexts) set({ nexts: null }); }, 120); });
  on("view", ({ view, before, by, chip, asked, wrote }) => {
    set({ view });
    if (asked && wrote) return; // the Review window says so
    if (asked && view.screen === "table") return; // its tab says so
    if (asked && view.screen === "waves") toast("Your AI is showing your focus over time", () => go(before));
    else if (by !== "You" && chip) toast(`${by}: ${chip[0].toLowerCase()}${chip.slice(1)}`, () => go(before));
  });
  on("next", async ({ job, key, error, signedOut }: { job: NextJob | null; key?: string; error?: string; signedOut?: string }) => {
    const here = app.view.screen === "next";
    set({ nextJob: job, ...(error && { nextError: { text: error, signedOut } }) });
    if (key || (!job && here)) await loadNexts();
    if (key && !error) set({ nextOpen: key });
    if (!job && !here) { if (error) toast(error); else if (key) toast("Your AI is done. It is in What's next."); }
  });
  on("lit", ({ ids, by }) => { if (by !== "You") listeners.forEach((f) => f(ids)); });
  on("checks", (c: Checks) => {
    const had = app.checks;
    // Closed on purpose stays closed while the rest comes in.
    set({ checks: c.items.length ? { ...c, open: had && had.items.length ? had.open : true } : null, ...(!had?.items.length && { more: false, palette: false, toast: null }) });
  });
  on("review", ({ id, ids, by, n }) => { patchMsg(id, (m) => ({ ...m, review: { ids, by, n } })); set({ review: { ids, by }, palette: false, toast: null }); });
  on("change", ({ id, summary, undone, by, asked }) => {
    if (asked && !undone) return;
    if (undone || !id) toast(summary);
    else toast(by === "You" ? summary : `${by}: ${summary}`, () => { void api("undo", { id }).catch(fail); });
  });
  on("working", (working) => app.server && set({ server: { ...app.server, working } }));
  on("sorting", (sorting) => app.server && set({ server: { ...app.server, sorting } }));
  on("importing", (importing) => app.server && set({ server: { ...app.server, importing } }));
  on("main", (main: MainState) => app.server && set({ server: { ...app.server, main } }));
  on("devices", (host: HostState) => set({ devices: { name: app.devices?.name ?? "", host } }));
  // What was made away from the main copy got its lasting number.
  on("moved", ({ pairs }: { pairs: [number, number][] }) => {
    const to = new Map(pairs), now = <T,>(v: T): T => rename(v, (id) => to.get(id));
    renumbered.forEach((f) => f());
    set({ view: now(app.view), nextOpen: now(app.nextOpen), ...(app.review && { review: { ...app.review, ids: now(app.review.ids) } }), chat: app.chat.map((m) => (m.review ? { ...m, review: { ...m.review, ids: now(m.review.ids) } } : m)) });
  });
  on("asked", ({ by }) => set({ asked: by }));
  on("chat", (d) => {
    if (d.done) { patchMsg(d.id, (m) => ({ ...m, done: true })); set({ busy: false }); return; }
    patchMsg(d.id, (m) => ({
      ...m, chips: d.chip && m.chips.at(-1) !== d.chip ? [...m.chips, d.chip] : m.chips,
      text: d.text ? m.text + d.text : m.text, error: d.error ?? m.error, signedOut: d.signedOut ?? m.signedOut, yes: d.yes ?? m.yes,
    }));
  });
  ev.onerror = () => set({ offline: true });
  ev.onopen = () => { if (app.offline) refresh().catch(() => {}); };
}

// ---- small shared helpers ----

export const isFiltered = (f: Filter) => !!(f.folders?.length || f.period || f.speaker || f.ids);
export const matcher = (d: BrainData, f: Filter) => {
  if (!isFiltered(f)) return null;
  const ids = f.ids ? new Set(f.ids) : null;
  return (i: number) => passes(d, i, f, ids);
};
export const num = (n: number) => n.toLocaleString("en");
export const count = (n: number, one = "entry", many = "entries") => `${num(n)} ${n === 1 ? one : many}`;
export const day = (t: number, year = true) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
export const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
export const folderOf = (id: number | null | undefined) => app.server?.folders.find((f) => f.id === id);
export const periodFrom = (text: string) => findPeriod(text)?.period;
export type { BrainData, Entry, Filter, Folder, NoteMeta, View };
