/** Which organ each project lives in, by the project's number. In the whole body the heart stays the same project for good. */
import { tr } from "./lang.ts";
export type Homes = Record<string, string>;
interface Sized { id: number; count: number }
/** The organs, by the part of the body they are. The largest project gets the first one. */
export const ORGANS = ["heart", "lungs", "gut", "liver", "stomach", "kidneys", "thyroid", "gallbladder"];
/** How many entries a project needs before it gets an organ for good. */
export const ENOUGH = 40;
/** A project's name next to an organ, on one line. */
export const short = (name: string) => (name.length > 22 ? `${name.slice(0, 21).trimEnd()}…` : name);
const bySize = (a: Sized, b: Sized) => b.count - a.count || a.id - b.id;

/** Whether a record has a project that is large enough yet. */
export const grown = (folders: Sized[]) => folders.some((f) => f.id > 0 && f.count >= ENOUGH);
/** Shares the organs out by size, among those that are large enough. As long as nobody is, everyone counts. */
export const dealt = (folders: Sized[]): Homes => { const least = grown(folders) ? ENOUGH : 1; return Object.fromEntries(folders.filter((f) => f.id > 0 && f.count >= least).sort(bySize).slice(0, ORGANS.length).map((f, i) => [f.id, ORGANS[i]])); };
/**
 * Everyone keeps their organ. Only one whose project is gone goes to somebody else, the largest that has none.
 * A project that was merged into another is remembered as "was heart", so it has its organ again once that is undone. `merged` says whether it can come back at all.
 */
export function settled(was: Homes, folders: Sized[], merged: (id: number) => boolean = () => true): Homes {
  const there = new Set(folders.map((f) => String(f.id))), out: Homes = {}, taken = new Set<string>(), back = (organ: string) => /^was /.test(organ);
  // Whoever has come back goes first, before the one who stood in.
  for (const [id, had] of Object.entries(was ?? {}).map(([id, o]) => [id, String(o)]).sort((a, b) => +back(b[1]) - +back(a[1]))) {
    const organ = had.replace(/^was /, ""); if (!ORGANS.includes(organ)) continue;
    if (!there.has(id)) { if (merged(+id)) out[id] = tr("was {0}", organ); } else if (!taken.has(organ)) { out[id] = organ; taken.add(organ); }
  }
  const next = folders.filter((f) => f.id > 0 && f.count >= ENOUGH && !out[f.id]).sort(bySize);
  for (const organ of ORGANS) if (!taken.has(organ) && next.length) out[next.shift()!.id] = organ;
  return out;
}
/** The same for big folders. Each has the organ of the largest project in it, or the next one that is free if it is large enough. */
export function shared(homes: Homes, groups: Map<number, number[]>, folders: Sized[]): Homes {
  const size = new Map(folders.map((f) => [f.id, f.count])), out: Homes = {}, taken = new Set<string>();
  const list = [...groups].map(([id, of]) => { const own = of.map((f) => ({ id: f, count: size.get(f) ?? 0 })).sort(bySize); return { id, count: own.reduce((n, f) => n + f.count, 0), wish: homes[own[0]?.id] }; }).filter((g) => g.count).sort(bySize);
  for (const g of list) if (g.wish && !taken.has(g.wish)) { out[g.id] = g.wish; taken.add(g.wish); }
  const least = grown(list) ? ENOUGH : 1;
  for (const g of list) if (!out[g.id] && g.count >= least) { const organ = ORGANS.find((o) => !taken.has(o)); if (organ) { out[g.id] = organ; taken.add(organ); } }
  return out;
}
/** Who lives in each organ right now. `there` are the projects that can be seen, the largest first. With too few for all organs they go round again. */
export function tenants(homes: Homes, there: number[]): Record<string, number> {
  const at = new Map(Object.entries(homes).map(([id, organ]) => [organ, +id])), seen = new Set(there), own = ORGANS.map((o) => at.get(o)).filter((id): id is number => id !== undefined && seen.has(id)), ring = own.length ? own : there.slice(0, ORGANS.length);
  let k = 0; if (!ring.length) return {};
  return Object.fromEntries(ORGANS.map((o) => { const id = at.get(o); return [o, id !== undefined && seen.has(id) ? id : ring[k++ % ring.length]]; }));
}
