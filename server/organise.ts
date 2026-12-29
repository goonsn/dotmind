import type { Folder } from "../shared/types.ts";
import type { Store } from "./store.ts";
import { terms, words } from "./words.ts";

/** Changes once a folder has another name or a good deal more or less in it. */
const looks = (f: Folder) => [f.id, f.name, ...f.aliases, Math.round(Math.log2(f.count + 1) * 4)].join();
const bagged = new WeakMap<Store, Map<number, { look: string; bag: Map<string, number> }>>();
/** The words of one folder. Reading them is the slow part, so a folder that changed doesn't make the others wait. */
function bagOf(store: Store, f: Folder): Map<string, number> {
  let all = bagged.get(store);
  if (!all) bagged.set(store, (all = new Map()));
  const had = all.get(f.id), look = looks(f);
  if (had?.look === look) return had.bag;
  const bag = new Map<string, number>();
  for (const e of store.list({ folders: [f.id] }, 400)) for (const t of new Set(terms(e.text.slice(0, 1500)))) bag.set(t, (bag.get(t) ?? 0) + 1);
  for (const t of [f.name, ...f.aliases].flatMap(terms)) bag.set(t, (bag.get(t) ?? 0) + 25);
  all.set(f.id, { look, bag });
  return bag;
}

/** Filing without any AI: each folder is described by its own words, and a thread goes where its words fit best. */
export class Filer {
  private weights = new Map<number, Map<string, number>>();
  private idf = new Map<string, number>();

