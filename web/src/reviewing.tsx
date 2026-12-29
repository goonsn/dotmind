import { useEffect, useMemo, useRef, useState } from "react";
import type { NoteLine, ReviewItem } from "../../shared/types.ts";
import { type Row, rows, words } from "../../shared/diff.ts";
import { fromText, toText } from "./note-text.ts";
import { api, count, fail, folderOf, get, go, reviewed, set, tintOf, toast, useApp, writing } from "./store.ts";
import { Dot, forgetPeeks, useEarly, useFocusBack } from "./ui.tsx";

const close = () => set({ review: null });
const bare = (s: string) => s.replace(/\[\[|\]\]|\*\*/g, "");
const look = (s: string) => (/^#+\s/.test(s) ? { cls: " head", text: bare(s.replace(/^#+\s+/, "")) } : /^[-*]\s/.test(s) ? { cls: " li", text: bare(s.slice(2)) } : { cls: "", text: bare(s) });

export function Line({ kind, text, other }: { kind: "same" | "added" | "cut"; text: string; other?: string }) {
  const l = look(text);
  const parts = other === undefined ? null : kind === "cut" ? words(l.text, look(other).text).was : words(look(other).text, l.text).now;
  return (
    <p className={`diff ${kind}${l.cls}`}>
      <i aria-label={{ same: "", added: "Added", cut: "Taken out" }[kind]}>{{ same: "", added: "+", cut: "−" }[kind]}</i>
      <span>{parts ? parts.map((p, i) => (p.new ? <mark key={i}>{p.text}</mark> : p.text)) : l.text}</span>
    </p>
  );
}

const NEAR = 1, LONG = 14;
/** The changed lines, each with its neighbour. Longer stretches that stayed the same are folded away. */
export function Changes({ before, after }: { before: NoteLine[]; after: NoteLine[] }) {
  const [all, setAll] = useState(false);
  const list = useMemo(() => rows(before.map((l) => l.text), after.map((l) => l.text)).filter((r) => (r.is === "cut" ? r.was : r.now).trim()), [before, after]);
  const shown = list.map((r, i) => all || r.is !== "same" || list.slice(Math.max(0, i - NEAR), i + NEAR + 1).some((x) => x.is !== "same"));
  const out: React.ReactNode[] = [], steps = list.filter((r) => r.is !== "same").length;
  const one = (r: Row, i: number) => (r.is === "reworded" ? <div key={i}><Line kind="cut" text={r.was} other={r.now} /><Line kind="added" text={r.now} other={r.was} /></div> : <Line key={i} kind={r.is} text={r.is === "cut" ? r.was : r.now} />);
  let left = all ? Infinity : LONG;
  for (let i = 0; i < list.length; i++) {
    if (shown[i]) { if (list[i].is === "same" || left-- > 0) out.push(one(list[i], i)); continue; }
    let n = i; while (n < list.length && !shown[n]) n++;
    // Folding a line or two away saves nothing.
    if (n - i < 3) { for (; i < n; i++) out.push(one(list[i], i)); i--; continue; }
    out.push(<button key={i} className="unfold" onClick={() => setAll(true)}>{count(n - i, "line", "lines")} unchanged</button>);
    i = n - 1;
  }
  if (!steps) return <p className="soft">The words stayed the same.</p>;
  return <>{out}{!all && steps > LONG && <button className="unfold" onClick={() => setAll(true)}>Show {count(steps - LONG, "more change", "more changes")}</button>}</>;
}
function Whole({ lines, kind }: { lines: NoteLine[]; kind: "added" | "cut" }) {
  const [all, setAll] = useState(false), full = lines.filter((l) => l.text.trim());
  return <>{(all ? full : full.slice(0, LONG)).map((l, i) => <Line key={i} kind={kind} text={l.text} />)}{!all && full.length > LONG && <button className="unfold" onClick={() => setAll(true)}>Show all {full.length} lines</button>}</>;
}

function Item({ it, off, setOff, onSaved }: { it: ReviewItem; off: boolean; setOff: (off: boolean) => void; onSaved: (changeId?: number) => void }) {
  const [text, setText] = useState<string | null>(null), was = () => (it.kind === "note" ? toText(it.after!) : it.after!.map((l) => l.text).join("\n"));
  const f = folderOf(it.folderId), can = it.after && it.kind !== "other";
  const name = it.title || (it.did === "Added" ? "New entry" : "An entry");
  const visit = () => { close(); go(it.kind === "note" ? { screen: "notes", note: it.id } : { entry: it.id }); };
  const save = async () => {
    try {
      const r = it.kind === "note" ? await api("note", { id: it.id, title: it.title, lines: fromText(text!, it.after!), folderId: it.folderId }) : await api("entry", { id: it.id, do: "edit", text });
      forgetPeeks(); setText(null); onSaved(r.changeId);
    } catch (e) { fail(e); }
  };
  return (
    <article className={`change ${off ? "off" : ""}`}>
      <header>
        <em className={it.did.toLowerCase()}>{it.did}</em>
        {can ? <button className="link" title="Open it" onClick={visit}>{name}</button> : <b>{name}</b>}
        {f && <span><Dot color={tintOf(it.folderId)} /> {f.name}</span>}
        <div className="does-it">
          {can && !off && text === null && <button className="quiet" onClick={() => setText(was())}>Edit</button>}
          {it.later ? <span title="Undoing this would lose the newer change">Changed again since</span> : text === null && (
            <div className="seg" role="group" aria-label={`${it.did} ${name}`}><button aria-pressed={!off} onClick={() => setOff(false)}>Keep</button><button aria-pressed={off} onClick={() => setOff(true)}>Undo</button></div>
          )}
        </div>
      </header>
      {it.was && <p className="soft small">It was called {it.was}.</p>}
      {text !== null ? (
        <div className="edit">
          <textarea autoFocus aria-label={`Edit ${name}`} value={text} rows={Math.min(16, 3 + text.split("\n").length)} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "Enter")) { e.preventDefault(); void save(); } if (e.key === "Escape") { e.stopPropagation(); if (text === was()) setText(null); } }} />
          <div className="row"><button className="solid" disabled={!text.trim()} onClick={() => void save()}>Save</button><button className="quiet" onClick={() => setText(null)}>Cancel</button></div>
        </div>
      ) : it.kind !== "other" && (
        <div className="diffs">{!it.before ? <Whole lines={it.after!} kind="added" /> : !it.after ? <Whole lines={it.before} kind="cut" /> : <Changes before={it.before} after={it.after} />}</div>
      )}
    </article>
  );
}

