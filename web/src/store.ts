import type { HandedFile } from "../../shared/handed.ts";
import type { UpdateState } from "../../shared/release.ts";
import { useMemo, useSyncExternalStore } from "react";
import { passes } from "../../shared/table.ts";
import { findPeriod } from "../../shared/period.ts";
import { type Look, PLAIN, cleanLook, parseLook } from "../../shared/look.ts";
import { type Sight, SIGHT, cleanSight, parseSight, sifting } from "../../shared/sight.ts";
import { type Homes, shared, tenants } from "../../shared/homes.ts";
import { type GroupMap, type Gathered, gather, homeOf, groupNames } from "../../shared/groups.ts";
import { SPACES, type SpaceMap, guessSpaces } from "../../shared/spaces.ts";
import { applyLook } from "./theme.ts";
import { havePointers } from "./pointer.ts";
import { PHONE } from "./device.ts";
import { rename } from "../../shared/ids.ts";
import { draftsOf, keep, kept, renumber, settle } from "./drafts.ts";
import type { Today } from "../../server/today.ts";
import type { Loose } from "./ends.tsx";
import type { KeyStates, Service } from "../../shared/keyed.ts";
import type { BrainData, Check, Checks, Entry, Filter, Folder, NextJob, Nexts, NoteMeta, Period, View } from "../../shared/types.ts";
import { type Lang, place, small, tr } from "../../shared/lang.ts";
import { greetIn, respeak } from "./speak.ts";

