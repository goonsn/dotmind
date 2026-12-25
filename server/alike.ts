import type { Store } from "./store.ts";

const WORD = /[\p{L}][\p{L}\p{N}]{3,}/gu;
/** A word in more entries than this says nothing about what two of them share. */
const COMMON = 60;

/**
 * Pairs of entries that share unusual words, at most four from each. Neighbours in one conversation are left out, as
 * they are joined already. It lets other work go first every so often, so the window never waits for it.
 */
export async function alike(store: Store): Promise<[number, number][]> {
  const d = store.brain(), n = d.ids.length, words: string[][] = [], where = new Map<string, number[]>();
  const rest = () => new Promise<void>((r) => setImmediate(r));
  for (let i = 0; i < n; i++) {
    const own = [...new Set((store.entry(d.ids[i])?.text ?? "").slice(0, 1500).toLowerCase().match(WORD) ?? [])];
    words.push(own);
    for (const w of own) { const l = where.get(w); if (l) l.push(i); else where.set(w, [i]); }
    if (i % 400 === 399) await rest();
  }
  const out: [number, number][] = [], seen = new Set<number>();
  for (let i = 0; i < n; i++) {
    const score = new Map<number, number>();
    for (const w of words[i]) {
      const l = where.get(w)!;
      if (l.length < 2 || l.length > COMMON) continue;
      const worth = Math.log(n / l.length);
      for (const j of l) if (j !== i && (!d.thread[i] || d.thread[j] !== d.thread[i])) score.set(j, (score.get(j) ?? 0) + worth);
    }
    const best = [...score].map(([j, v]) => [j, v / Math.sqrt(4 + words[j].length)] as const).filter((x) => x[1] > 1.2).sort((a, b) => b[1] - a[1]).slice(0, 4);
    for (const [j] of best) {
      const key = Math.min(i, j) * n + Math.max(i, j);
      if (!seen.has(key)) { seen.add(key); out.push([d.ids[i], d.ids[j]]); }
    }
    if (i % 200 === 199) await rest();
  }
  return out;
}
