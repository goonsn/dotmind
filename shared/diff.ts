/** What changed between two texts, line by line and then word by word. */

/** The parts of two lists that are the same, in order, as pairs of places. */
function common<T>(a: T[], b: T[], same: (x: T, y: T) => boolean): [number, number][] {
  let head = 0, tail = 0;
  while (head < a.length && head < b.length && same(a[head], b[head])) head++;
  while (tail < a.length - head && tail < b.length - head && same(a[a.length - 1 - tail], b[b.length - 1 - tail])) tail++;
  const n = a.length - head - tail, m = b.length - head - tail, out: [number, number][] = [];
  for (let i = 0; i < head; i++) out.push([i, i]);
  // Two very long texts that share nothing would take too long to compare, and there is nothing to find.
  if (n && m && n * m < 4_000_000) {
    const w = m + 1, len = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i * w + j] = same(a[head + i], b[head + j]) ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) {
      if (same(a[head + i], b[head + j])) out.push([head + i++, head + j++]);
      else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) i++; else j++;
    }
  }
  for (let i = tail; i > 0; i--) out.push([a.length - i, b.length - i]);
  return out;
}

const split = (s: string) => s.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? [];
export interface Part { text: string; new: boolean }
/** Both wordings of one line, with the words that differ marked. */
export function words(was: string, now: string): { was: Part[]; now: Part[]; alike: number } {
  const a = split(was), b = split(now), both = common(a, b, (x, y) => x === y);
  const mark = (list: string[], kept: Set<number>) => {
    const out: Part[] = [];
    list.forEach((text, i) => {
      // A space between two new words belongs to them.
      const is = !kept.has(i) || (!text.trim() && i > 0 && i < list.length - 1 && !kept.has(i - 1) && !kept.has(i + 1)), last = out.at(-1);
      if (last && last.new === is) last.text += text; else out.push({ text, new: is });
    });
    return out;
  };
  const real = (l: string[]) => l.filter((x) => /[\p{L}\p{N}]/u.test(x)).length, shared = real(both.map(([i]) => a[i]));
  return { was: mark(a, new Set(both.map((p) => p[0]))), now: mark(b, new Set(both.map((p) => p[1]))), alike: (2 * shared) / Math.max(1, real(a) + real(b)) };
}

/** Two edits of the same lines put together. What only one side took out goes, and what either side wrote stays. */
export function merge<T>(base: T[], mine: T[], theirs: T[], of: (x: T) => string): T[] {
  const same = (x: T, y: T) => of(x) === of(y), a = new Map(common(base, mine, same)), b = new Map(common(base, theirs, same)), out: T[] = [];
  let i = 0, m = 0, t = 0;
  for (const x of [...base.keys()].filter((k) => a.has(k) && b.has(k)).concat(base.length)) {
    const my = mine.slice(m, a.get(x) ?? mine.length), their = theirs.slice(t, b.get(x) ?? theirs.length), was = new Set(base.slice(i, x).map(of));
    const had = new Set(my.map(of)), has = new Set(their.map(of));
    // A line from before stays only when both still have it, and one that both wrote comes once.
    out.push(...their.filter((l) => !was.has(of(l)) || had.has(of(l))), ...my.filter((l) => !was.has(of(l)) && !has.has(of(l))));
    if (x < base.length) out.push(theirs[b.get(x)!]);
    i = x + 1; m = (a.get(x) ?? 0) + 1; t = (b.get(x) ?? 0) + 1;
  }
  return out;
}

export type Row = { is: "same" | "added"; now: string } | { is: "cut"; was: string } | { is: "reworded"; was: string; now: string };
export function rows(before: string[], after: string[]): Row[] {
  const out: Row[] = [];
  let i = 0, j = 0;
  for (const [x, y] of [...common(before, after, (p, q) => p === q), [before.length, after.length]]) {
    const cut = before.slice(i, x), put = after.slice(j, y);
    let at = 0;
    for (const now of put) {
      const k = cut.findIndex((was, n) => n >= at && !!was.trim() && !!now.trim() && words(was, now).alike >= 0.4);
      if (k < 0) { out.push({ is: "added", now }); continue; }
      for (; at < k; at++) out.push({ is: "cut", was: cut[at] });
      out.push({ is: "reworded", was: cut[k], now });
      at = k + 1;
    }
    for (; at < cut.length; at++) out.push({ is: "cut", was: cut[at] });
    if (y < after.length) out.push({ is: "same", now: after[y] });
    i = x + 1; j = y + 1;
  }
  return out;
}
