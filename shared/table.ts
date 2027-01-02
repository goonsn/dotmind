import type { BrainData, Dim, Filter, Folder } from "./types.ts";
import { SOURCE_NAMES, SPEAKERS } from "./types.ts";
import { key, place, tr } from "./lang.ts";

const WEEKDAYS = [key("Mon"), key("Tue"), key("Wed"), key("Thu"), key("Fri"), key("Sat"), key("Sun")];
const SPEAKER_NAMES = [key("You"), key("AI"), key("Other people")];
const DAY = 86400000;

export interface Axis {
  key: string;
  label: string;
  /** Folder colour slot, when the axis is folders. */
  color?: number;
}

export interface Table {
  rows: Axis[];
  cols: Axis[];
  /** cells[row][col] holds entry ids. */
  cells: number[][][];
  max: number;
  total: number;
}

export function passes(d: BrainData, i: number, f: Filter, idSet?: Set<number> | null): boolean {
  if (f.folders?.length && !f.folders.includes(d.folder[i])) return false;
  if (f.period && (d.ts[i] < f.period.from || d.ts[i] > f.period.to)) return false;
  if (f.speaker && SPEAKERS[d.speaker[i]] !== f.speaker) return false;
  if (idSet && !idSet.has(d.ids[i])) return false;
  return true;
}

export const weekStart = (t: number) => {
  // In one step: where the clock changes at midnight, a day may begin at one, and going back from there would miss the start of Monday.
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
};
/** The last moment of its Sunday. A week with a clock change is an hour shorter or longer. */
export const weekEnd = (t: number) => weekStart(weekStart(t) + 7.5 * DAY) - 1;

export function keysFor(d: BrainData, i: number, dim: Dim): string[] {
  const t = new Date(d.ts[i]);
  switch (dim) {
    case "folder": return [String(d.folder[i])];
    case "year": return [String(t.getFullYear())];
    case "month": return [`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`];
    case "week": return [String(weekStart(d.ts[i]))];
    case "day": return [String(new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime())];
    case "weekday": return [String((t.getDay() + 6) % 7)];
    case "hour": return [String(t.getHours())];
    case "source": return [String(d.source[i])];
    case "speaker": return [String(d.speaker[i])];
    case "tag": return d.tagNames.flatMap((_, b) => (d.tags[i] & (1 << b) ? [String(b)] : []));
  }
}

export function axisFor(d: BrainData, dim: Dim, seen: Map<string, number>, folders: Folder[]): Axis[] {
  const keys = [...seen.keys()];
  const byCount = (a: string, b: string) => seen.get(b)! - seen.get(a)!;
  if (dim === "folder") {
    const byId = new Map(folders.map((f) => [String(f.id), f]));
    return keys.sort((a, b) => (a === "0" ? 1 : b === "0" ? -1 : byCount(a, b)))
      .map((key) => ({ key, label: byId.get(key)?.name ?? tr("Unsorted"), color: byId.get(key)?.color ?? -1 }));
  }
  if (dim === "month") {
    keys.sort();
    const out: Axis[] = [];
    if (!keys.length) return out;
    let [y, m] = keys[0].split("-").map(Number);
    const last = keys.at(-1)!;
    for (;;) {
      const key = `${y}-${String(m).padStart(2, "0")}`;
      const name = new Date(y, m - 1).toLocaleString(place("en"), { month: "short" });
      out.push({ key, label: m === 1 || !out.length ? `${name} ${String(y).slice(2)}` : name });
      if (key >= last) return out;
      if (++m > 12) { m = 1; y++; }
    }
  }
  if (dim === "year") {
    const nums = keys.map(Number), lo = Math.min(...nums), hi = Math.max(...nums);
    return Array.from({ length: hi - lo + 1 }, (_, i) => ({ key: String(lo + i), label: String(lo + i) }));
  }
  if (dim === "week" || dim === "day") {
    const nums = keys.map(Number).sort((a, b) => a - b);
    const out: Axis[] = [], named = new Intl.DateTimeFormat(place("en"), { day: "numeric", month: "short" });
    // Half a day of slack keeps the step on Monday across clock changes.
    for (let t = nums[0]; t <= nums.at(-1)!; t = dim === "week" ? weekStart(t + 7.5 * DAY) : new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate() + 1).getTime()) {
      out.push({ key: String(t), label: named.format(t) });
    }
    return out;
  }
  if (dim === "weekday") return WEEKDAYS.map((label, k) => ({ key: String(k), label: tr(label) }));
  if (dim === "hour") return Array.from({ length: 24 }, (_, h) => ({ key: String(h), label: String(h).padStart(2, "0") }));
  const name = (k: string) => dim === "source" ? tr(SOURCE_NAMES[d.sources[+k]] ?? d.sources[+k])
    : dim === "speaker" ? tr(SPEAKER_NAMES[+k]) : d.tagNames[+k];
  return keys.sort(byCount).map((key) => ({ key, label: name(key) }));
}

export function buildTable(d: BrainData, folders: Folder[], rows: Dim, cols: Dim, filter: Filter = {}): Table {
  const seenR = new Map<string, number>();
  const seenC = new Map<string, number>();
  const cells = new Map<string, number[]>();
  const idSet = filter.ids ? new Set(filter.ids) : null;
  let total = 0;
  for (let i = 0; i < d.ids.length; i++) {
    if (!passes(d, i, filter, idSet)) continue;
    let used = false;
    for (const r of keysFor(d, i, rows)) for (const c of keysFor(d, i, cols)) {
      seenR.set(r, (seenR.get(r) ?? 0) + 1);
      seenC.set(c, (seenC.get(c) ?? 0) + 1);
      const k = `${r}|${c}`;
      const list = cells.get(k);
      if (list) list.push(d.ids[i]); else cells.set(k, [d.ids[i]]);
      used = true;
    }
    if (used) total++;
  }
  if (!total) return { rows: [], cols: [], cells: [], max: 0, total };
  const R = axisFor(d, rows, seenR, folders);
  const C = axisFor(d, cols, seenC, folders);
  let max = 0;
  for (const list of cells.values()) max = Math.max(max, list.length);
  const grid = R.map((r) => C.map((c) => cells.get(`${r.key}|${c.key}`) ?? []));
  return { rows: R, cols: C, cells: grid, max, total };
}
