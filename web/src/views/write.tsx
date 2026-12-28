import { useEffect, useMemo, useRef, useState } from "react";
import { type Entry, api, fail, get, go, toast, useApp } from "../store.ts";
import { Dot, whoOf } from "../ui.tsx";
import { day, folderOf, tintOf } from "../store.ts";
import { useNote } from "./notes.tsx";

import { CITE, fromText, toText } from "../note-text.ts";

/** What was typed and not saved yet, by note. 0 is a new one. It waits here while another page is open. */
const drafts = new Map<number, { title: string; text: string; folder: number }>();

export function Write() {
  const id = useApp((a) => a.view.note);
  const note = useNote(id);
  const notes = useApp((a) => a.server!.notes);
  const folders = useApp((a) => a.server!.folders);
  const had = drafts.get(id ?? 0), [typed, setTyped] = useState(!!had), saving = useRef(false);
  const [title, setTitle] = useState(had?.title ?? "");
  const [text, setText] = useState(had?.text ?? "");
  const [folder, setFolder] = useState(had?.folder ?? 0);
  const [near, setNear] = useState<Entry[]>([]);
  const [caret, setCaret] = useState(0);
  const area = useRef<HTMLTextAreaElement>(null);
  const ready = useRef(!!had);
  useEffect(() => {
    if (!note || ready.current) return;
    ready.current = true;
    setTitle(note.title);
    setFolder(note.folderId ?? 0);
    setText(toText(note.lines));
  }, [note]);
  useEffect(() => { if (!typed) return; if (id || title.trim() || text.trim()) drafts.set(id ?? 0, { title, text, folder }); else drafts.delete(0); }, [typed, title, text, folder]);

  const line = useMemo(() => { const a = text.lastIndexOf("\n", caret - 1) + 1; const b = text.indexOf("\n", caret); return { a, b: b < 0 ? text.length : b, s: text.slice(a, b < 0 ? undefined : b) }; }, [text, caret]);
  const link = text.slice(0, caret).match(/\[\[([^\]\n]*)$/);
  const offers = link ? notes.filter((n) => n.id !== id && n.title.toLowerCase().includes(link[1].toLowerCase())).slice(0, 6) : [];
  const query = (line.s.replace(CITE, "").trim() || title).trim();
  useEffect(() => {
    if (query.length < 4) { setNear([]); return; }
    let live = true;
    const t = setTimeout(() => api<{ entries: Entry[] }>(`find?q=${encodeURIComponent(query)}`).then((r) => live && setNear(r.entries.slice(0, 8))).catch(() => {}), 220);
    return () => { live = false; clearTimeout(t); };
  }, [query]);

  const put = (next: string, at: number) => { setTyped(true); setText(next); setCaret(at); requestAnimationFrame(() => { area.current?.focus(); area.current?.setSelectionRange(at, at); }); };
  const cited = line.s.match(CITE)?.[1].split(/,\s*/) ?? [];
  const cite = (e: Entry) => {
    const key = `e${e.id}`;
    const list = cited.includes(key) ? cited.filter((c) => c !== key) : [...cited, key];
    const body = line.s.replace(CITE, "");
    const s = list.length ? `${body} [${list.join(", ")}]` : body;
    put(text.slice(0, line.a) + s + text.slice(line.b), line.a + body.length);
  };
  const save = async () => {
    if (!title.trim()) { toast("Give the note a title first."); return; }
    if (saving.current) return;
    saving.current = true;
    const lines = fromText(text, note?.lines);
    try {
      const r = await api("note", { id, title: title.trim(), lines, folderId: folder || null });
      drafts.delete(id ?? 0);
      go({ screen: "notes", note: r.id ?? id });
    } catch (e) { fail(e); } finally { saving.current = false; }
  };
  return (
    <section className="view write">
      <div className="paper">
        <input className="title" value={title} placeholder="Title" aria-label="Title" autoFocus={!id} onChange={(e) => { setTyped(true); setTitle(e.target.value); }} />
        <div className="sheet">
          <textarea ref={area} value={text} aria-label="Note" spellCheck placeholder={"One thought per line. # makes a heading, - makes a point, [[ links another note."}
            onChange={(e) => { setTyped(true); setText(e.target.value); setCaret(e.target.selectionStart); }} onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "Enter")) { e.preventDefault(); void save(); }
              if (offers.length && (e.key === "Tab" || e.key === "Enter")) { e.preventDefault(); const at = caret - link![1].length; put(`${text.slice(0, at)}${offers[0].title}]]${text.slice(caret)}`, at + offers[0].title.length + 2); }
            }} />
          {offers.length > 0 && <div className="offers">{offers.map((n) => <button key={n.id} onMouseDown={(e) => { e.preventDefault(); const at = caret - link![1].length; put(`${text.slice(0, at)}${n.title}]]${text.slice(caret)}`, at + n.title.length + 2); }}><Dot color={tintOf(n.folderId)} />{n.title}</button>)}</div>}
        </div>
        <footer>
          <label className="pick">Folder<select value={folder} onChange={(e) => { setTyped(true); setFolder(+e.target.value); }}><option value={0}>None</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
          <span className="grow soft small">{typed && "Not saved yet"}</span>
          <button className="line cancel" onClick={() => { drafts.delete(id ?? 0); go({ screen: "notes", note: id ?? get().server!.notes[0]?.id }); }}>Cancel</button>
          <button className="solid" onClick={() => void save()}>Save note</button>
        </footer>
      </div>
      <aside className="sources">
        <h2>From your record</h2>
        <p className="soft small">{near.length ? "Click one to cite it on the line you are writing." : "As you write, entries about the same thing appear here."}</p>
        {near.map((e) => (
          <button key={e.id} aria-pressed={cited.includes(`e${e.id}`)} onMouseDown={(x) => { x.preventDefault(); cite(e); }}>
            <span className="entry-head"><Dot color={tintOf(e.folderId)} /><b>{whoOf(e)}</b><time>{day(e.ts)}</time></span>
            <span className="entry-text">{e.text}</span>
          </button>
        ))}
      </aside>
    </section>
  );
}
