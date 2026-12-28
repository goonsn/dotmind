/** What a window can ask of a record. The computer and the phone both answer with this, so they never differ. */
import { guessGroups, GROUPS, type GroupMap } from "../shared/groups.ts";
import { cleanLook, parseLook } from "../shared/look.ts";
import { cleanSight, parseSight } from "../shared/sight.ts";
import type { Check, Checks, NextJob, View } from "../shared/types.ts";
import { ACTION, type Ctx, draft, type Result, SAVING } from "./actions.ts";
import { alike } from "./alike.ts";
import { type Topic, topics } from "./topics.ts";
import { fromBase64 } from "../shared/channel.ts";
import { noteLinks, takeFile } from "./importers.ts";
import { type Ask, type Change, apply, find, nexts, pairOf } from "./next.ts";
import { type Reply, act, understand } from "./intent.ts";
import { review, takeBack } from "./review.ts";
import { takeRows } from "./rows.ts";
import type { Store } from "./store.ts";

export type Route = (a: any) => unknown;
export interface Options {
  /** The record in the window, which may be the sample. */
  store(): Store;
  /** The person's own record. */
  mine: Store;
  send(type: string, data: unknown): void;
  /** An assistant did something. */
  onActor?(actor: string, chip: string): void;
  /** Takes a new look for the window. Without this it is saved with the record. */
  wear?(look: Result["look"], sight: Result["sight"]): void;
  /** Runs a change. A device that follows another also writes it down here, to hand it over later. */
  keep?<T>(path: string, body: unknown, run: () => T): T;
  /** Lets an AI work on a connection. Without this only the finding itself works. */
  think?(a: Ask, at: { store: Store; change(c: Change): void; found(key: string): void }): { done: Promise<string>; stop(): void };
  /** Keeps checked notes until the person looked at them, also when the window closes in between. */
  holds?: boolean;
}

const HOME_VIEW: View = { screen: "brain", filter: {} };
const short = (e: any) => ({ ...e, text: e.text.length > 600 ? `${e.text.slice(0, 600)}…` : e.text });
export const idList = (v: unknown) => (Array.isArray(v) ? v : String(v ?? "").split(",")).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);

