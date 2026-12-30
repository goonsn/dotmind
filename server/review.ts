import { rows } from "../shared/diff.ts";
import type { NoteLine, ReviewItem } from "../shared/types.ts";
import type { ChangeRow, Store, Undo } from "./store.ts";
import { key } from "../shared/lang.ts";

/** Said by the window, like the other words for what was done. */
const HELD = key("Checked");
const plain = (text: string): NoteLine[] => text.split("\n").map((t) => ({ text: t, cites: [], by: "" }));
const read = (json: unknown) => (typeof json === "string" ? JSON.parse(json) as NoteLine[] : null);

/** The note or entry a step wrote. Filing, tags and the like are not about one text. */
function textOf(u: Undo): string | null {
  if ("revert" in u) return `entry:${u.revert}`;
  if (u.table === "notes") return `note:${u.id}`;
  return u.table === "entries" && !u.before ? `entry:${u.id}` : null;
}

/** One word for a change that is not about a single text. */
function didOf(c: ChangeRow): string {
  const has = (table: string, key?: string) => c.undo.some((u) => "table" in u && u.table === table && (key ? u.before && key in u.before : !u.before));
  if (has("folders", "merged_into")) return "Merged";
  if (has("folders", "name")) return "Renamed";
  if (has("threads", "mine") || has("entries", "private")) return "Removed";
  if (has("folders") || has("rules")) return "Added";
  if (has("threads", "folder_id") || has("entries", "folder_id")) return "Moved";
  return "Adjusted";
}

/** What a set of changes did, gathered by the note or entry it was done to. */
export function review(store: Store, ids: number[]): ReviewItem[] {
  const changes = store.changeRows(ids).filter((c) => !c.undone);
  const texts = new Map<string, { changes: number[]; steps: Undo[] }>();
  const out: ReviewItem[] = [];
  for (const c of changes) {
    const keys = new Set(c.undo.map(textOf).filter((k) => k !== null));
    for (const k of keys) {
      const t = texts.get(k) ?? { changes: [], steps: [] };
      t.changes.push(c.id);
      t.steps.push(...c.undo.filter((u) => textOf(u) === k));
      texts.set(k, t);
    }
    if (!keys.size && c.undo.length) out.push({ key: `change:${c.id}`, kind: "other", id: c.id, did: didOf(c), title: c.summary, folderId: null, before: null, after: null, changes: [c.id], later: false });
  }
  const newer = changes.length ? store.changesAfter(changes[0].id).filter((c) => !ids.includes(c.id)) : [];
  for (const [key, t] of texts) {
    const id = +key.split(":")[1], isNote = key.startsWith("note"), made = t.steps.some((u) => "before" in u && !u.before);
    const last = Math.max(...t.changes), later = (!made || isNote) && newer.some((c) => c.id > last && c.undo.some((u) => textOf(u) === key));
    const base = { key, id, changes: t.changes, later };
    if (!isNote) {
      const e = store.entry(id);
      if (!e || e.private) continue;
      const first = t.steps.find((u) => "revert" in u) as { text: string } | undefined;
      if (!made && first?.text === e.text) continue;
      out.push({ ...base, kind: "entry", did: made ? "Added" : "Adjusted", title: "", folderId: e.folderId, before: made ? null : plain(first!.text), after: plain(e.text) });
      continue;
    }
    const n = store.noteRow(id);
    if (!n) continue;
    // Each step holds only what it changed, so the oldest value of each part is how the note was.
    const was: Record<string, unknown> = { ...n };
    for (const u of [...t.steps].reverse()) if ("before" in u && u.before) Object.assign(was, u.before);
    const gone = !!n.gone, now = read(n.lines)!, before = made ? null : read(was.lines);
    if (made && gone) continue;
    const texts2 = (l: NoteLine[]) => l.map((x) => x.text), diff = before ? rows(texts2(before), texts2(now)) : [];
    const did = gone ? "Removed" : made ? "Added" : diff.some((r) => r.is === "added" || r.is === "cut") ? "Updated" : diff.some((r) => r.is === "reworded") || was.lines !== n.lines ? "Adjusted"
      : was.title !== n.title ? "Renamed" : was.folder_id !== n.folder_id ? "Moved" : HELD;
    out.push({ ...base, kind: "note", did, title: n.title as string, was: was.title === n.title ? undefined : was.title as string, folderId: n.folder_id as number | null, before: gone ? now : before, after: gone ? null : now });
  }
  return out.sort((a, b) => a.changes[0] - b.changes[0]);
}

/** Takes back the items picked and leaves the rest of the same changes in place. */
export function takeBack(store: Store, ids: number[], keys: string[]): ReviewItem[] {
  const items = review(store, ids), out = items.filter((i) => keys.includes(i.key) && !i.later), gone = new Set(out.map((i) => i.key));
  store.tx(() => {
    for (const id of [...new Set(out.flatMap((i) => i.changes))].sort((a, b) => b - a)) {
      const all = items.filter((i) => i.changes.includes(id)).every((i) => gone.has(i.key));
      store.undoLast(id, all ? undefined : (u) => gone.has(textOf(u) ?? ""));
    }
  });
  return out;
}
