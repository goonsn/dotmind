/** Rows that changed outside the shared routes, such as chats that were brought in, on their way to the device with the main copy. */
import { createHash } from "node:crypto";
import { guessSpaces, type SpaceMap } from "../shared/spaces.ts";
import type { NoteLine } from "../shared/types.ts";
import { isLocal, rename } from "../shared/ids.ts";
import { type KeptEnds, keptEnds, takeEnds } from "./ends.ts";
import { type Import, alsoImports } from "./importers.ts";
import { type Saved, keptNext, movedNext, takeNext } from "./next.ts";
import { type Store, start } from "./store.ts";
import { type KeptSwing, keptSwings, renumbered, takeSwings } from "./swings.ts";

type Row = Record<string, any>;
type Pairs = [number, number][];
export interface Batch {
  folders?: Row[]; threads?: Row[]; entries?: Row[]; notes?: Row[]; rules?: Row[];
  /** The change it all belongs to, so it can be taken back as one. */
  change?: { id: number; actor: string; summary: string };
  gone?: number[];
  groups?: Record<string, string>;
  spaces?: SpaceMap;
  imports?: Import[];
  /** Changes of mind, and which side counts. */
  swings?: KeptSwing[];
  /** Loose ends that were put off or are none. */
  ends?: KeptEnds;
  /** Connections between projects, and what was said about them. */
  next?: Saved;
}
/** A file that was opened by hand may be anybody's, so it never takes anything away here. Counts what it would have. */
export interface ByHand { erased: number; both: number }

const many = (store: Store, table: string, ids: number[]) => ids.map((id) => store.get(`SELECT * FROM ${table} WHERE id = ?`, id)).filter((r): r is Row => !!r).map((r) => ({ ...r }));
/** Everything an entry said before, oldest first. */
const past = (store: Store, id: number) => store.all("SELECT text, editor, at FROM versions WHERE entry_id = ? AND text IS NOT NULL ORDER BY n", id).map((v) => [v.text, v.editor, v.at]);
/** What a forgotten entry once said, as sums. By these it is known on another device. */
const sums = (store: Store, id: number) => store.all("SELECT body_hash h FROM versions WHERE entry_id = ?", id).map((v) => v.h as string);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** What a note said before, oldest first and with what it says now at the end. */
const drafts = (store: Store, id: number) => store.all("SELECT title, lines, by, at FROM (SELECT * FROM note_versions WHERE note_id = ? ORDER BY id DESC LIMIT 40) ORDER BY id", id).map((r) => ({ ...r }));
const flat = (lines: string) => (JSON.parse(lines) as NoteLine[]).map((x) => x.text).join("\n");

/** Reads the rows that were touched, one batch for each change they belong to. */
export function gather(store: Store, touched: [string, number][]): Batch[] {
  const left = new Set(touched.map(([t, id]) => `${t}:${id}`)), out: Batch[] = [], first = new Map<string, Row>();
  const batch = (keys: string[], change?: Row) => {
    const ids = (t: string) => keys.filter((k) => k.startsWith(`${t}:`)).map((k) => +k.slice(t.length + 1)).sort((a, b) => a - b), threads = ids("threads");
    const b = { folders: many(store, "folders", ids("folders")), threads: many(store, "threads", threads), notes: many(store, "notes", ids("notes")), entries: many(store, "entries", ids("entries")).map((e) => (e.text ? e : { ...e, sums: sums(store, e.id) })), gone: threads.filter((t) => !store.threadRow(t)) };
    // Taking the change back must lead to what was there before it.
    if (!change) for (const t of ["folders", "threads", "entries", "notes"] as const) b[t] = b[t].map((r) => ({ ...r, ...first.get(`${t}:${r.id}`) }));
    if (Object.values(b).some((l) => l.length)) out.push({ ...b, ...(change && { change: { id: change.id, actor: change.actor, summary: change.summary } }) });
  };
  const done = new Set<string>();
  for (const c of many(store, "changes", touched.filter(([t, id]) => t === "changes" && isLocal(id)).map((x) => x[1]).sort((a, b) => a - b))) {
    const steps = (JSON.parse(c.undo) as any[]).map((u) => ("revert" in u ? { key: `entries:${u.revert}`, id: u.revert, before: { text: u.text } } : { key: `${u.table}:${u.id}`, id: u.id, before: u.before }));
    const own = [...new Set(steps.map((u) => u.key))].filter((k) => left.has(k)), made = new Set(steps.filter((u) => !u.before).map((u) => u.key));
    for (const u of steps) if (!made.has(u.key) && isLocal(u.id)) first.set(u.key, { ...u.before, ...first.get(u.key) });
    if (own.length) batch(own, c);
    // A row that was new before the change goes over by itself first.
    for (const k of own) if (made.has(k) || !isLocal(+k.split(":")[1])) done.add(k);
  }
  // What came in by itself goes first, since a change may file it.
  const changes = out.splice(0);
  batch([...left].filter((k) => !done.has(k)));
  return [...out, ...changes];
}

