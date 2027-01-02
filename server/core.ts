/** What a window can ask of a record. The computer and the phone both answer with this, so they never differ. */
import { guessGroups, GROUPS, type GroupMap } from "../shared/groups.ts";
import { cleanLook, parseLook } from "../shared/look.ts";
import { cleanSight, parseSight } from "../shared/sight.ts";
import { merge } from "../shared/diff.ts";
import type { Check, Checks, NextAt, NextJob, NoteLine, View } from "../shared/types.ts";
import { ACTION, type Action, type Ctx, draft, type Result, SAVING } from "./actions.ts";
import { alike } from "./alike.ts";
import { type Topic, topics } from "./topics.ts";
import { fromBase64 } from "../shared/channel.ts";
import { lastImports, noteLinks, takeFile, takeOut } from "./importers.ts";
import { finding, mentions } from "./finding.ts";
import { type Ask, type Change, apply, closest, find, nexts, pairOf, related } from "./next.ts";
import { choose, marksOf, swings } from "./swings.ts";
import { type Reply, act, understand } from "./intent.ts";
import { pickup } from "./pickup.ts";
import { type Today, today } from "./today.ts";
import { type Ends, looseEnds } from "./ends.ts";
import { review, takeBack } from "./review.ts";
import { homeFor, warm } from "./organise.ts";
import { homes, moveHomes } from "./homes.ts";
import { takeRows } from "./rows.ts";
import type { Store } from "./store.ts";
import { tr } from "../shared/lang.ts";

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
  think?(a: Ask, at: { store: Store; change(c: Change): void; found(key: string): void; steps(at: NextAt): void }): { done: Promise<string>; stop(): void };
  /** Keeps checked notes until the person looked at them, also when the window closes in between. */
  holds?: boolean;
}

const HOME_VIEW: View = { screen: "brain", filter: {} };
const short = (e: any) => ({ ...e, text: e.text.length > 600 ? `${e.text.slice(0, 600)}…` : e.text });
export const idList = (v: unknown) => (Array.isArray(v) ? v : String(v ?? "").split(",")).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);

/** What an AI hands over, in the kinds the tool asks for: a year may come as a number, and nothing as null. */
function fitted(action: Action, args: any): any {
  if (!args || typeof args !== "object" || Array.isArray(args)) return {};
  return Object.fromEntries(Object.entries(args).filter(([, v]) => v !== null).map(([k, v]) => {
    const want = (action.props[k] as { type?: string } | undefined)?.type;
    if (want === "string" && typeof v === "object" && !(Array.isArray(v) && v.every((x) => typeof x === "string"))) throw new Error(`${action.name} takes "${k}" as plain text.`);
    if (want === "string") return [k, String(v)];
    if (want !== "number" || typeof v === "number") return [k, v];
    if (typeof v !== "string" || !v.trim() || !Number.isFinite(Number(v))) throw new Error(`${action.name} takes "${k}" as a number.`);
    return [k, Number(v)];
  }));
}

