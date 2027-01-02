import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative } from "node:path";
import type { Speaker } from "../shared/types.ts";
import { type Paper, NOTES, SKIP, decode, front, noteOf, pieces, related, tidyName, titleOf } from "./papers.ts";
import { clean, type Store } from "./store.ts";
import { guessTags } from "./words.ts";
import { tr } from "../shared/lang.ts";

/** Every file of these kinds. Places that could not be opened are written down in `blind`, and never stop the rest. */
export function findFiles(dir: string, ext: string[], depth = 24, blind: string[] = []): string[] {
  const out: string[] = [];
  let all;
  try { all = readdirSync(dir, { withFileTypes: true }); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") blind.push(dir); return out; }
  for (const d of all) {
    if (SKIP.test(d.name)) continue;
    const p = join(dir, d.name);
    if (d.isDirectory()) { if (depth > 0) out.push(...findFiles(p, ext, depth - 1, blind)); else blind.push(p); }
    else if (ext.includes(extname(d.name).toLowerCase())) out.push(p);
  }
  return out;
}

export const pretty = (dir: string) => {
  const s = dir.replace(/[-_\s]+/g, " ").trim();
  return !s ? dir : s === s.toLowerCase() ? s[0].toUpperCase() + s.slice(1) : s;
};

/** Directories that hold projects rather than being one. */
const SHELF = /^(?:\d+[\s._-]*)?(?:projects?|areas?|parts|notes|vault|docs|archives?)$/i;
/** A vault's directories become its folders. Under "Projects", each project is its own. */
const vaultFolder = (root: string, dirs: string[], title: string) => dirs.find((d) => !SHELF.test(d)) ?? (dirs.some((d) => /projects?$/i.test(d)) ? title : root);
/** Where a note goes: a folder that shares its name or its directory's name, if one is already there, else one made from its place. */
export function noteFolder(store: Store, known: ReturnType<Store["folders"]>, root: string, dirs: string[], title: string): number | null {
  const names = dirs.map(tidyName), there = [title, ...names.toReversed()].map((n) => known.find((k) => [k.name, ...k.aliases].some((x) => x.toLowerCase() === pretty(n).toLowerCase()))).find(Boolean);
  const name = there?.name ?? vaultFolder(root, names, title);
  return name ? store.makeFolder(name, "Mindspeck") : null;
}

export interface FollowedFolder { path: string; whose: Speaker }
export interface Place extends FollowedFolder { /** It isn't there any more. */ gone?: boolean; /** What in it can't be read. */ blind?: string[]; /** Notes that were in it and no longer are. */ missing?: number }
interface Seen { gone: boolean; blind: string[]; missing: string[]; next: number }
const seen = new WeakMap<Store, Map<string, Seen>>();
const WINDOWS = process.platform === "win32";
/** Windows doesn't tell big letters from small ones in a path. */
const plain = (p: string) => (WINDOWS ? p.toLowerCase() : p).replace(/[\\/]+$/, "");
export const samePath = (a: string, b: string) => plain(a) === plain(b);
const keyOf = (p: string) => (WINDOWS ? p.toLowerCase() : p);

export const followed = (store: Store): FollowedFolder[] => JSON.parse(store.setting("follow", "[]"));
/** The next look goes through the whole folder again. */
export const lookAgain = (store: Store, path: string) => { seen.get(store)?.delete(path); };
export function places(store: Store): Place[] {
  return followed(store).map((f) => {
    const s = seen.get(store)?.get(f.path);
    return { ...f, ...(s?.gone && { gone: true }), ...(s?.blind.length && { blind: s.blind.map((p) => relative(f.path, p) || p) }), ...(s?.missing.length && { missing: s.missing.length }) };
  });
}
/** What to do with notes that were deleted or moved out of their folder: keep them as they are, or hide them. */
export function settleGone(store: Store, path: string, hide: boolean) {
  const all = seen.get(store)?.get(path)?.missing ?? [];
  store.tx(() => {
    if (hide) store.change("You", all.length === 1 ? tr("Hid {0} note that is no longer in {1}", 1, basename(path)) : tr("Hid {0} notes that are no longer in {1}", all.length, basename(path)), () => all.forEach((p) => entriesOf(store, p).forEach((e) => store.setPrivate(e.id, true))));
    for (const p of all) store.run("DELETE FROM cursors WHERE path = ?", p);
  });
  lookAgain(store, path);
}

/** A folder that lies somewhere else now goes on there, if it holds at least one of the notes that were in it. */
export function moveFolder(store: Store, from: string, to: string) {
  const under = (p: string) => p.replace(/[\\/]+$/, "") + (p.includes("\\") ? "\\" : "/"), a = under(from), b = under(to);
  if (!store.all("SELECT path FROM cursors WHERE substr(path, 1, ?) = ?", a.length, a).some((c) => existsSync(b + c.path.slice(a.length)))) return;
  store.tx(() => {
    store.run("UPDATE OR IGNORE entries SET source_id = ? || substr(source_id, ?) WHERE source = 'folder' AND substr(source_id, 1, ?) = ?", b, a.length + 1, a.length, a);
    store.run("UPDATE OR IGNORE cursors SET path = ? || substr(path, ?) WHERE substr(path, 1, ?) = ?", b, a.length + 1, a.length, a);
  });
}

/** A note's entry, and the further ones of a very long note. */
const entriesOf = (store: Store, path: string) => store.all("SELECT id, source_id s, text, author, folder_id f, private p FROM entries WHERE source = 'folder' AND (source_id = ? OR substr(source_id, 1, ?) = ?) ORDER BY id", path, path.length + 1, `${path}#`).filter((e) => e.s === path || /^#\d+$/.test(e.s.slice(path.length)));
const placeOf = (f: FollowedFolder, path: string) => ({ root: basename(f.path), dirs: relative(f.path, path).replaceAll("\\", "/").split("/").slice(0, -1) });

function readNote(path: string): { raw: string; note: Paper; mtime: number } {
  const st = statSync(path), raw = decode(readFileSync(path));
  return { raw, note: noteOf(path, raw, Math.min(st.birthtimeMs || st.mtimeMs, st.mtimeMs)), mtime: st.mtimeMs };
}
export interface Fresh { threads: Set<number>; ids: Set<number> }
type Known = { list: ReturnType<Store["folders"]> | null };
function takeNote(store: Store, f: FollowedFolder, path: string, known: Known, fresh: Fresh): number {
  const { note, mtime } = readNote(path);
  let kept = 0;
  store.tx(() => {
    const { root, dirs } = placeOf(f, path), there = entriesOf(store, path);
    let folderId = there[0]?.f ?? null;
    if (note.body && !there.length) {
      known.list ??= store.folders();
      const id = noteFolder(store, known.list, root, dirs, note.title);
      if (id && !known.list.some((k) => k.id === id)) known.list = null;
      folderId = id;
    }
    const all = note.body ? pieces(`${note.title}\n\n${note.body}`, note.title) : [];
    // A very long note that got shorter leaves its last pieces without anything to say.
    if (all.length) for (const e of there) if (Number(e.s.slice(path.length + 1)) > all.length) store.setAside(e.id);
    all.forEach((text, i) => {
      const r = store.add({
        source: "folder", sourceId: i ? `${path}#${i + 1}` : path, kind: "file", speaker: f.whose, author: f.whose === "me" ? "You" : f.whose === "ai" ? "Assistant" : "Someone else",
        ts: note.ts, text, folderId, ...(note.tags.length && { tags: [...new Set([...guessTags(text), ...note.tags])] }),
      });
      if (r?.fresh) { kept++; fresh.ids.add(r.id); }
    });
    store.setCursor(path, 0, mtime, {});
  });
  return kept;
}

const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const bare = (t: string) => t.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
/** What older versions made of a note, which is what an erased one can only be told by. */
const before = (raw: string) => raw.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, "").replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, to, as) => as ?? to).trim();
/**
 * Notes that got another name or place. Each path that is gone is held against the paths that are new, by what the notes
 * say. The entry then goes on under the new path, with everything that was done to it here.
 */