/** A whole record in pieces, for a device that had notes of its own before it joined. */
export function* everything(store: Store): Generator<Batch> {
  let groups: Record<string, string> = {}, spaces: SpaceMap | undefined;
  try { groups = JSON.parse(store.setting("groups", "{}")); } catch { /* none were made */ }
  try { spaces = JSON.parse(store.setting("spaces", "")); } catch { /* none were made */ }
  const folders = many(store, "folders", store.all("SELECT id FROM folders ORDER BY id").map((r) => r.id));
  if (folders.length) yield { folders, groups, ...(spaces && { spaces }) };
  const threads = store.all("SELECT * FROM threads ORDER BY id").map((r) => ({ ...r }));
  for (let i = 0; i < threads.length; i += 1000) yield { threads: threads.slice(i, i + 1000) };
  let entries: Row[] = [], size = 0;
  for (const { id } of store.all("SELECT id FROM entries ORDER BY id")) {
    const e: Row = { ...store.get("SELECT * FROM entries WHERE id = ?", id)! };
    if (!e.text) e.sums = sums(store, id); else if (e.version > 1) e.past = past(store, id);
    entries.push(e); size += e.text.length + 200;
    if (size > 900_000) { yield { entries }; entries = []; size = 0; }
  }
  if (entries.length) yield { entries };
  const notes = store.all("SELECT * FROM notes WHERE gone = 0 ORDER BY id").map((r) => ({ ...r, past: drafts(store, r.id) }));
  for (let i = 0; i < notes.length; i += 100) yield { notes: notes.slice(i, i + 100) };
  const rules = store.rules().map((r) => ({ kind: r.kind, value: r.value }));
  if (rules.length) yield { rules };
  const swings = keptSwings(store);
  if (swings.length) yield { swings };
  const ends = keptEnds(store), next = keptNext(store);
  if (ends) yield { ends };
  if (next) yield { next };
}