export function core(o: Options) {
  const { store, mine, send } = o;
  /** Only what goes into the person's own record is handed over to other devices. The sample stays where it is. */
  const keep = <T,>(path: string, body: unknown, run: () => T, into = store()) => (o.keep && into === mine ? o.keep(path, body, run) : run());
  const changed = () => send("changed", {});
  let view: View = { ...HOME_VIEW }, selected: number | undefined;
  /** What the chat changed while it answered, to be shown together. */
  let turn: { ids: number[]; by: string; more?: boolean } | null = null;
  /** The table that was asked for in this turn, and whether it is there yet. */
  let table: Record<string, any> | null = null, tabled = false;
  let pending: Reply["then"];
  /** How the window looked before each change the chat made to it, what that made of it, and the last change in the record then. "Undo" puts them back one by one. */
  let worn: { was: [string, string]; now: string; at: number }[] = [];
  const newest = () => store().get("SELECT id FROM changes WHERE undone = 0 ORDER BY id DESC LIMIT 1")?.id ?? 0;
  const looks = (): [string, string] => [JSON.stringify(parseLook(mine.setting("look", ""))), JSON.stringify(parseSight(mine.setting("sight", "")))];
  const ctx = (into = store(), actor = "You", asked = false): Ctx => ({ store: into, actor, view, selected, asked, dots: parseLook(mine.setting("look", "")).dotSize });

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

  const same = (a: unknown, b: unknown) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  /** Something the person did with a button, so it can be taken back from the message about it. */
  const did = (id?: number) => { if (id) send("change", { id, by: "You", summary: store().changes(1)[0]?.summary }); };
  const home = (by = "You") => send("change", { by, summary: tr("Saved in your own record"), own: true });
  /** Words written beside the sample, on their way to the person's own record: what only the sample has is left behind. */
  function taken(a: any) {
    const has = new Set(mine.notes().map((n) => n.title.toLowerCase())), folder = a.folder && mine.findFolder(String(a.folder), true)?.name;
    return {
      ...a, folder, folderId: undefined,
      ...(a.lines && { lines: a.lines.map((l: any) => ({ ...l, cites: [], text: String(l.text).replace(/\[\[([^\]]+)\]\]/g, (m, t) => (has.has(t.trim().toLowerCase()) ? m : t)) })) }),
    };
  }

  /** Every action goes through here, whoever asks: a click, a typed command, or an assistant over MCP. `sure` writes a checked note at once. */
  function perform(name: string, args: any, actor: string, asked = false, sure = false, stay = false): Result {
    const action = ACTION.get(name);
    if (!action) throw new Error(`There is no tool called ${name}.`);
    if (actor !== "You") args = fitted(action, args);
    for (const key of action.required ?? []) if (args?.[key] === undefined || args[key] === "") throw new Error(`${name} needs "${key}".`);
    // What is new and not the sample's belongs in the real record, even while the window shows the sample.
    const quiet = actor === "You" && !!args?.quiet, fresh = name === "remember" || name === SAVING || (name === "write_note" && !store().notes().some((n) => same(n.title, args.title)));
    const into = fresh ? mine : store(), away = into !== store();
    if (away && (actor === "You" || name === "write_note")) args = taken(args);
    if (away && name === "write_note") for (const want = String(args.title).trim(), n = { at: 2 }; mine.notes().some((x) => same(x.title, args.title)); n.at++) args = { ...args, title: `${want} ${n.at}` };
    if (asked && name === "stale_notes") checking = true;
    // Notes brought up to date are shown first, and written when the person says they look right.
    if (!sure && (name === "freshen_notes" || (actor !== "You" && (name === "review_note" || (name === "edit_note" && checking))))) {
      if (asked) checking = true;
      const held = checks(), made = draft(into, name, args ?? {}, actor, held);
      if (made && !made.length) return { chip: tr("Checking the notes"), text: tr("Every note is up to date.") };
      if (made) {
        const has = new Set(made.map((c) => c.id)), [one] = made;
        hold([...held.filter((c) => !has.has(c.id)), ...made]);
        if (actor !== "You") o.onActor?.(actor, tr("Checking {0}", one.title));
        return {
          chip: made.length > 1 ? tr("Checked {0} notes", made.length) : one.holds ? tr("{0} still holds", one.title) : tr("{0} updated", one.title),
          text: actor === "You" ? (made.length === 1 ? tr("I checked 1 note against your newest words. Look it over. Your notes change when you press “Everything looks right”.") : tr("I checked {0} notes against your newest words. Look them over. Your notes change when you press “Everything looks right”.", made.length))
            : `Noted. It is in the side window, and is written once the person presses "Everything looks right" there.${name === "edit_note" ? ` It would read:\n${store().open(one.after).map((l) => l.text).join("\n")}` : ""}`,
        };
      }
    }
    // Dots, unless the person themself named another way to draw it.
    if (asked && table && name === "table") args = { ...args, form: table.form };
    const go = () => action.run({ ...ctx(into, actor, asked || sure), ...(away && { view: HOME_VIEW, selected: undefined }) }, args ?? {});
    const last = worn.at(-1);
    if (name === "undo" && asked && last && last.at === newest() && last.now === looks().join("\n")) {
      const [look, sight] = last.was;
      worn.pop();
      wear(parseLook(look), parseSight(sight));
      return { chip: tr("Putting the look back"), undone: true, text: tr("It looks the way it did before.") };
    }
    const r = action.kind === "write" ? keep("act", { name, args, actor, ...(away ? { view: HOME_VIEW } : { view, selected }) }, go, into) : go();
    if (name === "undo" && r.chip === tr("Nothing to undo") && store() !== mine) r.text = tr("There is nothing left to undo in the sample. Open your own record to undo something there.");
    // What was typed in passing leaves the window where it is, and the line under it says what became of it.
    if (quiet) delete r.view;
    // The window can't show it there, and Undo would look for it in the sample.
    if (away) {
      const kept = !!r.changeId;
      delete r.view; delete r.changeId; delete r.id; delete r.folder;
      if (kept) r.text = actor === "You" ? tr("Saved in your own record. The window still shows the sample.") : `${r.text.replace(/\.$/, "")}, in the person's own record. The window still shows the sample.`;
      if ((r.own = kept) && name !== SAVING && !quiet) home(actor);
    }
    if (r.look || r.sight) {
      const was = looks();
      (o.wear ?? wear)(r.look, r.sight);
      // A window that keeps its look to itself has its own way back.
      if (asked && !o.wear && was.join("\n") !== looks().join("\n")) worn = [...worn.slice(-19), { was, now: looks().join("\n"), at: newest() }];
    }
    if (asked && name === "table" && r.view) tabled = true;
    // What is looked up for the answer afterwards leaves the table open.
    if (r.view && !stay && !(asked && table && tabled && name !== "table" && r.view.screen === "brain")) {
      const before = view;
      view = { ...view, ...r.view, entry: r.view.entry ?? (("entry" in r.view) ? undefined : view.entry), pickup: r.view.screen || r.view.filter ? r.view.pickup : view?.pickup, part: r.view.screen ? r.view.part : view?.part };
      if ("entry" in r.view) selected = r.view.entry;
      send("view", { view, before, by: actor, chip: r.chip, asked, wrote: action.kind === "write" });
    }
    if (r.year && !stay) send("year", { period: r.year, by: actor, asked });
    if (r.read?.length) send("lit", { ids: r.read.slice(0, 400), by: actor });
    if (action.kind === "write") {
      changed();
      if (asked && turn && r.changeId && into === store()) { turn.ids.push(r.changeId); turn.by = actor; turn.more ||= actor !== "You" || name !== "remember"; }
      if (!quiet && (r.changeId || r.undone)) send("change", { id: r.changeId, by: actor, asked, summary: r.changeId ? into.changes(1)[0]?.summary : r.text, undone: !!r.undone });
    }
    if (actor !== "You") o.onActor?.(actor, r.chip);
    return r;
  }

  // ---- plain commands ----

  /** A question waits for the very next thing that is said, and no longer. */
  const reads = (text: string) => { const was = pending; pending = undefined; return understand(text, ctx(), was); };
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
    if (n) send("review", { id, ids: t!.ids, by: t!.by, n, quiet: !t!.more });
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
  /** The same for as long as the brain is, so the window doesn't load it again for nothing. */
  const stamps = new WeakMap<object, string>(), boot = Date.now().toString(36); let stamped = 0;
  const stampOf = (b: object) => { if (!stamps.has(b)) stamps.set(b, `${boot}-${++stamped}`); return stamps.get(b)!; };
  /** The part of the window's state that comes from the record itself. */
  const state = () => {
    const s = store(), folders = s.folders();
    return { stamp: stampOf(s.brain()), ownCount: mine.count({}), folders, homes: homes(s, folders), notes: s.notes(), changes: s.changes(30), rules: s.rules(), view, groups: groups(), look: mine.setting("look", ""), sight: mine.setting("sight", ""), checks: checks() };
  };

  /** One page of the entries a filter leaves in. */
  function list(f: any, from: number) {
    if (f.ids) { const all = store().entries(f.ids.slice(-20000)).sort((x, y) => y.ts - x.ts); return { total: all.length, entries: all.slice(from, from + 60).map(short) }; }
    return { total: store().count(f), entries: store().list(f, 60, from).map(short) };
  }
  /** Entries elsewhere that share the rarest words. Nothing yet when the words are still being gathered after `ms`. */
  async function near(id: number, ms?: number) { const e = store().entry(id); return e ? (await related(store(), e, 6, ms))?.map(short) ?? null : []; }
  let linked: { of: unknown; map: Map<number, number[]> } | null = null;
  /** What an entry is connected to: notes it links to or is linked from, its place in the conversation, and the closest matches elsewhere. */
  async function kin(id: number): Promise<number[]> {
    const e = store().entry(id), now = store().brain();
    if (!e) return [];
    if (linked?.of !== now) linked = { of: now, map: noteLinks(store().files()) };
    const links = linked.map.get(id) ?? [], thread = e.threadId ? store().threadEntries(e.threadId).map((t) => t.id) : [], at = thread.indexOf(id);
    // A note's own links say it best. Only a note without any falls back on likeness.
    return [...new Set([...links, ...thread.slice(Math.max(0, at - 6), at + 8), ...(links.length ? [] : (await near(id, 9000) ?? []).map((x) => x.id))])].filter((x) => x !== id).slice(0, 80);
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

  let met: { of: unknown; at: string; is: Today | null } | null = null;
  /** What the column says on opening. Kept for ten minutes, while the record and its notes stay the same. */
  function morning(since: number) {
    const s = store(), now = Date.now(), of = s.brain(), at = `${since} ${Math.floor(now / 600_000)} ${s.notes().map((n) => (n.stale ? n.id : "")).join()}`;
    if (met?.of !== of || met.at !== at) met = { of, at, is: today(s, since, now, s !== mine) };
    return met.is;
  }
  let loose: { of: unknown; at: string; is: Ends } | null = null;
  /** What is still open. Looked up when somebody asks, and kept for as long as nothing changes. */
  function ends() {
    const s = store(), now = Date.now(), of = s.brain(), at = `${Math.floor(now / 600_000)} ${s.setting("ends", "")}`;
    if (loose?.of !== of || loose.at !== at) loose = { of, at, is: looseEnds(s, now) };
    return { open: loose.is.open.slice(0, 300), total: loose.is.open.length, found: loose.is.found.slice(0, 3) };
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
    keep("next", c, () => apply(s, c), s);
    // The window went to the sample, or came back from it, while an AI was at work: it shows what was found once the other record is open again.
    if (s !== store()) return;
    // That one was seen changes nothing else in the window, which asks for the list itself.
    if (c.do !== "saw" && !(c.do === "swing" && c.swing.do === "saw")) changed();
  }
  function begins(a: Ask) {
    if (!o.think) throw new Error(tr("There is no AI here to ask."));
    if (job) throw new Error(tr("Your AI is still busy with the last one."));
    const s = store();
    let stopped = false;
    job = { doing: a.doing, key: String(a.key ?? ""), ...(a.q && { q: a.q }) };
    const ends = (more: object) => { job = null; stopJob = () => {}; send("next", { job, ...more }); };
    const run = o.think(a, { store: s, change: (c) => { if (!stopped) link(s, c); }, found: (key) => { if (job && !stopped) { job = { ...job, doing: "tell", key }; send("next", { job, key }); } }, steps: (at) => { if (job && !stopped) { job = { ...job, ...at }; send("next", { job }); } } });
    stopJob = () => { stopped = true; run.stop(); ends({}); };
    send("next", { job });
    // Stopped, it was over at once, and another one may be at work by now.
    run.done.then((key) => { if (!stopped) ends(s === store() ? { key } : {}); }, (e) => { if (!stopped) ends({ error: (e as Error).message, signedOut: (e as { signedOut?: boolean }).signedOut ? (e as { who?: string }).who ?? "claude" : undefined, limit: (e as { limit?: string }).limit }); });
  }

  /** A number of the one record means something else in the other. */
  const here = (record?: string) => { if (record && record !== (store() === mine ? "mine" : "sample")) throw new Error(tr("That belongs to the other record.")); };

  const routes: Record<string, Route> = {
    "GET /api/next": async () => ({ ...(await nexts(store())), swings: swings(store()), job }),
    "POST /api/next/find": async (a) => { const s = store(), k = await find(s, a); link(s, { do: "put", link: k }); return { key: k.key }; },
    "POST /api/next/drop": (a) => { link(store(), { do: "hide", key: String(a.key) }); return {}; },
    "POST /api/next/seen": (a) => { link(store(), { do: "saw", key: String(a.key) }); return {}; },
    // A change of mind: that you saw it, and which of the two still counts.
    "POST /api/next/swing": (a) => {
      const key = String(a.key), pick = (["first", "newer", "both", "no", ""] as const).find((p) => p === a.pick);
      const swing = a.seen ? { do: "saw" as const, key } : pick === undefined ? null : choose(store(), key, pick);
      if (!swing) throw new Error(tr("That one is gone. Look again."));
      link(store(), { do: "swing", swing }); return {};
    },
    "POST /api/next/think": async (a) => { begins({ ...a, ...(a.key && { pair: await pairOf(store(), a.key) }) }); return {}; },
    "POST /api/next/stop": () => { stopJob(); return {}; },
    "GET /api/brain": () => store().brain(),
    "GET /api/entry": async (a) => {
      const e = store().entry(Number(a.id), true);
      if (!e) throw new Error(tr("That entry is gone."));
      const thread = e.threadId ? store().threadEntries(e.threadId) : [];
      const at = thread.findIndex((t) => t.id === e.id);
      return { entry: e, history: store().history(e.id), thread: thread.slice(Math.max(0, at - 6), at + 8), threadSize: thread.length, near: await near(e.id), marks: marksOf(store(), e.id) };
    },
    "GET /api/thread": (a) => {
      const s = store(), e = s.entry(Number(a.id), true);
      if (!e?.threadId) throw new Error(tr("That conversation is gone."));
      const ids = s.threadIds(e.threadId), n = Math.min(100, Math.max(1, +a.n || 60)), at = Math.max(0, ids.indexOf(e.id));
      const from = Math.max(0, Math.min(ids.length - 1, a.from === undefined ? at - 10 : +a.from || 0));
      return { title: e.threadTitle ?? "", size: ids.length, at, from, entries: s.entries(ids.slice(from, from + n)) };
    },
    /** Which messages of a conversation hold these words, by their place in it. */
    "POST /api/thread/find": (a) => {
      const e = store().entry(Number(a.id), true), q = String(a.q ?? "").trim().toLowerCase();
      return e?.threadId && q ? store().threadEntries(e.threadId).flatMap((x, i) => (x.text.toLowerCase().includes(q) ? [i] : [])) : [];
    },
    "GET /api/near": (a) => near(Number(a.id), 9000),
    /** Where words that are still being typed would go, and what was said before about the same. Nothing of it is kept. */
    "GET /api/hint": async (a) => {
      const s = store(), text = String(a.text ?? "").slice(0, 4000).trim();
      // Beside the sample it goes into the person's own record, and nothing of that is shown there.
      if (s !== mine) return { folder: null, close: null };
      if (!text) { void warm(s).then(() => closest(s, "")).catch(() => {}); return { folder: null, close: null }; }
      const at = homeFor(s, text), f = at && s.folders().find((x) => x.id === at), close = await closest(s, text);
      return { folder: f ? { id: f.id, name: f.name, color: f.color } : null, close };
    },
    "GET /api/kin": (a) => kin(Number(a.id)),
    "GET /api/ties": () => allTies(),
    "GET /api/topics": () => allTopics(),
    "GET /api/peek": (a) => { const e = store().entry(Number(a.id)); return e ? { ...e, text: e.text.slice(0, 260) } : null; },
    "GET /api/list": (a) => list(JSON.parse(a.filter ?? "{}"), +a.offset || 0),
    "GET /api/find": (a) => finding(store(), String(a.q ?? "").slice(0, 2000), !!a.lit, () => { const r = understand(String(a.q ?? ""), ctx()); return !r.guess || (!!r.steps.length && r.steps[0].call !== "show"); }, !a.typing),
    "GET /api/note": (a) => { const n = store().note(Number(a.id)); if (!n) throw new Error(tr("That note is gone.")); return { ...n, also: mentions(store(), n), cited: store().entries([...new Set(n.lines.flatMap((l) => l.cites))]).map(short) }; },
    "GET /api/pickup": (a) => pickup(store(), a.thread ? { thread: +a.thread } : { folder: +a.folder }),
    "GET /api/today": (a) => morning(Number(a.since) || 0),
    "GET /api/review": (a) => review(store(), idList(a.ids)),
    // The window sends back what it showed, because the notes may have been checked on another device.
    "POST /api/checks": (a) => { const done = settle((a.items ?? []) as Check[]); changed(); return done; },
    "GET /api/verify": () => store().verify(),

    "POST /api/act": (a) => perform(a.name, a.args, "You", false, false, !!a.stay),
    "POST /api/view": (a) => { if (!a.view) throw new Error(tr("That is not a view.")); view = a.view; selected = a.view.entry; return {}; },
    "POST /api/list": (a) => list(a.filter ?? {}, +a.offset || 0),
    "POST /api/review": (a) => {
      here(a.record);
      const back = keep("review", a, () => takeBack(store(), idList(a.ids), (a.undo ?? []).map(String)));
      changed();
      return { undone: back.length };
    },
    "POST /api/undo": (a) => { here(a.record); const u = keep("undo", a, () => store().undoLast(a.id)); changed(); if (u && !a.quiet) send("change", { by: "You", summary: u.said ?? tr("Taken back: {0}.", u.summary), undone: true }); return u ?? {}; },
    "POST /api/entry": (a) => {
      const s = store();
      const changeId = keep("entry", a, () => {
        if (a.do === "private") return s.change("You", a.on ? tr("Made an entry private") : tr("Made an entry readable again"), () => s.setPrivate(a.id, a.on)).changeId;
        if (a.do === "erase") s.erase(a.id);
        if (a.do === "untag") return s.change("You", tr("Removed the tag {0}", a.tag), () => s.tag([a.id], a.tag, false)).changeId;
        return a.do === "edit" ? s.change("You", tr("Reworded an entry"), () => s.editEntry(a.id, a.text, "You")).changeId : undefined;
      });
      changed();
      did(changeId);
      return { changeId };
    },
    "POST /api/note": (a) => {
      // A new note is the person's own. Only the sample's notes are changed in the sample.
      const s = a.id || a.drop ? store() : mine, own = s !== store();
      if (own) a = taken(a);
      const here = a.id && !a.drop ? s.noteRow(a.id) : undefined, now = here && { title: here.title as string, folderId: here.folder_id as number | null, lines: JSON.parse(here.lines) as NoteLine[] };
      // The note as it was before this edit goes along, so another device can tell whether it was changed there too.
      if (now) a.base ??= now;
      let n = { title: a.title as string, lines: a.lines as NoteLine[], folderId: a.folderId as number | null | undefined };
      const say = (l: NoteLine[]) => JSON.stringify(l.map((x) => x.text)), both = now && !here!.gone && say(now.lines) !== say(a.base.lines) && say(now.lines) !== say(n.lines);
      if (both) n = { ...n, lines: merge(a.base.lines as NoteLine[], n.lines, now.lines, (l) => l.text) };
      if (now && now.title !== a.base.title && n.title === a.base.title) n.title = now.title;
      if (now && now.folderId !== a.base.folderId && n.folderId === a.base.folderId) n.folderId = now.folderId;
      const links = now && now.title !== n.title ? s.note(a.id)?.backlinks.map((x) => x.id) ?? [] : [];
      const { out, changeId } = keep("note", a, () => s.change("You", a.drop ? tr("Removed the note {0}", a.title) : both ? tr("Put two edits of the note {0} together", n.title) : here?.gone ? tr("Brought back the note {0}", n.title) : here ? tr("Edited the note {0}", n.title) : tr("Wrote the note {0}", n.title),
        () => (a.drop ? s.dropNote(a.id) : s.saveNote({ id: a.id, title: n.title, lines: n.lines, folderId: n.folderId && s.live(n.folderId), by: "You" }))), s);
      changed();
      if (own) home(); else if (a.drop) did(changeId);
      // With another note of the old title the links stayed where they were.
      return own ? { own } : { id: out, changeId, links: links.length ? s.note(a.id)!.backlinks.map((n) => n.id).filter((n) => links.includes(n)) : links };
    },
    "POST /api/folder": (a) => { const s = store(); const { changeId } = keep("folder", a, () => s.change("You", tr("Changed a folder's colour"), () => s.recolorFolder(a.id, a.color))); changed(); did(changeId); return { changeId }; },
    "POST /api/group": (a) => {
      const s = store(), name = String(a.name ?? "").trim().slice(0, 40);
      const from = String(a.from ?? "").slice(0, 60);
      if (!name || !(from || s.folders().some((f) => f.id === a.id))) throw new Error(tr("Give the big folder a name."));
      let own: GroupMap = {};
      try { own = JSON.parse(s.setting("groups", "{}")); } catch { /* start afresh */ }
      keep("group", a, () => s.setSetting("groups", JSON.stringify({ ...own, [from ? `as:${from}` : a.id]: name })));
      changed();
      return {};
    },
    "GET /api/ends": () => ends(),
    "POST /api/homes": (a) => { const s = store(); keep("homes", a, () => moveHomes(s, a.homes)); changed(); return {}; },
    "GET /api/imports": () => lastImports(mine),
    "POST /api/import/out": (a) => { keep("import/out", a, () => takeOut(mine, a)); changed(); return {}; },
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
    reset() { view = { ...HOME_VIEW }; selected = undefined; pending = undefined; worn = []; turn = null; table = null; checking = false; },
    forget() { pending = undefined; },
  };
}
export type Core = ReturnType<typeof core>;

