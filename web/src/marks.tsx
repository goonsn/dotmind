import { type RefObject, useEffect, useRef, useState } from "react";
import { useApp } from "./store.ts";
import { tr } from "../../shared/lang.ts";

/** Marks words on the page without touching the page: the browser paints them. */
const able = typeof CSS !== "undefined" && "highlights" in CSS;
const paint = (name: string, ranges: Range[]) => { if (able) { if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges)); else CSS.highlights.delete(name); } };
const plain = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function places(el: Element | null, words: string[], whole = false): Range[] {
  const want = words.map((w) => w.trim()).filter(Boolean).sort((a, b) => b.length - a.length).map(plain).join("|"), out: Range[] = [];
  if (!el || !want) return out;
  const re = new RegExp(whole ? `(?<![\\p{L}\\p{N}])(?:${want})(?![\\p{L}\\p{N}])` : want, "giu"), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) for (const m of n.data.matchAll(re)) { const r = new Range(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); out.push(r); }
  return out;
}
const show = (r?: Range) => r?.startContainer.parentElement?.scrollIntoView({ block: "center" });

/** An entry or a note opened from the search has the found words marked, and stands at the first of them. */
export function useSought(box: RefObject<HTMLElement | null>, ready: unknown) {
  const sought = useApp((a) => a.sought);
  useEffect(() => {
    if (!ready || !sought.length) return;
    const all = places(box.current, sought, true);
    paint("found", all);
    show(all[0]);
    return () => paint("found", []);
  }, [ready, sought]);
}

/** A small field that finds words in what is open. With `ask` the finding is done elsewhere, and `to` goes there. */
export function Find({ box, close, ask, to, drawn }: { box: RefObject<HTMLElement | null>; close: () => void; ask?: (q: string) => Promise<number[]>; to?: (at: number) => void; drawn?: unknown }) {
  const [q, setQ] = useState(""), [at, setAt] = useState(0), [far, setFar] = useState<number[]>([]), [n, setN] = useState(0), field = useRef<HTMLInputElement>(null);
  const many = ask ? far.length : n, word = q.trim();
  useEffect(() => {
    setAt(0);
    if (!ask) return;
    if (word.length < 2) { setFar([]); return; }
    let live = true;
    const t = setTimeout(() => void ask(word).then((l) => { if (live) { setFar(l); if (l.length) to!(l[0]); } }, () => {}), 160);
    return () => { live = false; clearTimeout(t); };
  }, [word]);
  useEffect(() => {
    const all = word.length > 1 ? places(box.current, [word]) : [];
    setN(all.length);
    paint("found", all);
    if (!ask) { paint("found-now", all[at] ? [all[at]] : []); show(all[at]); }
  }, [word, at, drawn]);
  useEffect(() => () => { paint("found", []); paint("found-now", []); }, []);
  const step = (by: number) => { if (!many) return; const next = (at + by + many) % many; setAt(next); if (ask) to!(far[next]); };
  return (
    <div className="find-in" role="search">
      <input autoFocus ref={field} value={q} placeholder={tr("Find")} aria-label={tr("Find in this")} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); step(e.shiftKey ? -1 : 1); } }} />
      <span role="status">{word.length < 2 ? "" : many ? tr("{0} of {1}", at + 1, many) : tr("Not here")}</span>
      <button className="quiet icon" aria-label={tr("Close the field")} onClick={close}><svg width="10" height="10" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" /></svg></button>
    </div>
  );
}
/** Ctrl F opens the field, since the app has no find of its own. */
export function useFinding(on = true) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f") { e.preventDefault(); setOpen(true); document.querySelector<HTMLInputElement>(".find-in input")?.select(); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [on]);
  return [open, setOpen] as const;
}
