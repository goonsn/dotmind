import { useEffect, useMemo, useRef, useState } from "react";
import type { Screen } from "../../shared/types.ts";
import { type Entry, api, ask, day, filterBy, folderOf, tintOf, get, go, set, useApp } from "./store.ts";
import { Dot, whoOf } from "./ui.tsx";

const VIEWS: [string, Screen][] = [["Brain", "brain"], ["Timeline", "timeline"], ["Notes", "notes"], ["Write a note", "write"], ["What's next", "next"], ["Review notes", "review"], ["Add", "bring-in"], ["Connections", "connections"], ["Save all your notes to a file", "connections"]];
interface Item { key: string; label: string; hint?: string; dot?: number; run: () => void }

export function Palette() {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [hits, setHits] = useState<{ entries: Entry[]; notes: { id: number; title: string; folderId: number | null }[] }>({ entries: [], notes: [] });
  const folders = useApp((a) => a.server!.folders);
  const list = useRef<HTMLUListElement>(null);
  const close = () => set({ palette: false });
  useEffect(() => {
    if (q.trim().length < 2) { setHits({ entries: [], notes: [] }); return; }
    let live = true;
    const t = setTimeout(() => api(`find?q=${encodeURIComponent(q)}`).then((r) => live && setHits(r)).catch(() => {}), 70);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  const items = useMemo(() => {
    const low = q.trim().toLowerCase();
    const does = (f: () => void) => () => { close(); f(); };
    const out: Item[] = [];
    if (low) out.push({ key: "ask", label: `Ask your AI: ${q.trim()}`, hint: "Enter", run: () => ask(q) });
    for (const f of folders) if (low ? f.name.toLowerCase().includes(low) : out.length < 5) out.push({ key: `f${f.id}`, label: f.name, hint: "Project", dot: f.color, run: does(() => go({ screen: get().view.screen === "brain" ? "brain" : get().view.screen, filter: { folders: [f.id] } })) });
    for (const n of hits.notes) out.push({ key: `n${n.id}`, label: n.title, hint: "Note", dot: tintOf(n.folderId), run: does(() => go({ screen: "notes", note: n.id })) });
    for (const [label, screen] of VIEWS) if (low ? label.toLowerCase().includes(low) : true) out.push({ key: label, label, run: does(() => go(screen === "write" ? { screen, note: undefined } : { screen })) });
    for (const e of hits.entries) out.push({ key: `e${e.id}`, label: e.text.replace(/\s+/g, " ").slice(0, 130), hint: `${whoOf(e)}, ${day(e.ts)}`, dot: tintOf(e.folderId) ?? -1, run: does(() => go({ entry: e.id })) });
    if (hits.entries.length > 1) out.push({ key: "all", label: `Light everything that mentions “${q.trim()}”`, hint: "Show", run: does(() => void api("act", { name: "show", args: { query: q.trim() } }).catch(() => filterBy({}))) });
    return out;
  }, [q, hits, folders]);
  useEffect(() => setAt(0), [q]);
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: "nearest" }); }, [at]);
  return (
    <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="palette" role="dialog" aria-label="Ask or search">
        <input autoFocus value={q} placeholder="Ask, search, or jump to a folder" aria-label="Ask or search" onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") { e.stopPropagation(); close(); }
            if (e.key === "ArrowDown") { e.preventDefault(); setAt((a) => Math.min(items.length - 1, a + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); }
            if (e.key === "Enter") { e.preventDefault(); items[at]?.run(); }
          }} />
        <ul ref={list} role="listbox">
          {items.map((it, i) => (
            <li key={it.key} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={it.run}>
              {it.dot !== undefined && <Dot color={it.dot} />}<span>{it.label}</span><em>{it.hint}</em>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