/** The changes that can be made on one device and done again on another. */
/** Settings that belong to the record and not to one screen. */
export const SHARED = new Set(["spaces"]);
const AGAIN = new Set(["act", "setting", "note", "entry", "folder", "group", "homes", "undo", "review", "rule/drop", "next", "import/out"]);
/** Puts what was changed on another device into what is here, name by name. Without `was` it can't tell, and takes theirs. */
function together(mine: string, was: string | undefined, here: string): string {
  if (was === undefined || here === was || !here) return mine;
  try {
    const m = JSON.parse(mine), w = JSON.parse(was || "{}"), h = JSON.parse(here), out = { ...h };
    for (const k of new Set([...Object.keys(m), ...Object.keys(w)])) if (JSON.stringify(m[k]) !== JSON.stringify(w[k])) { if (k in m) out[k] = m[k]; else delete out[k]; }
    return JSON.stringify(out);
  } catch { return mine; }
}
export function redo(seat: Core, store: Store, path: string, b: any, from = "another device"): [number, number][] | void {
  if (path === "rows") return takeRows(store, b, from);
  if (path === "file") { takeFile(store, String(b.name), fromBase64(b.bytes), b.ts); return; }
  if (!AGAIN.has(path)) throw new Error(tr("The other device has an older Mindspeck. Update it first."));
  if (path === "next") { apply(store, b); return; }
  if (path === "act") { seat.look(b.view, b.selected); seat.perform(b.name, b.args, String(b.actor ?? "You").slice(0, 40), false, true); return; }
  if (path === "setting") { if (SHARED.has(b.key)) store.setSetting(b.key, together(String(b.value), b.was, store.setting(b.key, ""))); return; }
  void seat.routes[`POST /api/${path}`](b);
}
