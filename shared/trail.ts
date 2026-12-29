// The order entries follow each other in while one of them is open.
import { passes } from "./table.ts";
import type { BrainData, Filter } from "./types.ts";

export interface Trail { ids: number[]; at: number }

/** What the window shows, newest first. `until` is the day it was taken back to. With `days` a conversation reads down the page as on the timeline, while the days still go back. */
export function shown(d: BrainData, f: Filter, until = 0, days = false): number[] {
  const ids = f.ids ? new Set(f.ids) : null, at: number[] = [];
  for (let i = 0; i < d.ids.length; i++) if (passes(d, i, f, ids) && (!until || d.ts[i] <= until)) at.push(i);
  at.sort((a, b) => d.ts[b] - d.ts[a] || (days ? a - b : d.ids[b] - d.ids[a]));
  if (days) {
    const day = at.map((i) => new Date(d.ts[i]).setHours(0, 0, 0, 0));
    for (let a = 0, b = 1; b <= at.length; b++) if (b === at.length || !d.thread[at[a]] || d.thread[at[b]] !== d.thread[at[a]] || day[b] !== day[a]) { at.splice(a, b - a, ...at.slice(a, b).reverse()); a = b; }
  }
  return at.map((i) => d.ids[i]);
}
/** The conversation an entry belongs to, as it was said. */
export function talkOf(d: BrainData, id: number): number[] {
  const i = d.ids.indexOf(id), t = i < 0 ? 0 : d.thread[i], at: number[] = [];
  if (t) for (let k = 0; k < d.ids.length; k++) if (d.thread[k] === t) at.push(k);
  return at.sort((a, b) => d.ts[a] - d.ts[b] || d.ids[a] - d.ids[b]).map((k) => d.ids[k]);
}
/** Where one stands in it. One that has just left, erased or filed elsewhere, keeps the place it had. */
export function place(ids: number[], id: number, was?: Trail | null): Trail | null {
  const at = ids.indexOf(id);
  if (at >= 0) return { ids, at };
  if (was?.ids[was.at] !== id) return null;
  const here = new Set(ids), before = was.ids.slice(0, was.at).filter((x) => here.has(x)), after = was.ids.slice(was.at + 1).filter((x) => here.has(x));
  return before.length + after.length ? { ids: [...before, id, ...after], at: before.length } : null;
}