export interface Msg { id: number; who: "me" | "ai"; text: string; chips: string[]; done: boolean; error?: string; signedOut?: boolean | "claude" | "gemini"; /** The key whose limit was in the way. */ limit?: Service; yes?: boolean; review?: { ids: number[]; by: string; n: number } }
export interface Toast { text: string; undo?: () => void; /** What the button says when it isn't Undo. */ label?: string; /** The change it takes back. */ change?: number; key: number }
export interface Change { id: number; at: number; actor: string; summary: string; undone: boolean }
export interface Server {
  stamp?: string; checks?: Check[]; record: "mine" | "sample"; ownCount: number; folders: Folder[]; notes: NoteMeta[]; changes: Change[];
  rules: { id: number; kind: string; value: string }[]; view: View; working: { agent: string; doing: string } | null;
  importing: { source: string; done: number; total: number; kept: number } | null; sorting: { stage: "folders" | "chats" | "notes"; done: number; total: number; by?: string } | null; claudeModel: string;
  live: Record<string, boolean>; claudeApp: { met: number; saved: number }; antigravity: { met: number; saved: number }; gemini: { in: boolean; known: boolean; signing: boolean }; follow: { path: string; whose: string; gone?: boolean; blind?: string[]; missing?: number }[]; reading: boolean; engine: string; /** Keys on this device, without the keys themselves. */ keys?: KeyStates; /** Keys on the computer a phone is connected to. */ lent?: { service: Service; model: string }[]; greeted: boolean; claude: { in: boolean; plan: string; known: boolean; signing: boolean };
  look: string; sight: string; spaces: string; groups: GroupMap; lang?: Lang;
  /** Which organ of the whole body each project lives in. */
  homes?: Homes;
  /** The device this one follows, if it does. */
  main?: MainState;
  /** The chat is still busy with an answer. */
  answering?: boolean;
}
export interface MainState { id: string; name: string; now: "none" | "syncing" | "ok" | "away" | "dropped"; at: number; waiting: number; part: number | null; why: string }
export interface HostState { devices: { id: string; name: string; since: number; seen: number }[]; open: boolean; failed: string; number: string; name: string; address: string[]; port: number }
export interface Found {
  claudeCode: number; codex: number; gemini: number; google: { agy: boolean; antigravity: boolean; antigravityLinked: boolean; geminiCli: boolean; geminiCliLinked: boolean }; vaults: { path: string; notes: number }[]; claude: boolean; claudeLinked: boolean | null; claudeApp: boolean;
  ollama: string[]; home: string; mcp: { command: string; args: string[]; env?: Record<string, string> };
}
declare global { interface Window { desktop?: { pathOf(file: File): string; pickFolder(): Promise<string | null>; tint(color: string, symbols: string): void; keepDrawing?(on: boolean): void; updates?(hear: (u: UpdateState) => void): void; checkUpdate?(): void; installUpdate?(): void; stopUpdate?(): void; doing?(what: string): void; textSize?(by: number): Promise<number>; sized?(hear: (n: number) => void): () => void; showLog?(): void; /** Keys that open a box for a thought in every program. */ anywhere?(on?: boolean): Promise<{ on: boolean; held: boolean }>; jot?: { hide(): void; high(n: number): void; shown(hear: (there: boolean) => void): () => void } } } }
interface App {
  server: Server | null; brain: BrainData | null; view: View; chat: Msg[]; busy: boolean; toast: Toast | null; /** Files on their way in, and those that could not be read. */ intake: { reading: string; over: boolean; pack?: File }; lost: { name: string; why: string }[] | null; /** Files another app on the phone shared, until somebody says what to do with them. */ handed: HandedFile[];
  found: Found | null; palette: boolean; /** The box for a quick thought. Goes up when words are put in it from outside. */ quick: number; chatOpen: boolean;
  /** Everything on record. `brain` is the part of it the window shows right now. */
  whole: BrainData | null; look: Look; sight: Sight; space: string; spaces: SpaceMap; viewMenu: boolean; /** Goes up when a shape is picked, so it turns to its best side. */ picked: number; shut: boolean; tour: number; offline: boolean; asked: string;
  /** The moment the time machine stands at, while it is open. */
  past: Past | null; flying: boolean;
  /** What your AI just changed, while its window is open. */
  review: { ids: number[]; by: string } | null;
  /** Notes that were checked and wait for a yes. */
  checks: (Checks & { open: boolean }) | null;
  devices: { name: string; host: HostState } | null; pairing: "" | "host" | "join"; more: boolean;
  /** Everything but the brain is put away. */
  alone: boolean;
  /** What the picture is of, while one is being made. */
  shot: { page: string; names: boolean; links: boolean } | null;
  /** The film of a year, what is lit in it, and where you were before. */
  year: { period: Period; lit: Set<number> | null; back: View | null } | null;
  /** Entries that are lit from outside the brain, by their number. */
  glow: Set<number> | null;
  /** What there is to know on opening. Undefined until it was asked for, null on a quiet day. */
  today?: Today | null;
  /** What is still open, asked together with that. */
  ends?: Loose | null;
  /** The first-start questions are open. */
  intro: boolean;
  /** The choice of an AI is open in the chat. */
  engines: boolean; /** The page with the connections opens at the keys. */ keying: boolean;
  /** Goes up when words were put in the chat's box from outside, and when the connection is back. */
  boxed: number; back: number;
  /** The entry whose whole conversation is open to read. */
  talk: number;
  /** The words a search found in what it opened. */
  sought: string[];
  /** The entries that were found together, in their order, when one was opened from a search. */
  path: number[] | null;
  /** What “What's next” shows, which connection is open there, and what an AI is busy with for it. */
  nexts: Nexts | null; nextOpen: string; nextJob: NextJob | null; nextError: { text: string; signedOut?: string; limit?: Service; /** It belongs to the question at the top, and to no one connection. */ seek?: boolean; /** It belongs to the changes of mind. */ swings?: boolean } | null; /** An AI looked and found nothing. */ nextNone: boolean;
  /** Changes of mind: which one is open, and that an AI found none. */
  swingOpen: string; swingNone: boolean;
}
export interface Past { t: number; playing: boolean; secs: number; film: { done: number; of: number } | null }

