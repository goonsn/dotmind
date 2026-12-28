import type { Store } from "./store.ts";

/** A name that comes up in several entries, and those entries. */
export type Topic = [name: string, ids: number[]];

const TOKEN = /[\p{L}][\p{L}\p{N}'’+#-]*|[.!?:;\n,()[\]{}"“”*|/\\=<>]/gu;
/** Capitalised for reasons of their own. They name nothing you would look for. */
const PLAIN = new Set(("monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december "
  + "the this that these those there here what when where which who why how and but for not you your yours our they them their with from into about after before also just then than okay yes sure well "
  + "note notes step steps part chapter section option example summary overview tip tips important warning error file files true false null none todo done new old one two three first second next last "
  + "can could would should will let make use try add get set see look want need have has had does did are was were been being its it's i'm i've i'd i'll don't can't won't isn't you're that's there's here's what's let's "
  + "sooner later nearly almost maybe perhaps usually around again under above below between nothing something anything everything empty moved looked lower stuck understood focus again right still really never always other another every first thing things people start stop back good great nice thanks please hello").split(" "));
const big = (w: string) => /^\p{Lu}/u.test(w);

/**
 * The names that hold a record together: people, places, games, tools, whatever is written with a capital in the middle of a sentence
 * and comes up in more than one conversation. The ones that say most come first. It lets other work go first every so often.
 */
export async function topics(store: Store, most = 72, few = 36): Promise<Topic[]> {
  const d = store.brain(), n = d.ids.length, rest = () => new Promise<void>((r) => setImmediate(r));
  const found = new Map<string, { on: Set<number>; as: Map<string, number> }>(), small = new Map<string, number>(), inside = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const words = (store.entry(d.ids[i])?.text ?? "").slice(0, 1500).match(TOKEN) ?? [];
    let run: string[] = [], opens = true, fresh = true;
    const close = () => {
      // The first word of a sentence has its capital from there. It only counts along with others, or where it has one elsewhere too.
      const all = opens && run.length ? [run, run.slice(1)] : [run];
      for (const r of all) {
        if (!r.length || r.length > 3 || r.some((w) => PLAIN.has(w.toLowerCase()))) continue;
        const name = r.join(" "), key = name.toLowerCase(); if (key.length < 3) continue;
        const f = found.get(key) ?? { on: new Set<number>(), as: new Map<string, number>() }; f.on.add(i); f.as.set(name, (f.as.get(name) ?? 0) + 1); found.set(key, f);
        if (!(opens && r === run)) inside.set(key, (inside.get(key) ?? 0) + 1);
      }
      run = [];
    };
    for (const raw of words) {
      const w = raw.replace(/['’]s$/u, "").replace(/[-'’]+$/u, "");
      if (!/^\p{L}/u.test(w)) { close(); if (raw !== ",") fresh = true; continue; }
      if (big(w)) { if (!run.length) opens = fresh; run.push(w); } else { close(); small.set(w.toLowerCase(), (small.get(w.toLowerCase()) ?? 0) + 1); }
      fresh = false;
    }
    close();
    if (i % 400 === 399) await rest();
  }
  const cap = Math.max(40, n * 0.06), out: { name: string; key: string; on: Set<number>; worth: number }[] = [];
  for (const [key, { on, as }] of found) {
    if (on.size < 3 || on.size > cap) continue;
    const seen = [...as.values()].reduce((a, b) => a + b, 0), plain = small.get(key) ?? 0;
    // A word that is mostly written small is a word like any other.
    if (plain > seen * 0.35 || (inside.get(key) ?? 0) < Math.max(2, seen * 0.25)) continue;
    const talks = new Set([...on].map((i) => d.thread[i] || -i - 1)).size; if (talks < 2) continue;
    out.push({ name: [...as].sort((a, b) => b[1] - a[1])[0][0], key, on, worth: Math.sqrt(Math.min(on.size, 60)) * Math.log(2 + talks) * (key.includes(" ") ? 1.35 : 1) });
  }
  out.sort((a, b) => b.worth - a.worth);
  const kept: typeof out = [];
  for (const t of out) {
    if (kept.length >= most) break;
    // "Elden" adds nothing beside "Elden Ring" when they stand in the same entries.
    if (kept.some((k) => { const [s, l] = k.on.size < t.on.size ? [k.on, t.on] : [t.on, k.on]; let both = 0; for (const i of s) if (l.has(i)) both++; return both > l.size * 0.75 || ((k.key.includes(t.key) || t.key.includes(k.key)) && both > s.size * 0.7); })) continue;
    kept.push(t);
  }
  // Not everyone writes about things with names. Then the words come in that keep to one project and turn up there again and again.
  if (kept.length < few) {
    const used = new Map<string, Set<number>>(), size = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      size.set(d.folder[i], (size.get(d.folder[i]) ?? 0) + 1);
      for (const w of new Set((store.entry(d.ids[i])?.text ?? "").slice(0, 1500).toLowerCase().match(/\p{L}{5,}/gu) ?? [])) { const l = used.get(w); if (l) l.add(i); else used.set(w, new Set([i])); }
      if (i % 400 === 399) await rest();
    }
    const more: typeof out = [];
    for (const [key, on] of used) {
      if (on.size < 5 || on.size > cap || PLAIN.has(key)) continue;
      const by = new Map<number, number>(); for (const i of on) by.set(d.folder[i], (by.get(d.folder[i]) ?? 0) + 1);
      const [home, own] = [...by].sort((a, b) => b[1] - a[1])[0], talks = new Set([...on].map((i) => d.thread[i] || -i - 1)).size;
      if (home < 0 || own < on.size * 0.8 || talks < 3) continue;
      more.push({ name: key[0].toUpperCase() + key.slice(1), key, on, worth: Math.sqrt(Math.min(on.size, 40)) * Math.log(2 + talks) * Math.log(1 + n / (size.get(home) ?? n)) });
    }
    more.sort((a, b) => b.worth - a.worth);
    // No project takes more than its turn.
    const had = new Map<number, number>();
    for (const t of more) {
      if (kept.length >= few) break;
      const home = d.folder[[...t.on][0]], same = kept.some((k) => k.key.includes(t.key) || t.key.includes(k.key) || (t.key.length > 5 && k.key.startsWith(t.key.slice(0, 5))) || [...t.on].filter((i) => k.on.has(i)).length > Math.min(t.on.size, k.on.size) * 0.6);
      if (same || (had.get(home) ?? 0) >= few / 6) continue;
      had.set(home, (had.get(home) ?? 0) + 1); kept.push(t);
    }
  }
  return kept.map((t) => [t.name, [...t.on].map((i) => d.ids[i])]);
}
