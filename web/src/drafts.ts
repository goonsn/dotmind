import { useSyncExternalStore } from "react";
import { isLocal, rename } from "../../shared/ids.ts";
import { relinked } from "../../shared/links.ts";

/** Words that were typed and not saved yet. They stay on this device, apart for each record, until they are saved or cleared. */
export interface Draft { title: string; text: string; folder: number; at: number; /** The print of the note as it was when writing began. Its time won't do: a sync gives the same words a new one. */ of: string; /** When the note was made. Its number can go to another note once it is taken back. */ made?: number; /** The disk has these words, but newer ones didn't fit. */ cut?: boolean }
/** What became of a draft on the disk. */
export type Fate = "kept" | "older" | "long" | "full" | "";
const HEAD = "dotmind.draft.", OLD = 60 * 86400_000, MOST = 300_000, WAIT = 800;

let record = "own", timer: ReturnType<typeof setTimeout> | 0 = 0, turn = 0;
/** All drafts, how they are on the disk, the ones with newer words than the disk has, and when each note was made. */
const held = new Map<string, Draft>(), fates = new Map<string, Fate>(), made = new Map<number, number>(), due = new Set<string>(), subs = new Set<() => void>();
/** A quick thought goes into one's own record whatever is open, so there is only one of it. */
const name = (key: string) => `${HEAD}${key.startsWith("quick") ? "own" : record}.${key}`;
const tell = () => subs.forEach((f) => f());

export const draftsOf = (of: "mine" | "sample") => { const now = of === "mine" ? "own" : "sample"; if (now !== record) made.clear(); record = now; };

/** What the disk still has is older than what was typed. */
function older(k: string) {
  try { const d = JSON.parse(localStorage.getItem(k) ?? "null"); if (d && !d.cut) localStorage.setItem(k, JSON.stringify({ ...d, cut: true })); } catch { /* it stays as it is */ }
}

function put(k: string) {
  due.delete(k);
  const d = held.get(k);
  try {
    if (!d) { fates.delete(k); localStorage.removeItem(k); }
    else if (d.text.length > MOST) { fates.set(k, "long"); older(k); }
    else { localStorage.setItem(k, JSON.stringify(d)); fates.set(k, d.cut ? "older" : "kept"); }
  } catch { if (d) { fates.set(k, "full"); older(k); } } // the words still wait here while the window is open
  tell();
}
export function flush() { clearTimeout(timer || undefined); timer = 0; for (const k of [...due]) put(k); }

/** Counted from the first new letter, not the last, so someone who types on and on is kept too. */
export function keep(key: string, value: Partial<Draft>) {
  const d: Draft = { title: "", text: "", folder: 0, of: "", made: kept(key)?.made ?? made.get(+key.slice(5)), ...value, at: Date.now() };
  if (!d.title.trim() && !d.text.trim()) { drop(key); return; }
  held.set(name(key), d);
  due.add(name(key));
  timer ||= setTimeout(flush, WAIT);
}
export const kept = (key: string) => held.get(name(key));
export const fate = (key: string): Fate => fates.get(name(key)) ?? "";
export function drop(key: string) { if (held.delete(name(key))) put(name(key)); }

function swap(k: string, d?: Draft): () => ReturnType<typeof swap> {
  const was = held.get(k);
  if (d) held.set(k, d); else held.delete(k);
  turn++;
  put(k);
  return () => swap(k, was);
}
/** Clears a draft and gives back the way to undo that, which can be undone again. */
export const startOver = (key: string) => swap(name(key));

/** A note got another title, so the links to it in what is still being written follow too. `now` gives the new print of a note whose draft began from its old words. */
export function follow(was: string, title: string, now: (id: number, of: string) => string | undefined) {
  for (const [k, d] of [...held]) {
    const m = k.slice(HEAD.length + record.length + 1).match(/^(?:write|note:(-?\d+))/);
    if (!k.startsWith(`${HEAD}${record}.`) || !m) continue;
    const text = relinked(d.text, was, title), of = (m[1] && now(+m[1], d.of)) || d.of;
    if (text === d.text && of === d.of) continue;
    held.set(k, { ...d, text, of });
    put(k);
  }
}