let app: App = {
  server: null, brain: null, view: { screen: "brain", filter: {} }, chat: [], busy: false, toast: null, intake: { reading: "", over: false }, lost: null, handed: [], found: null,
  palette: false, quick: 0, chatOpen: innerWidth > 1080 && !PHONE,
  keying: false, year: null, whole: null, look: parseLook(localStorage.look ?? ""), sight: parseSight(localStorage.sight ?? ""), space: localStorage.space ?? "all", spaces: {}, viewMenu: false, picked: 0, shut: false, tour: 0, offline: false, asked: "", past: null, flying: false, alone: false, shot: null, review: null, checks: null, devices: null, pairing: "", more: false, nexts: null, nextOpen: "", nextJob: null, nextError: null, nextNone: false, swingOpen: "", swingNone: false, intro: false, glow: null, engines: false, boxed: 0, back: 0, talk: 0, sought: [], path: null,
};
applyLook(app.look);
// A phone has no mouse.
if (!PHONE) void api("pointers").then((p) => { havePointers(p); applyLook(app.look); }, () => {});
const subs = new Set<() => void>();
export const set = (patch: Partial<App>) => { app = { ...app, ...patch }; subs.forEach((f) => f()); };
export const get = () => app;
export const useApp = <T,>(pick: (a: App) => T): T => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => pick(app));