/** Gives rows new numbers, and everything that points at them. The maps are per table. */
export function renumber(store: Store, maps: Record<string, Map<number, number>>) {
  const to = (t: string, id: any) => (id == null ? id : maps[t]?.get(id) ?? id);
  const points: Record<string, Record<string, string>> = {
    folders: { merged_into: "folders" }, threads: { folder_id: "folders" }, entries: { thread_id: "threads", folder_id: "folders" },
    notes: { folder_id: "folders" }, versions: { entry_id: "entries" }, note_versions: { note_id: "notes" },
  };
  const lines = (text: string | null) => (text ? JSON.stringify((JSON.parse(text) as NoteLine[]).map((l) => ({ ...l, cites: (l.cites ?? []).map((c) => to("entries", c)) }))) : text);
  store.tx(() => {
    for (const [t, cols] of Object.entries(points)) for (const [c, of] of Object.entries(cols)) for (const [a, b] of maps[of] ?? []) store.run(`UPDATE ${t} SET ${c} = ? WHERE ${c} = ?`, b, a);
    for (const t of ["notes", "note_versions"]) for (const r of store.all(`SELECT id, lines FROM ${t}`)) { const now = lines(r.lines); if (now !== r.lines) store.run(`UPDATE ${t} SET lines = ? WHERE id = ?`, now, r.id); }
    for (const r of store.all("SELECT id, undo FROM changes")) {
      const undo = (JSON.parse(r.undo) as any[]).map((u) => ("revert" in u ? { ...u, revert: to("entries", u.revert) } : {
        ...u, id: to(u.table, u.id),
        before: u.before && Object.fromEntries(Object.entries(u.before).map(([k, v]) => [k, k === "lines" ? lines(v as string) : points[u.table]?.[k] ? to(points[u.table][k], v) : v])),
      }));
      store.run("UPDATE changes SET undo = ? WHERE id = ?", JSON.stringify(undo), r.id);
    }
    for (const r of store.all("SELECT id, value FROM rules WHERE kind = 'folder'")) store.run("UPDATE rules SET value = ? WHERE id = ?", String(to("folders", +r.value)), r.id);
    try { const g = JSON.parse(store.setting("groups", "")); store.setSetting("groups", JSON.stringify(Object.fromEntries(Object.entries(g).map(([k, v]) => [/^\d+$/.test(k) ? to("folders", +k) : k, v])))); } catch { /* none were made */ }
    try { const h = JSON.parse(store.setting("homes", "")); store.setSetting("homes", JSON.stringify(Object.fromEntries(Object.entries(h).map(([k, v]) => [to("folders", +k), v])))); } catch { /* not dealt yet */ }
    try { const s = JSON.parse(store.setting("spaces", "")); store.setSetting("spaces", JSON.stringify(Object.fromEntries(Object.entries(s).map(([k, l]) => [k, Array.isArray(l) ? l.map((id) => to("folders", id)) : l])))); } catch { /* none were made */ }
    try { const o = JSON.parse(store.setting("organised", "")); store.setSetting("organised", JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [to("folders", +k), to("entries", v)])))); } catch { /* never done */ }
    try { store.setSetting("next", JSON.stringify(movedNext(JSON.parse(store.setting("next", "")), to))); } catch { /* none were found */ }
    const end = (k: string) => k.replace(/^([en])(\d+)/, (_, t, n) => `${t}${to(t === "e" ? "entries" : "notes", +n)}`);
    try { const e = JSON.parse(store.setting("ends", "")); store.setSetting("ends", JSON.stringify({ later: Object.fromEntries(Object.entries(e.later).map(([k, v]) => [end(k), v])), no: e.no.map(end) })); } catch { /* nothing was put off */ }
    try { store.setSetting("swings", renumbered(store.setting("swings", ""), (id) => to("entries", id))); } catch { /* none were found */ }
    const index = () => {
      for (const [a, b] of maps.entries) {
        store.run("DELETE FROM entries_fts WHERE rowid = ?", a);
        const text = store.get("SELECT text FROM entries WHERE id = ?", a)?.text;
        if (text) store.run("INSERT INTO entries_fts(rowid, text) VALUES(?,?)", b, text);
      }
    };
    if (maps.entries?.size > 200) store.reindex(index); else if (maps.entries) index();
    for (const [t, m] of Object.entries(maps)) for (const [a, b] of m) store.run(`UPDATE ${t} SET id = ? WHERE id = ?`, b, a);
    if (maps.entries?.size) store.reseal(0);
  });
}