export function core(o: Options) {
  const { store, mine, send } = o, keep = o.keep ?? (<T>(_p: string, _b: unknown, run: () => T) => run());
  const changed = () => send("changed", {});
  let view: View = { ...HOME_VIEW }, selected: number | undefined;
  /** What the chat changed while it answered, to be shown together. */
  let turn: { ids: number[]; by: string } | null = null;
  /** The table that was asked for in this turn, and whether it is there yet. */
  let table: Record<string, any> | null = null, tabled = false;
  let pending: string | undefined;
  const ctx = (into = store(), actor = "You"): Ctx => ({ store: into, actor, view, selected });

  function wear(look: Result["look"], sight: Result["sight"]) {
    if (look) mine.setSetting("look", JSON.stringify(cleanLook(look, parseLook(mine.setting("look", "")))));
    if (sight) mine.setSetting("sight", JSON.stringify(cleanSight(sight, parseSight(mine.setting("sight", "")))));
    changed();
  }

  // ---- notes that were checked and wait for a yes ----

  let waiting: Check[] = [], checking = false;
  /** The ones that still make sense: a note that changed or went since has to be checked again. */
  function checks(): Check[] {
    const s = store();
    let list = waiting;
    if (o.holds) try { list = JSON.parse(s.setting("checks", "[]")); } catch { list = []; }
    return list.filter((c) => { const n = s.note(c.id); return n && !s.noteRow(c.id)?.gone && n.updated === c.updated; });
  }
  function hold(list: Check[], working = checking) {
    if (o.holds) store().setSetting("checks", JSON.stringify(list)); else waiting = list;
    const has = new Set(list.map((c) => c.id));
    send("checks", { items: list, total: list.length + (working ? store().notes().filter((n) => n.stale && !has.has(n.id)).length : 0), working } satisfies Checks);
  }
  /** Writes the checked notes the person agreed with. The rest stays as it was. */
  function settle(items: Check[]) {
    const s = store(), was = turn, done: { ids: number[]; updated: number; held: number; missed: string[] } = { ids: [], updated: 0, held: 0, missed: [] };
    turn = null;
    for (const c of items) {
      const n = s.notes().find((x) => x.id === c.id);
      if (!n || n.updated !== c.updated) { done.missed.push(c.title); continue; }
      const r = perform("review_note", { title: n.title, verdict: c.holds ? "holds" : "updated", ...(!c.holds && { lines: c.after }) }, c.by, true, true);
      if (r.changeId) done.ids.push(r.changeId);
      if (c.holds) done.held++; else done.updated++;
    }
    turn = was;
    if (o.holds) s.setSetting("checks", "[]"); else waiting = [];
    return done;
  }

  /** Every action goes through here, whoever asks: a click, a typed command, or an assistant over MCP. `sure` writes a checked note at once. */
  function perform(name: string, args: any, actor: string, asked = false, sure = false): Result {
    const action = ACTION.get(name);
    if (!action) throw new Error(`There is no tool called ${name}.`);
    for (const key of action.required ?? []) if (args?.[key] === undefined || args[key] === "") throw new Error(`${name} needs "${key}".`);
    // What an assistant saves belongs in the real record, even while the window shows the sample.
    const into = (name === "remember" || name === SAVING) && actor !== "You" ? mine : store();
    if (asked && name === "stale_notes") checking = true;
    // Notes brought up to date are shown first, and written when the person says they look right.
    if (!sure && (name === "freshen_notes" || (actor !== "You" && (name === "review_note" || (name === "edit_note" && checking))))) {
      if (asked) checking = true;
      const held = checks(), made = draft(into, name, args ?? {}, actor, held);
      if (made && !made.length) return { chip: "Checking the notes", text: "Every note is up to date." };
      if (made) {
        const has = new Set(made.map((c) => c.id)), [one] = made;
        hold([...held.filter((c) => !has.has(c.id)), ...made]);
        if (actor !== "You") o.onActor?.(actor, `Checking ${one.title}`);
        return {
          chip: made.length > 1 ? `Checked ${made.length} notes` : one.holds ? `${one.title} still holds` : `${one.title} updated`,
          text: actor === "You" ? `I checked ${made.length === 1 ? "1 note" : `${made.length} notes`} against your newest words. Look ${made.length === 1 ? "it" : "them"} over on the left. Your notes change when you press “Everything looks right”.`
            : `Noted. It is in the side window, and is written once the person presses "Everything looks right" there.${name === "edit_note" ? ` It would read:\n${one.after.map((l) => l.text).join("\n")}` : ""}`,
        };
      }
    }
    // Dots, unless the person themself named another way to draw it.
    if (asked && table && name === "table") args = { ...args, form: table.form };
    const go = () => action.run(ctx(into, actor), args ?? {});
    const r = action.kind === "write" ? keep("act", { name, args, actor, view, selected }, go) : go();
    if (r.look || r.sight) (o.wear ?? wear)(r.look, r.sight);
    if (asked && name === "table" && r.view) tabled = true;
    // What is looked up for the answer afterwards leaves the table open.
    if (r.view && !(asked && table && tabled && name !== "table" && r.view.screen === "brain")) {
      const before = view;
      view = { ...view, ...r.view, entry: r.view.entry ?? (("entry" in r.view) ? undefined : view.entry) };
      if ("entry" in r.view) selected = r.view.entry;
      send("view", { view, before, by: actor, chip: r.chip, asked, wrote: action.kind === "write" });
    }
    if (r.read?.length) send("lit", { ids: r.read.slice(0, 400), by: actor });
    if (action.kind === "write") {
      changed();
      if (asked && turn && r.changeId && into === store()) { turn.ids.push(r.changeId); turn.by = actor; }
      if (r.changeId || r.undone) send("change", { id: r.changeId, by: actor, asked, summary: r.changeId ? into.changes(1)[0]?.summary : r.text, undone: !!r.undone });
    }
    if (actor !== "You") o.onActor?.(actor, r.chip);
    return r;
  }

  // ---- plain commands ----

  const reads = (text: string) => understand(text, ctx(), pending);
  /** Does what a plain command says, and tells the window step by step. */
  function answer(id: number, reply: Reply): string {
    pending = reply.then;
    const said = act(reply, ctx(), (call, args) => { const r = perform(call, args, "You", true); send("chat", { id, chip: r.chip }); return r; });
    return said;
  }
  /** What a request for a table asks for, or nothing when it is about something else. */
  const tableOf = (text: string) => { const s = text ? understand(text, ctx()).steps[0] : null; return s?.call === "table" ? s.args : null; };
  function begin(text = "") { turn = { ids: [], by: "" }; checking = false; tabled = false; table = tableOf(text); }
  function finish(id: number) {
    // Whoever asks for a table gets to see one, also when the assistant only talked about it.
    if (table && !tabled) try { const r = perform("table", table, "You", true); if (r.view) send("chat", { id, chip: r.chip }); } catch { /* the answer in words will do */ }
    table = null;
    if (checking) { checking = false; hold(checks()); }
    const t = turn, n = t?.ids.length ? review(store(), t.ids).length : 0;
    turn = null;
    if (n) send("review", { id, ids: t!.ids, by: t!.by, n });
    send("chat", { id, done: true });
  }

  // ---- looking things up ----

  let guessed: { of: unknown; key: string; map: GroupMap } | null = null;
  /** Which big group each project is in: what you chose, and a guess from the names and words of the rest. */
  function groups(): GroupMap {
    const s = store(), folders = s.folders(), key = folders.map((f) => `${f.id}:${f.name}:${f.count}`).join();
    if (guessed?.of !== s || guessed.key !== key) guessed = { of: s, key, map: guessGroups(folders, new Map(GROUPS.filter((g) => g.words).map((g) => [g.name, s.wordsBy(g.words.split(" "))]))) };
    let own: GroupMap = {};
    try { own = JSON.parse(s.setting("groups", "{}")); } catch { /* a guess will do */ }
    return { ...guessed.map, ...own };
  }
  /** The part of the window's state that comes from the record itself. */
  const state = () => {
    const s = store();
    return { ownCount: mine.count({}), folders: s.folders(), notes: s.notes(), changes: s.changes(30), rules: s.rules(), view, groups: groups(), look: mine.setting("look", ""), sight: mine.setting("sight", ""), checks: checks() };
  };

  /** One page of the entries a filter leaves in. */
  function list(f: any, from: number) {
    if (f.ids) { const all = store().entries(f.ids.slice(-20000)).sort((x, y) => y.ts - x.ts); return { total: all.length, entries: all.slice(from, from + 60).map(short) }; }
    return { total: store().count(f), entries: store().list(f, 60, from).map(short) };
  }
  function near(id: number) {
    const e = store().entry(id);
    if (!e) return [];
    return store().search(e.text.slice(0, 400), {}, 24).filter((x) => x.id !== id && (!e.threadId || x.threadId !== e.threadId)).slice(0, 6).map(short);
  }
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

  let named: { of: unknown; list: Promise<Topic[]> } | null = null;
  /** The names that come up again and again, each with the entries it is in. */
  function allTopics(): Promise<Topic[]> {
    const of = store(), now = of.brain();
    if (named?.of !== now) named = { of: now, list: topics(of) };
    return named.list;
  }

  // ---- what's next ----

  let job: NextJob | null = null, stopJob = () => {};
  function link(s: Store, c: Change) {
    // The window went to the sample, or came back from it, while an AI was at work.
    if (s !== store()) return;
    keep("next", c, () => apply(s, c));
    changed();
  }
  function begins(a: Ask) {
    if (!o.think) throw new Error("There is no AI here to ask.");
    if (job) throw new Error("Your AI is still busy with the last one.");
    const s = store();
    let stopped = false;
    job = { doing: a.doing, key: String(a.key ?? ""), ...(a.q && { q: a.q }) };
    const ends = (more: object) => { job = null; stopJob = () => {}; send("next", { job, ...more }); };
    const run = o.think(a, { store: s, change: (c) => { if (!stopped) link(s, c); }, found: (key) => { if (job && !stopped) { job = { ...job, doing: "tell", key }; send("next", { job, key }); } } });
    stopJob = () => { stopped = true; run.stop(); };
    send("next", { job });
    run.done.then((key) => ends({ key }), (e) => ends(stopped ? {} : { error: (e as Error).message, signedOut: (e as { signedOut?: boolean }).signedOut ? (e as { who?: string }).who ?? "claude" : undefined }));
  }

  const routes: Record<string, Route> = {
    "GET /api/next": async () => ({ ...(await nexts(store())), job }),
    "POST /api/next/find": async (a) => { const s = store(), k = await find(s, a); link(s, { do: "put", link: k }); return { key: k.key }; },
    "POST /api/next/drop": (a) => { link(store(), { do: "hide", key: String(a.key) }); return {}; },
    "POST /api/next/seen": (a) => { link(store(), { do: "saw", key: String(a.key) }); return {}; },
    "POST /api/next/think": async (a) => { begins({ ...a, ...(a.key && { pair: await pairOf(store(), a.key) }) }); return {}; },
    "POST /api/next/stop": () => { stopJob(); return {}; },
    "GET /api/brain": () => store().brain(),
    "GET /api/entry": (a) => {
      const e = store().entry(Number(a.id), true);
      if (!e) throw new Error("That entry is gone.");
      const thread = e.threadId ? store().threadEntries(e.threadId) : [];
      const at = thread.findIndex((t) => t.id === e.id);
      return { entry: e, history: store().history(e.id), thread: thread.slice(Math.max(0, at - 6), at + 8), threadSize: thread.length, near: near(e.id) };
    },
    "GET /api/kin": (a) => kin(Number(a.id)),
    "GET /api/ties": () => allTies(),
    "GET /api/topics": () => allTopics(),
    "GET /api/peek": (a) => { const e = store().entry(Number(a.id)); return e ? { ...e, text: e.text.slice(0, 260) } : null; },
    "GET /api/list": (a) => list(JSON.parse(a.filter ?? "{}"), +a.offset || 0),
    "GET /api/find": (a) => ({ entries: store().search(a.q ?? "", {}, 12).map(short), notes: store().notes().filter((n) => n.title.toLowerCase().includes((a.q ?? "").toLowerCase())).slice(0, 4) }),
    "GET /api/note": (a) => { const n = store().note(Number(a.id)); if (!n) throw new Error("That note is gone."); return { ...n, cited: store().entries([...new Set(n.lines.flatMap((l) => l.cites))]).map(short) }; },
    "GET /api/review": (a) => review(store(), idList(a.ids)),
    // The window sends back what it showed, because the notes may have been checked on another device.
    "POST /api/checks": (a) => { const done = settle((a.items ?? []) as Check[]); changed(); return done; },
    "GET /api/verify": () => store().verify(),

    "POST /api/act": (a) => perform(a.name, a.args, "You"),
    "POST /api/view": (a) => { view = a.view; selected = a.view.entry; return {}; },
    "POST /api/list": (a) => list(a.filter ?? {}, +a.offset || 0),
    "POST /api/review": (a) => {
      const back = keep("review", a, () => takeBack(store(), idList(a.ids), (a.undo ?? []).map(String)));
      changed();
      return { undone: back.length };
    },
    "POST /api/undo": (a) => { const u = keep("undo", a, () => store().undoLast(a.id)); changed(); if (u) send("change", { by: "You", summary: `Taken back: ${u.summary}.`, undone: true }); return u ?? {}; },
    "POST /api/entry": (a) => {
      const s = store();
      const edit = keep("entry", a, () => {
        if (a.do === "private") s.change("You", a.on ? "Made an entry private" : "Made an entry readable again", () => s.setPrivate(a.id, a.on));
        if (a.do === "erase") s.erase(a.id);
        if (a.do === "untag") s.change("You", `Removed the tag ${a.tag}`, () => s.tag([a.id], a.tag, false));
        return a.do === "edit" ? s.change("You", "Reworded an entry", () => s.editEntry(a.id, a.text, "You")).changeId : undefined;
      });
      changed();
      return { changeId: edit };
    },
    "POST /api/note": (a) => {
      const s = store();
      const { out, changeId } = keep("note", a, () => s.change("You", a.drop ? `Removed the note ${a.title}` : a.id ? `Edited the note ${a.title}` : `Wrote the note ${a.title}`,
        () => (a.drop ? s.dropNote(a.id) : s.saveNote({ id: a.id, title: a.title, lines: a.lines, folderId: a.folderId, by: "You" }))));
      changed();
      return { id: out, changeId };
    },
    "POST /api/folder": (a) => { const s = store(); keep("folder", a, () => s.change("You", "Changed a folder's colour", () => s.recolorFolder(a.id, a.color))); changed(); return {}; },
    "POST /api/group": (a) => {
      const s = store(), name = String(a.name ?? "").trim().slice(0, 40);
      const from = String(a.from ?? "").slice(0, 60);
      if (!name || !(from || s.folders().some((f) => f.id === a.id))) throw new Error("Give the big folder a name.");
      let own: GroupMap = {};
      try { own = JSON.parse(s.setting("groups", "{}")); } catch { /* start afresh */ }
      keep("group", a, () => s.setSetting("groups", JSON.stringify({ ...own, [from ? `as:${from}` : a.id]: name })));
      changed();
      return {};
    },
    "POST /api/rule/drop": (a) => { keep("rule/drop", a, () => store().dropRule(a.id)); changed(); return {}; },
  };

  return {
    routes, perform, wear, reads, answer, begin, finish, state,
    get view() { return view; },
    /** Whether an AI is holding on to numbers of entries. */
    get thinking() { return !!job; },
    get selected() { return selected; },
    look(v: View, e?: number) { view = v; selected = e; },
    /** Notes another device checked for this one. */
    held(list: Check[]) { if (o.holds) store().setSetting("checks", JSON.stringify(list)); else waiting = list; },
    reset() { view = { ...HOME_VIEW }; selected = undefined; pending = undefined; },
    forget() { pending = undefined; },
  };
}
export type Core = ReturnType<typeof core>;

/** The changes that can be made on one device and done again on another. */
/** Settings that belong to the record and not to one screen. */
export const SHARED = new Set(["spaces"]);
const AGAIN = new Set(["act", "setting", "note", "entry", "folder", "group", "undo", "review", "rule/drop", "next"]);
export function redo(seat: Core, store: Store, path: string, b: any, from = "another device"): [number, number][] | void {
  if (path === "rows") return takeRows(store, b, from);
  if (path === "file") { takeFile(store, String(b.name), fromBase64(b.bytes), b.ts); return; }
  if (!AGAIN.has(path)) throw new Error("The other device has an older Mindspeck. Update it first.");
  if (path === "next") { apply(store, b); return; }
  if (path === "act") { seat.look(b.view, b.selected); seat.perform(b.name, b.args, String(b.actor ?? "You").slice(0, 40), false, true); return; }
  if (path === "setting") { if (SHARED.has(b.key)) store.setSetting(b.key, String(b.value)); return; }
  void seat.routes[`POST /api/${path}`](b);
}