/** A body is sent as JSON, a file as it is. */
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/${path}`, body === undefined ? undefined : {
    method: "POST", headers: { "content-type": "application/json", "x-dotmind": "1" }, body: body instanceof Blob ? body : JSON.stringify(body),
  }).catch(() => { throw new Error(tr("Mindspeck isn't answering. Try again in a moment.")); });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error ?? tr("That didn't work. Try again in a moment.")), { limit: j.limit });
  return j;
}

let toastTimer = 0;
export function toast(text: string, undo?: () => void, more: { label?: string; change?: number } = {}) {
  clearTimeout(toastTimer);
  set({ toast: { text, undo, ...more, key: Date.now() } });
  toastTimer = window.setTimeout(() => set({ toast: null }), more.label ? 12000 : undo || text.length > 90 ? 7000 : 4200);
}
/** A message somebody is pointing at stays. */
export function holdToast(on: boolean) { clearTimeout(toastTimer); if (!on) toastTimer = window.setTimeout(() => set({ toast: null }), 3000); }
export const fail = (e: unknown) => ((e as { limit?: string }).limit ? toast((e as Error).message, () => { set({ keying: true }); go({ screen: "connections" }); }, { label: tr("Change the limits") }) : toast((e as Error).message));
/** Runs an action by its tool name, as if you had asked for it. */
export const run = (name: string, args: unknown = {}) => api("act", { name, args }).catch((e) => { fail(e); });

/** Plays a stretch of time as a short film. The view it leaves is there again after it. */
export function playYear(period: Period) {
  const { view, past, brain } = app, away = view.screen !== "brain" || view.entry || view.pickup;
  if (!brain || past?.film) return;
  if (away) go({ screen: "brain", entry: undefined, pickup: undefined });
  set({ year: { period, lit: null, back: app.year?.back ?? (away ? view : null) }, past: past && { ...past, playing: false }, flying: false, alone: false, shot: null, palette: false, quick: 0, tour: 0, more: false, ...(PHONE && { viewMenu: false, chatOpen: false }) });
}
export function endYear() { const back = app.year?.back; set({ year: null, shot: null }); if (back) go(back); }

/** Takes back one change, but only in the record it was made in. */
export const undo = (id: number, record = app.server?.record) => api("undo", { id, record });
export const goHome = () => void api("setting", { key: "sample", value: "off" }).catch(fail);

/** Whether somebody is writing. Then nothing opens over it, takes the focus or turns the page. The empty box of the chat doesn't count, and with `chat` nothing in it does. */
export function writing(chat = false) {
  if (app.view.screen === "write") return true;
  const at = document.activeElement as HTMLInputElement | null;
  return !!at?.matches?.("textarea, input:not([type=range], [type=checkbox], [type=radio], [type=color], [type=file]), [contenteditable]") && !(at.closest(".chat") && (chat || !at.value));
}

/** What was asked for isn't there any more, which is not the same as no answer. */
export const isGone = (e: unknown) => /\bgone\.$/.test((e as Error).message ?? "");
export const copy = (text: string, what: string) => navigator.clipboard.writeText(text).then(() => toast(tr("{0} copied", what)), () => toast(tr("It could not be copied. Click in the window once and try again.")));

const NOTHING: string[] = [];
/** The project that is chosen, when it is one and all of it. */
export const oneProject = (f: Filter) => (f.folders?.length === 1 && !f.ids && !f.part && !f.period && !f.speaker ? f.folders[0] : 0);
export function go(patch: Partial<View>, sought = NOTHING, path: number[] | null = null) {
  const view = { ...app.view, ...(patch.screen && { begin: undefined }), ...patch };
  if (patch.screen && patch.screen !== app.view.screen && !("entry" in patch)) view.entry = undefined;
  // Choosing another project while “Where was I” is open shows it for that one.
  const other = patch.filter && !patch.screen && app.view.pickup?.folder ? oneProject(patch.filter) : 0;
  if (patch.screen || patch.filter) view.pickup = patch.pickup ?? (other ? { folder: other } : undefined);
  moved = true;
  // What was said on the page before goes with it, unless it can still be undone or only just came.
  const old = view.screen !== app.view.screen && app.toast && !app.toast.undo && Date.now() - app.toast.key > 900;
  set({ view, sought, path: "entry" in patch || patch.filter ? path : app.path, ...(app.talk && { talk: 0 }), ...(old && { toast: null }) });
  leave(view);
  // One at a time and only the newest, so a slow answer can never put an old page back.
  next = view;
  if (!sending) void send();
}
/** Closing the table takes its tab away too. */
export const closeTable = () => go(app.view.screen === "table" ? { screen: "brain", table: undefined } : { table: undefined });
let moved = false, sending = false, next: View | null = null;
/** The page this window is on, for the next start. Only pages one works on are worth coming back to. */
function leave({ screen, note, entry }: View) {
  if (!app.server) return;
  const work = screen === "notes" || screen === "write";
  try { localStorage["dotmind.at"] = JSON.stringify({ screen: work ? screen : "brain", note: work ? note : undefined, entry, record: app.server.record }); } catch { /* it opens on the brain, then */ }
}
const lastAt = () => { try { return JSON.parse(localStorage["dotmind.at"]) as Partial<View> & { record?: string }; } catch { return {}; } };
function leftAt({ record, notes }: Server): Partial<View> {
  try {
    const at = lastAt();
    if (at.record !== record || (at.screen !== "notes" && at.screen !== "write")) return {};
    if (!at.note || notes.some((n) => n.id === at.note) || (at.screen === "write" && kept(`note:${at.note}`))) return { screen: at.screen, note: at.note };
    return { screen: "notes" };
  } catch { return {}; }
}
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
/** Which project lives in each organ, by the part, while the whole body is up. It goes by what the window shows. */
export function useTenants(): Record<string, Folder> | null {
  const on = useApp((a) => a.look.body === "grown" && a.look.whole), homes = useApp((a) => a.server?.homes), plain = useApp((a) => a.brain), all = useApp((a) => a.server!.folders), big = useGroups();
  return useMemo(() => {
    const brain = big?.brain ?? plain; if (!on || !homes || !brain) return null;
    const folders = big?.folders ?? all, many = new Map<number, number>(); for (const f of brain.folder) many.set(f, (many.get(f) ?? 0) + 1);
    const at = tenants(big ? shared(homes, big.of, all) : homes, folders.filter((f) => many.has(f.id)).sort((a, b) => many.get(b.id)! - many.get(a.id)! || a.id - b.id).map((f) => f.id));
    return Object.fromEntries(Object.entries(at).map(([organ, id]) => [organ, folders.find((f) => f.id === id)!]));
  }, [on, homes, plain, all, big]);
}
/** Shares the organs out again by how large the projects are today. */
export function dealOrgans() {
  const homes = app.server?.homes;
  void api("homes", {}).then(() => { void refresh(); toast(tr("The organs are shared out again"), () => void api("homes", { homes }).then(refresh, fail)); }, fail);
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
/** One step out: from a small thing back to the organ, from there to the whole body, and from anything else to everything. */
export const stepBack = () => { const { small, via, ids, label, part } = get().view.filter; filterBy(small && part ? { ids, label, part, ...(via && { small: via }) } : {}); };

let held = false;
for (const [n, v] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false], ["blur", false]] as const) globalThis.addEventListener?.(n, () => { held = v; }, true);
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

let asked = 0, shown = 0, stamp: string | undefined;
export async function refresh() {
  const turn = ++asked;
  let server: Server, got: BrainData, now: string | undefined;
  // New entries wait until the brain is let go, so nothing changes under your hand. Then what is newest by now comes in.
  for (let again = 0; ; again++) {
    for (let i = 0; held && i < 150; i++) await new Promise((r) => setTimeout(r, 100));
    // At the start both at once. Later the brain, which is large, only when it is another one than the window has.
    if (!app.whole) [server, got] = await Promise.all([api<Server>("state"), api<BrainData>("brain")]);
    else { server = await api<Server>("state"); now = server.stamp; got = now && now === stamp ? app.whole : await api<BrainData>("brain"); }
    if (respeak(server.lang)) return;
    if (!held || again > 1) break;
  }
  // A slow answer never puts an older record back.
  if (turn < shown) return;
  shown = turn; stamp = now;
  const whole = same(got, app.whole) ? app.whole : got;
  const next = { ...app, server, whole, offline: false, ...take(server), ...(app.server && app.server.record !== server.record && left(server)) };
  draftsOf(server.record);
  const away = settle(server.notes), aside = app.view.screen === "write" && away.get(app.view.note ?? 0);
  // Only for someone who is new. Chats that come in meanwhile don't close it.
  if (!app.server && !server.greeted && server.record === "mine" && (!server.ownCount || localStorage.getItem(SETUP))) {
    next.intro = true;
    const own = greetIn(); if (own) void api("setting", { key: "language", value: own }).catch(() => {});
  }
  // The same entries stay the same picture. Drawing them again would only blink.
  const still = app.brain && whole === app.whole && next.sight === app.sight && next.space === app.space && same(next.spaces, app.spaces) && same(server.folders, app.server?.folders);
  set({ ...next, view: aside ? { ...app.view, note: aside } : app.view, brain: still ? app.brain : showing(next) });
  if (aside) leave(app.view);
}
/** What belongs to the record that was open before goes with it. */
function left(server: Server): Partial<App> {
  if (app.busy) { muted = true; void api("chat/stop", {}).catch(() => {}); }
  clearTimeout(toastTimer);
  renumbered.forEach((f) => f());
  const held = server.checks ?? [];
  return { chat: [], busy: false, toast: null, review: null, checks: held.length ? { items: held, total: held.length, working: false, open: false } : null, asked: "", past: null, flying: false, alone: false, shot: null, year: null, glow: null, today: undefined, ends: undefined, palette: false, quick: 0, talk: 0, sought: NOTHING, nexts: null, nextOpen: "", nextJob: null, nextError: null, nextNone: false, swingOpen: "", swingNone: false };
}
const vaultName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
/** Brings a folder of notes in and keeps following it. */
export function importVault(path: string, whose?: string) {
  const ai = /\b(?:claude|chatgpt|gpt|codex|gemini|ai)\b/i.test(vaultName(path));
  return api("follow", { path, whose: whose ?? (ai ? "ai" : "me") }).then(() => { if (!whose) toast(tr("Importing {0}", vaultName(path))); }).catch(fail);
}
export async function signIn(inWindow = false, who: "claude" | "gemini" = "claude") {
  const name = who === "gemini" ? "Google" : "Claude";
  const { end, saving } = await api<{ end: string; saving?: boolean }>(`${who}/signin`, { window: inWindow }).catch((e) => { fail(e); return { end: "stopped", saving: false }; });
  if (end === "in") toast(saving ? tr("Signed in. Your Claude Code chats are saved here from now on.") : tr("Signed in to {0}", name)); else if (end === "failed") toast(tr("The sign-in wasn't finished. Nothing has changed."));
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

/** An answer that was still coming when the record was changed belongs to the other one. */
let muted = false;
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
  if (app.busy || muted) {
    // The words wait in the box.
    const there = kept("chat")?.text.trim() ?? "";
    if (there !== words) keep("chat", { text: there ? `${there}\n${words}` : words });
    set({ palette: false, chatOpen: true, boxed: app.boxed + 1 });
    toast(tr("Your AI is still answering. Your words wait in the box."));
    return;
  }
  const id = Date.now();
  set({
    busy: true, chatOpen: true, palette: false,
    chat: [...app.chat, { id, who: "me", text: words, chips: [], done: true }, { id: id + 1, who: "ai", text: "", chips: [], done: false }],
  });
  api("chat", { text: words, engine: app.server?.engine ?? "none" }).catch((e) => { patchMsg(id + 1, (m) => ({ ...m, error: (e as Error).message, done: true })); set({ busy: false }); });
}

/** Things that remember entries by their number. */
export const renumbered = new Set<(now?: <T>(v: T) => T) => void>();

export function start() {
  refresh().then(() => {
    const held = app.server!.checks, was = lastAt(), view = { ...app.server!.view, pickup: undefined };
    // An entry left open here is closed now. One an assistant opened meanwhile is new, so that shows.
    const closed = !!view.entry && was.record === app.server!.record && was.entry === view.entry;
    if (closed) view.entry = undefined;
    if (!moved) {
      set({ view });
      const at = !app.intro && view.screen === "brain" && !view.entry && !isFiltered(view.filter) ? leftAt(app.server!) : {};
      if (at.screen || closed) go(at); else leave(view);
    }
    set({ ...(held?.length && !app.checks && { checks: { items: held, total: held.length, working: false, open: true } }) });
  }).catch(() => set({ offline: true }));
  void detect();
  let ev: EventSource, met = false;
  const hears: [string, (e: Event) => void][] = [];
  const on = (type: string, f: (d: any) => void) => hears.push([type, (e) => f(JSON.parse((e as MessageEvent).data))]);
  // A record whose file is damaged comes back with a page of its own. This page makes room for it.
  const again = () => void fetch("/api/state").then((r) => r.json()).then((s) => (s.rescue ? location.reload() : listen()), listen);
  function listen() {
    ev = new EventSource("/api/events");
    for (const [type, f] of hears) ev.addEventListener(type, f);
    ev.onerror = () => {
      set({ offline: true });
      // The browser gives up for good when it got a wrong answer once.
      if (ev.readyState === 2) setTimeout(again, 2000);
    };
    ev.onopen = () => {
      if (!met) { met = true; if (!app.offline) return; }
      // Whatever was said while the line was down is lost, so everything is looked at again.
      refresh().then(() => {
        if (!app.server!.answering) muted = false;
        if (app.busy && !app.server!.answering) { patchMsg(0, (m) => ({ ...m, done: true, error: tr("The answer was cut off. Ask again.") })); set({ busy: false }); }
        set({ back: app.back + 1 });
      }).catch(() => {});
    };
  }
  // A page that was left must hang up: the browser allows only six open lines, and the next page would wait for one.
  addEventListener("pagehide", () => ev.close());
  addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
  let timer = 0;
  on("changed", () => { clearTimeout(timer); timer = window.setTimeout(() => { refresh().catch(() => {}); if (app.view.screen === "next") void loadNexts(); else if (app.nexts) set({ nexts: null }); }, 120); });
  on("view", ({ view, before, by, chip, asked, wrote }) => {
    if (by !== "You" && writing(asked)) {
      // The page stays with whoever is writing. What was found is one press away.
      next = app.view;
      if (!sending) void send();
      if (chip && !(asked && wrote)) toast(`${by}: ${small(chip)}`, () => go(view), { label: tr("Open") });
      return;
    }
    // On a phone the chat would lie over what was asked for.
    set({ view, sought: NOTHING, talk: 0, ...(PHONE && by === "You" && view.pickup && { chatOpen: false }) });
    leave(view);
    if (asked && wrote) return; // the Review window says so
    if (asked && view.screen === "table") return; // its tab says so
    if (asked && view.screen === "waves") toast(tr("Your AI is showing your focus over time"), () => go(before));
    else if (by !== "You" && chip) toast(`${by}: ${small(chip)}`, () => go(before));
  });
  on("year", ({ period, by, asked }: { period: Period; by: string; asked: boolean }) => {
    if (by === "You" || !writing(asked)) playYear(period); else toast(tr("{0}: a film of {1}", by, period.label), () => playYear(period), { label: tr("Play") });
  });
  on("next", async ({ job, key, error, signedOut, limit }: { job: NextJob | null; key?: string; error?: string; signedOut?: string; limit?: Service }) => {
    const was = app.nextJob?.doing, sought = was === "search", swings = was === "swings", here = app.view.screen === "next" && (app.view.part === "swings") === swings;
    set({ nextJob: job, ...(sought && !job && key === "" && !error && { nextNone: true }), ...(swings && !job && key === "" && !error && { swingNone: true }), ...(error && { nextError: { text: error, signedOut, limit, seek: sought || was === "ask", swings } }) });
    if (key || (!job && here)) await loadNexts();
    if (swings) {
      if (key && !error && !PHONE && !app.swingOpen) set({ swingOpen: key });
      if (!job && !here) { if (error) toast(error); else if (key !== undefined) toast(key ? tr("Your AI found where you changed your mind.") : tr("Your AI found no change of mind this time."), () => go({ screen: "next", part: "swings" }), { label: tr("Look¦a button that opens it") }); }
      return;
    }
    if (key && !error && !(sought && (PHONE || app.nextOpen))) set({ nextOpen: key });
    if (!job && !here) { if (error) toast(error); else if (key) toast(tr("Your AI is done. It is in What's next.")); else if (sought && key === "") toast(tr("Your AI found no real connection this time.")); }
  });
  on("lit", ({ ids, by }) => { if (by !== "You") listeners.forEach((f) => f(ids)); });
  on("checks", (c: Checks) => {
    const had = app.checks, first = !had?.items.length, wait = first && writing();
    // Closed on purpose stays closed while the rest comes in.
    set({ checks: c.items.length ? { ...c, open: first ? !wait : had!.open } : null, ...(first && !wait && { more: false, palette: false, toast: null }) });
    if (wait && c.items.length) toast(tr("Your notes are being checked"), () => set({ checks: app.checks && { ...app.checks, open: true } }), { label: tr("Look¦a button that opens it") });
  });
  on("review", ({ id, ids, by, n, quiet }) => {
    if (muted) return;
    patchMsg(id, (m) => ({ ...m, review: { ids, by, n } }));
    const open = () => set({ review: { ids, by }, palette: false, toast: null });
    if (quiet) return; // the button under the answer is enough
    if (writing()) toast(tr("{0} to look over", count(n, tr("change"), tr("changes"))), open, { label: tr("Review") }); else open();
  });
  on("change", ({ id, ids, summary, undone, by, asked, own }) => {
    if (own) { toast(by === "You" ? summary : `${by}: ${small(summary)}`, goHome, { label: tr("Go to my record") }); return; }
    // An older Undo would by now take back more than it says.
    if (asked && !undone) { if (app.toast?.change) set({ toast: null }); return; }
    // The chat has said it already, where it was asked for.
    if (undone && asked && app.chatOpen) return;
    if (undone || !id) { toast(summary); return; }
    const { record } = app.server!;
    toast(by === "You" ? summary : `${by}: ${summary}`, () => void (async () => { for (const one of ids ? [...ids].reverse() : [id]) await undo(one, record); })().catch(fail), { change: id });
  });
  on("working", (working) => app.server && set({ server: { ...app.server, working } }));
  on("sorting", (sorting) => app.server && set({ server: { ...app.server, sorting } }));
  on("importing", (importing) => app.server && set({ server: { ...app.server, importing } }));
  on("main", (main: MainState) => app.server && set({ server: { ...app.server, main } }));
  on("devices", (host: HostState) => set({ devices: { name: app.devices?.name ?? "", host } }));
  // What was made away from the main copy got its lasting number.
  on("moved", ({ pairs }: { pairs: [number, number][] }) => {
    const to = new Map(pairs), now = <T,>(v: T): T => rename(v, (id) => to.get(id));
    renumbered.forEach((f) => f(now));
    renumber((id) => to.get(id));
    set({ view: now(app.view), talk: now(app.talk), nextOpen: now(app.nextOpen), swingOpen: now(app.swingOpen), ...(app.review && { review: { ...app.review, ids: now(app.review.ids) } }), chat: app.chat.map((m) => (m.review ? { ...m, review: { ...m.review, ids: now(m.review.ids) } } : m)) });
    if (app.server) set({ server: { ...app.server, notes: app.server.notes.map((n) => ({ ...n, id: now(n.id) })) } });
    leave(app.view);
  });
  on("asked", ({ by }) => set({ asked: by }));
  on("chat", (d) => {
    if (muted) { if (d.done) muted = false; return; }
    if (d.done) { patchMsg(d.id, (m) => ({ ...m, done: true })); set({ busy: false }); return; }
    patchMsg(d.id, (m) => ({
      ...m, chips: d.chip && m.chips.at(-1) !== d.chip ? [...m.chips, d.chip] : m.chips,
      text: d.text ? m.text + d.text : m.text, error: d.error ?? m.error, signedOut: d.signedOut ?? m.signedOut, limit: d.limit ?? m.limit, yes: d.yes ?? m.yes,
    }));
  });
  listen();
  // Beside the chat there is no room left for the page.
  let wide = innerWidth > 1080, folded = false;
  addEventListener("resize", () => {
    const was = wide; wide = innerWidth > 1080;
    if (PHONE || was === wide) return;
    // It comes back with the room it had, if it was the window that folded it.
    if (wide) { if (folded) set({ chatOpen: true }); folded = false; } else if (app.chatOpen && !document.activeElement?.closest(".chat")) { folded = true; set({ chatOpen: false }); }
  });
}

// ---- small shared helpers ----

/** Where the introduction keeps how far somebody is. */
export const SETUP = "dotmind.setup";
/** The chosen AI is there to answer, but may not read what it should answer from. */
export const blind = (s: Server) => s.record === "mine" && !s.reading && s.engine !== "none" && (s.engine === "claude" ? s.claude.in : s.engine !== "gemini" || s.gemini.in);
export const letRead = () => { api("setting", { key: "reading", value: "on" }).catch(fail); };
export const isFiltered = (f: Filter) => !!(f.folders?.length || f.period || f.speaker || f.ids);
export const matcher = (d: BrainData, f: Filter) => {
  if (!isFiltered(f)) return null;
  const ids = f.ids ? new Set(f.ids) : null;
  return (i: number) => passes(d, i, f, ids);
};
export const num = (n: number) => n.toLocaleString(place("en"));
export const count = (n: number, one = tr("entry"), many = tr("entries")) => `${num(n)} ${n === 1 ? one : many}`;
export const day = (t: number, year = true) => new Date(t).toLocaleDateString(place("en-GB"), { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
export const clock = (t: number) => new Date(t).toLocaleTimeString(place("en-GB"), { hour: "2-digit", minute: "2-digit" });
export const folderOf = (id: number | null | undefined) => app.server?.folders.find((f) => f.id === id);
/** The folder that stands today for one a draft was meant for, if any does. */
export const folderNow = (id: number) => app.server?.folders.find((f) => f.id === id || f.was?.includes(id))?.id;
export const periodFrom = (text: string) => findPeriod(text)?.period;
export type { BrainData, Entry, Filter, Folder, NoteMeta, View };