function follow(store: Store, f: FollowedFolder, gone: string[], fresh: string[]): string[] {
  const read = fresh.flatMap((path) => { try { return [{ path, ...readNote(path) }]; } catch { return []; } }).filter((n) => n.note.body), free = new Set(read);
  const byText = new Map<string, typeof read>(), byName = new Map<string, typeof read>();
  const put = (m: typeof byText, k: string, n: (typeof read)[number]) => (m.has(k) ? m.get(k)!.push(n) : m.set(k, [n]));
  for (const n of read) { put(byText, bare(n.note.body), n); put(byName, keyOf(basename(n.path)), n); }
  const pick = (all: typeof read | undefined, path: string, fits = (_: (typeof read)[number]) => true) => {
    const ok = (all ?? []).filter((n) => free.has(n) && fits(n));
    return ok.find((n) => samePath(basename(n.path), basename(path))) ?? ok[0];
  };
  const left: string[] = [], moves: { from: string; to: (typeof read)[number]; e: ReturnType<typeof entriesOf>; same: boolean }[] = [];
  for (const from of gone) {
    const e = entriesOf(store, from), first = e.find((x) => x.s === from);
    if (!first) { store.run("DELETE FROM cursors WHERE path = ?", from); continue; }
    const name = titleOf(from), cut = first.text.indexOf("\n\n"), body = cut < 0 ? "" : first.text.slice(cut + 2), text = bare(body), title = bare(name);
    const hashes = new Set(store.all("SELECT body_hash h FROM versions WHERE entry_id = ?", first.id).map((v) => v.h)), was = (t: string) => hashes.has(sha(clean(`${name}\n\n${t}`)));
    let to = text ? pick(byText.get(text) ?? (text.startsWith(title) ? byText.get(text.slice(title.length)) : undefined), from) : undefined, same = !!to;
    // Reworded or erased here: what it said when it came in is still known.
    if (!to && (!first.text || hashes.size > 1)) same = !!(to = pick(read, from, (n) => was(n.note.body) || was(before(n.raw))));
    // Moved and changed at once.
    if (!to && text) to = pick(byName.get(keyOf(basename(from))), from, (n) => related(body, n.note.body));
    if (!to) { left.push(from); continue; }
    free.delete(to); moves.push({ from, to, e, same });
  }
  if (moves.length) store.tx(() => {
    // A folder whose every note went to one new place was renamed itself.
    const known = store.folders(), at = (id: number | null) => known.find((k) => k.id === (id && store.live(id)));
    const madeAs = (path: string, title: string, id: number | null) => { const { root, dirs } = placeOf(f, path), names = dirs.map(tidyName), k = at(id); return !!k && [title, ...names, vaultFolder(root, names, title)].some((n) => [k.name, ...k.aliases].some((x) => x.toLowerCase() === pretty(n).toLowerCase() || x.toLowerCase() === n.toLowerCase())); };
    for (const id of new Set(moves.map((m) => m.e[0].f as number | null))) {
      const all = moves.filter((m) => m.e[0].f === id), k = at(id);
      const goes = new Set(all.map((m) => { const { root, dirs } = placeOf(f, m.to.path); return vaultFolder(root, dirs.map(tidyName), m.to.note.title); })), [name] = goes;
      const own = all.filter((m) => madeAs(m.from, titleOf(m.from), id));
      if (k && goes.size === 1 && own.length === all.length && k.count <= all.reduce((n, m) => n + m.e.filter((x) => !x.p).length, 0) && !known.some((x) => [x.name, ...x.aliases].some((y) => y.toLowerCase() === name.toLowerCase())) && !own.some((m) => !placeOf(f, m.from).dirs.length)) {
        // Somebody's own name for it stays.
        if (own.some((m) => { const { root, dirs } = placeOf(f, m.from); return pretty(k.name).toLowerCase() === pretty(vaultFolder(root, dirs.map(tidyName), titleOf(m.from))).toLowerCase(); })) store.renameFolder(k.id, name, false);
        continue;
      }
      for (const m of own) { const { root, dirs } = placeOf(f, m.to.path), to = noteFolder(store, known, root, dirs, m.to.note.title); if (to && to !== id) store.file(m.e.map((x) => x.id), to); }
    }
    for (const { from, to, e, same } of moves) {
      const old = titleOf(from);
      for (const x of e) {
        store.run("UPDATE OR IGNORE entries SET source_id = ? WHERE id = ?", to.path + x.s.slice(from.length), x.id);
        if (x.s === from && x.text.startsWith(`${old}\n\n`) && to.note.title !== old) store.editEntry(x.id, to.note.title + x.text.slice(old.length), x.author);
      }
      store.run("DELETE FROM cursors WHERE path = ?", from);
      store.setCursor(to.path, 0, same ? to.mtime : 0, {});
    }
  });
  return left;
}