/** Opens after your AI changed something: everything it did, to keep, edit or undo. */
export function Reviewing() {
  const { ids, by } = useApp((a) => a.review)!;
  const stamp = useApp((a) => { const c = a.server!.changes; return `${c[0]?.id}:${c.filter((x) => x.undone).length}`; });
  const [items, setItems] = useState<ReviewItem[] | null>(null), [off, setOff] = useState(new Set<string>()), [busy, setBusy] = useState(false);
  const main = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    api<ReviewItem[]>(`review?ids=${ids.join()}`).then((r) => { if (!live) return; reviewed(ids, r.length); if (r.length) setItems(r); else close(); /* all of it was taken back elsewhere */ }).catch(fail);
    return () => { live = false; };
  }, [ids, stamp]);
  const there = !!items;
  const early = useEarly(there);
  useFocusBack();
  useEffect(() => { if (there && !writing()) main.current?.focus(); }, [there]);
  if (!items) return null;
  const undo = items.filter((i) => off.has(i.key) && !i.later).length, keep = items.length - undo, free = items.filter((i) => !i.later);
  const done = async () => {
    if (early()) return;
    if (!undo) { close(); return; }
    setBusy(true);
    try { const r = await api("review", { ids, undo: [...off], record: get().server!.record }); forgetPeeks(); reviewed(ids, keep); close(); toast(`${count(r.undone, "change", "changes")} undone`); } catch (e) { fail(e); setBusy(false); }
  };
  const mark = (key: string, on: boolean) => setOff((o) => { const n = new Set(o); if (on) n.add(key); else n.delete(key); return n; });
  return (
    <div className="veil review-veil" onPointerDown={(e) => { if (e.target === e.currentTarget && !undo && !box.current?.querySelector("textarea")) close(); }}>
      <div className="review-box" ref={box} role="dialog" aria-modal="true" aria-label="Review" onKeyDown={(e) => {
        if (e.key === "Escape") { e.stopPropagation(); close(); }
        if (e.key !== "Tab") return;
        // Tab goes round inside the window.
        const all = [...box.current!.querySelectorAll<HTMLElement>("button:not(:disabled), textarea")], at = e.shiftKey ? all[0] : all.at(-1);
        if (document.activeElement === at) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0])?.focus(); }
      }}>
        <header>
          <h2>Review</h2>
          <p>{items.length ? by && by !== "You" ? `${by} made ${count(items.length, "change", "changes")}` : count(items.length, "change", "changes") : "Nothing left to review"}</p>
          <button className="quiet icon" aria-label="Close" title="Close and keep everything" onClick={close}><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg></button>
        </header>
        <div className="review-list">
          {items.map((it) => <Item key={it.key} it={it} off={off.has(it.key) && !it.later} setOff={(on) => mark(it.key, on)}
            onSaved={(id) => { const r = get().review; if (r && id) set({ review: { ...r, ids: [...r.ids, id] } }); }} />)}
        </div>
        <footer>
          {free.length > 1 && <button className="quiet" onClick={() => setOff(undo === free.length ? new Set() : new Set(free.map((i) => i.key)))}>{undo === free.length ? "Keep all" : "Undo all"}</button>}
          <span className="grow" />
          <button ref={main} className="solid" disabled={busy} onClick={() => void done()}>{!items.length ? "Close" : !undo ? (items.length === 1 ? "Keep it" : `Keep all ${items.length}`) : !keep ? (items.length === 1 ? "Undo it" : `Undo all ${items.length}`) : `Keep ${keep}, undo ${undo}`}</button>
        </footer>
      </div>
    </div>
  );
}