/** Short enough to keep beside a draft, and enough to see that a note says something else now. */
export function printOf(n: { title: string; text: string; folder: number }) {
  const cites: string[] = [], s = `${n.title}\n${n.text.replace(/\[e\d+(?:,\s*e\d+)*\](?=\s*$)/gm, (c) => c.replace(/\d+/g, (d) => { cites.push(d); return ""; }))}`;
  // Numbers this device gave out itself will change at the next sync, so they don't count.
  return [s.length.toString(36), hash(s), cites.some((c) => isLocal(+c)) ? "" : hash(cites.join()), isLocal(n.folder) ? "" : n.folder].join(".");
}
function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
/** Whether two prints are of the same note. `now` says which folder one was merged into. */
export function agree(a: string, b: string, now = (folder: number) => folder) {
  const [x, y] = [a.split("."), b.split(".")];
  return x[0] === y[0] && x[1] === y[1] && (!x[2] || !y[2] || x[2] === y[2]) && (!x[3] || !y[3] || now(+x[3]) === now(+y[3]));
}

/** Drafts know their note by when it was made. One whose number went to another note gets a number no note has. Gives back which those were. */
export function settle(notes: { id: number; created: number }[]) {
  const away = new Map<number, number>();
  // The sample is made anew at every start, and a sync makes this device's own notes again.
  if (record === "sample") return away;
  for (const { id, created } of notes) {
    if (isLocal(id)) continue;
    made.set(id, created);
    const k = name(`note:${id}`), d = held.get(k);
    if (!d || d.made === created) continue;
    if (!d.made) { d.made = created; put(k); continue; }
    let to = -d.made;
    while (held.has(name(`note:${to}`))) to--;
    away.set(id, to);
    held.delete(k); put(k);
    held.set(name(`note:${to}`), d); put(name(`note:${to}`));
  }
  return away;
}

/** A note made away from the main copy got its lasting number, so its draft takes that too. */
export function renumber(to: (id: number) => number | undefined) {
  for (const [k, d] of [...held]) {
    if (!k.startsWith(`${HEAD}own.`)) continue;
    const at = rename(k, to), now = { ...rename(d, to), of: d.of, ...(at !== k && { made: undefined }) };
    if (at === k && now.text === d.text && now.title === d.title && now.folder === d.folder) continue;
    held.delete(k); put(k);
    held.set(at, now); put(at);
  }
}

function read(k: string, value: string | null) {
  held.delete(k); fates.delete(k); due.delete(k);
  try {
    const d = JSON.parse(value ?? "null");
    if (typeof d?.text === "string" && typeof d.title === "string" && d.at > Date.now() - OLD) { held.set(k, d); fates.set(k, d.cut ? "older" : "kept"); return true; }
  } catch { /* not a draft */ }
  return false;
}
export function load() {
  held.clear(); fates.clear(); due.clear();
  try {
    for (const k of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)) if (k.startsWith(HEAD) && !read(k, localStorage.getItem(k))) localStorage.removeItem(k);
  } catch { /* nothing kept, then */ }
}
load();
globalThis.addEventListener?.("pagehide", flush);
globalThis.addEventListener?.("visibilitychange", flush);
// Another window of the same record. Newer words that wait here are written next and stay.
globalThis.addEventListener?.("storage", (e) => { if (e.key?.startsWith(HEAD) && !due.has(e.key)) { read(e.key, e.newValue); tell(); } });

/** Something about the drafts, looked at again whenever they change. */
export const useDrafts = <T extends string | number | boolean>(pick: () => T): T => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, pick);
/** Goes up when words were put in the place of others, so an open page starts again from them. */
export const turns = () => turn;
/** New notes that were begun from a link and wait under their own title, one to a line. */
export const begun = () => [...held.keys()].filter((k) => k.startsWith(name("write:"))).map((k) => k.slice(name("write:").length)).join("\n");
/** The notes with a draft, as text like " 4 17 ". */
export const drafted = () => ` ${[...held.keys()].filter((k) => k.startsWith(name("note:"))).map((k) => k.slice(name("note:").length)).join(" ")} `;