export interface Job { source: string; path: string; mtime: number; read: () => Promise<number> | number }
/** What there is to read in a followed folder. Notes that were moved are followed to where they are now. */
export function lookInto(store: Store, f: FollowedFolder, known: Known, fresh: Fresh): Job[] {
  if (!seen.has(store)) seen.set(store, new Map());
  const was = seen.get(store)!.get(f.path), start = Date.now();
  if (was && start < was.next) return [];
  const now: Seen = { gone: !existsSync(f.path), blind: [], missing: [], next: 0 };
  seen.get(store)!.set(f.path, now);
  if (now.gone) return [];
  const under = f.path.replace(/[\\/]+$/, "") + (f.path.includes("\\") ? "\\" : "/");
  const had = new Map(store.all(`SELECT path, mtime FROM cursors WHERE substr(path, 1, ?) = ?${WINDOWS ? " COLLATE NOCASE" : ""}`, under.length, under).map((c) => [keyOf(c.path), { path: c.path as string, mtime: c.mtime as number }]));
  const files = findFiles(f.path, NOTES, 24, now.blind), jobs: Job[] = [], news: string[] = [], there = new Set<string>();
  let waits = false;
  for (const p of files) {
    const c = had.get(keyOf(p)), path = c?.path ?? p;
    there.add(keyOf(p));
    let mtime: number;
    try { mtime = statSync(p).mtimeMs; } catch { now.blind.push(p); continue; }
    if (c?.mtime === mtime) continue;
    // One that is being written is left until it has been still for a minute, and has its name.
    const still = start - mtime;
    if (had.size && still >= 0 && still < 60_000) { waits ||= !c; continue; }
    if (!c) news.push(path);
    jobs.push({ source: "folder", path, mtime, read: () => { try { return takeNote(store, f, path, known, fresh); } catch (e) { now.blind.push(path); throw e; } } });
  }
  let moved = false;
  if (!now.blind.length) {
    const gone = [...had].filter(([k]) => !there.has(k)).map(([, c]) => c.path);
    const left = gone.length ? follow(store, f, gone, news) : [];
    moved = left.length < gone.length;
    if (moved) known.list = null;
    // A new one that is still being written may be the one that is missed.
    if (!waits) now.missing = left.filter((p) => entriesOf(store, p).some((e) => !e.p && e.text));
  }
  // A folder with thousands of notes takes a while to go through, so that is done less often.
  const took = Date.now() - start;
  if (files.length > 1000 && took > 100) now.next = Date.now() + took * 50;
  return moved ? jobs.filter((j) => store.cursor(j.path)?.mtime !== j.mtime) : jobs;
}
