import type { Store } from "./store.ts";
import { terms, words } from "./words.ts";

/** Filing without any AI: each folder is described by its own words, and a thread goes where its words fit best. */
export class Filer {
  private weights = new Map<number, Map<string, number>>();
  private idf = new Map<string, number>();

  constructor(store: Store) {
    const bags = new Map<number, Map<string, number>>();
    for (const f of store.folders()) {
      const bag = new Map<string, number>();
      for (const e of store.list({ folders: [f.id] }, 400)) {
        for (const t of new Set(terms(e.text.slice(0, 1500)))) bag.set(t, (bag.get(t) ?? 0) + 1);
      }
      for (const t of [f.name, ...f.aliases].flatMap(terms)) bag.set(t, (bag.get(t) ?? 0) + 25);
      if (bag.size) bags.set(f.id, bag);
    }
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
    return a && a.hits >= 2 && a.s > 0.09 && a.s > (b?.s ?? 0) * 1.35 ? a.id : null;
  }
}

/** Files loose threads into folders that already exist. Returns how many entries moved. */
export function fileLoose(store: Store): number {
  if (!store.folders().length) return 0;
  const filer = new Filer(store);
  let moved = 0;
  store.tx(() => {
    for (const { threadId, ids, text } of loose(store)) {
      const f = filer.guess(text);
      if (!f) continue;
      if (threadId) store.fileThread(threadId, f, true); else store.file(ids, f);
      moved += ids.length;
    }
  });
  return moved;
}

export function loose(store: Store) {
  const groups = new Map<string, { threadId: number | null; title: string; ids: number[]; text: string }>();
  for (const e of store.list({ folders: [0] }, 20000)) {
    const key = e.threadId ? `t${e.threadId}` : `e${e.id}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { threadId: e.threadId, title: e.threadTitle ?? "", ids: [], text: e.threadTitle ?? "" }));
    g.ids.push(e.id);
    if (g.text.length < 6000) g.text += "\n" + e.text.slice(0, 800);
  }
  return [...groups.values()];
}

/** Names new folders after words that several loose threads share. */
export function proposeFolders(store: Store, max = 8): { name: string; threadIds: number[]; ids: number[] }[] {
  const groups = loose(store);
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