/** Puts them into this record, through the same doors as anything else. Gives back what each new row is called here. */
export function takeRows(store: Store, b: Batch, from: string, map = new Map<number, number>(), hand?: ByHand): Pairs {
  const is = (id: any): number | null => (id == null ? null : isLocal(id) ? map.get(id) ?? null : id);
  const put = () => {
    for (const f of b.folders ?? []) {
      if (isLocal(f.id)) {
        const there = store.folderNamed(f.name), id = store.makeFolder(f.name, f.by ?? "you");
        map.set(f.id, id);
        if (!there) store.recolorFolder(id, f.color);
      } else {
        const now = store.get("SELECT * FROM folders WHERE id = ?", f.id);
        if (now && now.name !== f.name) store.renameFolder(f.id, f.name);
        if (now && now.color !== f.color) store.recolorFolder(f.id, f.color);
      }
    }
    for (const f of (b.folders ?? []).filter((x) => x.merged_into)) {
      const a = is(f.id), to = is(f.merged_into);
      if (!a || !to || store.live(a) === store.live(to)) continue;
      // A folder that stands on its own here stays that way. What comes in goes where it belonged.
      if (isLocal(f.id) && store.get("SELECT 1 FROM entries WHERE folder_id = ? LIMIT 1", a)) map.set(f.id, store.live(to));
      else store.mergeFolders(a, store.live(to));
    }
    for (const t of b.threads ?? []) {
      const folder = is(t.folder_id);
      if (isLocal(t.id)) {
        const there = store.get("SELECT id FROM threads WHERE source = ? AND source_id = ?", t.source, t.source_id), id = store.thread(t.source, t.source_id, t.title ?? "");
        map.set(t.id, id);
        if (there) continue;
        if (folder || !t.auto) store.fileThread(id, folder, !!t.auto);
        if (!t.mine) store.setMine(id, false);
      } else {
        const now = store.threadRow(t.id);
        if (!now) continue;
        if (t.title && now.title !== t.title) store.titleThread(t.id, t.title);
        if (now.folder_id !== folder || now.auto !== t.auto) store.fileThread(t.id, folder, !!t.auto);
        if (now.mine !== t.mine) store.setMine(t.id, !!t.mine);
        if (now.source_id !== t.source_id) store.run("UPDATE OR IGNORE threads SET source_id = ? WHERE id = ?", t.source_id, t.id);
      }
    }
    for (const e of b.entries ?? []) takeEntry(e);
    // An older version may still call a chat by words that were hidden there.
    for (const e of b.entries ?? []) if (e.private && e.text && is(e.id)) store.hushTitle(is(e.id)!);
    for (const n of b.notes ?? []) takeNote(n);
    for (const r of b.rules ?? []) {
      const value = r.kind === "folder" ? String(is(+r.value) ?? "") : r.value;
      if (value && !store.rules().some((x) => x.kind === r.kind && x.value === value)) store.addRule(r.kind, value);
    }
    if (b.imports) alsoImports(store, b.imports);
    if (Array.isArray(b.swings)) takeSwings(store, b.swings, is);
    if (b.ends) takeEnds(store, b.ends, is);
    if (b.next) takeNext(store, b.next, is);
    if (b.groups) {
      let own: Record<string, string> = {};
      try { own = JSON.parse(store.setting("groups", "{}")); } catch { /* start afresh */ }
      const more = Object.entries(b.groups).map(([k, v]) => [/^\d+$/.test(k) ? String(is(+k) ?? "") : k, v]).filter(([k]) => k && !(k in own));
      if (more.length) store.setSetting("groups", JSON.stringify({ ...own, ...Object.fromEntries(more) }));
    }
    if (b.spaces) {
      let own: SpaceMap;
      try { own = JSON.parse(store.setting("spaces", "")); } catch { own = guessSpaces(store.folders()); }
      // Older versions left their own numbers here, which would be other projects.
      for (const [k, list] of Object.entries(b.spaces)) if (Array.isArray(list)) own[k] = [...new Set([...(own[k] ?? []), ...list.flatMap((id) => (isLocal(id) ? is(id) : null) ?? [])])];
      store.setSetting("spaces", JSON.stringify(own));
    }
    for (const id of b.gone ?? []) if (!isLocal(id) && !store.get("SELECT 1 FROM entries WHERE thread_id = ? LIMIT 1", id)) store.run("DELETE FROM threads WHERE id = ?", id);
  };

  /** Whether an entry here ever said one of these. */
  const said = (id: number, any: Set<string>) => sums(store, id).some((h) => any.has(h));
  const every = (e: Row) => new Set<string>([...(e.sums ?? []), ...(e.past ?? []).map((p: [string]) => sha(p[0])), ...(e.text ? [sha(e.text)] : [])]);
  /** One without a number of its own is known by its time and by anything it ever said, also when that was forgotten here. */
  function twin(e: Row) {
    const same = e.text && store.get("SELECT * FROM entries WHERE ts = ? AND source = ? AND source_id IS NULL AND text = ?", e.ts, e.source, e.text);
    if (same) return same;
    const any = every(e);
    return store.all("SELECT * FROM entries WHERE ts = ? AND source = ? AND source_id IS NULL", e.ts, e.source).find((x) => said(x.id, any));
  }
  /** Two files can have the same name and nothing else in common, so there the words must have been the same once. */
  function find(e: Row) {
    if (!e.source_id) return twin(e);
    const by = (id: string) => store.get("SELECT * FROM entries WHERE source = ? AND source_id = ?", e.source, id), there = by(e.source_id);
    if (!there || !["file", "folder"].includes(e.source) || said(there.id, every(e))) return there;
    if (!e.text) return;
    e.source_id = `${e.source_id}#~${sha(e.past?.[0]?.[0] ?? e.text).slice(0, 10)}`;
    return by(e.source_id);
  }
  /** Both were reworded on their own: the last wording counts, and the other one stays in the history. */
  function reworded(e: Row, now: Row) {
    if (now.text === e.text || said(now.id, new Set([sha(e.text)]))) return;
    const ours = e.past?.some((p: [string]) => p[0] === now.text), at = (e.past?.at(-1)?.[2] ?? e.added) as number;
    if (!ours && hand) hand.both++;
    store.editEntry(now.id, e.text, e.author);
    if (!ours && at < store.get("SELECT MAX(at) n FROM versions WHERE entry_id = ? AND text = ?", now.id, now.text)!.n) store.editEntry(now.id, now.text, now.author);
  }
  function takeEntry(e: Row) {
    const folder = is(e.folder_id), tags = String(e.tags || "").split(",").filter(Boolean);
    const now = isLocal(e.id) ? find(e) : store.get("SELECT * FROM entries WHERE id = ?", e.id);
    if (now) {
      map.set(e.id, now.id);
      // Forgotten or private on one of them means so on both.
      if (!e.text) {
        if (!now.text) return;
        // A number alone is not enough: a restored copy may have given it to something else.
        if (hand) hand.erased++; else if (e.sums?.length ? said(now.id, new Set(e.sums)) : !isLocal(e.id) || (!e.sums && e.source !== "file")) store.erase(now.id);
        return;
      }
      if (!now.text) return;
      if (now.private === 2 && isLocal(e.id) && !e.private) store.setPrivate(now.id, false);
      if (isLocal(e.id)) reworded(e, now); else if (now.text !== e.text) store.editEntry(now.id, e.text, e.author);
      if (e.private === 1 && !now.private) store.setPrivate(now.id, true);
      if (isLocal(e.id)) return;
      if (!e.private && now.private) store.setPrivate(now.id, false);
      if (now.folder_id !== folder) store.file([now.id], folder);
      if (now.tags !== e.tags) { const had = now.tags.split(",").filter(Boolean); tags.filter((t) => !had.includes(t)).forEach((t) => store.tag([now.id], t)); had.filter((t: string) => !tags.includes(t)).forEach((t: string) => store.tag([now.id], t, false)); }
      if (now.speaker !== e.speaker || now.author !== e.author || now.thread_id !== is(e.thread_id) || now.source_id !== e.source_id || now.ts !== e.ts) {
        store.run("UPDATE OR IGNORE entries SET speaker = ?, author = ?, thread_id = ?, source_id = ?, ts = ? WHERE id = ?", e.speaker, e.author, is(e.thread_id), e.source_id, e.ts, now.id);
      }
      return;
    }
    if (!isLocal(e.id)) return;
    if (!e.text) { const id = hand ? null : store.bury(e, e.sums ?? []); if (id) map.set(e.id, id); return; }
    const was: [string, string, number][] = e.past?.length ? e.past : [[e.text, e.author, e.added]];
    const r = store.add({ source: e.source, sourceId: e.source_id ?? undefined, threadId: is(e.thread_id), kind: e.kind, speaker: e.speaker, author: e.author, ts: e.ts, text: was[0][0], folderId: folder, tags, kept: true });
    if (!r) return;
    map.set(e.id, r.id);
    for (const [text, by] of was.slice(1)) store.editEntry(r.id, text, by);
    if (e.private) store.run("UPDATE entries SET private = ? WHERE id = ?", e.private === 2 ? 2 : 1, r.id);
    store.run("UPDATE entries SET added = ? WHERE id = ?", e.added, r.id);
  }
  function takeNote(n: Row) {
    const lines = JSON.parse(rename(n.lines, (id) => map.get(id))) as NoteLine[], folderId = is(n.folder_id);
    if (!isLocal(n.id)) {
      const now = store.get("SELECT * FROM notes WHERE id = ?", n.id);
      if (!now) return;
      if (n.gone) { if (!now.gone) store.dropNote(n.id); return; }
      if (now.title !== n.title || now.lines !== n.lines || now.folder_id !== folderId) store.saveNote({ id: n.id, title: n.title, lines, folderId, by: n.by });
      else if (now.reviewed < n.reviewed) store.holdNote(n.id);
      return;
    }
    if (n.gone) return;
    // Removed here after it had said this, so it stays removed. A file you open yourself may bring it back.
    if (!hand) for (const x of store.all("SELECT id FROM notes WHERE gone = 1 AND created = ?", n.created)) if (store.all("SELECT lines FROM note_versions WHERE note_id = ?", x.id).some((v) => flat(v.lines) === flat(n.lines))) { map.set(n.id, x.id); return; }
    const past = (n.past ?? []).map((p: Row) => ({ ...p, lines: rename(p.lines, (id) => map.get(id)) })) as Row[], text = flat(n.lines), other = `${start(n.title, 90)} (${from})`, low = (t: string) => t.toLowerCase();
    const there = store.all("SELECT * FROM notes WHERE gone = 0 AND (created = ? OR lower(title) IN (lower(?), lower(?)))", n.created, n.title, other), titled = there.filter((x) => low(x.title) === low(n.title));
    // The same note, carried over before: the newer one is kept, and what it said earlier stays in its history.
    for (const x of there.sort((p, q) => +(low(q.title) === low(n.title)) - +(low(p.title) === low(n.title)))) {
      const here = flat(x.lines);
      if (here === text && (low(x.title) === low(n.title) || x.title === other)) { map.set(n.id, x.id); return; }
      if (x.created !== n.created) continue;
      const had = store.all("SELECT lines FROM note_versions WHERE note_id = ?", x.id).map((v) => flat(v.lines)), older = had.includes(text), newer = past.some((p) => flat(p.lines) === here);
      if (!older && !newer) continue;
      map.set(n.id, x.id);
      if (newer && (!older || n.updated > x.updated)) {
        for (const p of past.slice(0, -1)) if (!had.includes(flat(p.lines))) store.run("INSERT INTO note_versions(note_id, title, lines, by, at) VALUES(?,?,?,?,?)", x.id, p.title, p.lines, p.by, p.at);
        store.saveNote({ id: x.id, title: x.title === other ? other : n.title, lines, folderId: folderId ?? x.folder_id, by: n.by, at: n.updated });
      }
      return;
    }
    const id = store.saveNote({ title: titled.length ? other : n.title, lines, folderId, by: n.by, at: n.updated });
    store.run("UPDATE notes SET created = ?, reviewed = ? WHERE id = ?", n.created, n.reviewed, id);
    if (past.length > 1) {
      store.run("DELETE FROM note_versions WHERE note_id = ?", id);
      for (const p of past) store.run("INSERT INTO note_versions(note_id, title, lines, by, at) VALUES(?,?,?,?,?)", id, p.title, p.lines, p.by, p.at);
    }
    map.set(n.id, id);
  }

  store.tx(() => { if (b.change) map.set(b.change.id, store.change(b.change.actor, b.change.summary, put).changeId); else put(); });
  return [...map].filter(([a, to]) => isLocal(a) && a !== to);
}