  constructor(store: Store) {
    const bags = new Map<number, Map<string, number>>();
    for (const f of store.folders()) { const bag = bagOf(store, f); if (bag.size) bags.set(f.id, bag); }
    const df = new Map<string, number>();
    for (const bag of bags.values()) for (const t of bag.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    for (const [t, n] of df) this.idf.set(t, Math.log((bags.size + 1) / n));
    for (const [id, bag] of bags) {
      const w = new Map([...bag].map(([t, n]) => [t, Math.log(1 + n) * this.idf.get(t)!] as const));
      const norm = Math.hypot(...w.values()) || 1;
      this.weights.set(id, new Map([...w].map(([t, v]) => [t, v / norm] as const)));
    }
  }

  /** Null when no folder is a clear fit. A wrong folder is worse than none. */
  guess(text: string): number | null {
    const bag = new Set(terms(text.slice(0, 4000)));
    const mine = [...bag].map((t) => [t, this.idf.get(t) ?? 0] as const);
    const norm = Math.hypot(...mine.map((m) => m[1])) || 1;
    const scores = [...this.weights].map(([id, w]) => {
      let s = 0;
      let hits = 0;
      for (const [t, v] of mine) { const x = w.get(t); if (x && v) { s += x * v; hits++; } }
      return { id, s: s / norm, hits };
    }).sort((a, b) => b.s - a.s);
    const [a, b] = scores;
    // A few words fit somewhere by chance, so they have to fit better.
    return a && a.hits >= 2 && a.s > (words(text).length < 15 ? 0.15 : 0.09) && a.s > (b?.s ?? 0) * 1.35 ? a.id : null;
  }
}

const filers = new WeakMap<Store, { key: string; filer: Filer }>();
/** Reading the words of every folder takes a while, so it is done again only once the folders have changed a good deal. */
function filerOf(store: Store): Filer | null {
  const all = store.folders(), key = all.map(looks).join("|");
  if (!all.length) return null;
  if (filers.get(store)?.key !== key) filers.set(store, { key, filer: new Filer(store) });
  return filers.get(store)!.filer;
}
/** Where words that are not kept yet would go, by the same rules as when they are. */
export const homeFor = (store: Store, text: string): number | null => filerOf(store)?.guess(text) ?? null;
/** Reads the folders one by one, with room for other work in between, so the first guess comes at once. */
export async function warm(store: Store) {
  for (const f of store.folders()) { bagOf(store, f); await new Promise<void>((r) => setImmediate(r)); }
  filerOf(store);
}

/** Files loose threads into folders that already exist. Returns how many entries moved. */
export function fileLoose(store: Store): number {
  let moved = 0;
  store.tx(() => {
    const all = loose(store).filter((g) => !g.held), filer = all.length ? filerOf(store) : null;
    for (const { threadId, ids, text } of filer ? all : []) {
      const f = filer!.guess(text);
      if (!f) continue;
      if (threadId) store.fileThread(threadId, f, true); else store.file(ids, f);
      moved += ids.length;
    }
  });
  return moved;
}

/** The same for what just came in, and nothing else: what was left unsorted before stays where it is. */
export function fileNew(store: Store, threads: Iterable<number>, ids: Iterable<number> = []) {
  store.tx(() => {
    const free = [...threads].map((id) => store.threadRow(id)!).filter((t) => t?.auto && t.mine && !t.folder_id), one = [...ids].flatMap((id) => store.entry(id) ?? []).filter((e) => !e.folderId);
    const filer = free.length || one.length ? filerOf(store) : null;
    if (!filer) return;
    for (const t of free) {
      const said = store.all("SELECT substr(text, 1, 800) x FROM entries WHERE thread_id = ? AND private = 0 AND text <> '' ORDER BY ts DESC, id LIMIT 12", t.id), f = said.length && filer.guess([t.title ?? "", ...said.map((r) => r.x)].join("\n"));
      if (f) store.fileThread(t.id, f, true);
    }
    for (const e of one) { const f = filer.guess(e.text); if (f) store.file([e.id], f); }
  });
}

/** What has no folder. `held` was left there by hand, or belongs to a chat that has its folder. */
export function loose(store: Store) {
  const groups = new Map<string, { threadId: number | null; title: string; ids: number[]; text: string; held: boolean }>();
  for (const e of store.list({ folders: [0] }, 20000)) {
    const key = e.threadId ? `t${e.threadId}` : `e${e.id}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { threadId: e.threadId, title: e.threadTitle ?? "", ids: [], text: e.threadTitle ?? "", held: false }));
    if (!g.ids.length && e.threadId) { const t = store.threadRow(e.threadId)!; g.held = !t.auto || !!t.folder_id; }
    g.ids.push(e.id);
    if (g.text.length < 6000) g.text += "\n" + e.text.slice(0, 800);
  }
  return [...groups.values()];
}

/** Names new folders after words that several loose threads share. */
export function proposeFolders(store: Store, max = 8): { name: string; threadIds: number[]; ids: number[] }[] {
  const groups = loose(store).filter((g) => !g.held);
  const counts = groups.map((g) => {
    const m = new Map<string, number>();
    for (const w of words(g.text)) m.set(w, (m.get(w) ?? 0) + 1);
    return m;
  });
  const df = new Map<string, number>();
  for (const c of counts) for (const w of c.keys()) df.set(w, (df.get(w) ?? 0) + 1);
  const left = new Set(groups.keys());
  const out: { name: string; threadIds: number[]; ids: number[] }[] = [];
  while (out.length < max) {
    let best: { word: string; score: number; members: number[] } | null = null;
    for (const [word, n] of df) {
      if (n < 3 || n > groups.length * 0.6) continue;
      const members = [...left].filter((i) => (counts[i].get(word) ?? 0) >= 2);
      if (members.length < 3) continue;
      const score = members.reduce((s, i) => s + Math.log(1 + counts[i].get(word)!), 0) * Math.log(groups.length / n);
      if (!best || score > best.score) best = { word, score, members };
    }
    if (!best) break;
    best.members.forEach((i) => left.delete(i));
    out.push({
      name: best.word[0].toUpperCase() + best.word.slice(1),
      threadIds: best.members.flatMap((i) => groups[i].threadId ?? []),
      ids: best.members.flatMap((i) => (groups[i].threadId ? [] : groups[i].ids)),
    });
  }
  return out;
}
