import { dayAt, dayOf } from "../shared/when.ts";
import { firstSentence } from "./actions.ts";
import { cutAt, lastReal } from "./pickup.ts";
import type { Store } from "./store.ts";
import type { BrainData, Entry } from "../shared/types.ts";

/** Something of your own from long ago. `same` when it was on this very day of the month. */
export interface Old { id: number; ts: number; folderId: number | null; text: string; same: boolean }
export interface Today {
  since: number;
  /** The conversation you wrote in last. */
  here: { thread: number; folderId: number | null; title: string; ts: number; ids: number[] } | null;
  came: { ids: number[]; from: { folderId: number; n: number }[]; more: number };
  notes: { n: number; title: string };
  old: Old[];
}

const DAY = 86_400_000, MINUTE = 60_000, FEW = 20, SHOWN = 8, LAST = 4000;
const flat = (t: string) => t.replace(/^\s*(?:#{1,6}|>|[-*•])\s+/gm, "").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();

/** Words that belong to a program, or to somebody asking about one. In doubt it isn't worth remembering. */
const CODE = /```|[{}<>;|\\]|=>|\w\(|https?:|\w\/\w+\/|\w\.(?:[cm]?[jt]sx?|py|rs|go|java|json|md|css|html?|exe|dll|sh|ps1|ya?ml|toml|txt|log|cs|cpp|h)\b|\b(?:codes?|coding|scripts?|functions?|errors?|exceptions?|bugs?|debug|compiles?r?|commits?|repo|github|git|npm|api|json|sql|regex|terminal|server|database|deploy|plugin|typescript|javascript|python|rust|react|css|html|claude|chatgpt|gemini|codex|prompt)\b/i;
const worth = (text: string) => { const n = [...text].length; return n >= 60 && n <= 280 && !CODE.test(text); };

/** The same number for the same entry on the same day, whatever else comes in. */
const mix = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };

/** From this day in an earlier year, then of an earlier month, then any. No conversation is met twice in a week. */
function onThisDay(store: Store, d: BrainData, now: number): Old[] {
  const today = dayOf(now), monday = today - ((today + 3) % 7), talks = new Set<number | string>();
  const mine: number[] = [];
  for (let i = 0; i < d.ids.length; i++) if (!d.speaker[i] && d.size[i] >= 60 && d.size[i] <= 400 && d.ts[i] < now - 30 * DAY) mine.push(i);
  const days = mine.map((i) => { const t = new Date(d.ts[i]); return t.getDate() + 100 * t.getMonth(); });
  // Whatever has its own day later this week waits for it, if there is anything else.
  const soon = new Set(Array.from({ length: 7 }, (_, i) => new Date(dayAt(monday + i)).getDate()));
  // Someone who only talks about programs has thousands that won't do, and not all of them are opened.
  const read = new Map<number, Entry | null>();
  const open = (id: number) => {
    let e = read.get(id);
    if (e === undefined && read.size < 1000) { e = store.entry(id); if (e && (e.kind === "file" || e.author.startsWith("You, through") || !worth(e.text.trim()))) e = null; read.set(id, e); }
    return e;
  };
  let out: Old[] = [];
  for (let k = monday; k <= today; k++) {
    const start = dayAt(k), at = new Date(start), date = at.getDate(), month = at.getMonth();
    // The nearest of the same days first, then the others in an order that only the date decides.
    const order = new Float64Array(mine.length);
    let n = 0;
    for (let j = 0; j < mine.length; j++) {
      const i = mine[j];
      if (d.ts[i] >= start - 30 * DAY) continue;
      const same = days[j] % 100 === date, year = same && Math.floor(days[j] / 100) === month;
      const rank = year ? Math.round((start - d.ts[i]) / DAY / 365) : same ? 100 + Math.round((start - d.ts[i]) / DAY / 30) : soon.has(days[j] % 100) ? LAST : LAST - 1;
      order[n++] = rank * 2 ** 40 + Math.floor(mix(d.ids[i], k) / 4096) * 2 ** 20 + j;
    }
    out = [];
    const here = new Set<number | string>(), again: Old[] = [];
    for (const x of order.subarray(0, n).sort()) {
      if (out.length >= (k === today ? SHOWN : 1)) break;
      const j = x % 2 ** 20, i = mine[j], talk = d.thread[i] || `e${d.ids[i]}`;
      if (here.has(talk) || (talks.has(talk) && again.length >= SHOWN)) continue;
      const e = open(d.ids[i]);
      if (!e) continue;
      here.add(talk);
      const old = { id: e.id, ts: e.ts, folderId: e.folderId, text: cutAt(flat(e.text), 110), same: days[j] % 100 === date };
      if (talks.has(talk)) { again.push(old); continue; }
      if (!out.length && x < LAST * 2 ** 40) talks.add(talk);
      out.push(old);
    }
    // In a small record they come round again.
    if (k === today) out = [...out, ...again].slice(0, SHOWN);
  }
  return out;
}

/** What there is to know on opening: where you were, what came in, what waits. Nothing on a quiet day. The sample came in all at once, so there it goes by when things were said. */
export function today(store: Store, since: number, now = Date.now(), sample = false): Today | null {
  const d = store.brain(), talks = new Map<number, { n: number; last: number; any: number }>();
  if (d.ids.length < FEW) return null;
  let wrote = false;
  for (let i = 0; i < d.ids.length; i++) {
    // An entry with a wrong date may lie ahead of today.
    if (d.ts[i] < now - 14 * DAY || d.ts[i] > now + 10 * MINUTE) continue;
    const own = d.speaker[i] === 0, t = d.thread[i];
    wrote ||= own;
    if (!t) continue;
    const was = talks.get(t) ?? { n: 0, last: 0, any: 0 };
    talks.set(t, { n: was.n + +own, last: own ? Math.max(was.last, d.ts[i]) : was.last, any: Math.max(was.any, d.ts[i]) });
  }

  // What you wrote right here didn't come in, and neither did a conversation that is still going on.
  const fresh = (after: number) => {
    const added = sample ? null : new Set(store.all("SELECT id FROM entries WHERE added > ?", after).map((r) => r.id as number)), out: number[] = [];
    for (let i = d.ids.length - 1; i >= 0; i--)
      if ((added ? added.has(d.ids[i]) : d.ts[i] > after) && !(d.speaker[i] === 0 && d.sources[d.source[i]] === "written") && !((talks.get(d.thread[i])?.any ?? 0) > now - 10 * MINUTE)) out.push(i);
    return out;
  };
  let got = fresh(since);
  if (sample) for (let back = 0; !got.length && back < 7; back++) got = fresh((since -= DAY));
  const many = new Map<number, number>();
  for (const i of got) many.set(d.folder[i], (many.get(d.folder[i]) ?? 0) + 1);
  // What has no project yet is named last.
  const from = [...many].map(([folderId, n]) => ({ folderId, n })).sort((a, b) => +!a.folderId - +!b.folderId || b.n - a.n || a.folderId - b.folderId);

  let here: Today["here"] = null;
  for (const [thread] of [...talks].filter(([, t]) => t.n > 1).sort((a, b) => b[1].last - a[1].last)) {
    const own = store.entries(store.threadIds(thread).slice(-400)).filter((e) => e.speaker === "me" && e.kind !== "file" && e.ts <= now + 10 * MINUTE && !e.author.startsWith("You, through")).reverse(), last = lastReal(own);
    if (own.length < 2 || !last) continue;
    here = { thread, folderId: last.folderId, title: flat(last.threadTitle ?? "") || firstSentence(flat(last.text), 60), ts: last.ts, ids: own.map((e) => e.id) };
    break;
  }
  const old = store.notes().filter((n) => n.stale);
  if (!got.length && !old.length && !wrote) return null;
  return { since, here, came: { ids: got.map((i) => d.ids[i]), from: from.slice(0, 3), more: Math.max(0, from.length - 3) }, notes: { n: old.length, title: old[0]?.title ?? "" }, old: onThisDay(store, d, now) };
}
