import { Fragment, useEffect, useState } from "react";
import type { NoteLine } from "../../../shared/types.ts";
import { type Entry, api, count, day, fail, folderOf, tintOf, get, go, run, useApp } from "../store.ts";
import { PHONE } from "../device.ts";
import { Back } from "../phone.tsx";
import { Cite, Dot, EntryRow } from "../ui.tsx";

export interface FullNote {
  id: number; title: string; folderId: number | null; lines: NoteLine[]; by: string; updated: number; reviewed: number;
  newer: Entry[]; backlinks: { id: number; title: string }[]; cited: Entry[];
}
export function useNote(id: number | undefined) {
  const stamp = useApp((a) => { const n = a.server!.notes.find((x) => x.id === id); return n && `${n.updated}${n.reviewed}${n.stale}${n.title}`; });
  const [note, setNote] = useState<FullNote | null>(null);
  useEffect(() => {
    if (!id) { setNote(null); return; }
    let live = true;
    api<FullNote>(`note?id=${id}`).then((n) => live && setNote(n)).catch(() => live && setNote(null));
    return () => { live = false; };
  }, [id, stamp]);
  return note && note.id === id ? note : null;
}

const goTo = (title: string) => {
  const n = get().server!.notes.find((x) => x.title.toLowerCase() === title.toLowerCase());
  if (n) go({ screen: "notes", note: n.id }); else go({ screen: "write", note: undefined });
};
function Linked({ text }: { text: string }) {
  return <>{text.split(/(\[\[[^\]]+\]\]|\*\*[^*]+\*\*)/).map((p, i) => p.startsWith("[[") ? <button key={i} className="link" onClick={() => goTo(p.slice(2, -2))}>{p.slice(2, -2)}</button> : p.startsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : <Fragment key={i}>{p}</Fragment>)}</>;
}
export function Lines({ note }: { note: FullNote }) {
  const by = new Map(note.cited.map((e) => [e.id, e]));
  return (
    <div className="lines">
      {note.lines.map((l, i) => {
        const cites = l.cites.length > 0 && <span className="cites">{l.cites.map((c) => <Cite key={c} id={c} entry={by.get(c)} />)}</span>;
        if (/^#+\s/.test(l.text)) return <h3 key={i}>{l.text.replace(/^#+\s/, "")}</h3>;
        if (/^[-*]\s/.test(l.text)) return <p className="li" key={i}><Linked text={l.text.slice(2)} />{cites}</p>;
        return l.text.trim() ? <p key={i}><Linked text={l.text} />{cites}</p> : null;
      })}
    </div>
  );
}

export function Notes() {
  const notes = useApp((a) => a.server!.notes);
  const picked = useApp((a) => a.view.note);
  const filter = useApp((a) => a.view.filter);
  const shown = filter.folders?.length ? notes.filter((n) => filter.folders!.includes(n.folderId ?? 0)) : notes;
  // One opened from a link or the search shows, whatever the list is narrowed to.
  const id = notes.some((n) => n.id === picked) ? picked : PHONE ? undefined : shown[0]?.id;
  const note = useNote(id);
  if (!notes.length) return <section className="view"><div className="empty"><h1>No notes yet</h1><p>A note says what you know about something, and each line points to the entries it came from. Write one yourself, or ask an assistant to.</p><button className="solid" onClick={() => go({ screen: "write", note: undefined })}>Write a note</button></div></section>;
  return (
    <section className="view notes">
      {!(PHONE && id) && <div className="note-list">
        <header><h1>Notes</h1><button className="line" onClick={() => go({ screen: "write", note: undefined })}>New</button></header>
        {filter.folders?.length ? <button className="quiet" onClick={() => go({ filter: {} })}>Only {folderOf(filter.folders[0])?.name}. Show all</button> : null}
        {shown.map((n) => (
          <button key={n.id} aria-current={n.id === id ? "true" : undefined} onClick={() => go({ note: n.id, entry: undefined })}>
            <Dot color={tintOf(n.folderId)} /><span>{n.title}</span><time>{day(n.updated, false)}</time>
            {n.stale > 0 && <em>{count(n.stale, "newer entry", "newer entries")}</em>}
          </button>
        ))}
      </div>}
      {note ? (
        <article className="note" key={note.id}>
          {PHONE && <Back label="Notes" to={() => go({ note: undefined })} />}
          <header>
            <h1>{note.title}</h1>
            <p className="soft"><Dot color={tintOf(note.folderId)} /> {folderOf(note.folderId)?.name ?? "No folder"}, changed {day(note.updated)}{/^you$/i.test(note.by) ? "" : ` by ${note.by}`}</p>
          </header>
          <Lines note={note} />
          <div className="row">
            <button className="line" onClick={() => go({ screen: "write", note: note.id })}>Edit</button>
            <button className="line" onClick={() => api("note", { drop: true, id: note.id, title: note.title }).catch(fail)}>Remove</button>
          </div>
          {note.backlinks.length > 0 && <div className="back"><h2>Linked from</h2>{note.backlinks.map((b) => <button className="link" key={b.id} onClick={() => go({ note: b.id })}>{b.title}</button>)}</div>}
          {note.newer.length > 0 && (
            <div className="newer">
              <h2>You wrote more on this since</h2>
              {note.newer.map((e) => <EntryRow key={e.id} e={e} showFolder={false} />)}
              <button className="line" onClick={() => void run("review_note", { title: note.title, verdict: "holds" })}>It still holds</button>
            </div>
          )}
        </article>
      ) : PHONE ? null : <p className="center soft">{shown.length ? "" : "No notes in this folder."}</p>}
    </section>
  );
}
